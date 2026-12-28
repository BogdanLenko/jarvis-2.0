import { randomBytes } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import { join, normalize, resolve, sep } from 'node:path'
import {
  authorizeHubRequest, buildClearSessionCookie, buildSessionCookie, createSessionToken,
  getClientIp, LoginRateLimiter, shouldUseSecureCookie, verifyAdminCredentials,
} from '@/hub/auth'
import type { IHubConfig, IHubDependencies } from '@/hub/hub-types'
import { handleFilesRoute, handleLabRoute, handleWorkspaceRoute } from '@/hub/routes'
import { HubEventBus, startHubWatcher, type IHubDeepLinkTarget, type IHubSyncEvent, type IHubUiContext, type THubSyncTopic } from '@/hub/sync'
import { guessMimeType, ProjectsService } from '@/hub/workspace'

export interface IHubServerHandle {
  url: string; port: number
  emit: (event: Omit<IHubSyncEvent, 'ts'>) => void
  getUiContext: () => IHubUiContext | null
  getRecentTargets: (sinceTs: number) => IHubDeepLinkTarget[]
  stop(): void
}

const APP_CSP = "default-src 'self'; script-src 'self' blob: https://telegram.org; worker-src 'self' blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: blob:; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self'; frame-ancestors 'self' https://web.telegram.org https://*.telegram.org"

function withSecurityHeaders(response: Response): Response {
  const headers = new Headers(response.headers)
  if (!headers.has('x-content-type-options')) headers.set('x-content-type-options', 'nosniff')
  if (!headers.has('referrer-policy')) headers.set('referrer-policy', 'no-referrer')
  if (!headers.has('permissions-policy')) headers.set('permissions-policy', 'camera=(), microphone=(), geolocation=()')
  if (!headers.has('content-security-policy')) headers.set('content-security-policy', APP_CSP)
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
}

function inferTopic(pathname: string): THubSyncTopic | null {
  if (pathname === '/api/projects') return 'projects'
  if (pathname.startsWith('/api/files') || pathname.startsWith('/api/lab')) return 'files'
  if (pathname.startsWith('/api/boards') || pathname === '/api/board') return 'board'
  if (pathname.startsWith('/api/study')) return 'study'
  if (pathname.startsWith('/api/tasks')) return 'tasks'
  if (pathname.startsWith('/api/prefs')) return 'prefs'
  return null
}

function json(data: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...extraHeaders } })
}

async function serveStatic(webDistDir: string, pathname: string): Promise<Response> {
  const safeRel = normalize(pathname === '/' ? 'index.html' : pathname).replace(/^[/\\]+/, '')
  const candidate = resolve(webDistDir, safeRel)
  if (candidate !== webDistDir && !candidate.startsWith(`${webDistDir}${sep}`)) return new Response('Forbidden', { status: 403 })
  try {
    if ((await stat(candidate)).isFile()) return new Response(await readFile(candidate), { headers: { 'content-type': guessMimeType(candidate) } })
  } catch { /* fall through to SPA index */ }
  try {
    return new Response(await readFile(join(webDistDir, 'index.html')), { headers: { 'content-type': 'text/html; charset=utf-8' } })
  } catch {
    return new Response('Frontend build not found. Run: bun run web:build', { status: 404 })
  }
}

export function createHubServer(deps: IHubDependencies): IHubServerHandle {
  const config: IHubConfig = {
    ...deps.config,
    sessionSecret: deps.config.sessionSecret || randomBytes(32).toString('hex'),
    sessionTtlSec: deps.config.sessionTtlSec ?? 168 * 3600,
  }
  const webLoginEnabled = Boolean(config.adminUser && config.adminPassword)
  const loginLimiter = new LoginRateLimiter()
  const projects = new ProjectsService(config.workspacesDir)
  const bus = new HubEventBus(projects.hubDir)
  const stopWatcher = startHubWatcher(projects.hubDir, bus, (message) => { deps.logger?.error(message) })

  const handleRequest = async (request: Request): Promise<Response> => {
    const url = new URL(request.url)
    if (!url.pathname.startsWith('/api/')) return serveStatic(config.webDistDir, url.pathname)
    if (url.pathname === '/api/health') return json({ ok: true })
    if (url.pathname === '/api/auth/status' && request.method === 'GET') {
      const auth = authorizeHubRequest(request, url, config)
      if (!auth.ok && (request.headers.has('x-telegram-init-data') || url.searchParams.has('initData'))) {
        deps.logger?.error(`Telegram Mini App auth rejected: ${auth.error}`)
      }
      return json({ authenticated: auth.ok, mode: auth.ok ? auth.mode : null, webLoginEnabled })
    }
    if (url.pathname === '/api/auth/login' && request.method === 'POST') {
      if (!webLoginEnabled) return json({ error: 'Web login is not configured' }, 403)
      const ip = getClientIp(request)
      const limit = loginLimiter.check(ip)
      if (!limit.allowed) return json({ error: 'Too many login attempts', retryAfterSec: limit.retryAfterSec }, 429, { 'retry-after': String(limit.retryAfterSec) })
      const body = (await request.json().catch(() => null)) as { username?: unknown; password?: unknown } | null
      const user = typeof body?.username === 'string' ? body.username : ''
      const pass = typeof body?.password === 'string' ? body.password : ''
      if (!verifyAdminCredentials(user, pass, config)) { loginLimiter.recordFailure(ip); return json({ error: 'Invalid credentials' }, 401) }
      loginLimiter.reset(ip)
      const token = createSessionToken(config.adminUser!, config.sessionSecret!, config.sessionTtlSec!)
      return json({ ok: true, mode: 'session' }, 200, { 'set-cookie': buildSessionCookie(token, config.sessionTtlSec!, shouldUseSecureCookie(request, config)) })
    }
    if (url.pathname === '/api/auth/logout' && request.method === 'POST') {
      return json({ ok: true }, 200, { 'set-cookie': buildClearSessionCookie(shouldUseSecureCookie(request, config)) })
    }
    const auth = authorizeHubRequest(request, url, config)
    if (!auth.ok) return json({ error: auth.error }, auth.status)
    if (url.pathname === '/api/events' && request.method === 'GET') return bus.createSseResponse(request.signal)
    if (url.pathname === '/api/hub/context' && request.method === 'GET') return json({ context: bus.getUiContext() })
    if (url.pathname === '/api/hub/context' && request.method === 'POST') {
      const body = (await request.json().catch(() => null)) as Partial<IHubUiContext> | null
      if (!body || typeof body.activeTab !== 'string') return json({ error: 'Invalid UI context' }, 400)
      const saved = await bus.setUiContext({
        activeTab: body.activeTab,
        activeProject: typeof body.activeProject === 'string' ? body.activeProject : null,
        activeFilePath: typeof body.activeFilePath === 'string' ? body.activeFilePath : null,
        activeFileKind: typeof body.activeFileKind === 'string' ? body.activeFileKind : null,
        activeBoardId: typeof body.activeBoardId === 'string' ? body.activeBoardId : null,
        activeStudyDeck: typeof body.activeStudyDeck === 'string' ? body.activeStudyDeck : null,
        runtimeError: typeof body.runtimeError === 'string' ? body.runtimeError.slice(0, 300) : null,
      })
      return json({ ok: true, context: saved })
    }
    try {
      const response = (await handleFilesRoute(request, url, projects, { ...deps, config }))
        ?? (await handleLabRoute(request, url, projects, { ...deps, config }))
        ?? (await handleWorkspaceRoute(request, url, projects, { ...deps, config }))
      if (response && response.ok && request.method !== 'GET') {
        const topic = inferTopic(url.pathname)
        if (topic) bus.emit({ topic })
      }
      return response ?? json({ error: 'Not found' }, 404)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Internal server error'
      deps.logger?.error(`Hub API error ${url.pathname}: ${message}`)
      const status = /invalid|escape|symlink|missing|cannot delete/i.test(message) ? 400 : /ENOENT/.test(message) ? 404 : 500
      return json({ error: message }, status)
    }
  }

  const server = Bun.serve({
    hostname: config.host,
    port: config.port,
    idleTimeout: 120,
    fetch: async (request) => withSecurityHeaders(await handleRequest(request)),
  })
  const actualPort = server.port ?? config.port
  const url = `http://${config.host}:${actualPort}`
  deps.logger?.info(`Workspace hub listening on ${url}`)
  return {
    url, port: actualPort, emit: (event) => bus.emit(event),
    getUiContext: () => bus.getUiContext(), getRecentTargets: (sinceTs) => bus.getRecentTargets(sinceTs),
    stop: () => { stopWatcher(); server.stop(true) },
  }
}
