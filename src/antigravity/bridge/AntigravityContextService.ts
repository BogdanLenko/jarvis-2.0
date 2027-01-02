import type { AntigravityBridge } from '@/antigravity/bridge/AntigravityBridge'
import type {
  ICompactOptions,
  ICompactResult,
  ISessionContextService,
  ISessionUsageSnapshot,
} from '@/opencode/context/context-types'
import type { IThread, IThreadStore } from '@/threads/thread-types'

export interface IAntigravityContextServiceDeps {
  bridge: AntigravityBridge
  store: Pick<IThreadStore, 'setSessionId'>
}

export class AntigravityContextService implements ISessionContextService {
  readonly configuredMaxTokens = 0

  constructor(private readonly deps: IAntigravityContextServiceDeps) {}

  async getUsage(thread: IThread): Promise<ISessionUsageSnapshot | null> {
    const sessionId = thread.opencodeSessionId
    if (!sessionId) return null
    const usage = this.deps.bridge.getSessionUsage(sessionId)
    const contextWindow = usage?.size || 1_048_576
    const contextTokens = usage?.used ?? 0
    const turn = usage?.turnUsage
    const modelId = usage?.modelId ?? this.deps.bridge.getSessionModelId(sessionId)
    return {
      sessionId,
      ...(modelId ? { modelRef: `antigravity/${modelId}` } : {}),
      modelContextWindow: contextWindow,
      contextTokens,
      effectiveLimit: null,
      usagePercent: contextWindow > 0 ? Math.min(100, Math.round((contextTokens / contextWindow) * 100)) : null,
      sessionCostUsd: 0,
      sessionTokens: {
        input: turn?.inputTokens ?? contextTokens,
        output: turn?.outputTokens ?? 0,
        reasoning: turn?.thoughtTokens ?? 0,
        cacheRead: turn?.cachedReadTokens ?? 0,
        cacheWrite: turn?.cachedWriteTokens ?? 0,
      },
      wasJustCompacted: false,
      hasMessages: contextTokens > 0,
    }
  }

  async compactThread(thread: IThread, options: ICompactOptions = {}): Promise<ICompactResult> {
    const sessionId = thread.opencodeSessionId
    if (!sessionId) return { compacted: false, reason: 'no_session', beforeTokens: 0, effectiveLimit: null }
    if (!options.force) return { compacted: false, reason: 'below_threshold', beforeTokens: 0, effectiveLimit: null }
    const beforeTokens = this.deps.bridge.getSessionUsage(sessionId)?.used ?? 0
    options.onStart?.()
    const result = await this.deps.bridge.runCompact(thread, options.signal)
    if (!result.ok) {
      return { compacted: false, reason: 'failed', beforeTokens, effectiveLimit: null, ...(result.errorMessage ? { errorMessage: result.errorMessage } : {}) }
    }
    return { compacted: true, reason: 'compacted', beforeTokens, effectiveLimit: null }
  }

  async maybeAutoCompact(): Promise<ICompactResult> {
    return { compacted: false, reason: 'below_threshold', beforeTokens: 0, effectiveLimit: null }
  }

  async resetThreadSession(thread: IThread): Promise<boolean> {
    if (!thread.opencodeSessionId) return false
    const previousId = thread.opencodeSessionId
    await this.deps.store.setSessionId(thread.id, null)
    thread.opencodeSessionId = null
    this.deps.bridge.forgetSession(previousId)
    return true
  }
}
