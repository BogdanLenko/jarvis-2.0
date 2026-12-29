import type { OpenCodeClient } from '@opencode/client'
import type { IOpenCodeModelRef } from '@/opencode/client/opencode-types'
import type { IThread } from '@/threads/thread-types'

export interface ISessionTokenTotals {
  input: number
  output: number
  reasoning: number
  cacheRead: number
  cacheWrite: number
}

export interface ISessionUsageSnapshot {
  sessionId: string
  modelRef?: string
  modelContextWindow?: number
  contextTokens: number
  effectiveLimit: number | null
  usagePercent: number | null
  sessionCostUsd: number
  sessionTokens: ISessionTokenTotals
  wasJustCompacted: boolean
  hasMessages: boolean
  lastAssistantMessageId?: string
}

export type TCompactReason =
  | 'compacted'
  | 'no_session'
  | 'empty'
  | 'already_compacted'
  | 'below_threshold'
  | 'failed'

export interface ICompactResult {
  compacted: boolean
  reason: TCompactReason
  beforeTokens: number
  effectiveLimit: number | null
  errorMessage?: string
}

export interface ICompactOptions {
  signal?: AbortSignal
  force?: boolean
  onStart?: () => void
}

export interface ISessionContextClient {
  session: Pick<OpenCodeClient['session'], 'get' | 'compact'>
  message: Pick<OpenCodeClient['message'], 'list'>
  model?: Pick<OpenCodeClient['model'], 'list' | 'default'>
  experimental: {
    session: {
      wait: OpenCodeClient['experimental']['session']['wait']
    }
  }
}

export interface ISessionContextService {
  readonly configuredMaxTokens: number
  getUsage(thread: IThread): Promise<ISessionUsageSnapshot | null>
  compactThread(thread: IThread, options?: ICompactOptions): Promise<ICompactResult>
  maybeAutoCompact(thread: IThread, signal?: AbortSignal, onStart?: () => void): Promise<ICompactResult>
  resetThreadSession(thread: IThread): Promise<boolean>
}

export interface IModelLimitEntry {
  id: string
  modelID: string
  providerID: string
  contextLimit: number
}

export interface IModelLimitCache {
  loadedAt: number
  entries: IModelLimitEntry[]
}

export interface IInspectUsageOptions {
  fallbackModel?: IOpenCodeModelRef
  modelCache?: IModelLimitCache
  now?: () => number
}
