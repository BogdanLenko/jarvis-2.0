import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, posix } from 'node:path'
import type { IHubDependencies } from '@/hub/hub-types'
import { ProjectsService, sanitizeFileName } from '@/hub/workspace'
import { buildAgentReviewPrompt, parseLabReviewInput, resolveReviewRelPath } from '@/hub/workspace/ops'
import { verifySceneBundle } from '@/hub/workspace/verify'

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8' } })
}

interface IMp4Options { resolution?: 'source' | '720p' | '1080p'; fps?: number }

const SCALE_FILTERS = { '720p': 'scale=-2:720', '1080p': 'scale=-2:1080', source: 'scale=trunc(iw/2)*2:trunc(ih/2)*2' } as const

async function transcodeToMp4(inputBytes: Uint8Array, inputExt: string, outputPath: string, options: IMp4Options = {}): Promise<void> {
  const workDir = await mkdtemp(join(tmpdir(), 'hub-mp4-'))
  const inputPath = join(workDir, `source.${inputExt}`)
  const fpsArgs = options.fps && Number.isFinite(options.fps) && options.fps >= 15 && options.fps <= 60 ? ['-r', String(Math.round(options.fps))] : []
  try {
    await writeFile(inputPath, inputBytes)
    const proc = Bun.spawn([
      '/usr/bin/ffmpeg', '-y', '-i', inputPath, ...fpsArgs, '-vf', SCALE_FILTERS[options.resolution ?? 'source'],
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', outputPath,
    ], { stdout: 'ignore', stderr: 'pipe' })
    const exitCode = await proc.exited
    if (exitCode !== 0) throw new Error(`ffmpeg failed (${exitCode}): ${(await new Response(proc.stderr).text()).slice(-240)}`)
  } finally { await rm(workDir, { recursive: true, force: true }) }
}

export async function handleLabRoute(
  request: Request,
  url: URL,
  projects: ProjectsService,
  deps: IHubDependencies,
): Promise<Response | null> {
  const { pathname } = url
  const method = request.method

  if (pathname === '/api/lab/scene' && method === 'GET') {
    const project = url.searchParams.get('project')
    const relPath = url.searchParams.get('path')
    if (!project || !relPath) return json({ error: 'Missing project or path' }, 400)
    return json(await projects.readSceneBundle(project, relPath))
  }

  if (pathname === '/api/lab/scene/state' && method === 'PUT') {
    const body = (await request.json()) as { project?: string; path?: string; state?: Record<string, unknown> }
    if (!body.project || !body.path || !body.state) return json({ error: 'Missing project, path, or state' }, 400)
    await projects.writeText('project', posix.join(body.path, 'state.json'), JSON.stringify(body.state, null, 2), body.project)
    return json({ ok: true })
  }

  if (pathname === '/api/lab/verify' && method === 'POST') {
    const body = (await request.json().catch(() => null)) as { project?: string; path?: string } | null
    if (!body?.project || !body.path) return json({ error: 'Missing project or path' }, 400)
    return json({ verification: await verifySceneBundle(await projects.resolveScopedFile('project', body.path, body.project)) })
  }

  if (pathname === '/api/lab/review' && method === 'GET') {
    const project = url.searchParams.get('project')
    const relPath = url.searchParams.get('path')
    const kind = url.searchParams.get('kind') === 'plot' ? 'plot' : url.searchParams.get('kind') === 'scene' ? 'scene' : null
    if (!project || !relPath || !kind) return json({ error: 'Missing project, path, or kind' }, 400)
    const reviewRel = resolveReviewRelPath(relPath, kind)
    try { return json({ review: JSON.parse(await projects.readText('project', reviewRel, project)) }) }
    catch { return json({ review: null }) }
  }

  if (pathname === '/api/lab/review' && method === 'POST') {
    const record = parseLabReviewInput(await request.json().catch(() => null))
    if (!record) return json({ error: 'Invalid review payload or no comments' }, 400)
    const reviewRel = resolveReviewRelPath(record.path, record.targetKind)
    await projects.writeText('project', reviewRel, JSON.stringify(record, null, 2), record.project)
    const absTarget = await projects.resolveScopedFile('project', record.path, record.project)
    const absReview = await projects.resolveScopedFile('project', reviewRel, record.project)
    const dispatched = Boolean(deps.onRunAgent)
    if (deps.onRunAgent) {
      void deps.onRunAgent(buildAgentReviewPrompt(record, absTarget, absReview)).catch((err: unknown) => {
        deps.logger?.error(`Lab review dispatch failed: ${err instanceof Error ? err.message : String(err)}`)
      })
    }
    return json({ ok: true, saved: true, dispatched, reviewPath: reviewRel, review: record }, 201)
  }

  if (pathname === '/api/lab/export-png' && method === 'POST') {
    const body = (await request.json()) as { project?: string; fileName?: string; dataUrl?: string; sendToTelegram?: boolean }
    if (!body.project || !body.dataUrl?.startsWith('data:image/png;base64,')) {
      return json({ error: 'Invalid PNG payload' }, 400)
    }
    const rawBase64 = body.dataUrl.slice('data:image/png;base64,'.length)
    const bytes = new Uint8Array(Buffer.from(rawBase64, 'base64'))
    const fileName = sanitizeFileName(body.fileName?.endsWith('.png') ? body.fileName : `${body.fileName || 'scene-export'}.png`)
    const relPath = await projects.saveBinary(body.project, 'output', fileName, bytes)
    let sent = false
    if (body.sendToTelegram && deps.telegramApi && deps.config.chatId) {
      await deps.telegramApi.sendPhoto({
        chat_id: deps.config.chatId,
        photo: { fieldName: 'photo', fileName, mimeType: 'image/png', data: bytes },
        caption: fileName,
      })
      sent = true
    }
    return json({ ok: true, path: relPath, sent }, 201)
  }

  if (pathname === '/api/lab/export-mp4' && method === 'POST') {
    const form = await request.formData()
    const video = form.get('video')
    const project = String(form.get('project') ?? '').trim()
    const rawName = String(form.get('fileName') ?? 'simulation.mp4').trim()
    const shouldSend = String(form.get('sendToTelegram') ?? '') === 'true'
    if (!project || !(video instanceof File)) return json({ error: 'Missing project or video blob' }, 400)
    const baseName = rawName.toLowerCase().endsWith('.mp4') ? rawName : `${rawName}.mp4`
    const fileName = sanitizeFileName(baseName)
    const relPath = posix.join('output', fileName)
    const absOutput = await projects.resolveScopedFile('project', relPath, project)
    await projects.makeFolder(project, 'output')
    const inputBytes = new Uint8Array(await video.arrayBuffer())
    const lowerType = video.type.toLowerCase()
    const lowerName = video.name.toLowerCase()
    const inputExt = lowerType.includes('mp4') || lowerName.endsWith('.mp4') ? 'mp4' : lowerType.includes('matroska') || lowerName.endsWith('.mkv') ? 'mkv' : 'webm'
    const rawRes = String(form.get('resolution') ?? 'source')
    const resolution: IMp4Options['resolution'] = rawRes === '720p' || rawRes === '1080p' ? rawRes : 'source'
    const rawFps = Number(form.get('fps'))
    const fps = Number.isFinite(rawFps) && rawFps >= 15 && rawFps <= 60 ? rawFps : undefined
    await transcodeToMp4(inputBytes, inputExt, absOutput, { resolution, ...(fps ? { fps } : {}) })
    let sent = false
    if (shouldSend && deps.telegramApi && deps.config.chatId) {
      const mp4Bytes = new Uint8Array(await readFile(absOutput))
      await deps.telegramApi.sendDocument({
        chat_id: deps.config.chatId,
        document: { fieldName: 'document', fileName, mimeType: 'video/mp4', data: mp4Bytes },
        caption: fileName,
      })
      sent = true
    }
    return json({ ok: true, path: relPath, sent }, 201)
  }

  return null
}
