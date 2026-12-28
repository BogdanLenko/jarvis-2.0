import { readFile } from 'node:fs/promises'

export interface IUrlCheckResult {
  url: string; finalUrl: string; ok: boolean; status: number
  title?: string; verifiedDate: string; citation: string; reason?: string
}

const DEFAULT_TIMEOUT_MS = 10_000
const MAX_BODY_BYTES = 64 * 1024
const CONCURRENCY = 4
const BLOCKED_HOST_SUFFIXES = ['.local', '.internal', '.localhost']
const SOFT_FAIL_TITLE_RE = /\b(404|not found|page not found|just a moment|attention required|access denied|robot check|captcha)\b/i
const CHALLENGE_BODY_RE = /(cf-challenge|__cf_chl_|challenges\.cloudflare\.com|recaptcha|hcaptcha)/i

export function formatDateDdMmYyyy(date = new Date()): string {
  const day = String(date.getDate()).padStart(2, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  return `${day}.${month}.${date.getFullYear()}`
}

function isPrivateIpv4(host: string): boolean {
  const parts = host.split('.')
  if (parts.length !== 4 || !parts.every((p) => /^\d+$/.test(p))) return false
  const a = Number(parts[0]); const b = Number(parts[1])
  if (a === 0 || a === 10 || a === 127) return true
  if (a === 169 && b === 254) return true
  if (a === 172 && b >= 16 && b <= 31) return true
  if (a === 192 && b === 168) return true
  return a >= 224
}

export function isSafePublicUrl(rawUrl: string): { ok: true; parsed: URL } | { ok: false; reason: string } {
  let parsed: URL
  try { parsed = new URL(rawUrl.trim()) } catch { return { ok: false, reason: 'Invalid URL syntax' } }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return { ok: false, reason: 'Only http/https allowed' }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (!host || host === 'localhost' || host === '::1' || BLOCKED_HOST_SUFFIXES.some((s) => host.endsWith(s))) {
    return { ok: false, reason: 'Blocked local/internal host' }
  }
  if (isPrivateIpv4(host) || host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80:')) {
    return { ok: false, reason: 'Blocked private IP range' }
  }
  return { ok: true, parsed }
}

async function readPrefixUtf8(response: Response, limitBytes: number): Promise<string> {
  if (!response.body) return ''
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    while (total < limitBytes) {
      const { done, value } = await reader.read()
      if (done || !value) break
      const slice = total + value.byteLength > limitBytes ? value.subarray(0, limitBytes - total) : value
      chunks.push(slice)
      total += slice.byteLength
    }
  } finally {
    void reader.cancel().catch(() => {})
  }
  const merged = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) { merged.set(chunk, offset); offset += chunk.byteLength }
  return new TextDecoder('utf-8', { fatal: false }).decode(merged)
}

function extractTitle(html: string): string | undefined {
  const match = html.match(/<title[^>]*>([\s\S]{1,240}?)<\/title>/i)
  const cleaned = match?.[1]?.replace(/\s+/g, ' ').trim()
  return cleaned || undefined
}

export async function verifyUrl(
  rawUrl: string,
  options: { timeoutMs?: number; allowPrivate?: boolean; now?: Date } = {},
): Promise<IUrlCheckResult> {
  const verifiedDate = formatDateDdMmYyyy(options.now)
  const safe = options.allowPrivate ? (() => {
    try { const parsed = new URL(rawUrl.trim()); return (parsed.protocol === 'http:' || parsed.protocol === 'https:') ? { ok: true as const, parsed } : { ok: false as const, reason: 'Only http/https allowed' } }
    catch { return { ok: false as const, reason: 'Invalid URL syntax' } }
  })() : isSafePublicUrl(rawUrl)

  if (!safe.ok) {
    return { url: rawUrl, finalUrl: rawUrl, ok: false, status: 0, verifiedDate, citation: `${rawUrl} (${verifiedDate})`, reason: safe.reason }
  }

  try {
    const response = await fetch(safe.parsed.toString(), {
      method: 'GET',
      redirect: 'follow',
      signal: AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS),
      headers: {
        'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
        accept: 'text/html,application/xhtml+xml,application/pdf,*/*;q=0.8',
      },
    })
    const finalUrl = response.url || safe.parsed.toString()
    const status = response.status
    const contentType = response.headers.get('content-type') ?? ''
    if (status < 200 || status >= 300) {
      return { url: rawUrl, finalUrl, ok: false, status, verifiedDate, citation: `${finalUrl} (${verifiedDate})`, reason: `HTTP ${status}` }
    }
    let title: string | undefined
    if (contentType.includes('text/html') || contentType.includes('xhtml')) {
      const body = await readPrefixUtf8(response, MAX_BODY_BYTES)
      title = extractTitle(body)
      if ((title && SOFT_FAIL_TITLE_RE.test(title)) || CHALLENGE_BODY_RE.test(body)) {
        return { url: rawUrl, finalUrl, ok: false, status, ...(title ? { title } : {}), verifiedDate, citation: `${finalUrl} (${verifiedDate})`, reason: 'Soft-404 or anti-bot challenge page' }
      }
    } else {
      void response.body?.cancel().catch(() => {})
    }
    return { url: rawUrl, finalUrl, ok: true, status, ...(title ? { title } : {}), verifiedDate, citation: `${finalUrl} (${verifiedDate})` }
  } catch (error: unknown) {
    const reason = error instanceof Error ? error.message : 'Network error'
    return { url: rawUrl, finalUrl: rawUrl, ok: false, status: 0, verifiedDate, citation: `${rawUrl} (${verifiedDate})`, reason }
  }
}

export async function verifyUrls(urls: string[], options: { timeoutMs?: number; allowPrivate?: boolean; now?: Date } = {}): Promise<IUrlCheckResult[]> {
  const unique = Array.from(new Set(urls.map((u) => u.trim()).filter(Boolean)))
  const results: IUrlCheckResult[] = []
  for (let i = 0; i < unique.length; i += CONCURRENCY) {
    const batch = unique.slice(i, i + CONCURRENCY)
    results.push(...await Promise.all(batch.map((url) => verifyUrl(url, options))))
  }
  return results
}

function extractUrlsFromText(text: string): string[] {
  return (text.match(/https?:\/\/[^\s)>"'\]]+/gi) ?? []).map((u) => u.replace(/[.,;]+$/, ''))
}

if (import.meta.main) {
  const args = process.argv.slice(2)
  const fileIdx = args.indexOf('--file')
  let targets: string[] = args.filter((a) => /^https?:\/\//i.test(a))
  if (fileIdx >= 0 && args[fileIdx + 1]) {
    const text = await readFile(args[fileIdx + 1]!, 'utf8')
    targets = [...targets, ...extractUrlsFromText(text)]
  }
  const results = await verifyUrls(targets)
  const okCount = results.filter((r) => r.ok).length
  console.log(JSON.stringify({ total: results.length, ok: okCount, failed: results.length - okCount, results }, null, 2))
  if (results.length === 0 || okCount !== results.length) process.exitCode = 1
}
