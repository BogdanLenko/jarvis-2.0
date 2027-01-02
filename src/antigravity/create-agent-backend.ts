import { join } from 'node:path'
import { AcpProcessClient } from '@/antigravity/acp'
import { AntigravityBridge, AntigravityContextService, AntigravityProviderService } from '@/antigravity/bridge'
import type { IConfig } from '@/config/config-types'
import { createOpenCodeClient, type IOpenCodeBridge, type IOpenCodeRawClient } from '@/opencode/client'
import { ensureDefaultCompactionConfig, SessionContextService, type ISessionContextService } from '@/opencode/context'
import { OpenCodeProviderService, type IOpenCodeProviderService } from '@/opencode/providers'
import { OpenCodeBridge } from '@/opencode/runner'
import { DEFAULT_SYSTEM_INSTRUCTIONS } from '@/opencode/runtime'
import type { IApprovalStore } from '@/storage/approvals'
import type { ITelegramApi } from '@/telegram/api/types'
import { ApprovalController } from '@/telegram/approvals'
import type { IThreadStore } from '@/threads/thread-types'

export interface IAgentBackendBundle {
  bridge: IOpenCodeBridge
  providerService: IOpenCodeProviderService
  contextService?: ISessionContextService
  approvals?: ApprovalController
  openCodeClient?: IOpenCodeRawClient & { location: { reload(): Promise<unknown> } }
  dispose: () => void
}

export interface ICreateAgentBackendDeps {
  config: IConfig
  api: ITelegramApi
  threads: IThreadStore
  approvalStore: IApprovalStore
  logger: { info(message: string): void; error(message: string): void }
  getDynamicInstructions: () => Promise<string | null>
  overrideBridge?: IOpenCodeBridge
  overrideProviderService?: IOpenCodeProviderService
  createOpenCode?: typeof createOpenCodeClient
}

export async function createAgentBackend(deps: ICreateAgentBackendDeps): Promise<IAgentBackendBundle> {
  const { config, api, threads, approvalStore, logger, getDynamicInstructions } = deps
  const useAntigravity = config.agentBackend === 'antigravity' && !deps.overrideBridge && !deps.overrideProviderService

  if (useAntigravity) {
    const client = new AcpProcessClient(config.antigravity)
    const bridge = new AntigravityBridge({
      client,
      store: threads,
      config: config.antigravity,
      systemInstructions: DEFAULT_SYSTEM_INSTRUCTIONS,
      settingsFilePath: join(config.workspacesDir, 'hub', 'antigravity-settings.json'),
      getDynamicInstructions,
    })
    await bridge.loadSettings()
    const providerService = new AntigravityProviderService({ bridge, binary: config.antigravity.binary })
    const contextService = new AntigravityContextService({ bridge, store: threads })
    logger.info(`Agent backend: antigravity (${config.antigravity.binary}${config.antigravity.model ? `, model=${config.antigravity.model}` : ''})`)
    return { bridge, providerService, contextService, dispose: () => { bridge.dispose() } }
  }

  const createOpenCode = deps.createOpenCode ?? createOpenCodeClient
  const openCodeClient = (!deps.overrideBridge || !deps.overrideProviderService) ? createOpenCode(config.opencode) : undefined
  if (config.opencode.configPath) {
    const updated = await ensureDefaultCompactionConfig(config.opencode.configPath).catch((err: unknown) => {
      logger.error(`Compaction config init failed: ${err instanceof Error ? err.message : String(err)}`)
      return false
    })
    if (updated) await openCodeClient?.location.reload().catch(() => undefined)
  }
  const approvals = openCodeClient ? new ApprovalController({ api, store: approvalStore, client: openCodeClient, chatId: config.allowedUserId, onError: (err) => logger.error(err instanceof Error ? err.message : String(err)) }) : undefined
  const defaultBridge = deps.overrideBridge ? undefined : new OpenCodeBridge({
    client: openCodeClient!, store: threads, config: config.opencode, systemInstructions: DEFAULT_SYSTEM_INSTRUCTIONS,
    getDynamicInstructions,
    onPermissionAsked: approvals
      ? (request, thread) => approvals.onPermissionAsked(request, thread)
      : async (request) => { logger.info(`Auto-rejected OpenCode permission ${request.requestId}`) },
  })
  const bridge = deps.overrideBridge ?? defaultBridge!
  const providerService = deps.overrideProviderService ?? new OpenCodeProviderService({
    client: openCodeClient!, configPath: config.opencode.configPath, isClone: config.isClone,
    getDefaultModelRef: () => defaultBridge?.getDefaultModel(),
    onDefaultModelChanged: (model) => { defaultBridge?.setDefaultModel(model) },
    switchThreadModel: defaultBridge ? (thread, model) => defaultBridge.switchThreadModel(thread, model) : undefined,
  })
  const contextService = openCodeClient ? new SessionContextService({
    client: openCodeClient, store: threads, maxContextTokens: config.opencode.maxContextTokens, timeoutMs: config.opencode.timeoutMs,
    getDefaultModelRef: () => defaultBridge?.getDefaultModel(),
    onSessionReset: (id) => { defaultBridge?.forgetSession(id) },
    onError: (err) => logger.error(err instanceof Error ? err.message : String(err)),
  }) : undefined
  return {
    bridge, providerService, contextService, approvals, openCodeClient,
    dispose: () => { approvals?.dispose() },
  }
}
