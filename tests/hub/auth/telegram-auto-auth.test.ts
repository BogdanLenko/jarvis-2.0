import { describe, expect, test } from 'bun:test'
import { createHmac } from 'node:crypto'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHubServer } from '@/hub'

function signInitData(botToken: string, userId: number, authDate = Math.floor(Date.now() / 1000)): string {
  const params = new URLSearchParams({
    auth_date: String(authDate),
    query_id: 'AAHtest',
    user: JSON.stringify({ id: userId, first_name: 'Owner' }),
  })
  const pairs: string[] = []
  params.forEach((value, key) => { pairs.push(`${key}=${value}`) })
  pairs.sort((left, right) => (left < right ? -1 : left > right ? 1 : 0))
  const secretKey = createHmac('sha256', 'WebAppData').update(botToken, 'utf8').digest()
  const hash = createHmac('sha256', secretKey).update(pairs.join('\n'), 'utf8').digest('hex')
  params.set('hash', hash)
  return params.toString()
}

describe('Telegram Mini App auto-auth & CSP', () => {
  test('allows Telegram SDK in CSP and authenticates valid signed initData without password login', async () => {
    const botToken = '123456:TEST_BOT_TOKEN_FOR_INIT_DATA'
    const allowedUserId = 987654321
    const workspacesDir = await mkdtemp(join(tmpdir(), 'hub-tg-auth-'))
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
        botToken,
        allowedUserId,
        adminUser: 'owner',
        adminPassword: 'super-secret-password-99',
        sessionSecret: 'test-secret-0123456789abcdef0123456789abcdef',
        sessionTtlSec: 3600,
        devLocalOnly: false,
        timezone: 'UTC',
        skillsDir: join(workspacesDir, 'skills'),
      },
    })

    try {
      const validInitData = signInitData(botToken, allowedUserId)
      const statusRes = await fetch(`${server.url}/api/auth/status`, {
        headers: { 'x-telegram-init-data': validInitData },
      })
      const csp = statusRes.headers.get('content-security-policy') ?? ''
      expect(csp).toContain('script-src \'self\' blob: https://telegram.org')
      expect(csp).toContain('https://fonts.googleapis.com')
      expect(csp).toContain('https://fonts.gstatic.com')
      expect(csp).not.toContain('unsafe-eval')

      const statusBody = (await statusRes.json()) as { authenticated: boolean; mode: string | null }
      expect(statusBody.authenticated).toBe(true)
      expect(statusBody.mode).toBe('telegram')

      const projectsRes = await fetch(`${server.url}/api/projects`, {
        headers: { 'x-telegram-init-data': validInitData },
      })
      expect(projectsRes.status).toBe(200)

      const intruderInitData = signInitData(botToken, 111222333)
      const intruderRes = await fetch(`${server.url}/api/projects`, {
        headers: { 'x-telegram-init-data': intruderInitData },
      })
      expect(intruderRes.status).toBe(403)
    } finally {
      server.stop()
      await rm(workspacesDir, { recursive: true, force: true })
    }
  })
})
