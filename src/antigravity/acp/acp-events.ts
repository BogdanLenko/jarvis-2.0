import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { IAcpPromptBlock, IAcpSessionUsage, IAcpTurnUsage } from '@/antigravity/acp/acp-types'
import type { IAntigravityConfig } from '@/config/config-types'
import type { IOpenCodeAttachment } from '@/opencode/client/opencode-types'

const EXT_MEDIA_MIME: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/x-m4a', '.flac': 'audio/flac', '.aac': 'audio/aac', '.pdf': 'application/pdf' }

export async function buildAcpPromptBlocks(text: string, files: IOpenCodeAttachment[], dynamicCtx?: string | null): Promise<IAcpPromptBlock[]> {
  const fileNotes: string[] = []; const mediaBlocks: IAcpPromptBlock[] = []
  for (const file of files) {
    if (file.uri.startsWith('data:')) {
      const idx = file.uri.indexOf(','); const meta = file.uri.slice(5, idx); const raw = file.uri.slice(idx + 1)
      const isB64 = meta.endsWith(';base64'); const mime = (isB64 ? meta.slice(0, -7) : meta.split(';')[0] ?? '').toLowerCase()
      if (mime.startsWith('image/') || mime.startsWith('audio/')) mediaBlocks.push({ type: mime.startsWith('image/') ? 'image' : 'audio', data: isB64 ? raw : Buffer.from(decodeURIComponent(raw)).toString('base64'), mimeType: mime })
      continue
    }
    const path = fileURLToPath(file.uri); const mime = EXT_MEDIA_MIME[extname(path).toLowerCase()] ?? ''
    fileNotes.push(`[Attachment: ${file.name ?? path} -> ${path}]`)
    if (mime.startsWith('image/') || mime.startsWith('audio/')) mediaBlocks.push({ type: mime.startsWith('image/') ? 'image' : 'audio', data: (await readFile(path)).toString('base64'), mimeType: mime })
  }
  const combinedText = [dynamicCtx, text, fileNotes.join('\n')].filter((part) => Boolean(part && part.trim())).join('\n\n')
  return [{ type: 'text', text: combinedText || text }, ...mediaBlocks]
}

const STRIPPED_ENV_KEYS = [
  'TELEGRAM_BOT_API_KEY', 'TEST_TELEGRAM_BOT_API_KEY', 'HUB_ADMIN_PASSWORD', 'HUB_SESSION_SECRET',
  'OPENROUTER_API_KEY', 'STT_API_KEY', 'OPENCODE_SERVER_PASSWORD', 'TEST_OPENCODE_SERVER_PASSWORD',
]

export function buildAcpChildEnv(): Record<string, string> {
  const env: Record<string, string> = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (typeof value === 'string' && !STRIPPED_ENV_KEYS.includes(key)) env[key] = value
  }
  return env
}

export function buildAcpSpawnArgs(config: IAntigravityConfig): string[] {
  const args = [config.binary, 'acp', '--stdio', '--disable-telemetry', '--dangerously-skip-permissions']
  if (config.sandbox) args.push('--sandbox')
  if (config.geminiDir) args.push('--gemini-dir', config.geminiDir)
  if (config.appDataDir) args.push('--app-data-dir', config.appDataDir)
  for (const dir of config.extraDirs) args.push('--add-dir', dir)
  return args
}

export function buildPermissionResponse(params: unknown): Record<string, unknown> {
  const options = (params as { options?: Array<{ optionId?: string; kind?: string }> } | undefined)?.options ?? []
  const allowed = options.find((opt) => typeof opt.kind === 'string' && opt.kind.startsWith('allow')) ?? options[0]
  return allowed?.optionId ? { outcome: { outcome: 'selected', optionId: allowed.optionId } } : { outcome: { outcome: 'cancelled' } }
}

export interface IAcpUpdateCallbacks {
  onThinking?: (status: string) => void
  onText?: (markdown: string) => void
  onUsage?: (usage: IAcpSessionUsage) => void
}

export function formatToolStatus(title: string, kind?: string): string {
  const probe = `${title} ${kind ?? ''}`.toLowerCase()
  if (probe.includes('run_command') || probe.includes('execute') || probe.includes('bash') || probe.includes('shell')) {
    return 'Запускаю команду...'
  }
  if (probe.includes('read_file') || probe.includes('read')) return 'Читаю файл...'
  if (probe.includes('edit_file') || probe.includes('write_file') || probe.includes('edit') || probe.includes('write')) {
    return 'Редактирую файл...'
  }
  if (probe.includes('search_web') || probe.includes('browse') || probe.includes('fetch')) {
    return 'Ищу в сети...'
  }
  if (probe.includes('grep') || probe.includes('find') || probe.includes('search')) {
    return 'Ищу по файлам...'
  }
  return 'Выполняю инструмент...'
}

function parseTurnUsage(raw: unknown): IAcpTurnUsage | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const record = raw as Record<string, unknown>
  const num = (key: string): number => (typeof record[key] === 'number' && Number.isFinite(record[key]) ? record[key] : 0)
  return {
    inputTokens: num('inputTokens'),
    outputTokens: num('outputTokens'),
    cachedReadTokens: num('cachedReadTokens'),
    cachedWriteTokens: num('cachedWriteTokens'),
    thoughtTokens: num('thoughtTokens'),
    totalTokens: num('totalTokens'),
  }
}

export function createAcpUpdateHandler(callbacks: IAcpUpdateCallbacks): {
  handle(update: Record<string, unknown>): void
  getText(): string
} {
  let accumulated = ''
  let lastStatus = ''

  const emitThinking = (status: string): void => {
    if (!callbacks.onThinking || status === lastStatus) return
    lastStatus = status
    callbacks.onThinking(status)
  }

  return {
    handle(update: Record<string, unknown>): void {
      const kind = typeof update.sessionUpdate === 'string' ? update.sessionUpdate : ''
      if (kind === 'agent_thought_chunk') {
        emitThinking('Думаю...')
        return
      }
      if (kind === 'agent_message_chunk') {
        const content = update.content as { type?: unknown; text?: unknown } | undefined
        if (content?.type === 'text' && typeof content.text === 'string' && content.text.length > 0) {
          accumulated += content.text
          callbacks.onText?.(accumulated)
        }
        return
      }
      if (kind === 'tool_call' || kind === 'tool_call_update') {
        const title = typeof update.title === 'string' ? update.title : ''
        const toolKind = typeof update.kind === 'string' ? update.kind : undefined
        emitThinking(formatToolStatus(title, toolKind))
        return
      }
      if (kind === 'usage_update' && callbacks.onUsage) {
        const used = typeof update.used === 'number' && Number.isFinite(update.used) ? update.used : 0
        const size = typeof update.size === 'number' && Number.isFinite(update.size) ? update.size : 0
        const meta = update._meta as { antigravity?: { turnUsage?: unknown } } | undefined
        const turnUsage = parseTurnUsage(meta?.antigravity?.turnUsage)
        callbacks.onUsage({ used, size, ...(turnUsage ? { turnUsage } : {}) })
      }
    },
    getText(): string {
      return accumulated
    },
  }
}
