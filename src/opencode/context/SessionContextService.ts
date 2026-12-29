import type { IOpenCodeModelRef } from '@/opencode/client/opencode-types'
import { inspectSessionUsage } from '@/opencode/context/context-usage'
import type {
  ICompactOptions,
  ICompactResult,
  IModelLimitCache,
  ISessionContextClient,
  ISessionContextService,
  ISessionUsageSnapshot,
} from '@/opencode/context/context-types'
import type { IThread, IThreadStore } from '@/threads/thread-types'

const DEFAULT_TIMEOUT_MS = 120_000
const DEFAULT_WAIT_SLICE_MS = 60_000
const TRANSIENT_WAIT_RE = /timed out|timeout|headers timeout|socket connection was closed/i

function isTransientTimeout(error: unknown): boolean {
  const err = error instanceof Error ? error : null
  const cause = err && 'cause' in err ? err.cause : undefined
  const detail = [err ? err.message : String(error), cause instanceof Error ? cause.message : String(cause ?? '')].join(' ')
  return TRANSIENT_WAIT_RE.test(detail)
}

export interface ISessionContextServiceDeps {
  client: ISessionContextClient
  store: Pick<IThreadStore, 'setSessionId'>
  maxContextTokens: number
  timeoutMs?: number
  waitSliceMs?: number
  getDefaultModelRef?: () => IOpenCodeModelRef | undefined
  onSessionReset?: (sessionId: string) => void
  onError?: (error: unknown) => void
  now?: () => number
}

export class SessionContextService implements ISessionContextService {
  readonly configuredMaxTokens: number
  private readonly lastAttemptedAssistantId = new Map<string, string>()
  private readonly modelCache: IModelLimitCache = { loadedAt: 0, entries: [] }

  constructor(private readonly deps: ISessionContextServiceDeps) {
    this.configuredMaxTokens = deps.maxContextTokens
  }

  async getUsage(thread: IThread): Promise<ISessionUsageSnapshot | null> {
    if (!thread.opencodeSessionId) return null
    return inspectSessionUsage(this.deps.client, thread.opencodeSessionId, this.configuredMaxTokens, {
      fallbackModel: this.deps.getDefaultModelRef?.(),
      modelCache: this.modelCache,
      now: this.deps.now,
    })
  }

  async compactThread(thread: IThread, options: ICompactOptions = {}): Promise<ICompactResult> {
    const sessionId = thread.opencodeSessionId
    if (!sessionId) return { compacted: false, reason: 'no_session', beforeTokens: 0, effectiveLimit: null }
    let usage: ISessionUsageSnapshot
    try {
      usage = await this.getUsage(thread) as ISessionUsageSnapshot
    } catch (error: unknown) {
      return { compacted: false, reason: 'failed', beforeTokens: 0, effectiveLimit: null, errorMessage: error instanceof Error ? error.message : 'Failed to inspect session usage' }
    }
    if (!usage.hasMessages) return { compacted: false, reason: 'empty', beforeTokens: usage.contextTokens, effectiveLimit: usage.effectiveLimit }
    if (usage.wasJustCompacted) return { compacted: false, reason: 'already_compacted', beforeTokens: usage.contextTokens, effectiveLimit: usage.effectiveLimit }
    if (!options.force) {
      if (usage.effectiveLimit === null || usage.contextTokens < usage.effectiveLimit) {
        return { compacted: false, reason: 'below_threshold', beforeTokens: usage.contextTokens, effectiveLimit: usage.effectiveLimit }
      }
      if (usage.lastAssistantMessageId && this.lastAttemptedAssistantId.get(sessionId) === usage.lastAssistantMessageId) {
        return { compacted: false, reason: 'below_threshold', beforeTokens: usage.contextTokens, effectiveLimit: usage.effectiveLimit }
      }
      if (usage.lastAssistantMessageId) this.lastAttemptedAssistantId.set(sessionId, usage.lastAssistantMessageId)
    }
    try {
      options.onStart?.()
      await this.deps.client.session.compact({ sessionID: sessionId, delivery: 'queue' })
      await this.waitForCompactIdle(sessionId, options.signal)
      if (options.signal?.aborted) {
        return { compacted: false, reason: 'failed', beforeTokens: usage.contextTokens, effectiveLimit: usage.effectiveLimit, errorMessage: 'Compaction cancelled' }
      }
      return { compacted: true, reason: 'compacted', beforeTokens: usage.contextTokens, effectiveLimit: usage.effectiveLimit }
    } catch (error: unknown) {
      return { compacted: false, reason: 'failed', beforeTokens: usage.contextTokens, effectiveLimit: usage.effectiveLimit, errorMessage: error instanceof Error ? error.message : 'Compaction failed' }
    }
  }

  async maybeAutoCompact(thread: IThread, signal?: AbortSignal, onStart?: () => void): Promise<ICompactResult> {
    if (this.configuredMaxTokens <= 0 || !thread.opencodeSessionId) {
      return { compacted: false, reason: 'below_threshold', beforeTokens: 0, effectiveLimit: null }
    }
    try {
      return await this.compactThread(thread, { signal, force: false, onStart })
    } catch (error: unknown) {
      this.deps.onError?.(error)
      return {
        compacted: false,
        reason: 'failed',
        beforeTokens: 0,
        effectiveLimit: this.configuredMaxTokens,
        errorMessage: error instanceof Error ? error.message : 'Auto-compaction failed',
      }
    }
  }

  async resetThreadSession(thread: IThread): Promise<boolean> {
    if (!thread.opencodeSessionId) return false
    const previousId = thread.opencodeSessionId
    await this.deps.store.setSessionId(thread.id, null)
    thread.opencodeSessionId = null
    this.lastAttemptedAssistantId.delete(previousId)
    this.deps.onSessionReset?.(previousId)
    return true
  }

  private async waitForCompactIdle(sessionId: string, externalSignal?: AbortSignal): Promise<void> {
    const controller = new AbortController()
    const onExternalAbort = () => { controller.abort() }
    externalSignal?.addEventListener('abort', onExternalAbort, { once: true })
    const timeoutMs = this.deps.timeoutMs ?? DEFAULT_TIMEOUT_MS
    const sliceMs = this.deps.waitSliceMs ?? DEFAULT_WAIT_SLICE_MS
    const timer = setTimeout(() => { controller.abort() }, timeoutMs)
    try {
      while (!controller.signal.aborted) {
        const slice = new AbortController()
        let sliceExpired = false
        const onAbort = () => { slice.abort() }
        controller.signal.addEventListener('abort', onAbort, { once: true })
        const sliceTimer = setTimeout(() => { sliceExpired = true; slice.abort() }, sliceMs)
        try {
          await this.deps.client.experimental.session.wait({ sessionID: sessionId }, { signal: slice.signal })
          if (sliceExpired && !controller.signal.aborted) continue
          return
        } catch (error: unknown) {
          if (controller.signal.aborted) return
          if (sliceExpired) continue
          if (isTransientTimeout(error)) { await new Promise((resolve) => setTimeout(resolve, 50)); continue }
          throw error
        } finally { clearTimeout(sliceTimer); controller.signal.removeEventListener('abort', onAbort) }
      }
    } finally { clearTimeout(timer); externalSignal?.removeEventListener('abort', onExternalAbort) }
  }
}
