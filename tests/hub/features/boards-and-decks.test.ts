import { afterEach, describe, expect, it } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHubServer, type IHubConfig, type IHubServerHandle } from '@/hub'
import type { ITelegramApi } from '@/telegram/api/types'

let tempRoot = ''
let server: IHubServerHandle | undefined
afterEach(async () => {
  server?.stop(); server = undefined
  if (tempRoot) { await rm(tempRoot, { recursive: true, force: true }); tempRoot = '' }
})

const post = (url: string, body: unknown, method = 'POST') =>
  fetch(url, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

describe('Multi-board, LaTeX SVG export, Study decks & Dashboard analytics', () => {
  it('supports creating, switching, updating, and deleting boards (blocking last delete)', async () => {
    tempRoot = await mkdtemp(join(tmpdir(), 'jarvis-boards-'))
    const config: IHubConfig = { enabled: true, host: '127.0.0.1', port: 0, workspacesDir: join(tempRoot, 'ws'), webDistDir: join(tempRoot, 'dist'), devLocalOnly: true, chatId: 1, timezone: 'Europe/Berlin', skillsDir: join(tempRoot, 'skills') }
    server = createHubServer({ config })

    const init = (await (await fetch(`${server.url}/api/boards`)).json()) as { activeBoardId: string; boards: Array<{ id: string; name: string }> }
    expect(init.boards).toHaveLength(1)
    expect((await post(`${server.url}/api/boards`, { id: init.boards[0]!.id }, 'DELETE')).status).toBe(400)

    const createRes = await post(`${server.url}/api/boards`, { name: 'Quantum Notes' })
    expect(createRes.status).toBe(201)
    const created = (await createRes.json()) as { activeBoardId: string; boards: Array<{ id: string; name: string }>; board: { id: string } }
    expect(created.boards).toHaveLength(2)
    expect(created.activeBoardId).toBe(created.board.id)

    const upd = (await (await post(`${server.url}/api/boards`, { id: created.board.id, nodes: [{ id: 'f1', type: 'formula', title: 'Schrodinger', content: 'i\\hbar\\dot\\psi = H\\psi', x: 10, y: 20 }], edges: [] }, 'PUT')).json()) as { boards: Array<{ id: string; nodeCount: number }> }
    expect(upd.boards.find((b) => b.id === created.board.id)?.nodeCount).toBe(1)

    const del = (await (await post(`${server.url}/api/boards`, { id: created.board.id }, 'DELETE')).json()) as { boards: Array<{ id: string }> }
    expect(del.boards).toHaveLength(1)
  })

  it('converts LaTeX formula to standalone SVG and sends it to Telegram as document', async () => {
    const sent: Array<{ fileName: string; mimeType: string }> = []
    const mockApi: Pick<ITelegramApi, 'sendPhoto' | 'sendDocument'> = {
      sendPhoto: async () => ({ message_id: 1, date: 1, chat: { id: 1, type: 'private' } }),
      sendDocument: async (params) => {
        if (typeof params.document !== 'string') sent.push({ fileName: params.document.fileName, mimeType: params.document.mimeType })
        return { message_id: 2, date: 1, chat: { id: 1, type: 'private' } }
      },
    }
    tempRoot = await mkdtemp(join(tmpdir(), 'jarvis-svg-'))
    const config: IHubConfig = { enabled: true, host: '127.0.0.1', port: 0, workspacesDir: join(tempRoot, 'ws'), webDistDir: join(tempRoot, 'dist'), devLocalOnly: true, chatId: 1, timezone: 'Europe/Berlin', skillsDir: join(tempRoot, 'skills') }
    server = createHubServer({ config, telegramApi: mockApi })

    const res = await post(`${server.url}/api/boards/formula-svg`, { latex: '\\int_0^\\infty e^{-x^2}\\,dx = \\frac{\\sqrt{\\pi}}{2}', title: 'Gaussian Integral' })
    expect(res.status).toBe(201)
    const body = (await res.json()) as { ok: boolean; sent: boolean; fileName: string; svg: string }
    expect(body.ok).toBe(true)
    expect(body.sent).toBe(true)
    expect(body.svg).toContain('xmlns="http://www.w3.org/2000/svg"')
    expect(body.svg).toContain('<path')
    expect(sent[0]?.mimeType).toBe('image/svg+xml')
    expect(sent[0]?.fileName.endsWith('.svg')).toBe(true)
  })

  it('supports Study decks CRUD and returns 14-day Dashboard analytics', async () => {
    tempRoot = await mkdtemp(join(tmpdir(), 'jarvis-study-dash-'))
    const config: IHubConfig = { enabled: true, host: '127.0.0.1', port: 0, workspacesDir: join(tempRoot, 'ws'), webDistDir: join(tempRoot, 'dist'), devLocalOnly: true, chatId: 1, timezone: 'Europe/Berlin', skillsDir: join(tempRoot, 'skills') }
    server = createHubServer({ config })

    const created = (await (await post(`${server.url}/api/study/decks`, { name: 'English C1', description: 'Vocab', accent: 'teal' })).json()) as { decks: Array<{ id: string; name: string }> }
    const eng = created.decks.find((d) => d.name === 'English C1')
    expect(eng).toBeTruthy()
    await post(`${server.url}/api/study`, { deck: 'English C1', front: 'Ubiquitous', back: 'Вездесущий' })

    const analytics = (await (await fetch(`${server.url}/api/dashboard/analytics`)).json()) as { activity: unknown[]; fileBreakdown: Array<{ key: string }>; totalFiles: number; boardsCount: number; decksCount: number; deckStats: Array<{ name: string; cards: number }> }
    expect(analytics.activity).toHaveLength(14)
    expect(analytics.totalFiles).toBeGreaterThanOrEqual(4)
    expect(analytics.boardsCount).toBe(1)
    expect(analytics.deckStats.find((d) => d.name === 'English C1')?.cards).toBe(1)

    const afterDel = (await (await post(`${server.url}/api/study/decks`, { id: eng!.id }, 'DELETE')).json()) as { decks: Array<{ name: string }>; cards: Array<{ deck: string }> }
    expect(afterDel.decks.some((d) => d.name === 'English C1')).toBe(false)
    expect(afterDel.cards.some((c) => c.deck === 'English C1')).toBe(false)
  })
})
