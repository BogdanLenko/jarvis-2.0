import type { IHubDeepLinkTarget, THubTargetKind } from '@/hub/sync/hub-event-bus'
import type { ITelegramInlineKeyboardMarkup } from '@/telegram/api/types'

const HUB_LINK_RE = /\[([^\]\n]*)\]\(tg-hub:([^)\n]+?)\)/gi
const MAX_HUB_BUTTONS = 3

function inferKind(relPath: string): THubTargetKind {
  if (relPath.endsWith('.scene')) return 'scene'
  if (relPath.endsWith('.plot')) return 'plot'
  if (relPath.endsWith('.circuit')) return 'circuit'
  return 'file'
}

function isSafeSegment(value: string): boolean {
  return Boolean(value) && !value.includes('..') && !value.includes('\\') && !value.startsWith('/')
}

function targetKey(target: IHubDeepLinkTarget): string {
  return `${target.kind}:${target.project ?? ''}:${target.path ?? ''}:${target.boardId ?? ''}:${target.deck ?? ''}`
}

function parseHubSpec(rawSpec: string, label?: string): IHubDeepLinkTarget | null {
  const spec = rawSpec.trim()
  if (!spec) return null
  if (spec === 'board') return { kind: 'board', ...(label ? { label } : {}) }
  if (spec.startsWith('board:')) {
    const boardId = spec.slice('board:'.length).trim()
    return boardId ? { kind: 'board', boardId, ...(label ? { label } : {}) } : { kind: 'board', ...(label ? { label } : {}) }
  }
  if (spec.startsWith('deck:')) {
    const deck = spec.slice('deck:'.length).trim()
    return deck ? { kind: 'deck', deck, ...(label ? { label } : {}) } : null
  }
  const slashIdx = spec.indexOf('/')
  if (slashIdx <= 0) return null
  const project = spec.slice(0, slashIdx).trim()
  const path = spec.slice(slashIdx + 1).trim().replace(/^\/+/, '')
  if (!isSafeSegment(project) || !isSafeSegment(path)) return null
  return { kind: inferKind(path), project, path, ...(label ? { label } : {}) }
}

export function extractHubLinkTags(text: string): { cleanedText: string; targets: IHubDeepLinkTarget[] } {
  if (!text.includes('tg-hub:')) return { cleanedText: text, targets: [] }
  const targets: IHubDeepLinkTarget[] = []
  const cleaned = text.replace(HUB_LINK_RE, (_full, rawLabel: string, rawSpec: string) => {
    const label = rawLabel.trim() || undefined
    const parsed = parseHubSpec(rawSpec, label)
    if (parsed) targets.push(parsed)
    return ''
  })
  return { cleanedText: cleaned.replace(/\n{3,}/g, '\n\n').trim(), targets }
}

export function buildHubDeepLinkUrl(publicUrl: string, target: IHubDeepLinkTarget): string | null {
  let url: URL
  try {
    url = new URL(publicUrl.trim())
  } catch {
    return null
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
  url.search = ''
  if (target.kind === 'board') {
    url.searchParams.set('tab', 'board')
    if (target.boardId) url.searchParams.set('board', target.boardId)
    return url.toString()
  }
  if (target.kind === 'deck') {
    if (!target.deck) return null
    url.searchParams.set('tab', 'study')
    url.searchParams.set('deck', target.deck)
    return url.toString()
  }
  if (!target.project || !target.path || !isSafeSegment(target.project) || !isSafeSegment(target.path)) return null
  url.searchParams.set('project', target.project)
  url.searchParams.set('file', target.path)
  return url.toString()
}

function formatButtonText(target: IHubDeepLinkTarget): string {
  if (target.label) return target.label.slice(0, 48)
  const baseName = target.path ? (target.path.split('/').pop() ?? target.path) : ''
  if (target.kind === 'scene') return `🔬 Открыть сцену: ${baseName}`.slice(0, 48)
  if (target.kind === 'plot') return `📊 Открыть график: ${baseName}`.slice(0, 48)
  if (target.kind === 'circuit') return `⚡ Открыть схему: ${baseName}`.slice(0, 48)
  if (target.kind === 'board') return '🗂 Открыть доску'
  if (target.kind === 'deck') return `🎓 Открыть колоду: ${target.deck ?? ''}`.slice(0, 48)
  return `📄 Открыть в Studio: ${baseName}`.slice(0, 48)
}

export interface IHubReplyEnhancement {
  replyMarkup?: ITelegramInlineKeyboardMarkup
  footerMarkdown?: string
}

export function buildHubReplyEnhancement(
  publicUrl: string | undefined,
  targets: IHubDeepLinkTarget[],
): IHubReplyEnhancement {
  if (!publicUrl?.trim() || targets.length === 0) return {}
  const seen = new Set<string>()
  const resolved: Array<{ text: string; url: string }> = []
  for (const target of targets) {
    const key = targetKey(target)
    if (seen.has(key)) continue
    seen.add(key)
    const url = buildHubDeepLinkUrl(publicUrl, target)
    if (!url) continue
    resolved.push({ text: formatButtonText(target), url })
    if (resolved.length >= MAX_HUB_BUTTONS) break
  }
  if (resolved.length === 0) return {}
  if (publicUrl.trim().toLowerCase().startsWith('https://')) {
    return {
      replyMarkup: {
        inline_keyboard: resolved.map((item) => [{ text: item.text, web_app: { url: item.url } }]),
      },
    }
  }
  return {
    footerMarkdown: resolved.map((item) => `🔗 [${item.text}](${item.url})`).join('\n'),
  }
}
