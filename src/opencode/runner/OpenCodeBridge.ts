import type { IOpenCodeConfig } from '@/config/config-types'
import { isTransientTransportError, validateAttachments, withTransientRetry } from '@/opencode/client'
import type { IOpenCodeBridge, IOpenCodeModelRef, IOpenCodeRawClient, IOpenCodeRunOptions, IOpenCodeRunResult } from '@/opencode/client/opencode-types'
import { watchSessionEvents, type IEventWatcher, type IPermissionAskedEvent } from '@/opencode/runner/event-watcher'
import { extractReplyAfterReceipt } from '@/opencode/runner/extract-reply'
import type { IThread, IThreadStore } from '@/threads/thread-types'

const INSTRUCTION_ENTRY_KEY = 'jarvis-telegram'
const HUB_CONTEXT_ENTRY_KEY = 'jarvis-hub-context'
const WAIT_SLICE_MS = 120_000
const DEFAULT_RETRY_BASE_MS = 500
const MAX_RETRY_ATTEMPTS = 8

export interface IOpenCodeBridgeDeps {
  client: IOpenCodeRawClient
  store: Pick<IThreadStore, 'setSessionId'>
  config: Pick<IOpenCodeConfig, 'baseUrl' | 'model' | 'agent' | 'timeoutMs' | 'reconnectMs'>
  systemInstructions: string
  waitSliceMs?: number
  retryBaseDelayMs?: number
  getDynamicInstructions?: () => Promise<string | null>
  onPermissionAsked?: (request: IPermissionAskedEvent, thread: IThread) => Promise<void>
}

export class OpenCodeBridge implements IOpenCodeBridge {
  private readonly configuredSessions = new Set<string>()
  private defaultModel?: IOpenCodeModelRef

  constructor(private readonly deps: IOpenCodeBridgeDeps) {
    this.defaultModel = deps.config.model
  }

  setDefaultModel(model: IOpenCodeModelRef): void { this.defaultModel = model }
  getDefaultModel(): IOpenCodeModelRef | undefined { return this.defaultModel }
  forgetSession(sessionId: string): void { this.configuredSessions.delete(sessionId) }

  private retry<T>(fn: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    const baseDelayMs = this.deps.retryBaseDelayMs ?? DEFAULT_RETRY_BASE_MS
    return withTransientRetry(fn, { maxAttempts: MAX_RETRY_ATTEMPTS, baseDelayMs, maxDelayMs: 3_000, signal })
  }

  async switchThreadModel(thread: IThread, model: IOpenCodeModelRef): Promise<string> {
    const { sessionId, isNew } = await this.ensureSession(thread)
    await this.configureSession(sessionId, isNew)
    await this.retry(() => this.deps.client.session.switchModel({ sessionID: sessionId, model }))
    return sessionId
  }

  async runPrompt(options: IOpenCodeRunOptions): Promise<IOpenCodeRunResult> {
    const files = await validateAttachments(options.attachments ?? [])
    const { sessionId, isNew } = await this.ensureSession(options.thread, options.signal)
    await this.configureSession(sessionId, isNew, options.signal)
    await this.syncDynamicInstructions(sessionId)

    const waitController = new AbortController()
    let didTimeout = false
    const sendInterrupt = () => {
      void this.deps.client.session.interrupt({ sessionID: sessionId, resume: false }).catch(() => {})
      waitController.abort()
    }
    const onExternalAbort = () => { sendInterrupt() }
    options.signal?.addEventListener('abort', onExternalAbort, { once: true })
    const timer = setTimeout(() => { didTimeout = true; sendInterrupt() }, this.deps.config.timeoutMs)
    let watcher: IEventWatcher | null = null
    try {
      watcher = await this.retry(async () => {
        const next = watchSessionEvents(this.deps.client, {
          sessionId, workspacePath: options.thread.workspacePath, signal: waitController.signal,
          onThinking: options.onThinking, onText: options.onText,
          onPermissionAsked: this.deps.onPermissionAsked ? (request) => this.deps.onPermissionAsked!(request, options.thread) : undefined,
        })
        try { await next.ready; return next } catch (err) { next.stop(); await next.done.catch(() => undefined); throw err }
      }, waitController.signal)
      const receipt = await this.retry(() => this.deps.client.session.prompt({
        sessionID: sessionId, text: options.text, ...(files.length > 0 ? { files } : {}), delivery: 'queue', resume: true,
      }), waitController.signal)
      await this.waitForSessionIdle(sessionId, waitController.signal)
      watcher.stop()
      const summary = await watcher.done
      if (options.signal?.aborted) return { sessionId, status: 'interrupted', text: '' }
      if (didTimeout) return { sessionId, status: 'failed', text: '', errorMessage: 'OpenCode execution timed out' }
      const reply = await this.retry(() => extractReplyAfterReceipt(this.deps.client, sessionId, receipt.id, summary.outcome, summary.errorMessage), options.signal)
      return { sessionId, ...reply }
    } finally {
      clearTimeout(timer)
      options.signal?.removeEventListener('abort', onExternalAbort)
      watcher?.stop()
      await watcher?.done.catch(() => undefined)
    }
  }

  private async waitForSessionIdle(sessionId: string, signal: AbortSignal): Promise<void> {
    const sliceMs = this.deps.waitSliceMs ?? WAIT_SLICE_MS
    const baseDelayMs = this.deps.retryBaseDelayMs ?? DEFAULT_RETRY_BASE_MS
    let transientAttempt = 0
    while (!signal.aborted) {
      const slice = new AbortController()
      let sliceExpired = false
      const onAbort = () => { slice.abort() }
      signal.addEventListener('abort', onAbort, { once: true })
      const sliceTimer = setTimeout(() => { sliceExpired = true; slice.abort() }, sliceMs)
      try {
        await this.deps.client.experimental.session.wait({ sessionID: sessionId }, { signal: slice.signal })
        transientAttempt = 0
        if (sliceExpired && !signal.aborted) continue
        return
      } catch (error: unknown) {
        if (signal.aborted) return
        if (sliceExpired) { transientAttempt = 0; continue }
        if (isTransientTransportError(error)) {
          transientAttempt += 1
          await new Promise((resolve) => setTimeout(resolve, Math.min(2_000, baseDelayMs * transientAttempt)))
          continue
        }
        throw error
      } finally { clearTimeout(sliceTimer); signal.removeEventListener('abort', onAbort) }
    }
  }

  private async ensureSession(thread: IThread, signal?: AbortSignal): Promise<{ sessionId: string; isNew: boolean }> {
    if (thread.opencodeSessionId) return { sessionId: thread.opencodeSessionId, isNew: false }
    const created = await this.retry(() => this.deps.client.session.create({
      title: thread.title, location: { directory: thread.workspacePath },
      ...(this.deps.config.agent ? { agent: this.deps.config.agent } : {}),
      ...(this.defaultModel ? { model: this.defaultModel } : {}),
    }), signal)
    await this.deps.store.setSessionId(thread.id, created.id)
    thread.opencodeSessionId = created.id
    return { sessionId: created.id, isNew: true }
  }

  private async configureSession(sessionId: string, isNew: boolean, signal?: AbortSignal): Promise<void> {
    if (this.configuredSessions.has(sessionId)) return
    if (isNew && this.defaultModel) await this.retry(() => this.deps.client.session.switchModel({ sessionID: sessionId, model: this.defaultModel! }), signal)
    if (isNew && this.deps.config.agent) await this.retry(() => this.deps.client.session.switchAgent({ sessionID: sessionId, agent: this.deps.config.agent! }), signal)
    await this.retry(() => this.deps.client.experimental.session.instructions.entry.put({ sessionID: sessionId, key: INSTRUCTION_ENTRY_KEY, value: this.deps.systemInstructions }), signal)
    this.configuredSessions.add(sessionId)
  }

  private async syncDynamicInstructions(sessionId: string): Promise<void> {
    if (!this.deps.getDynamicInstructions) return
    try {
      const value = await this.deps.getDynamicInstructions()
      if (!value) return
      await this.deps.client.experimental.session.instructions.entry.put({ sessionID: sessionId, key: HUB_CONTEXT_ENTRY_KEY, value })
    } catch { /* dynamic context is best-effort */ }
  }
}
