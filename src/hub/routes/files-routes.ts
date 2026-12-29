import { readFile } from 'node:fs/promises'
import { basename } from 'node:path'
import type { IHubDependencies, TFileScope } from '@/hub/hub-types'
import { guessMimeType, ProjectsService, sanitizeFileName } from '@/hub/workspace'
import { copyProjectPath, deleteProject, moveProjectPath, renameProject } from '@/hub/workspace/ops'

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024
const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp'])
const ACTIVE_RAW_EXTS = new Set(['.html', '.htm', '.svg', '.js', '.mjs', '.xml', '.xhtml'])

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8' } })
}

function parseScope(raw: string | null | undefined): TFileScope {
  return raw === 'global' ? 'global' : 'project'
}

export async function handleFilesRoute(
  request: Request,
  url: URL,
  projects: ProjectsService,
  deps: IHubDependencies,
): Promise<Response | null> {
  const { pathname } = url
  const method = request.method

  if (pathname === '/api/projects' && method === 'GET') {
    return json({ projects: await projects.listProjects() })
  }
  if (pathname === '/api/projects' && method === 'POST') {
    const body = (await request.json()) as { name?: string; description?: string; accent?: string }
    if (!body.name?.trim()) return json({ error: 'Project name is required' }, 400)
    return json({ project: await projects.createProject(body.name, body.description, body.accent) }, 201)
  }
  if (pathname === '/api/projects' && method === 'PATCH') {
    const body = (await request.json()) as { slug?: string; name?: string }
    if (!body.slug?.trim() || !body.name?.trim()) return json({ error: 'Missing slug or name' }, 400)
    return json({ ok: true, project: await renameProject(projects.projectsDir, body.slug, body.name) })
  }
  if (pathname === '/api/projects' && method === 'DELETE') {
    const body = (await request.json()) as { slug?: string }
    if (!body.slug?.trim()) return json({ error: 'Missing slug' }, 400)
    await deleteProject(projects.projectsDir, body.slug)
    return json({ ok: true })
  }
  if (pathname === '/api/files/tree' && method === 'GET') {
    const slug = url.searchParams.get('project')
    if (!slug) return json({ error: 'Missing project parameter' }, 400)
    return json({ tree: await projects.getProjectTree(slug) })
  }
  if (pathname === '/api/files/all' && method === 'GET') {
    return json({ files: await projects.listAllFiles() })
  }
  if (pathname === '/api/files/content' && method === 'GET') {
    const scope = parseScope(url.searchParams.get('scope'))
    const project = url.searchParams.get('project') ?? undefined
    const relPath = url.searchParams.get('path') ?? ''
    if (!relPath) return json({ error: 'Missing path parameter' }, 400)
    return json({ content: await projects.readText(scope, relPath, project), path: relPath })
  }
  if (pathname === '/api/files/content' && method === 'PUT') {
    const body = (await request.json()) as { scope?: string; project?: string; path?: string; content?: string }
    if (!body.path || typeof body.content !== 'string') return json({ error: 'Missing path or content' }, 400)
    await projects.writeText(parseScope(body.scope), body.path, body.content, body.project)
    return json({ ok: true })
  }
  if (pathname === '/api/files/raw' && method === 'GET') {
    const scope = parseScope(url.searchParams.get('scope'))
    const project = url.searchParams.get('project') ?? undefined
    const relPath = url.searchParams.get('path') ?? ''
    if (!relPath) return json({ error: 'Missing path parameter' }, 400)
    const absPath = await projects.resolveScopedFile(scope, relPath, project)
    const bytes = await readFile(absPath)
    const fileName = sanitizeFileName(basename(absPath))
    const dotIdx = fileName.lastIndexOf('.')
    const ext = dotIdx >= 0 ? fileName.slice(dotIdx).toLowerCase() : ''
    const headers: Record<string, string> = {
      'content-type': guessMimeType(absPath),
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; sandbox",
    }
    if (ACTIVE_RAW_EXTS.has(ext)) {
      headers['content-disposition'] = `attachment; filename="${fileName.replace(/"/g, '')}"`
    }
    return new Response(bytes, { headers })
  }
  if (pathname === '/api/files/upload' && method === 'POST') {
    const form = await request.formData()
    const file = form.get('file')
    const project = String(form.get('project') ?? '').trim()
    const folder = String(form.get('folder') ?? '').trim()
    if (!project || !(file instanceof File)) return json({ error: 'Missing project or file' }, 400)
    if (file.size > MAX_UPLOAD_BYTES) return json({ error: 'File exceeds 50 MB limit' }, 413)
    const bytes = new Uint8Array(await file.arrayBuffer())
    const relPath = await projects.saveBinary(project, folder, file.name, bytes)
    return json({ ok: true, path: relPath }, 201)
  }
  if (pathname === '/api/files/mkdir' && method === 'POST') {
    const body = (await request.json()) as { project?: string; path?: string }
    if (!body.project || !body.path) return json({ error: 'Missing project or path' }, 400)
    await projects.makeFolder(body.project, body.path)
    return json({ ok: true }, 201)
  }
  if (pathname === '/api/files/move' && method === 'POST') {
    const body = (await request.json()) as { project?: string; fromPath?: string; toFolder?: string; newName?: string }
    if (!body.project || !body.fromPath) return json({ error: 'Missing project or fromPath' }, 400)
    const nextPath = await moveProjectPath(projects.projectsDir, body.project, body.fromPath, body.toFolder, body.newName)
    return json({ ok: true, path: nextPath })
  }
  if (pathname === '/api/files/copy' && method === 'POST') {
    const body = (await request.json()) as { project?: string; fromPath?: string; toFolder?: string }
    if (!body.project || !body.fromPath) return json({ error: 'Missing project or fromPath' }, 400)
    const nextPath = await copyProjectPath(projects.projectsDir, body.project, body.fromPath, body.toFolder)
    return json({ ok: true, path: nextPath }, 201)
  }
  if (pathname === '/api/files' && method === 'DELETE') {
    const body = (await request.json()) as { scope?: string; project?: string; path?: string }
    if (!body.path) return json({ error: 'Missing path' }, 400)
    await projects.removePath(parseScope(body.scope), body.path, body.project)
    return json({ ok: true })
  }
  if (pathname === '/api/files/send-telegram' && method === 'POST') {
    if (!deps.telegramApi || !deps.config.chatId) {
      return json({ error: 'Telegram bot is not attached in standalone mode' }, 503)
    }
    const body = (await request.json()) as { scope?: string; project?: string; path?: string; caption?: string; asDocument?: boolean }
    if (!body.path) return json({ error: 'Missing path' }, 400)
    const absPath = await projects.resolveScopedFile(parseScope(body.scope), body.path, body.project)
    const bytes = new Uint8Array(await readFile(absPath))
    const fileName = basename(absPath)
    const mime = guessMimeType(absPath)
    const ext = fileName.slice(fileName.lastIndexOf('.')).toLowerCase()
    const upload = { fieldName: IMAGE_EXTS.has(ext) && !body.asDocument ? 'photo' : 'document', fileName, mimeType: mime, data: bytes }
    if (IMAGE_EXTS.has(ext) && !body.asDocument) {
      await deps.telegramApi.sendPhoto({ chat_id: deps.config.chatId, photo: upload, caption: body.caption ?? fileName })
    } else {
      await deps.telegramApi.sendDocument({ chat_id: deps.config.chatId, document: upload, caption: body.caption ?? fileName })
    }
    return json({ ok: true })
  }

  return null
}
