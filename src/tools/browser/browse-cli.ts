import { mkdtemp, mkdir, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { launchHeadlessChromium } from '@/tools/capture/cdp-client'
import { downloadDirectFile, inspectPage, runBrowserSteps, waitForBrowserDownload, waitForPageReady } from '@/tools/browser/browser-actions'
import { assertSafeBrowseUrl, type IBrowserOptions, type IBrowserResult, type IBrowserStep, type TBrowserCommand } from '@/tools/browser/browser-types'

function defaultOutPath(command: TBrowserCommand, parsedUrl: URL): string {
  const stem = (basename(parsedUrl.pathname) || parsedUrl.hostname).replace(/[^a-z0-9._-]+/gi, '-').slice(0, 48) || 'page'
  if (command === 'screenshot') return resolve('exports', `${stem}.png`)
  if (command === 'pdf') return resolve('exports', `${stem}.pdf`)
  return resolve('exports', stem.includes('.') ? stem : `${stem}.bin`)
}

export async function runBrowserCommand(options: IBrowserOptions): Promise<IBrowserResult> {
  const parsed = assertSafeBrowseUrl(options.url, options.allowLocal)
  const outPath = resolve(options.outPath ?? defaultOutPath(options.command, parsed))
  const width = Math.max(360, Math.min(2560, Math.round(options.width ?? 1280)))
  const height = Math.max(320, Math.min(1800, Math.round(options.height ?? 800)))

  if (options.command === 'download' && !options.viaBrowser && !(options.steps?.length)) {
    const direct = await downloadDirectFile(parsed.toString(), outPath, options.allowLocal)
    if (!direct.isHtml) {
      return { ok: true, command: 'download', url: direct.finalUrl, path: direct.path, sizeBytes: direct.sizeBytes, contentType: direct.contentType }
    }
  }

  let dlDir: string | undefined
  let cdp: Awaited<ReturnType<typeof launchHeadlessChromium>> | null = null
  try {
    if (options.command === 'download') dlDir = await mkdtemp(join(tmpdir(), 'jarvis-dl-'))
    const before = dlDir ? new Set(await readdir(dlDir)) : new Set<string>()
    cdp = await launchHeadlessChromium(parsed.toString(), width, height)
    await cdp.send('Page.enable')
    if (dlDir) {
      await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dlDir, eventsEnabled: true }).catch(() => {})
      await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: dlDir }).catch(() => {})
    }
    await waitForPageReady(cdp, options.waitMs ?? 800)
    if (options.steps?.length) await runBrowserSteps(cdp, options.steps)

    const currentUrl = await cdp.evalJson<string>('location.href').catch(() => parsed.toString())
    assertSafeBrowseUrl(currentUrl, options.allowLocal)
    const info = await inspectPage(cdp, options.maxChars ?? 12_000)

    if (options.command === 'read') {
      return { ok: !info.blocked, command: 'read', ...info, ...(info.blocked ? { reason: 'Blocked by CAPTCHA or anti-bot challenge' } : {}) }
    }
    if (info.blocked) {
      return { ok: false, command: options.command, url: info.url, title: info.title, blocked: true, reason: 'Blocked by CAPTCHA or anti-bot challenge' }
    }
    await mkdir(dirname(outPath), { recursive: true, mode: 0o700 })
    if (options.command === 'screenshot') {
      const snap = await cdp.send<{ data: string }>('Page.captureScreenshot', { format: 'png', captureBeyondViewport: Boolean(options.fullPage) }, 25_000)
      const bytes = new Uint8Array(Buffer.from(snap.data, 'base64'))
      await writeFile(outPath, bytes)
      return { ok: true, command: 'screenshot', url: info.url, title: info.title, path: outPath, sizeBytes: bytes.byteLength }
    }
    if (options.command === 'pdf') {
      const pdf = await cdp.send<{ data: string }>('Page.printToPDF', { printBackground: true }, 25_000)
      const bytes = new Uint8Array(Buffer.from(pdf.data, 'base64'))
      await writeFile(outPath, bytes)
      return { ok: true, command: 'pdf', url: info.url, title: info.title, path: outPath, sizeBytes: bytes.byteLength }
    }
    const dl = await waitForBrowserDownload(dlDir!, before, outPath)
    return { ok: true, command: 'download', url: info.url, title: info.title, path: dl.path, sizeBytes: dl.sizeBytes, fileName: dl.fileName }
  } finally {
    await cdp?.close()
    if (dlDir) await rm(dlDir, { recursive: true, force: true })
  }
}

function parseCliArgs(argv: string[]): IBrowserOptions {
  const command = argv[0] as TBrowserCommand | undefined
  const url = argv[1]
  if (!command || !url || !['read', 'screenshot', 'pdf', 'download'].includes(command)) {
    throw new Error('Usage: browse <read|screenshot|pdf|download> <url> [--out p] [--click selOrText] [--fill sel=val] [--wait ms] [--scroll px] [--full] [--browser] [--width px] [--height px] [--max-chars n]')
  }
  const steps: IBrowserStep[] = []
  const opts: IBrowserOptions = { command, url, steps }
  for (let i = 2; i < argv.length; i++) {
    const flag = argv[i]
    if (flag === '--full') { opts.fullPage = true; continue }
    if (flag === '--browser') { opts.viaBrowser = true; continue }
    const val = argv[++i]
    if (!val) throw new Error(`Missing value for ${flag}`)
    if (flag === '--out') opts.outPath = val
    else if (flag === '--click') steps.push({ kind: 'click', target: val })
    else if (flag === '--fill') {
      const eq = val.indexOf('=')
      if (eq <= 0) throw new Error(`Invalid --fill (expected sel=val): ${val}`)
      steps.push({ kind: 'fill', selector: val.slice(0, eq), value: val.slice(eq + 1) })
    } else if (flag === '--wait') { steps.push({ kind: 'wait', ms: Number(val) }); opts.waitMs = Number(val) }
    else if (flag === '--scroll') steps.push({ kind: 'scroll', y: Number(val) })
    else if (flag === '--width') opts.width = Number(val)
    else if (flag === '--height') opts.height = Number(val)
    else if (flag === '--max-chars') opts.maxChars = Number(val)
  }
  return opts
}

if (import.meta.main) {
  runBrowserCommand(parseCliArgs(process.argv.slice(2)))
    .then((result) => { console.log(JSON.stringify(result, null, 2)); if (!result.ok) process.exitCode = 2 })
    .catch((err: unknown) => { console.error(err instanceof Error ? err.message : String(err)); process.exitCode = 1 })
}
