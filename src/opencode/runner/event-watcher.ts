import type { OpenCodeEvent } from '@opencode/client'
import type { IOpenCodeRawClient, TOpenCodeOutcome } from '@/opencode/client/opencode-types'

export interface IPermissionAskedEvent {
  requestId: string
  sessionId: string
  action: string
  resources: string[]
  message?: string
}

export interface IEventWatchOptions {
  sessionId: string
  workspacePath: string
  signal?: AbortSignal
  onThinking?: (status: string) => void
  onText?: (markdown: string) => void
  onPermissionAsked?: (request: IPermissionAskedEvent) => Promise<void>
}

export interface IEventWatchSummary {
  outcome?: TOpenCodeOutcome
  errorMessage?: string
  dropped: boolean
}

export interface IEventWatcher {
  ready: Promise<void>
  done: Promise<IEventWatchSummary>
  stop(): void
}

const WATCHED_TYPES = [
  'session.inbox.delivered',
  'session.text.started',
  'session.text.delta',
  'session.text.ended',
  'session.reasoning.started',
  'session.reasoning.delta',
  'session.tool.called',
  'session.tool.progress',
  'session.execution.succeeded',
  'session.execution.failed',
  'session.execution.interrupted',
  'permission.asked',
] as const satisfies ReadonlyArray<Exclude<OpenCodeEvent['type'], 'server.connected'>>

function matchesTarget(event: OpenCodeEvent, sessionId: string, workspacePath: string): boolean {
  if (!('data' in event) || typeof event.data !== 'object' || event.data === null) return false
  if (!('sessionID' in event.data) || event.data.sessionID !== sessionId) return false
  if ('location' in event && event.location && event.location.directory !== workspacePath) return false
  return true
}

function renderSegments(order: string[], segments: Map<string, string>): string {
  return order.map((key) => segments.get(key) ?? '').filter((part) => part.length > 0).join('\n\n')
}

export function watchSessionEvents(client: IOpenCodeRawClient, options: IEventWatchOptions): IEventWatcher {
  const controller = new AbortController()
  const onExternalAbort = () => { controller.abort() }
  options.signal?.addEventListener('abort', onExternalAbort, { once: true })

  let isConnected = false
  let resolveReady = () => {}
  let rejectReady = (_error: unknown) => {}
  const ready = new Promise<void>((resolve, reject) => {
    resolveReady = resolve
    rejectReady = reject
  })

  const segmentOrder: string[] = []
  const segments = new Map<string, string>()
  const summary: IEventWatchSummary = { dropped: false }

  const appendSegment = (key: string, value: string, replace: boolean) => {
    if (!segments.has(key)) segmentOrder.push(key)
    segments.set(key, replace ? value : `${segments.get(key) ?? ''}${value}`)
    const combined = renderSegments(segmentOrder, segments)
    if (combined.length > 0) options.onText?.(combined)
  }

  const handlePermission = async (request: IPermissionAskedEvent) => {
    if (options.onPermissionAsked) {
      await options.onPermissionAsked(request)
      return
    }
    await client.permission.reply({
      sessionID: options.sessionId,
      requestID: request.requestId,
      decision: 'reject',
      message: 'Permission approval is not enabled yet',
    })
  }

  const done = (async (): Promise<IEventWatchSummary> => {
    try {
      const stream = client.event.subscribe({ types: WATCHED_TYPES, signal: controller.signal })
      for await (const event of stream) {
        if (controller.signal.aborted) break
        if (event.type === 'server.connected') {
          if (!isConnected) { isConnected = true; resolveReady() }
          continue
        }
        if (!matchesTarget(event, options.sessionId, options.workspacePath)) continue
        if (event.type === 'session.reasoning.started' || event.type === 'session.reasoning.delta') {
          options.onThinking?.('Анализирую задачу...')
        } else if (event.type === 'session.tool.called') {
          options.onThinking?.(`Выполняю инструмент: ${event.data.id}...`)
        } else if (event.type === 'session.text.delta') {
          appendSegment(`${event.data.assistantMessageID}:${event.data.ordinal}`, event.data.delta, false)
        } else if (event.type === 'session.text.ended') {
          appendSegment(`${event.data.assistantMessageID}:${event.data.ordinal}`, event.data.text, true)
        } else if (event.type === 'session.execution.succeeded') {
          summary.outcome = 'succeeded'
        } else if (event.type === 'session.execution.failed') {
          summary.outcome = 'failed'
          summary.errorMessage = event.data.error.message
        } else if (event.type === 'session.execution.interrupted') {
          summary.outcome = 'interrupted'
        } else if (event.type === 'permission.asked') {
          await handlePermission({
            requestId: event.data.id,
            sessionId: event.data.sessionID,
            action: event.data.action,
            resources: [...event.data.resources],
            ...(event.data.message ? { message: event.data.message } : {}),
          }).catch(() => {})
        }
      }
      if (!isConnected && !controller.signal.aborted) {
        rejectReady(new Error('OpenCode event stream closed before server.connected'))
      }
    } catch (error: unknown) {
      if (!controller.signal.aborted) {
        summary.dropped = true
        if (!isConnected) rejectReady(error)
      }
    } finally {
      options.signal?.removeEventListener('abort', onExternalAbort)
    }
    return summary
  })()

  return {
    ready,
    done,
    stop: () => { controller.abort() },
  }
}
