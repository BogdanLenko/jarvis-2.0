import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { buildAcpPromptBlocks, createAcpUpdateHandler } from '@/antigravity/acp/acp-events'
import type { IAcpModelInfo, IAcpRawClient, IAcpSessionUsage } from '@/antigravity/acp/acp-types'
import { listModelsFromAgyCli } from '@/antigravity/bridge/AntigravityProviderService'
import type { IAntigravityConfig } from '@/config/config-types'
import { validateAttachments } from '@/opencode/client'
import type { IOpenCodeBridge, IOpenCodeModelRef, IOpenCodeRunOptions, IOpenCodeRunResult } from '@/opencode/client/opencode-types'
import type { IThread, IThreadStore } from '@/threads/thread-types'

export interface IAntigravityBridgeDeps {
  client: IAcpRawClient; store: Pick<IThreadStore, 'setSessionId'>; config: IAntigravityConfig
  systemInstructions: string; settingsFilePath?: string
  getDynamicInstructions?: () => Promise<string | null>
  cliListModels?: () => Promise<IAcpModelInfo[]>
}

export class AntigravityBridge implements IOpenCodeBridge {
  private readonly loadedSessions = new Set<string>()
  private readonly sessionModels = new Map<string, string>()
  private readonly sessionUsage = new Map<string, IAcpSessionUsage>()
  private availableModels: IAcpModelInfo[] = []; private tierName?: string
  private defaultModelId?: string; private settingsLoaded = false

  constructor(private readonly deps: IAntigravityBridgeDeps) { this.defaultModelId = deps.config.model }
  getTierName(): string | undefined { return this.tierName }
  getDefaultModelId(): string | undefined { return this.defaultModelId }
  getSessionModelId(sessionId?: string | null): string | undefined { return (sessionId ? this.sessionModels.get(sessionId) : undefined) ?? this.defaultModelId }
  getSessionUsage(sessionId: string): IAcpSessionUsage | undefined { return this.sessionUsage.get(sessionId) }
  dispose(): void { this.deps.client.dispose() }

  async loadSettings(): Promise<void> {
    if (this.settingsLoaded || !this.deps.settingsFilePath) return
    this.settingsLoaded = true
    try {
      const parsed = JSON.parse(await readFile(this.deps.settingsFilePath, 'utf8')) as { defaultModelId?: unknown }
      if (typeof parsed.defaultModelId === 'string' && parsed.defaultModelId.trim()) this.defaultModelId = parsed.defaultModelId.trim()
    } catch { /* use env default */ }
  }

  async setDefaultModelId(modelId: string): Promise<void> {
    this.defaultModelId = modelId.trim(); this.settingsLoaded = true
    if (!this.deps.settingsFilePath) return
    await mkdir(dirname(this.deps.settingsFilePath), { recursive: true, mode: 0o700 })
    await writeFile(this.deps.settingsFilePath, JSON.stringify({ defaultModelId: this.defaultModelId }, null, 2), { encoding: 'utf8', mode: 0o600 })
  }

  async listModels(): Promise<IAcpModelInfo[]> {
    if (this.availableModels.length > 0) return this.availableModels
    const fetched = await (this.deps.cliListModels ? this.deps.cliListModels() : listModelsFromAgyCli(this.deps.config.binary))
    if (fetched.length > 0) this.availableModels = fetched
    return this.availableModels
  }

  async switchThreadModel(thread: IThread, model: IOpenCodeModelRef): Promise<string> {
    const { sessionId } = await this.ensureSession(thread)
    await this.deps.client.setModel(sessionId, model.id)
    this.sessionModels.set(sessionId, model.id)
    return sessionId
  }

  async runPrompt(options: IOpenCodeRunOptions): Promise<IOpenCodeRunResult> {
    await this.loadSettings()
    const files = await validateAttachments(options.attachments ?? [])
    const { sessionId } = await this.ensureSession(options.thread)
    const dynamicCtx = this.deps.getDynamicInstructions ? await this.deps.getDynamicInstructions().catch(() => null) : null
    const blocks = await buildAcpPromptBlocks(options.text, files, dynamicCtx)
    const runController = new AbortController(); let didTimeout = false
    const onExternalAbort = (): void => { runController.abort() }
    options.signal?.addEventListener('abort', onExternalAbort, { once: true })
    const timer = setTimeout(() => { didTimeout = true; runController.abort() }, this.deps.config.timeoutMs)
    const handler = createAcpUpdateHandler({
      onThinking: options.onThinking, onText: options.onText,
      onUsage: (usage) => { this.sessionUsage.set(sessionId, { ...usage, modelId: this.getSessionModelId(sessionId) }) },
    })
    try {
      const result = await this.deps.client.prompt(sessionId, blocks, (update) => handler.handle(update), runController.signal)
      if (result.usage) {
        const prev = this.sessionUsage.get(sessionId)
        this.sessionUsage.set(sessionId, {
          used: result.usage.totalTokens ?? prev?.used ?? 0, size: prev?.size || 1_048_576,
          modelId: this.getSessionModelId(sessionId),
          turnUsage: {
            inputTokens: result.usage.inputTokens ?? 0, outputTokens: result.usage.outputTokens ?? 0,
            cachedReadTokens: result.usage.cachedReadTokens ?? 0, cachedWriteTokens: result.usage.cachedWriteTokens ?? 0,
            thoughtTokens: result.usage.thoughtTokens ?? 0, totalTokens: result.usage.totalTokens ?? 0,
          },
        })
      }
      if (options.signal?.aborted || result.stopReason === 'cancelled') return { sessionId, status: 'interrupted', text: '' }
      if (didTimeout) return { sessionId, status: 'failed', text: '', errorMessage: 'Antigravity execution timed out' }
      return { sessionId, status: 'succeeded', text: handler.getText() }
    } catch (error: unknown) {
      if (options.signal?.aborted) return { sessionId, status: 'interrupted', text: '' }
      if (didTimeout) return { sessionId, status: 'failed', text: '', errorMessage: 'Antigravity execution timed out' }
      return { sessionId, status: 'failed', text: '', errorMessage: error instanceof Error ? error.message : String(error) }
    } finally { clearTimeout(timer); options.signal?.removeEventListener('abort', onExternalAbort) }
  }

  async runCompact(thread: IThread, signal?: AbortSignal): Promise<{ ok: boolean; errorMessage?: string }> {
    if (!thread.opencodeSessionId) return { ok: false, errorMessage: 'No active session' }
    try {
      const { sessionId } = await this.ensureSession(thread)
      await this.deps.client.prompt(sessionId, [{ type: 'text', text: '/compact' }], () => {}, signal)
      return { ok: true }
    } catch (error: unknown) { return { ok: false, errorMessage: error instanceof Error ? error.message : String(error) } }
  }

  forgetSession(sessionId: string): void {
    this.loadedSessions.delete(sessionId); this.sessionUsage.delete(sessionId); this.sessionModels.delete(sessionId)
    void this.deps.client.closeSession(sessionId).catch(() => undefined)
  }

  private async ensureSession(thread: IThread): Promise<{ sessionId: string; isNew: boolean }> {
    await this.loadSettings()
    if (thread.opencodeSessionId) {
      const existingId = thread.opencodeSessionId
      if (this.loadedSessions.has(existingId)) return { sessionId: existingId, isNew: false }
      try {
        await this.deps.client.resumeSession({ sessionId: existingId, cwd: thread.workspacePath, additionalDirectories: this.deps.config.extraDirs })
        this.loadedSessions.add(existingId)
        return { sessionId: existingId, isNew: false }
      } catch { this.loadedSessions.delete(existingId) }
    }
    const created = await this.deps.client.newSession({ cwd: thread.workspacePath, additionalDirectories: this.deps.config.extraDirs, systemPromptAppend: this.deps.systemInstructions })
    if (created.models?.availableModels?.length) this.availableModels = created.models.availableModels
    if (created._meta?.antigravity?.tier?.name) this.tierName = created._meta.antigravity.tier.name
    const sessionId = created.sessionId
    if (this.defaultModelId && this.defaultModelId !== created.models?.currentModelId) await this.deps.client.setModel(sessionId, this.defaultModelId)
    this.sessionModels.set(sessionId, this.defaultModelId ?? created.models?.currentModelId ?? '')
    await this.deps.store.setSessionId(thread.id, sessionId)
    thread.opencodeSessionId = sessionId; this.loadedSessions.add(sessionId)
    return { sessionId, isNew: true }
  }
}
