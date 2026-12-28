import { createHmac, timingSafeEqual } from 'node:crypto'

export interface IValidatedInitData {
  ok: boolean
  userId?: number
  authDate?: number
  error?: string
}

const DEFAULT_MAX_AGE_SECONDS = 86_400

function hmacSha256(key: string | Uint8Array, data: string): Buffer {
  return createHmac('sha256', key).update(data, 'utf8').digest()
}

export function validateTelegramInitData(
  rawInitData: string,
  botToken: string,
  allowedUserId: number,
  options: { nowSeconds?: number; maxAgeSeconds?: number } = {},
): IValidatedInitData {
  if (!rawInitData.trim()) return { ok: false, error: 'Missing initData' }
  if (!botToken.trim()) return { ok: false, error: 'Bot token not configured' }

  const params = new URLSearchParams(rawInitData)
  const receivedHash = params.get('hash')
  if (!receivedHash || !/^[0-9a-f]{64}$/i.test(receivedHash)) {
    return { ok: false, error: 'Invalid initData hash' }
  }

  const pairs: string[] = []
  params.forEach((value, key) => {
    if (key !== 'hash') pairs.push(`${key}=${value}`)
  })
  pairs.sort((left, right) => (left < right ? -1 : left > right ? 1 : 0))
  const dataCheckString = pairs.join('\n')

  const secretKey = hmacSha256('WebAppData', botToken)
  const expectedHash = hmacSha256(secretKey, dataCheckString)
  const receivedBuffer = Buffer.from(receivedHash, 'hex')
  if (receivedBuffer.length !== expectedHash.length || !timingSafeEqual(receivedBuffer, expectedHash)) {
    return { ok: false, error: 'Signature mismatch' }
  }

  const authDateRaw = params.get('auth_date')
  const authDate = authDateRaw ? Number(authDateRaw) : NaN
  const nowSeconds = options.nowSeconds ?? Math.floor(Date.now() / 1000)
  const maxAge = options.maxAgeSeconds ?? DEFAULT_MAX_AGE_SECONDS
  if (!Number.isFinite(authDate) || authDate <= 0 || nowSeconds - authDate > maxAge || authDate - nowSeconds > 300) {
    return { ok: false, error: 'Expired initData' }
  }

  const userRaw = params.get('user')
  if (!userRaw) return { ok: false, error: 'Missing user in initData' }
  let parsedUser: unknown
  try {
    parsedUser = JSON.parse(userRaw) as unknown
  } catch {
    return { ok: false, error: 'Invalid user JSON' }
  }
  const userId = (parsedUser as { id?: unknown }).id
  if (typeof userId !== 'number' || !Number.isSafeInteger(userId) || userId !== allowedUserId) {
    return { ok: false, error: 'Forbidden user' }
  }

  return { ok: true, userId, authDate }
}
