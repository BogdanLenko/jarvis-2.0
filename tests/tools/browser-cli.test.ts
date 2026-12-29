import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assertSafeBrowseUrl, runBrowserCommand } from '@/tools/browser'

let server: ReturnType<typeof Bun.serve>
let baseUrl = ''
let workDir = ''

const SAMPLE_BYTES = 'Hello from jarvis-browser download test!\n'

beforeAll(() => {
  workDir = mkdtempSync(join(tmpdir(), 'jarvis-browser-test-'))
  server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: (req) => {
      const { pathname } = new URL(req.url)
      if (pathname === '/sample.txt') {
        return new Response(SAMPLE_BYTES, {
          headers: {
            'content-type': 'text/plain; charset=utf-8',
            'content-disposition': 'attachment; filename="sample.txt"',
          },
        })
      }
      if (pathname === '/blocked') {
        return new Response('<html><head><title>Just a moment...</title></head><body>cf-challenge</body></html>', {
          headers: { 'content-type': 'text/html; charset=utf-8' },
        })
      }
      return new Response(
        `<!doctype html><html><head><title>Demo Article</title></head><body>
          <article>
            <h1>Physics Paper</h1>
            <p id="status">Initial state</p>
            <button id="reveal" onclick="document.getElementById('status').textContent='Clicked OK!'">Load Answer</button>
            <a id="dl-link" href="/sample.txt" download="sample.txt">Download File</a>
          </article>
        </body></html>`,
        { headers: { 'content-type': 'text/html; charset=utf-8' } },
      )
    },
  })
  baseUrl = `http://127.0.0.1:${server.port}`
})

afterAll(() => {
  server?.stop(true)
  if (workDir) rmSync(workDir, { recursive: true, force: true })
})

describe('jarvis-browser CLI tool', () => {
  test('assertSafeBrowseUrl blocks private IPs, localhost, internal Docker hostnames, and non-HTTP schemes', () => {
    expect(() => assertSafeBrowseUrl('http://127.0.0.1:4098')).toThrow()
    expect(() => assertSafeBrowseUrl('http://opencode:4096')).toThrow()
    expect(() => assertSafeBrowseUrl('http://169.254.169.254/latest')).toThrow()
    expect(() => assertSafeBrowseUrl('http://192.168.1.1/admin')).toThrow()
    expect(() => assertSafeBrowseUrl('file:///etc/passwd')).toThrow()
    expect(assertSafeBrowseUrl('https://example.com/paper.pdf').hostname).toBe('example.com')
  })

  test('reads JS page, clicks button, extracts links, takes PNG screenshot & PDF, and detects challenge pages', async () => {
    const readRes = await runBrowserCommand({
      command: 'read',
      url: `${baseUrl}/`,
      steps: [{ kind: 'click', target: 'Load Answer' }],
      allowLocal: true,
      waitMs: 150,
    })
    expect(readRes.ok).toBe(true)
    expect(readRes.title).toBe('Demo Article')
    expect(readRes.text).toContain('Clicked OK!')
    expect(readRes.links?.some((link) => link.href.endsWith('/sample.txt'))).toBe(true)

    const pngPath = join(workDir, 'page.png')
    const pngRes = await runBrowserCommand({
      command: 'screenshot', url: `${baseUrl}/`, outPath: pngPath, allowLocal: true, waitMs: 150, width: 640, height: 480,
    })
    expect(pngRes.ok).toBe(true)
    const pngBytes = readFileSync(pngPath)
    expect([...pngBytes.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47])

    const pdfPath = join(workDir, 'page.pdf')
    const pdfRes = await runBrowserCommand({
      command: 'pdf', url: `${baseUrl}/`, outPath: pdfPath, allowLocal: true, waitMs: 150,
    })
    expect(pdfRes.ok).toBe(true)
    expect(readFileSync(pdfPath).subarray(0, 5).toString('utf8')).toBe('%PDF-')

    const blockedRes = await runBrowserCommand({
      command: 'read', url: `${baseUrl}/blocked`, allowLocal: true, waitMs: 150,
    })
    expect(blockedRes.ok).toBe(false)
    expect(blockedRes.blocked).toBe(true)
  }, 30_000)

  test('downloads files directly and via browser click on download link', async () => {
    const directPath = join(workDir, 'direct.txt')
    const directRes = await runBrowserCommand({
      command: 'download', url: `${baseUrl}/sample.txt`, outPath: directPath, allowLocal: true,
    })
    expect(directRes.ok).toBe(true)
    expect(readFileSync(directPath, 'utf8')).toBe(SAMPLE_BYTES)

    const browserDlPath = join(workDir, 'clicked.txt')
    const browserRes = await runBrowserCommand({
      command: 'download',
      url: `${baseUrl}/`,
      outPath: browserDlPath,
      viaBrowser: true,
      steps: [{ kind: 'click', target: 'Download File' }],
      allowLocal: true,
      waitMs: 150,
    })
    expect(browserRes.ok).toBe(true)
    expect(readFileSync(browserDlPath, 'utf8')).toBe(SAMPLE_BYTES)
  }, 30_000)
})
