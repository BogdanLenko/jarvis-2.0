import { describe, expect, test } from 'bun:test'
import { DEMO_CIRCUIT } from '@/hub/workspace/ops'
import { formatDateDdMmYyyy, isSafePublicUrl, renderCircuitToSvg, verifyUrl } from '@/tools'
import type { ICircuitDocument } from '../../web/src/features/lab/viewers/circuit/engine/circuit-types'

describe('verify-urls and render-circuit-svg tools', () => {
  test('formats verification dates strictly as DD.MM.YYYY', () => {
    expect(formatDateDdMmYyyy(new Date(2009, 1, 22))).toBe('22.02.2009')
    expect(formatDateDdMmYyyy(new Date(2026, 11, 5))).toBe('05.12.2026')
  })

  test('blocks SSRF / local / non-http URLs and allows public http/https', () => {
    expect(isSafePublicUrl('https://typst.app/docs/').ok).toBe(true)
    expect(isSafePublicUrl('http://example.org/paper').ok).toBe(true)
    expect(isSafePublicUrl('file:///etc/passwd').ok).toBe(false)
    expect(isSafePublicUrl('http://127.0.0.1:4098/api/health').ok).toBe(false)
    expect(isSafePublicUrl('http://192.168.1.1/').ok).toBe(false)
    expect(isSafePublicUrl('http://169.254.169.254/latest/meta-data').ok).toBe(false)
    expect(isSafePublicUrl('http://localhost:3000').ok).toBe(false)
    expect(isSafePublicUrl('http://internal.local/').ok).toBe(false)
  })

  test('verifyUrl accepts live 200 HTML, rejects 404, and rejects soft-404 / anti-bot challenge pages', async () => {
    const server = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      fetch(req) {
        const path = new URL(req.url).pathname
        if (path === '/ok') return new Response('<html><head><title>Real Paper Title</title></head><body>Hi</body></html>', { headers: { 'content-type': 'text/html' } })
        if (path === '/missing') return new Response('Not found', { status: 404 })
        if (path === '/challenge') return new Response('<html><head><title>Just a moment...</title></head><body>cf-challenge</body></html>', { headers: { 'content-type': 'text/html' } })
        return new Response('ok')
      },
    })
    try {
      const base = `http://127.0.0.1:${server.port}`
      const fixedDate = new Date(2026, 11, 28)

      const okRes = await verifyUrl(`${base}/ok`, { allowPrivate: true, now: fixedDate })
      expect(okRes.ok).toBe(true)
      expect(okRes.status).toBe(200)
      expect(okRes.title).toBe('Real Paper Title')
      expect(okRes.citation).toBe(`${base}/ok (28.12.2026)`)

      const missRes = await verifyUrl(`${base}/missing`, { allowPrivate: true, now: fixedDate })
      expect(missRes.ok).toBe(false)
      expect(missRes.status).toBe(404)

      const challengeRes = await verifyUrl(`${base}/challenge`, { allowPrivate: true, now: fixedDate })
      expect(challengeRes.ok).toBe(false)
      expect(challengeRes.reason).toContain('challenge')
    } finally {
      server.stop(true)
    }
  })

  test('renderCircuitToSvg produces valid standalone editorial SVG with solved readings and no NaN', () => {
    const svg = renderCircuitToSvg(DEMO_CIRCUIT as ICircuitDocument, 120)
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true)
    expect(svg.endsWith('</svg>')).toBe(true)
    expect(svg).toContain('RC Lamp &amp; Meter Bench')
    expect(svg).toContain('KCL ')
    expect(svg).toContain('mA')
    expect(svg).not.toContain('NaN')
    expect(svg).not.toContain('Infinity')
  })
})
