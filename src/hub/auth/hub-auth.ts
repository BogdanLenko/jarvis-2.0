import { randomBytes } from 'node:crypto'
import { resolve } from 'node:path'
import type { TEnvironment } from '@/config/config-types'
import type { IHubConfig } from '@/hub/hub-types'
import { verifySessionCookie } from '@/hub/auth/session-auth'
import { validateTelegramInitData } from '@/hub/auth/validate-init-data'

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]'])
const PROXY_HEADERS = ['x-forwarded-for', 'x-forwarded-host', 'x-real-ip', 'cf-connecting-ip', 'forwarded']

function parsePositivePort(raw: string | undefined, fallback: number): number {
  const trimmed = raw?.trim()
  if (!trimmed) return fallback
  const parsed = Number(trimmed)
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > 65535) throw new Error('Invalid HUB_PORT')
  return parsed
}

function parseUserId(raw: string | undefined): number | undefined {
  const trimmed = raw?.trim()
  if (!trimmed || !/^[1-9]\d*$/.test(trimmed)) return undefined
  const parsed = Number(trimmed)
  return Number.isSafeInteger(parsed) ? parsed : undefined
}

function parseTtlHours(raw: string | undefined): number {
  const parsed = Number(raw?.trim() || '168')
  const clamped = Number.isFinite(parsed) ? Math.min(720, Math.max(1, Math.round(parsed))) : 168
  return clamped * 3600
}

export function loadHubConfig(environment: TEnvironment, root = process.cwd()): IHubConfig {
  const isClone = environment.BOT_CLONE_MODE === 'true'
  const prefix = isClone ? 'TEST_' : ''
  const host = environment.HUB_HOST?.trim() || '127.0.0.1'
  const port = parsePositivePort(environment.HUB_PORT, 4098)
  const rawWorkspaces = environment[`${prefix}WORKSPACES_DIR`]?.trim() || './workspaces'
  const rawDb = environment[`${prefix}DATABASE_PATH`]?.trim()
  const rawToken = environment[`${prefix}TELEGRAM_BOT_API_KEY`]?.trim()
  const rawUserId = environment[`${prefix}ALLOWED_USER_ID`]?.trim() || (!isClone ? environment.USER_TELEGRAM_ID?.trim() : undefined)
  const allowedUserId = parseUserId(rawUserId)
  const timezone = environment.TZ?.trim() || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'

  const adminUser = environment.HUB_ADMIN_USER?.trim() || undefined
  const adminPassword = environment.HUB_ADMIN_PASSWORD || undefined
  if (Boolean(adminUser) !== Boolean(adminPassword)) {
    throw new Error('Both HUB_ADMIN_USER and HUB_ADMIN_PASSWORD must be set together')
  }
  if (adminPassword && adminPassword.length < 8) {
    throw new Error('HUB_ADMIN_PASSWORD must be at least 8 characters')
  }
  const sessionSecret = environment.HUB_SESSION_SECRET?.trim() || randomBytes(32).toString('hex')
  const rawSecure = environment.HUB_COOKIE_SECURE?.trim().toLowerCase()
  const cookieSecure = rawSecure === 'true' ? true : rawSecure === 'false' ? false : undefined

  return {
    enabled: environment.HUB_ENABLED === 'true',
    host,
    port,
    workspacesDir: resolve(root, rawWorkspaces),
    webDistDir: resolve(root, 'web/dist'),
    ...(rawToken ? { botToken: rawToken } : {}),
    ...(allowedUserId ? { allowedUserId, chatId: allowedUserId } : {}),
    ...(environment.HUB_PUBLIC_URL?.trim() ? { publicUrl: environment.HUB_PUBLIC_URL.trim() } : {}),
    ...(adminUser ? { adminUser } : {}),
    ...(adminPassword ? { adminPassword } : {}),
    sessionSecret,
    sessionTtlSec: parseTtlHours(environment.HUB_SESSION_TTL_HOURS),
    ...(typeof cookieSecure === 'boolean' ? { cookieSecure } : {}),
    devLocalOnly: environment.HUB_DEV_LOCAL_ONLY === 'true',
    timezone,
    ...(rawDb ? { databasePath: resolve(root, rawDb) } : {}),
    skillsDir: resolve(root, '.opencode/skills'),
  }
}

export function isLoopbackHost(host: string): boolean {
  const normalized = host.trim().toLowerCase().replace(/:\d+$/, '')
  return LOOPBACK_HOSTS.has(normalized)
}

export function authorizeHubRequest(
  request: Request,
  url: URL,
  config: IHubConfig,
): { ok: true; mode: 'session' | 'telegram' | 'dev-local' } | { ok: false; status: number; error: string } {
  if (config.adminUser && config.adminPassword && config.sessionSecret) {
    if (verifySessionCookie(request.headers.get('cookie'), config.adminUser, config.sessionSecret)) {
      return { ok: true, mode: 'session' }
    }
  }

  const rawInitData = request.headers.get('x-telegram-init-data') ?? url.searchParams.get('initData') ?? ''
  if (rawInitData) {
    if (!config.botToken || !config.allowedUserId) {
      return { ok: false, status: 401, error: 'Telegram auth not configured' }
    }
    const result = validateTelegramInitData(rawInitData, config.botToken, config.allowedUserId)
    if (!result.ok) {
      return { ok: false, status: result.error === 'Forbidden user' ? 403 : 401, error: result.error ?? 'Unauthorized' }
    }
    return { ok: true, mode: 'telegram' }
  }

  const reqHost = request.headers.get('host') ?? url.hostname
  const hasProxyHeader = PROXY_HEADERS.some((header) => request.headers.has(header))
  if (config.devLocalOnly && !hasProxyHeader && isLoopbackHost(config.host) && isLoopbackHost(reqHost)) {
    return { ok: true, mode: 'dev-local' }
  }

  return { ok: false, status: 401, error: 'Authentication required' }
}
