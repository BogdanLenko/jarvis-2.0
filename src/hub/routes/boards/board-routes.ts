import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { IBoardData, IBoardDocument, IBoardMeta, IHubDependencies } from '@/hub/hub-types'
import { renderLatexToStandaloneSvg } from '@/hub/routes/boards/latex-to-svg'
import { ProjectsService, sanitizeFileName } from '@/hub/workspace'

export interface IBoardsStore {
  activeBoardId: string
  boards: IBoardDocument[]
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8' } })
}

export async function readBoardsStore(projects: ProjectsService): Promise<IBoardsStore> {
  await projects.init()
  const boardsPath = join(projects.hubDir, 'boards.json')
  try {
    const parsed = JSON.parse(await readFile(boardsPath, 'utf8')) as IBoardsStore
    if (Array.isArray(parsed.boards) && parsed.boards.length > 0) {
      const active = parsed.boards.some((b) => b.id === parsed.activeBoardId) ? parsed.activeBoardId : parsed.boards[0]!.id
      return { activeBoardId: active, boards: parsed.boards }
    }
  } catch { /* migrate legacy board.json */ }

  const legacy = await readFile(join(projects.hubDir, 'board.json'), 'utf8')
    .then((raw) => JSON.parse(raw) as IBoardData)
    .catch(() => ({ nodes: [], edges: [], updatedAt: new Date().toISOString() }))
  const initial: IBoardDocument = {
    id: 'board-main', name: 'Main board', nodes: legacy.nodes ?? [],
    edges: legacy.edges ?? [], updatedAt: legacy.updatedAt ?? new Date().toISOString(),
  }
  const store: IBoardsStore = { activeBoardId: initial.id, boards: [initial] }
  await writeFile(boardsPath, JSON.stringify(store, null, 2), 'utf8')
  return store
}

function toMeta(boards: IBoardDocument[]): IBoardMeta[] {
  return boards.map((b) => ({ id: b.id, name: b.name, updatedAt: b.updatedAt, nodeCount: b.nodes.length }))
}

async function saveBoardsStore(projects: ProjectsService, store: IBoardsStore): Promise<void> {
  await writeFile(join(projects.hubDir, 'boards.json'), JSON.stringify(store, null, 2), 'utf8')
}

export async function handleBoardRoute(
  request: Request,
  url: URL,
  projects: ProjectsService,
  deps: IHubDependencies,
): Promise<Response | null> {
  const { pathname } = url
  const method = request.method
  if (!pathname.startsWith('/api/board')) return null

  if (pathname === '/api/boards/formula-svg' && method === 'POST') {
    const body = (await request.json().catch(() => null)) as { latex?: string; title?: string; sendToTelegram?: boolean } | null
    if (!body?.latex?.trim()) return json({ error: 'LaTeX formula is required' }, 400)
    const svg = renderLatexToStandaloneSvg(body.latex)
    const base = sanitizeFileName((body.title?.trim() || 'formula').toLowerCase().replace(/[^a-z0-9а-яё_-]+/gi, '-').slice(0, 40) || 'formula')
    const fileName = `${base.replace(/\.svg$/i, '')}-${Date.now().toString().slice(-4)}.svg`
    const exportsDir = join(deps.config.workspacesDir, 'exports')
    await mkdir(exportsDir, { recursive: true, mode: 0o700 })
    const bytes = new Uint8Array(Buffer.from(svg, 'utf8'))
    await writeFile(join(exportsDir, fileName), bytes)

    let sent = false
    if (body.sendToTelegram !== false && deps.telegramApi && deps.config.chatId) {
      await deps.telegramApi.sendDocument({
        chat_id: deps.config.chatId,
        document: { fieldName: 'document', fileName, mimeType: 'image/svg+xml', data: bytes },
        caption: body.title?.trim() || 'LaTeX SVG',
      })
      sent = true
    }
    return json({ ok: true, fileName, svg, sent }, 201)
  }

  const store = await readBoardsStore(projects)
  const findBoard = (id?: string | null): IBoardDocument =>
    store.boards.find((b) => b.id === (id || store.activeBoardId)) ?? store.boards[0]!

  if (pathname === '/api/board' && method === 'GET') {
    const active = findBoard()
    return json({ nodes: active.nodes, edges: active.edges, updatedAt: active.updatedAt })
  }
  if (pathname === '/api/board' && method === 'PUT') {
    const body = (await request.json()) as IBoardData
    const active = findBoard()
    active.nodes = body.nodes ?? []; active.edges = body.edges ?? []; active.updatedAt = new Date().toISOString()
    await saveBoardsStore(projects, store)
    return json({ nodes: active.nodes, edges: active.edges, updatedAt: active.updatedAt })
  }

  if (pathname === '/api/boards' && method === 'GET') {
    const selected = findBoard(url.searchParams.get('id'))
    if (url.searchParams.get('id') && selected.id !== store.activeBoardId) {
      store.activeBoardId = selected.id
      await saveBoardsStore(projects, store)
    }
    return json({ activeBoardId: store.activeBoardId, boards: toMeta(store.boards), board: selected })
  }

  if (pathname === '/api/boards' && method === 'POST') {
    const body = (await request.json().catch(() => null)) as { name?: string } | null
    const name = body?.name?.trim()
    if (!name) return json({ error: 'Board name is required' }, 400)
    const created: IBoardDocument = { id: `board-${Date.now()}`, name, nodes: [], edges: [], updatedAt: new Date().toISOString() }
    store.boards.unshift(created)
    store.activeBoardId = created.id
    await saveBoardsStore(projects, store)
    return json({ activeBoardId: store.activeBoardId, boards: toMeta(store.boards), board: created }, 201)
  }

  if (pathname === '/api/boards' && method === 'PUT') {
    const body = (await request.json().catch(() => null)) as Partial<IBoardDocument> | null
    const target = findBoard(body?.id)
    if (body?.name?.trim()) target.name = body.name.trim()
    if (Array.isArray(body?.nodes)) target.nodes = body.nodes
    if (Array.isArray(body?.edges)) target.edges = body.edges
    target.updatedAt = new Date().toISOString()
    store.activeBoardId = target.id
    await saveBoardsStore(projects, store)
    return json({ activeBoardId: store.activeBoardId, boards: toMeta(store.boards), board: target })
  }

  if (pathname === '/api/boards' && method === 'DELETE') {
    const body = (await request.json().catch(() => null)) as { id?: string } | null
    if (!body?.id) return json({ error: 'Board id is required' }, 400)
    if (store.boards.length <= 1) return json({ error: 'Cannot delete the last board' }, 400)
    store.boards = store.boards.filter((b) => b.id !== body.id)
    if (!store.boards.some((b) => b.id === store.activeBoardId)) store.activeBoardId = store.boards[0]!.id
    await saveBoardsStore(projects, store)
    return json({ activeBoardId: store.activeBoardId, boards: toMeta(store.boards), board: findBoard() })
  }

  return null
}
