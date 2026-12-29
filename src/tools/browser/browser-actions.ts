import { copyFile, mkdir, readdir, rename, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { ICdpClient } from '@/tools/capture/cdp-client'
import { assertSafeBrowseUrl, type IBrowserButton, type IBrowserLink, type IBrowserStep } from '@/tools/browser/browser-types'

export const MAX_DOWNLOAD_BYTES = 50 * 1024 * 1024
const MAX_REDIRECTS = 5
const CHALLENGE_RE = /(just a moment|attention required|cf-challenge|__cf_chl_|challenges\.cloudflare\.com|recaptcha|hcaptcha|turnstile|verify you are human)/i
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export async function waitForPageReady(cdp: ICdpClient, waitMs = 800): Promise<void> {
  const deadline = Date.now() + 12_000
  while (Date.now() < deadline) {
    try {
      const state = await cdp.evalJson<string>('document.readyState', 4_000)
      if (state === 'complete') break
    } catch { /* navigating */ }
    await sleep(150)
  }
  await sleep(Math.max(0, Math.min(10_000, waitMs)))
}

export async function runBrowserSteps(cdp: ICdpClient, steps: IBrowserStep[]): Promise<void> {
  for (const step of steps) {
    if (step.kind === 'wait') { await sleep(Math.min(10_000, Math.max(50, step.ms))); continue }
    if (step.kind === 'scroll') { await cdp.evalJson(`window.scrollBy(0, ${Math.round(step.y)})`); await sleep(250); continue }
    if (step.kind === 'fill') {
      const ok = await cdp.evalJson<boolean>(`(() => {
        const el = document.querySelector(${JSON.stringify(step.selector)});
        if (!el) return false;
        el.focus?.();
        el.value = ${JSON.stringify(step.value)};
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      })()`)
      if (!ok) throw new Error(`Element not found for fill: ${step.selector}`)
      continue
    }
    const clicked = await cdp.evalJson<boolean>(`(() => {
      const target = ${JSON.stringify(step.target)};
      let el = null;
      try { el = document.querySelector(target); } catch { el = null; }
      if (!el) {
        const q = target.trim().toLowerCase();
        const nodes = [...document.querySelectorAll('a, button, [role="button"], input[type="submit"], input[type="button"]')];
        el = nodes.find((n) => {
          const rect = n.getBoundingClientRect();
          if (rect.width === 0 && rect.height === 0) return false;
          const label = (n.innerText || n.textContent || n.getAttribute('value') || n.getAttribute('aria-label') || '').trim().toLowerCase();
          return label.includes(q);
        }) || null;
      }
      if (!el) return false;
      el.scrollIntoView?.({ block: 'center' });
      el.click();
      return true;
    })()`)
    if (!clicked) throw new Error(`Element not found for click: ${step.target}`)
    await sleep(600)
  }
}

export interface IPageInspection { url: string; title: string; blocked: boolean; text: string; links: IBrowserLink[]; buttons: IBrowserButton[] }

export async function inspectPage(cdp: ICdpClient, maxChars = 12_000): Promise<IPageInspection> {
  const raw = await cdp.evalJson<{ url: string; title: string; htmlHead: string; text: string; links: IBrowserLink[]; buttons: IBrowserButton[] }>(`(() => {
    const main = document.querySelector('article, main, [role="main"]') || document.body;
    const text = (main?.innerText || '').replace(/\\n{3,}/g, '\\n\\n').trim().slice(0, ${Math.max(500, Math.min(50_000, maxChars))});
    const seen = new Set();
    const links = [];
    for (const a of document.querySelectorAll('a[href]')) {
      const href = a.href; if (!href || !/^https?:/i.test(href) || seen.has(href)) continue;
      seen.add(href);
      links.push({ text: (a.innerText || a.textContent || '').trim().slice(0, 80), href });
      if (links.length >= 40) break;
    }
    const buttons = [];
    for (const b of document.querySelectorAll('button, [role="button"], input[type="submit"], a[download]')) {
      const t = (b.innerText || b.textContent || b.getAttribute('value') || b.getAttribute('aria-label') || '').trim().slice(0, 60);
      if (!t) continue;
      const sel = b.id ? '#' + CSS.escape(b.id) : (b.tagName.toLowerCase() + (b.getAttribute('name') ? '[name="' + b.getAttribute('name') + '"]' : ''));
      buttons.push({ text: t, selector: sel });
      if (buttons.length >= 25) break;
    }
    return { url: location.href, title: document.title || '', htmlHead: (document.documentElement?.outerHTML || '').slice(0, 8000), text, links, buttons };
  })()`)
  const blocked = CHALLENGE_RE.test(raw.title) || CHALLENGE_RE.test(raw.htmlHead)
  return { url: raw.url, title: raw.title, blocked, text: raw.text, links: raw.links, buttons: raw.buttons }
}

export async function downloadDirectFile(url: string, outPath: string, allowLocal = false): Promise<{ finalUrl: string; path: string; sizeBytes: number; contentType: string; isHtml: boolean }> {
  let current = assertSafeBrowseUrl(url, allowLocal).toString()
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await fetch(current, { redirect: 'manual' })
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location')
      if (!loc) throw new Error(`Redirect (${res.status}) missing Location header`)
      current = assertSafeBrowseUrl(new URL(loc, current).toString(), allowLocal).toString()
      continue
    }
    if (!res.ok) throw new Error(`Download HTTP ${res.status}`)
    const contentType = res.headers.get('content-type') ?? 'application/octet-stream'
    if (contentType.toLowerCase().includes('text/html')) return { finalUrl: current, path: outPath, sizeBytes: 0, contentType, isHtml: true }
    const reader = res.body?.getReader()
    const chunks: Uint8Array[] = []; let total = 0
    if (reader) {
      while (true) {
        const { done, value } = await reader.read()
        if (done || !value) break
        total += value.byteLength
        if (total > MAX_DOWNLOAD_BYTES) { void reader.cancel().catch(() => {}); throw new Error('File exceeds 50 MB Telegram limit') }
        chunks.push(value)
      }
    }
    const merged = new Uint8Array(total); let offset = 0
    for (const chunk of chunks) { merged.set(chunk, offset); offset += chunk.byteLength }
    await mkdir(dirname(outPath), { recursive: true, mode: 0o700 })
    await writeFile(outPath, merged)
    return { finalUrl: current, path: outPath, sizeBytes: total, contentType, isHtml: false }
  }
  throw new Error('Too many redirects')
}

export async function waitForBrowserDownload(dir: string, beforeNames: Set<string>, outPath: string, timeoutMs = 15_000): Promise<{ path: string; sizeBytes: number; fileName: string }> {
  const deadline = Date.now() + timeoutMs
  let lastName = ''; let lastSize = -1; let stableCount = 0
  while (Date.now() < deadline) {
    const names = await readdir(dir).catch(() => [] as string[])
    const candidate = names.find((name) => !beforeNames.has(name) && !name.endsWith('.crdownload') && !name.endsWith('.tmp') && !name.startsWith('.'))
    if (candidate) {
      const full = join(dir, candidate)
      const info = await stat(full).catch(() => null)
      if (info && info.isFile() && info.size > 0) {
        if (info.size > MAX_DOWNLOAD_BYTES) throw new Error('Downloaded file exceeds 50 MB Telegram limit')
        if (candidate === lastName && info.size === lastSize) stableCount += 1
        else { lastName = candidate; lastSize = info.size; stableCount = 0 }
        if (stableCount >= 1) {
          await mkdir(dirname(outPath), { recursive: true, mode: 0o700 })
          try { await rename(full, outPath) } catch { await copyFile(full, outPath) }
          return { path: outPath, sizeBytes: info.size, fileName: candidate }
        }
      }
    }
    await sleep(200)
  }
  throw new Error('Browser download timed out — no completed file appeared')
}
