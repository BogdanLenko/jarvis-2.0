import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import type { IHubConfig } from '@/hub/hub-types'

export const SESSION_COOKIE_NAME = 'jarvis_hub_session'
const MAX_LIMITER_KEYS = 1000
const MAX_FAILED_ATTEMPTS = 5
const WINDOW_MS = 15 * 60_000

function sha256(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest()
}

function safeEqualText(left: string, right: string): boolean {
  return timingSafeEqual(sha256(left), sha256(right))
}

function parseCookieValue(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=')
    if (idx <= 0) continue
    if (part.slice(0, idx).trim() === name) return part.slice(idx + 1).trim()
  }
  return null
}

function signPayload(payloadB64: string, secret: string): string {
  return createHmac('sha256', secret).update(payloadB64, 'utf8').digest('base64url')
}

export function verifyAdminCredentials(
  username: string,
  password: string,
  config: Pick<IHubConfig, 'adminUser' | 'adminPassword'>,
): boolean {
  if (!config.adminUser || !config.adminPassword) return false
  const userOk = safeEqualText(username, config.adminUser)
  const passOk = safeEqualText(password, config.adminPassword)
  return userOk && passOk
}

export function createSessionToken(username: string, secret: string, ttlSec: number): string {
  const payload = { u: username, exp: Math.floor(Date.now() / 1000) + ttlSec, n: randomBytes(12).toString('hex') }
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')
  return `${payloadB64}.${signPayload(payloadB64, secret)}`
}

export function verifySessionCookie(
  cookieHeader: string | null,
  expectedUser: string | undefined,
  secret: string,
): boolean {
  if (!expectedUser || !secret) return false
  const token = parseCookieValue(cookieHeader, SESSION_COOKIE_NAME)
  if (!token) return false
  const dotIdx = token.indexOf('.')
  if (dotIdx <= 0 || dotIdx !== token.lastIndexOf('.')) return false
  const payloadB64 = token.slice(0, dotIdx)
  const providedSig = token.slice(dotIdx + 1)
  const expectedSig = signPayload(payloadB64, secret)
  const sigA = Buffer.from(providedSig, 'utf8')
  const sigB = Buffer.from(expectedSig, 'utf8')
  if (sigA.length !== sigB.length || !timingSafeEqual(sigA, sigB)) return false
  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as { u?: unknown; exp?: unknown }
    if (typeof parsed.u !== 'string' || typeof parsed.exp !== 'number') return false
    if (parsed.exp <= Math.floor(Date.now() / 1000)) return false
    return safeEqualText(parsed.u, expectedUser)
  } catch {
    return false
  }
}

export function shouldUseSecureCookie(
  request: Request,
  config: Pick<IHubConfig, 'cookieSecure' | 'publicUrl'>,
): boolean {
  if (typeof config.cookieSecure === 'boolean') return config.cookieSecure
  const proto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase()
  return request.url.startsWith('https://') || proto === 'https' || Boolean(config.publicUrl?.startsWith('https://'))
}

export function buildSessionCookie(token: string, maxAgeSec: number, isSecure: boolean): string {
  return `${SESSION_COOKIE_NAME}=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAgeSec}${isSecure ? '; Secure' : ''}`
}

export function buildClearSessionCookie(isSecure: boolean): string {
  return `${SESSION_COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${isSecure ? '; Secure' : ''}`
}

export function getClientIp(request: Request): string {
  const xff = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  return xff || request.headers.get('cf-connecting-ip')?.trim() || request.headers.get('x-real-ip')?.trim() || 'direct'
}

interface ILimitEntry { count: number; resetAt: number }

export class LoginRateLimiter {
  private readonly entries = new Map<string, ILimitEntry>()

  check(ip: string): { allowed: true } | { allowed: false; retryAfterSec: number } {
    const entry = this.entries.get(ip)
    if (!entry) return { allowed: true }
    const now = Date.now()
    if (now >= entry.resetAt) {
      this.entries.delete(ip)
      return { allowed: true }
    }
    if (entry.count >= MAX_FAILED_ATTEMPTS) {
      return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) }
    }
    return { allowed: true }
  }

  recordFailure(ip: string): void {
    const now = Date.now()
    const existing = this.entries.get(ip)
    if (!existing || now >= existing.resetAt) {
      if (this.entries.size >= MAX_LIMITER_KEYS) {
        const oldestKey = this.entries.keys().next().value
        if (oldestKey !== undefined) this.entries.delete(oldestKey)
      }
      this.entries.set(ip, { count: 1, resetAt: now + WINDOW_MS })
      return
    }
    existing.count += 1
  }

  reset(ip: string): void {
    this.entries.delete(ip)
  }
}
