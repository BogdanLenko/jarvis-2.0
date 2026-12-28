import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export type THubSyncTopic = 'projects' | 'files' | 'board' | 'study' | 'tasks' | 'prefs' | 'ui-command'
export type THubUiCommandAction = 'open-file' | 'open-board' | 'open-deck' | 'switch-tab' | 'toast'
export type THubTargetKind = 'scene' | 'plot' | 'circuit' | 'board' | 'deck' | 'file'

export interface IHubDeepLinkTarget {
  kind: THubTargetKind; project?: string; path?: string; boardId?: string; deck?: string; label?: string; ts?: number
}

export interface IHubUiCommand {
  action: THubUiCommandAction
  tab?: 'lab' | 'board' | 'study' | 'dashboard'
  project?: string; path?: string; boardId?: string; deck?: string
  message?: string; tone?: 'info' | 'success' | 'error'
}

export interface IHubSyncEvent {
  topic: THubSyncTopic; project?: string; path?: string; command?: IHubUiCommand; ts: number
}

export interface IHubUiContext {
  activeTab: string; activeProject: string | null; activeFilePath: string | null
  activeFileKind: string | null; activeBoardId: string | null; activeStudyDeck: string | null
  runtimeError?: string | null; updatedAt: string
}

type TEventListener = (event: IHubSyncEvent) => void

export const UI_CONTEXT_FILE = '.ui-context.json'
export const UI_COMMAND_FILE = '.ui-command.json'
const HEARTBEAT_MS = 15_000
const MAX_RECENT_TARGETS = 32

function inferTargetKind(relPath: string): THubTargetKind {
  if (relPath.endsWith('.scene')) return 'scene'
  if (relPath.endsWith('.plot')) return 'plot'
  if (relPath.endsWith('.circuit')) return 'circuit'
  return 'file'
}

export function normalizeHubFileTarget(project: string, rawPath: string): IHubDeepLinkTarget | null {
  const clean = rawPath.replace(/\\/g, '/').replace(/^\/+/, '')
  if (!project || !clean || clean.includes('..')) return null
  const sceneIdx = clean.indexOf('.scene/')
  if (sceneIdx >= 0) return { kind: 'scene', project, path: clean.slice(0, sceneIdx + '.scene'.length) }
  const kind = inferTargetKind(clean)
  return kind === 'file' ? null : { kind, project, path: clean }
}
const targetKey = (t: IHubDeepLinkTarget): string => `${t.kind}:${t.project ?? ''}:${t.path ?? ''}:${t.boardId ?? ''}:${t.deck ?? ''}`

export class HubEventBus {
  private readonly listeners = new Set<TEventListener>()
  private readonly recentTargets: Array<IHubDeepLinkTarget & { ts: number }> = []
  private uiContext: IHubUiContext | null = null

  constructor(private readonly hubDir: string) {}

  subscribe(listener: TEventListener): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  recordTarget(target: IHubDeepLinkTarget): void {
    const key = targetKey(target)
    const idx = this.recentTargets.findIndex((item) => targetKey(item) === key)
    if (idx >= 0) this.recentTargets.splice(idx, 1)
    this.recentTargets.push({ ...target, ts: target.ts ?? Date.now() })
    if (this.recentTargets.length > MAX_RECENT_TARGETS) this.recentTargets.splice(0, this.recentTargets.length - MAX_RECENT_TARGETS)
  }

  recordFileChange(project: string, rawPath: string): void {
    const target = normalizeHubFileTarget(project, rawPath)
    if (target) this.recordTarget(target)
  }

  getRecentTargets(sinceTs: number): IHubDeepLinkTarget[] {
    return this.recentTargets.filter((item) => item.ts >= sinceTs).map((item) => ({ ...item }))
  }

  emit(event: Omit<IHubSyncEvent, 'ts'>): void {
    const payload: IHubSyncEvent = { ...event, ts: Date.now() }
    if (event.topic === 'ui-command' && event.command) {
      const cmd = event.command
      if (cmd.action === 'open-file' && cmd.project && cmd.path) this.recordTarget({ kind: inferTargetKind(cmd.path), project: cmd.project, path: cmd.path })
      else if (cmd.action === 'open-board') this.recordTarget({ kind: 'board', ...(cmd.boardId ? { boardId: cmd.boardId } : {}) })
      else if (cmd.action === 'open-deck' && cmd.deck) this.recordTarget({ kind: 'deck', deck: cmd.deck })
    } else if (event.topic === 'files' && event.project && event.path) {
      this.recordFileChange(event.project, event.path)
    }
    for (const listener of this.listeners) {
      try { listener(payload) } catch { /* ignore disconnected listener */ }
    }
  }

  getUiContext(): IHubUiContext | null {
    return this.uiContext
  }

  async setUiContext(next: Omit<IHubUiContext, 'updatedAt'>): Promise<IHubUiContext> {
    const record: IHubUiContext = { ...next, updatedAt: new Date().toISOString() }
    this.uiContext = record
    await mkdir(this.hubDir, { recursive: true, mode: 0o700 })
    await writeFile(join(this.hubDir, UI_CONTEXT_FILE), JSON.stringify(record, null, 2), 'utf8')
    return record
  }

  createSseResponse(signal: AbortSignal): Response {
    const encoder = new TextEncoder()
    let cleanup: (() => void) | undefined

    const stream = new ReadableStream<Uint8Array>({
      start: (controller) => {
        const sendRaw = (chunk: string): void => {
          try { controller.enqueue(encoder.encode(chunk)) } catch { cleanup?.() }
        }
        const unsubscribe = this.subscribe((event) => {
          sendRaw(`event: hub\ndata: ${JSON.stringify(event)}\n\n`)
        })
        const heartbeat = setInterval(() => {
          sendRaw(': ping\n\n')
        }, HEARTBEAT_MS)
        let closed = false
        cleanup = () => {
          if (closed) return
          closed = true
          clearInterval(heartbeat)
          unsubscribe()
          try { controller.close() } catch { /* already closed */ }
        }
        signal.addEventListener('abort', cleanup, { once: true })
        sendRaw('event: ready\ndata: {"ok":true}\n\n')
      },
      cancel: () => { cleanup?.() },
    })

    return new Response(stream, {
      status: 200,
      headers: {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache, no-transform',
        connection: 'keep-alive',
        'x-accel-buffering': 'no',
      },
    })
  }
}
