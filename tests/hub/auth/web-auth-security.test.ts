import { describe, expect, test } from 'bun:test'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHubServer } from '@/hub'
import { loadHubConfig, SESSION_COOKIE_NAME } from '@/hub/auth'
import { evaluateSafeMath } from '../../../web/src/features/lab/viewers/plot/safe-math-eval'

describe('Hub single-owner web auth & security hardening', () => {
  test('loadHubConfig fails closed on partial credentials or short password', () => {
    expect(() => loadHubConfig({ HUB_ADMIN_USER: 'owner' })).toThrow()
    expect(() => loadHubConfig({ HUB_ADMIN_USER: 'owner', HUB_ADMIN_PASSWORD: 'short' })).toThrow()
    const ok = loadHubConfig({ HUB_ADMIN_USER: 'owner', HUB_ADMIN_PASSWORD: 'very-strong-password-123' })
    expect(ok.adminUser).toBe('owner')
    expect(ok.sessionSecret?.length).toBeGreaterThanOrEqual(32)
  })

  test('enforces login, rate limit, cookie auth, security headers, XSS raw download, and dev-local proxy block', async () => {
    const workspacesDir = await mkdtemp(join(tmpdir(), 'hub-sec-test-'))
    const webDistDir = join(workspacesDir, 'dist')
    await mkdir(webDistDir, { recursive: true })
    await writeFile(join(webDistDir, 'index.html'), '<!doctype html><html><body>ok</body></html>')

    const server = createHubServer({
      config: {
        enabled: true,
        host: '127.0.0.1',
        port: 0,
        workspacesDir,
        webDistDir,
        adminUser: 'owner',
        adminPassword: 'super-secret-password-99',
        sessionSecret: 'test-secret-0123456789abcdef0123456789abcdef',
        sessionTtlSec: 3600,
        devLocalOnly: true,
        timezone: 'UTC',
        skillsDir: join(workspacesDir, 'skills'),
      },
    })

    try {
      const statusBefore = await fetch(`${server.url}/api/auth/status`, {
        headers: { 'x-forwarded-for': '203.0.113.10' },
      })
      const statusJson = (await statusBefore.json()) as { authenticated: boolean; webLoginEnabled: boolean }
      expect(statusJson.authenticated).toBe(false)
      expect(statusJson.webLoginEnabled).toBe(true)
      expect(JSON.stringify(statusJson)).not.toContain('owner')
      expect(JSON.stringify(statusJson)).not.toContain('secret')

      expect(statusBefore.headers.get('x-content-type-options')).toBe('nosniff')
      expect(statusBefore.headers.get('referrer-policy')).toBe('no-referrer')
      const csp = statusBefore.headers.get('content-security-policy') ?? ''
      expect(csp).toContain("default-src 'self'")
      expect(csp).not.toContain('unsafe-eval')

      const protectedPaths = ['/api/projects', '/api/files/all', '/api/boards', '/api/study', '/api/tasks', '/api/events', '/api/hub/context']
      for (const path of protectedPaths) {
        const res = await fetch(`${server.url}${path}`, { headers: { 'x-forwarded-for': '203.0.113.10' } })
        expect(res.status).toBe(401)
      }

      const wrongLogin = await fetch(`${server.url}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.10' },
        body: JSON.stringify({ username: 'owner', password: 'wrong-password' }),
      })
      expect(wrongLogin.status).toBe(401)

      for (let i = 0; i < 4; i++) {
        const res = await fetch(`${server.url}/api/auth/login`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.10' },
          body: JSON.stringify({ username: 'owner', password: 'wrong-password' }),
        })
        expect(res.status).toBe(401)
      }
      const blocked = await fetch(`${server.url}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.10' },
        body: JSON.stringify({ username: 'owner', password: 'super-secret-password-99' }),
      })
      expect(blocked.status).toBe(429)
      expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0)

      const validLogin = await fetch(`${server.url}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.55', 'x-forwarded-proto': 'https' },
        body: JSON.stringify({ username: 'owner', password: 'super-secret-password-99' }),
      })
      expect(validLogin.status).toBe(200)
      const setCookie = validLogin.headers.get('set-cookie') ?? ''
      expect(setCookie).toContain(`${SESSION_COOKIE_NAME}=`)
      expect(setCookie).toContain('HttpOnly')
      expect(setCookie).toContain('SameSite=Lax')
      expect(setCookie).toContain('Secure')

      const cookiePair = setCookie.split(';')[0]!
      const projectsRes = await fetch(`${server.url}/api/projects`, {
        headers: { cookie: cookiePair, 'x-forwarded-for': '203.0.113.55' },
      })
      expect(projectsRes.status).toBe(200)

      const tampered = await fetch(`${server.url}/api/projects`, {
        headers: { cookie: `${cookiePair}tamper`, 'x-forwarded-for': '203.0.113.55' },
      })
      expect(tampered.status).toBe(401)

      const xssDir = join(workspacesDir, 'hub', 'projects', 'xss-test')
      await mkdir(xssDir, { recursive: true })
      await writeFile(join(xssDir, 'evil.html'), '<script>alert(1)</script>')
      await writeFile(join(xssDir, 'evil.svg'), '<svg onload="alert(1)"></svg>')

      const rawHtml = await fetch(`${server.url}/api/files/raw?scope=project&project=xss-test&path=evil.html`, {
        headers: { cookie: cookiePair, 'x-forwarded-for': '203.0.113.55' },
      })
      expect(rawHtml.status).toBe(200)
      expect(rawHtml.headers.get('content-disposition')).toContain('attachment')
      expect(rawHtml.headers.get('content-security-policy')).toContain("default-src 'none'")
      expect(rawHtml.headers.get('x-content-type-options')).toBe('nosniff')

      const rawSvg = await fetch(`${server.url}/api/files/raw?scope=project&project=xss-test&path=evil.svg`, {
        headers: { cookie: cookiePair, 'x-forwarded-for': '203.0.113.55' },
      })
      expect(rawSvg.headers.get('content-disposition')).toContain('attachment')

      const deleteRoot = await fetch(`${server.url}/api/files`, {
        method: 'DELETE',
        headers: { 'content-type': 'application/json', cookie: cookiePair, 'x-forwarded-for': '203.0.113.55' },
        body: JSON.stringify({ scope: 'project', project: 'xss-test', path: '.' }),
      })
      expect(deleteRoot.status).toBe(400)

      const logoutRes = await fetch(`${server.url}/api/auth/logout`, { method: 'POST' })
      expect(logoutRes.headers.get('set-cookie')).toContain('Max-Age=0')
    } finally {
      server.stop()
      await rm(workspacesDir, { recursive: true, force: true })
    }
  })

  test('evaluateSafeMath computes valid formulas and blocks JS injection safely', () => {
    expect(evaluateSafeMath('A*exp(-gamma*t)*cos(omega*t) + 2^3', 0, { A: 2, gamma: 0.5, omega: 3 })).toBeCloseTo(10, 6)
    expect(evaluateSafeMath('sin(pi/2) + sqrt(16)', 0, {})).toBeCloseTo(5, 6)
    expect(evaluateSafeMath('2*t + 1', 3, {})).toBeCloseTo(7, 6)
    expect(evaluateSafeMath('constructor.constructor("return process")()', 0, {})).toBe(0)
    expect(evaluateSafeMath('fetch("http://evil")', 0, {})).toBe(0)
    expect(evaluateSafeMath('(() => 42)()', 0, {})).toBe(0)
  })
})
