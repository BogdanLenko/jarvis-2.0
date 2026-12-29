import { afterEach, describe, expect, it } from 'bun:test'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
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

async function setupHub(telegramApi?: Pick<ITelegramApi, 'sendPhoto' | 'sendDocument'>, onRunAgent?: (prompt: string) => Promise<void>): Promise<{ url: string; root: string }> {
  tempRoot = await mkdtemp(join(tmpdir(), 'jarvis-hub-test-'))
  const config: IHubConfig = {
    enabled: true, host: '127.0.0.1', port: 0, workspacesDir: join(tempRoot, 'workspaces'),
    webDistDir: join(tempRoot, 'web-dist'), devLocalOnly: true, chatId: 424242, timezone: 'Europe/Berlin', skillsDir: join(tempRoot, 'skills'),
  }
  server = createHubServer({ config, ...(telegramApi ? { telegramApi } : {}), ...(onRunAgent ? { onRunAgent } : {}) })
  return { url: server.url, root: tempRoot }
}

const postJson = (url: string, body: unknown, method = 'POST') =>
  fetch(url, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

describe('Hub API integration', () => {
  it('serves static frontend assets with browser-ready MIME types', async () => {
    const { url, root } = await setupHub()
    const webDist = join(root, 'web-dist')
    await mkdir(join(webDist, 'assets'), { recursive: true })
    await writeFile(join(webDist, 'index.html'), '<!doctype html><html></html>')
    await writeFile(join(webDist, 'assets/app.js'), 'export const ok = true')
    await writeFile(join(webDist, 'assets/app.css'), 'body {}')
    expect((await fetch(`${url}/`)).headers.get('content-type')).toContain('text/html')
    expect((await fetch(`${url}/assets/app.js`)).headers.get('content-type')).toContain('text/javascript')
    expect((await fetch(`${url}/assets/app.css`)).headers.get('content-type')).toContain('text/css')
  })

  it('seeds blackburn-pendulum project and collapses .scene directory', async () => {
    const { url } = await setupHub()
    const { projects } = (await (await fetch(`${url}/api/projects`)).json()) as { projects: Array<{ slug: string }> }
    expect(projects.some((project) => project.slug === 'blackburn-pendulum')).toBe(true)
    const { tree } = (await (await fetch(`${url}/api/files/tree?project=blackburn-pendulum`)).json()) as { tree: Array<{ name: string; kind: string }> }
    expect(tree.find((node) => node.name === 'pendulum.scene')?.kind).toBe('scene')
    expect(tree.find((node) => node.name === 'damped-wave.plot')?.kind).toBe('plot')
    const bundle = (await (await fetch(`${url}/api/lab/scene?project=blackburn-pendulum&path=pendulum.scene`)).json()) as { manifest: { engine: string; params: unknown[] }; physicsCode: string; logic?: { steps: unknown[] } }
    expect(bundle.manifest.engine).toBe('blackburn')
    expect(bundle.manifest.params.length).toBeGreaterThanOrEqual(4)
    expect(bundle.physicsCode).toContain('derivatives')
    expect(bundle.logic?.steps.length).toBeGreaterThanOrEqual(4)
  })

  it('rejects path traversal and symlink escapes', async () => {
    const { url, root } = await setupHub()
    await fetch(`${url}/api/projects`)
    const outsideFile = join(root, 'secret.txt')
    await writeFile(outsideFile, 'TOP_SECRET')
    await symlink(outsideFile, join(root, 'workspaces/hub/projects/blackburn-pendulum/evil.txt'))
    expect((await fetch(`${url}/api/files/content?scope=project&project=blackburn-pendulum&path=../../board.json`)).status).toBe(400)
    expect((await fetch(`${url}/api/files/content?scope=project&project=blackburn-pendulum&path=evil.txt`)).status).toBe(400)
  })

  it('supports CRUD on files, board, tasks, study, and send-telegram', async () => {
    const sentDocs: string[] = []
    const mockApi: Pick<ITelegramApi, 'sendPhoto' | 'sendDocument'> = {
      sendPhoto: async () => ({ message_id: 1, date: 1, chat: { id: 424242, type: 'private' } }),
      sendDocument: async (params) => { if (typeof params.document !== 'string') sentDocs.push(params.document.fileName); return { message_id: 2, date: 1, chat: { id: 424242, type: 'private' } } },
    }
    const { url } = await setupHub(mockApi)
    await fetch(`${url}/api/projects`)
    expect((await postJson(`${url}/api/files/content`, { scope: 'project', project: 'blackburn-pendulum', path: 'notes/test.md', content: '# Test' }, 'PUT')).status).toBe(200)
    expect((await postJson(`${url}/api/files/send-telegram`, { scope: 'project', project: 'blackburn-pendulum', path: 'notes/test.md' })).status).toBe(200)
    expect(sentDocs).toEqual(['test.md'])
    const taskRes = await postJson(`${url}/api/tasks`, { title: 'Проверить симуляцию', mode: 'reminder', runAt: 'in 15m' })
    expect(taskRes.status).toBe(201)
    expect(((await taskRes.json()) as { tasks: Array<{ title: string }> }).tasks[0]?.title).toBe('Проверить симуляцию')
    const board = (await (await fetch(`${url}/api/board`)).json()) as { nodes: Array<{ type: string }> }
    expect(board.nodes.some((node) => node.type === 'project')).toBe(true)
    const study = (await (await fetch(`${url}/api/study`)).json()) as { cards: unknown[]; quizzes: Array<{ id: string; deck: string }> }
    expect(study.cards.length).toBeGreaterThanOrEqual(4)
    expect(study.quizzes.length).toBeGreaterThanOrEqual(2)
    const quizRes = await postJson(`${url}/api/study/quiz-result`, { quizId: study.quizzes[0]!.id, deck: study.quizzes[0]!.deck, score: 2, total: 3, wrongQuestionIds: ['qm2'] })
    expect(quizRes.status).toBe(201)
    const afterQuiz = (await quizRes.json()) as { quizResults: Array<{ score: number; wrongQuestionIds: string[] }> }
    expect(afterQuiz.quizResults[0]?.score).toBe(2)
    expect(afterQuiz.quizResults[0]?.wrongQuestionIds).toEqual(['qm2'])
    const matchRes = await postJson(`${url}/api/study/match-record`, { deck: 'all', elapsedMs: 14200 })
    expect(matchRes.status).toBe(201)
    expect(((await matchRes.json()) as { matchRecords: Array<{ bestMs: number }> }).matchRecords[0]?.bestMs).toBe(14200)
  })

  it('supports moving, renaming, and copying files with loop protection', async () => {
    const { url } = await setupHub()
    await fetch(`${url}/api/projects`)
    await postJson(`${url}/api/files/mkdir`, { project: 'blackburn-pendulum', path: 'archive' })
    const copyRes = await postJson(`${url}/api/files/copy`, { project: 'blackburn-pendulum', fromPath: 'damped-wave.plot', toFolder: '' })
    expect(copyRes.status).toBe(201)
    const copied = (await copyRes.json()) as { path: string }
    expect(copied.path).toBe('damped-wave-copy.plot')
    const moveRes = await postJson(`${url}/api/files/move`, { project: 'blackburn-pendulum', fromPath: copied.path, toFolder: 'archive', newName: 'moved.plot' })
    expect(moveRes.status).toBe(200)
    expect(((await moveRes.json()) as { path: string }).path).toBe('archive/moved.plot')
    expect((await postJson(`${url}/api/files/move`, { project: 'blackburn-pendulum', fromPath: 'archive', toFolder: 'archive/sub' })).status).toBe(500)
  })

  it('saves model logic review comments and dispatches prompt to agent', async () => {
    const prompts: string[] = []
    const { url } = await setupHub(undefined, async (prompt) => { prompts.push(prompt) })
    await fetch(`${url}/api/projects`)
    const postRes = await postJson(`${url}/api/lab/review`, {
      project: 'blackburn-pendulum', path: 'pendulum.scene', targetKind: 'scene', modelTitle: 'Маятник Блэкберна',
      comments: [
        { blockId: 'summary', blockTitle: 'Описание и допущения', text: 'Уточни единицы измерения.' },
        { blockId: 'step-2', blockTitle: 'Шаг 2: Начальные условия', codeRef: 'blackburn-physics.ts → createInitialBlackburnState', text: 'Проверь знак фазы δ.' },
      ],
    })
    expect(postRes.status).toBe(201)
    expect(await postRes.json()).toMatchObject({ ok: true, saved: true, dispatched: true })
    const fetched = (await (await fetch(`${url}/api/lab/review?project=blackburn-pendulum&path=pendulum.scene&kind=scene`)).json()) as { review: { comments: Array<{ blockId: string; text: string }> } | null }
    expect(fetched.review?.comments).toHaveLength(2)
    expect(fetched.review?.comments[1]?.blockId).toBe('step-2')
    expect(prompts).toHaveLength(1)
    expect(prompts[0]).toContain('blackburn-pendulum')
    expect(prompts[0]).toContain('pendulum.scene')
    expect(prompts[0]).toContain('blackburn-physics.ts → createInitialBlackburnState')
    expect(prompts[0]).toContain('Проверь знак фазы δ.')
  })

  it('renames and deletes projects via PATCH and DELETE /api/projects', async () => {
    const { url } = await setupHub()
    const created = (await (await postJson(`${url}/api/projects`, { name: 'Temp Lab' })).json()) as { project: { slug: string; name: string } }
    expect(created.project.slug).toBe('temp-lab')
    const patchRes = await postJson(`${url}/api/projects`, { slug: 'temp-lab', name: 'Renamed Lab' }, 'PATCH')
    expect(patchRes.status).toBe(200)
    const afterRename = (await (await fetch(`${url}/api/projects`)).json()) as { projects: Array<{ slug: string; name: string }> }
    expect(afterRename.projects.find((p) => p.slug === 'temp-lab')?.name).toBe('Renamed Lab')
    expect((await postJson(`${url}/api/projects`, { slug: '.' }, 'DELETE')).status).toBe(400)
    expect((await postJson(`${url}/api/projects`, { slug: 'temp-lab' }, 'DELETE')).status).toBe(200)
    const afterDelete = (await (await fetch(`${url}/api/projects`)).json()) as { projects: Array<{ slug: string }> }
    expect(afterDelete.projects.some((p) => p.slug === 'temp-lab')).toBe(false)
  })
})
