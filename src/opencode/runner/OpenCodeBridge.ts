import type { IOpenCodeConfig } from '@/config/config-types'
import { validateAttachments } from '@/opencode/client/attachments'
import type {
  IOpenCodeBridge,
  IOpenCodeModelRef,
  IOpenCodeRawClient,
  IOpenCodeRunOptions,
  IOpenCodeRunResult,
} from '@/opencode/client/opencode-types'
import { watchSessionEvents, type IPermissionAskedEvent } from '@/opencode/runner/event-watcher'
import { extractReplyAfterReceipt } from '@/opencode/runner/extract-reply'
import type { IThread, IThreadStore } from '@/threads/thread-types'

const INSTRUCTION_ENTRY_KEY = 'jarvis-telegram'
const HUB_CONTEXT_ENTRY_KEY = 'jarvis-hub-context'

export interface IOpenCodeBridgeDeps {
  client: IOpenCodeRawClient
  store: Pick<IThreadStore, 'setSessionId'>
  config: Pick<IOpenCodeConfig, 'baseUrl' | 'model' | 'agent' | 'timeoutMs' | 'reconnectMs'>
  systemInstructions: string
  getDynamicInstructions?: () => Promise<string | null>
  onPermissionAsked?: (request: IPermissionAskedEvent, thread: IThread) => Promise<void>
}

export class OpenCodeBridge implements IOpenCodeBridge {
  private readonly configuredSessions = new Set<string>()
  private defaultModel?: IOpenCodeModelRef

  constructor(private readonly deps: IOpenCodeBridgeDeps) {
    this.defaultModel = deps.config.model
  }

  setDefaultModel(model: IOpenCodeModelRef): void {
    this.defaultModel = model
  }

  getDefaultModel(): IOpenCodeModelRef | undefined {
    return this.defaultModel
  }

  async switchThreadModel(thread: IThread, model: IOpenCodeModelRef): Promise<string> {
    const { sessionId, isNew } = await this.ensureSession(thread)
    await this.configureSession(sessionId, isNew)
    await this.deps.client.session.switchModel({ sessionID: sessionId, model })
    return sessionId
  }

  async runPrompt(options: IOpenCodeRunOptions): Promise<IOpenCodeRunResult> {
    const files = await validateAttachments(options.attachments ?? [])
    const { sessionId, isNew } = await this.ensureSession(options.thread)
    await this.configureSession(sessionId, isNew)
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

    const watcher = watchSessionEvents(this.deps.client, {
      sessionId, workspacePath: options.thread.workspacePath, signal: waitController.signal,
      onThinking: options.onThinking, onText: options.onText,
      onPermissionAsked: this.deps.onPermissionAsked ? (request) => this.deps.onPermissionAsked!(request, options.thread) : undefined,
    })

    try {
      await watcher.ready
      const receipt = await this.deps.client.session.prompt({
        sessionID: sessionId, text: options.text, ...(files.length > 0 ? { files } : {}), delivery: 'queue', resume: true,
      })
      await this.deps.client.experimental.session.wait({ sessionID: sessionId }, { signal: waitController.signal }).catch((error: unknown) => {
        if (!waitController.signal.aborted) throw error
      })

      watcher.stop()
      const summary = await watcher.done
      if (options.signal?.aborted) return { sessionId, status: 'interrupted', text: '' }
      if (didTimeout) return { sessionId, status: 'failed', text: '', errorMessage: 'OpenCode execution timed out' }
      const reply = await extractReplyAfterReceipt(this.deps.client, sessionId, receipt.id, summary.outcome, summary.errorMessage)
      return { sessionId, ...reply }
    } finally {
      clearTimeout(timer)
      options.signal?.removeEventListener('abort', onExternalAbort)
      watcher.stop()
      await watcher.done.catch(() => undefined)
    }
  }

  private async ensureSession(thread: IThread): Promise<{ sessionId: string; isNew: boolean }> {
    if (thread.opencodeSessionId) return { sessionId: thread.opencodeSessionId, isNew: false }
    const created = await this.deps.client.session.create({
      title: thread.title,
      location: { directory: thread.workspacePath },
      ...(this.deps.config.agent ? { agent: this.deps.config.agent } : {}),
      ...(this.defaultModel ? { model: this.defaultModel } : {}),
    })
    await this.deps.store.setSessionId(thread.id, created.id)
    thread.opencodeSessionId = created.id
    return { sessionId: created.id, isNew: true }
  }

  private async configureSession(sessionId: string, isNew: boolean): Promise<void> {
    if (this.configuredSessions.has(sessionId)) return
    if (isNew && this.defaultModel) {
      await this.deps.client.session.switchModel({ sessionID: sessionId, model: this.defaultModel })
    }
    if (isNew && this.deps.config.agent) {
      await this.deps.client.session.switchAgent({ sessionID: sessionId, agent: this.deps.config.agent })
    }
    await this.deps.client.experimental.session.instructions.entry.put({
      sessionID: sessionId,
      key: INSTRUCTION_ENTRY_KEY,
      value: this.deps.systemInstructions,
    })
    this.configuredSessions.add(sessionId)
  }

  private async syncDynamicInstructions(sessionId: string): Promise<void> {
    if (!this.deps.getDynamicInstructions) return
    try {
      const value = await this.deps.getDynamicInstructions()
      if (!value) return
      await this.deps.client.experimental.session.instructions.entry.put({
        sessionID: sessionId, key: HUB_CONTEXT_ENTRY_KEY, value,
      })
    } catch { /* dynamic context is best-effort */ }
  }
}
