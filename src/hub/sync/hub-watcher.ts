import { mkdirSync, watch, type FSWatcher } from 'node:fs'
import { readFile, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import {
  HubEventBus,
  UI_COMMAND_FILE,
  UI_CONTEXT_FILE,
  type IHubUiCommand,
  type THubSyncTopic,
  type THubUiCommandAction,
} from '@/hub/sync/hub-event-bus'

const TOPIC_DEBOUNCE_MS = 160
const COMMAND_DEBOUNCE_MS = 80
const VALID_ACTIONS = new Set<THubUiCommandAction>(['open-file', 'open-board', 'open-deck', 'switch-tab', 'toast'])

function normalizeRel(raw: string): string {
  return raw.replace(/\\/g, '/').replace(/^\/+/, '')
}

function parseUiCommand(raw: string): IHubUiCommand | null {
  const parsed = JSON.parse(raw) as Partial<IHubUiCommand> | null
  if (!parsed || typeof parsed !== 'object' || !parsed.action || !VALID_ACTIONS.has(parsed.action)) return null
  return {
    action: parsed.action,
    ...(parsed.tab ? { tab: parsed.tab } : {}),
    ...(typeof parsed.project === 'string' ? { project: parsed.project } : {}),
    ...(typeof parsed.path === 'string' ? { path: parsed.path } : {}),
    ...(typeof parsed.boardId === 'string' ? { boardId: parsed.boardId } : {}),
    ...(typeof parsed.deck === 'string' ? { deck: parsed.deck } : {}),
    ...(typeof parsed.message === 'string' ? { message: parsed.message } : {}),
    ...(parsed.tone === 'info' || parsed.tone === 'success' || parsed.tone === 'error' ? { tone: parsed.tone } : {}),
  }
}

function mapPathToEvent(rel: string): { topic: THubSyncTopic; project?: string; path?: string } | null {
  if (!rel || rel === UI_CONTEXT_FILE || rel.endsWith('.tmp') || rel.endsWith('~')) return null
  if (rel === 'boards.json' || rel === 'board.json') return { topic: 'board' }
  if (rel === 'study.json') return { topic: 'study' }
  if (rel === 'tasks.json') return { topic: 'tasks' }
  if (rel === 'prefs.json') return { topic: 'prefs' }
  if (rel.startsWith('projects/')) {
    const rest = rel.slice('projects/'.length)
    const parts = rest.split('/').filter(Boolean)
    const slug = parts[0]
    if (!slug || slug.startsWith('.')) return null
    if (parts.length === 1 || parts[1] === 'project.json') return { topic: 'projects', project: slug }
    if (parts.some((seg, idx) => idx > 0 && seg.startsWith('.') && seg !== '.reviews')) return null
    return { topic: 'files', project: slug, path: parts.slice(1).join('/') }
  }
  if (rel.startsWith('uploads/') || rel.startsWith('exports/')) return { topic: 'files', path: rel }
  return null
}

export function startHubWatcher(
  hubDir: string,
  bus: HubEventBus,
  onError?: (message: string) => void,
): () => void {
  mkdirSync(hubDir, { recursive: true, mode: 0o700 })
  const timers = new Map<string, ReturnType<typeof setTimeout>>()
  let commandTimer: ReturnType<typeof setTimeout> | null = null
  let disposed = false

  const consumeCommandFile = async (): Promise<void> => {
    const cmdPath = join(hubDir, UI_COMMAND_FILE)
    let raw = ''
    try { raw = await readFile(cmdPath, 'utf8') } catch { return }
    try { await unlink(cmdPath) } catch { /* ignore already removed */ }
    try {
      const command = parseUiCommand(raw)
      if (command && !disposed) bus.emit({ topic: 'ui-command', command })
    } catch (error) {
      onError?.(`Invalid .ui-command.json: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  let watcher: FSWatcher | null = null
  try {
    watcher = watch(hubDir, { recursive: true }, (_eventType, fileName) => {
      if (disposed || !fileName) return
      const rel = normalizeRel(String(fileName))
      if (rel === UI_COMMAND_FILE) {
        if (commandTimer) clearTimeout(commandTimer)
        commandTimer = setTimeout(() => { void consumeCommandFile() }, COMMAND_DEBOUNCE_MS)
        return
      }
      const mapped = mapPathToEvent(rel)
      if (!mapped) return
      if (mapped.topic === 'files' && mapped.project && mapped.path) {
        bus.recordFileChange(mapped.project, mapped.path)
      }
      const key = `${mapped.topic}:${mapped.project ?? ''}`
      const existing = timers.get(key)
      if (existing) clearTimeout(existing)
      timers.set(key, setTimeout(() => {
        timers.delete(key)
        if (!disposed) bus.emit(mapped)
      }, TOPIC_DEBOUNCE_MS))
    })
    watcher.on('error', (error) => {
      onError?.(`Hub watcher error: ${error.message}`)
    })
  } catch (error) {
    onError?.(`Hub watcher failed to start: ${error instanceof Error ? error.message : String(error)}`)
  }

  return () => {
    disposed = true
    if (commandTimer) clearTimeout(commandTimer)
    for (const timer of timers.values()) clearTimeout(timer)
    timers.clear()
    watcher?.close()
  }
}
