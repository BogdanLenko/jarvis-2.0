import { describe, expect, it } from 'bun:test'
import { createHmac } from 'node:crypto'
import { authorizeHubRequest, loadHubConfig, validateTelegramInitData } from '@/hub/auth'

const BOT_TOKEN = '123456:TEST-TOKEN-VALUE'
const ALLOWED_USER = 424242

function buildSignedInitData(userId: number, authDate: number, botToken = BOT_TOKEN): string {
  const params = new URLSearchParams()
  params.set('auth_date', String(authDate))
  params.set('query_id', 'AAHdF6IQAAAAAN0XohDhrOrc')
  params.set('user', JSON.stringify({ id: userId, first_name: 'BadCoder' }))
  const pairs: string[] = []
  params.forEach((value, key) => { pairs.push(`${key}=${value}`) })
  pairs.sort()
  const secret = createHmac('sha256', 'WebAppData').update(botToken).digest()
  const hash = createHmac('sha256', secret).update(pairs.join('\n')).digest('hex')
  params.set('hash', hash)
  return params.toString()
}

describe('Telegram initData validation', () => {
  it('accepts valid signed initData for allowed user', () => {
    const now = 1_760_000_000
    const raw = buildSignedInitData(ALLOWED_USER, now - 60)
    const result = validateTelegramInitData(raw, BOT_TOKEN, ALLOWED_USER, { nowSeconds: now })
    expect(result.ok).toBe(true)
    expect(result.userId).toBe(ALLOWED_USER)
  })

  it('rejects tampered signature', () => {
    const now = 1_760_000_000
    const raw = buildSignedInitData(ALLOWED_USER, now - 60).replace('BadCoder', 'Attacker')
    const result = validateTelegramInitData(raw, BOT_TOKEN, ALLOWED_USER, { nowSeconds: now })
    expect(result.ok).toBe(false)
    expect(result.error).toBe('Signature mismatch')
  })

  it('rejects expired initData', () => {
    const now = 1_760_000_000
    const raw = buildSignedInitData(ALLOWED_USER, now - 90_000)
    const result = validateTelegramInitData(raw, BOT_TOKEN, ALLOWED_USER, { nowSeconds: now })
    expect(result.ok).toBe(false)
    expect(result.error).toBe('Expired initData')
  })

  it('rejects wrong user id', () => {
    const now = 1_760_000_000
    const raw = buildSignedInitData(999999, now - 10)
    const result = validateTelegramInitData(raw, BOT_TOKEN, ALLOWED_USER, { nowSeconds: now })
    expect(result.ok).toBe(false)
    expect(result.error).toBe('Forbidden user')
  })
})

describe('authorizeHubRequest', () => {
  it('allows dev-local bypass only on loopback when enabled', () => {
    const cfg = loadHubConfig({ HUB_HOST: '127.0.0.1', HUB_DEV_LOCAL_ONLY: 'true' }, '/tmp')
    const ok = authorizeHubRequest(new Request('http://127.0.0.1:4098/api/projects', { headers: { host: '127.0.0.1:4098' } }), new URL('http://127.0.0.1:4098/api/projects'), cfg)
    expect(ok.ok).toBe(true)

    const remoteCfg = { ...cfg, host: '0.0.0.0' }
    const denied = authorizeHubRequest(new Request('http://example.com/api/projects', { headers: { host: 'example.com' } }), new URL('http://example.com/api/projects'), remoteCfg)
    expect(denied.ok).toBe(false)
  })

  it('rejects unauthenticated request when devLocalOnly is false', () => {
    const cfg = loadHubConfig({ HUB_HOST: '127.0.0.1', HUB_DEV_LOCAL_ONLY: 'false', TELEGRAM_BOT_API_KEY: BOT_TOKEN, ALLOWED_USER_ID: String(ALLOWED_USER) }, '/tmp')
    const res = authorizeHubRequest(new Request('http://127.0.0.1:4098/api/projects'), new URL('http://127.0.0.1:4098/api/projects'), cfg)
    expect(res.ok).toBe(false)
  })
})
