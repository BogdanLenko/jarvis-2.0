import { isSafePublicUrl } from '@/tools/verify-urls'

export type TBrowserCommand = 'read' | 'screenshot' | 'pdf' | 'download'

export type IBrowserStep =
  | { kind: 'click'; target: string }
  | { kind: 'fill'; selector: string; value: string }
  | { kind: 'wait'; ms: number }
  | { kind: 'scroll'; y: number }

export interface IBrowserOptions {
  command: TBrowserCommand
  url: string
  outPath?: string
  steps?: IBrowserStep[]
  fullPage?: boolean
  viaBrowser?: boolean
  width?: number
  height?: number
  waitMs?: number
  maxChars?: number
  allowLocal?: boolean
}

export interface IBrowserLink { text: string; href: string }
export interface IBrowserButton { text: string; selector: string }

export interface IBrowserResult {
  ok: boolean
  command: TBrowserCommand
  url: string
  title?: string
  blocked?: boolean
  reason?: string
  text?: string
  links?: IBrowserLink[]
  buttons?: IBrowserButton[]
  path?: string
  sizeBytes?: number
  contentType?: string
  fileName?: string
}

export function assertSafeBrowseUrl(rawUrl: string, allowLocal = false): URL {
  if (allowLocal) {
    const parsed = new URL(rawUrl.trim())
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('Only http/https allowed')
    return parsed
  }
  const check = isSafePublicUrl(rawUrl)
  if (!check.ok) throw new Error(check.reason)
  const host = check.parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (!host.includes('.') && !host.includes(':')) throw new Error('Blocked internal single-label hostname')
  return check.parsed
}
