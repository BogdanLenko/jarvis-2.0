import { join } from 'node:path'
import { loadConfig } from '@/config/load-config'
import { assertIsolatedStorage } from '@/config/isolation'
import type { TEnvironment } from '@/config/config-types'
import { syncJarvisSkills } from '@/opencode/sync-skills'
import { createHubServer, loadHubConfig, type IHubServerHandle } from '@/hub'
import { buildHubContextSnapshot } from '@/hub/sync'
import { createOpenCodeClient, type IOpenCodeBridge } from '@/opencode/client'
import { ensureDefaultCompactionConfig, SessionContextService } from '@/opencode/context'
import { FavoriteModelsStore, OpenCodeProviderService, resolveOpenRouterApiKey, type IOpenCodeProviderService } from '@/opencode/providers'
import { OpenCodeBridge } from '@/opencode/runner'
import { DEFAULT_SYSTEM_INSTRUCTIONS, TopicAgentRunner } from '@/opencode/runtime'
import { openStorage } from '@/storage/open-storage'
import { TaskController, TaskWorker } from '@/tasks'
import { createTelegramApi } from '@/telegram/api/create-telegram-api'
import type { ITelegramApi } from '@/telegram/api/types'
import { ApprovalController } from '@/telegram/approvals'
import { ClarifyController } from '@/telegram/clarify'
import { ContextCommandsController } from '@/telegram/context'
import { createDelivery } from '@/telegram/delivery/create-delivery'
import { MediaGroupBuffer } from '@/telegram/media'
import { SettingsController } from '@/telegram/settings'
import { DraftRegistry } from '@/telegram/streaming'
import { BOT_COMMANDS, BotController } from '@/telegram/updates/BotController'
import { pollUpdates } from '@/telegram/updates/poll-updates'
import { WidgetController, WidgetStateStore } from '@/telegram/widgets'
import { ThreadRouter } from '@/threads/ThreadRouter'
import { createTopicApi } from '@/threads/topic-api'
import { ensureWorkspace } from '@/threads/workspace'

export interface IBotLogger { info(message: string): void; error(message: string): void }

export interface IRunBotOptions {
  environment?: TEnvironment; root?: string; signal?: AbortSignal; logger?: IBotLogger
  createApi?: (options: { token: string; baseUrl: string }) => ITelegramApi
  openDb?: typeof openStorage; poll?: typeof pollUpdates; bridge?: IOpenCodeBridge
  createOpenCode?: typeof createOpenCodeClient; providerService?: IOpenCodeProviderService
}

const defaultLogger: IBotLogger = { info: (m) => console.info(m), error: (m) => console.error(m) }

export async function runBot(options: IRunBotOptions = {}): Promise<void> {
  const environment = options.environment ?? process.env
  const root = options.root ?? process.cwd()
  const signal = options.signal ?? new AbortController().signal
  const logger = options.logger ?? defaultLogger
  const createApi = options.createApi ?? ((apiOptions) => createTelegramApi(apiOptions))
  const openDb = options.openDb ?? openStorage
  const poll = options.poll ?? pollUpdates
  const createOpenCode = options.createOpenCode ?? createOpenCodeClient

  const config = loadConfig(environment, root)
  await assertIsolatedStorage(config, environment, root)
  await syncJarvisSkills(root, config.workspacesDir)
  const { database, threads, tasks: taskStore, approvals: approvalStore } = openDb(config.databasePath)
  let runner: TopicAgentRunner | undefined; let media: MediaGroupBuffer | undefined; let approvals: ApprovalController | undefined; let clarify: ClarifyController | undefined
  let taskWorker: TaskWorker | undefined; let hubServer: IHubServerHandle | undefined
  try {
    const api = createApi({ token: config.token, baseUrl: config.telegramBaseUrl })
    const me = await api.getMe()
    if (me.has_topics_enabled !== true) throw new Error('Bot must have Threaded Mode (has_topics_enabled) enabled')
    logger.info(`Bot ${me.id} ready (clone=${config.isClone}, tz=${config.timezone}, allows_users_to_create_topics=${me.allows_users_to_create_topics ?? 'unknown'})`)
    await api.setMyCommands?.({ commands: BOT_COMMANDS }).catch((err: unknown) => { logger.error(`setMyCommands failed: ${err instanceof Error ? err.message : String(err)}`) })
    const workspace = (botId: number, chatId: number, threadId: number | null) => ensureWorkspace(config.workspacesDir, botId, chatId, threadId)
    const router = new ThreadRouter(threads, createTopicApi(api), workspace, me.id, config.allowedUserId, config.inboxTopicName, config.daemonTopicName)
    const onError = (error: unknown) => { logger.error(error instanceof Error ? error.message : String(error)) }
    const hubConfig = loadHubConfig(environment, root)
    const widgets = new WidgetController({ api, chatId: config.allowedUserId, store: new WidgetStateStore(config.workspacesDir), onError })
    const taskController = new TaskController({ store: taskStore, api, chatId: config.allowedUserId, timezone: config.timezone, resolveThread: (threadId) => router.resolve(threadId), onError })
    clarify = new ClarifyController({ api, chatId: config.allowedUserId, resolveThread: (threadId) => router.resolve(threadId), onAnswer: async (thread, text) => { await runner?.run(thread, text) }, onError })
    const delivery = createDelivery(api, config.allowedUserId, {
      deliverWidget: (input) => widgets.deliverWidget(input),
      deliverTask: async (input) => { const result = await taskController.handleAgentTaskBlock(input); hubServer?.emit({ topic: 'tasks' }); return result },
      deliverAsk: (input) => clarify!.deliverAsk(input),
      ...(hubConfig.publicUrl ? { hubPublicUrl: hubConfig.publicUrl } : {}),
    })
    const openCodeClient = (!options.bridge || !options.providerService) ? createOpenCode(config.opencode) : undefined
    if (config.opencode.configPath) {
      const updated = await ensureDefaultCompactionConfig(config.opencode.configPath).catch((err: unknown) => { logger.error(`Compaction config init failed: ${err instanceof Error ? err.message : String(err)}`); return false })
      if (updated) await openCodeClient?.location.reload().catch(() => undefined)
    }
    approvals = openCodeClient ? new ApprovalController({ api, store: approvalStore, client: openCodeClient, chatId: config.allowedUserId, onError }) : undefined
    const defaultBridge = options.bridge ? undefined : new OpenCodeBridge({
      client: openCodeClient!, store: threads, config: config.opencode, systemInstructions: DEFAULT_SYSTEM_INSTRUCTIONS,
      getDynamicInstructions: () => buildHubContextSnapshot({ workspacesDir: config.workspacesDir, taskStore, uiContext: hubServer?.getUiContext() }),
      onPermissionAsked: approvals
        ? (request, thread) => approvals!.onPermissionAsked(request, thread)
        : async (request) => { logger.info(`Auto-rejected OpenCode permission ${request.requestId}`) },
    })
    const bridge = options.bridge ?? defaultBridge!
    const providerService = options.providerService ?? new OpenCodeProviderService({
      client: openCodeClient!, configPath: config.opencode.configPath, isClone: config.isClone,
      getDefaultModelRef: () => defaultBridge?.getDefaultModel(),
      onDefaultModelChanged: (model) => { defaultBridge?.setDefaultModel(model) },
      switchThreadModel: defaultBridge ? (thread, model) => defaultBridge.switchThreadModel(thread, model) : undefined,
    })
    const favorites = new FavoriteModelsStore(join(config.workspacesDir, 'hub', 'favorite-models.json'))
    const settings = new SettingsController({ api, chatId: config.allowedUserId, service: providerService, favorites, defaultSttModel: config.voice.sttModel, resolveThread: (threadId) => router.resolve(threadId) })
    const resolveVoice = async () => {
      const savedStt = await favorites.getSttModel(); const sttBaseUrl = savedStt ? 'https://openrouter.ai/api/v1' : config.voice.sttBaseUrl
      const sttApiKey = config.voice.sttApiKey || (sttBaseUrl.includes('openrouter.ai') ? await resolveOpenRouterApiKey(openCodeClient, config.opencode.configPath) : undefined)
      return { ...config.voice, sttBaseUrl, ...(savedStt ? { sttModel: savedStt.modelId } : {}), ...(sttApiKey ? { sttApiKey } : {}) }
    }
    const contextService = openCodeClient ? new SessionContextService({ client: openCodeClient, store: threads, maxContextTokens: config.opencode.maxContextTokens, timeoutMs: config.opencode.timeoutMs, getDefaultModelRef: () => defaultBridge?.getDefaultModel(), onSessionReset: (id) => { defaultBridge?.forgetSession(id) }, onError }) : undefined
    media = new MediaGroupBuffer({ api, voice: config.voice, resolveVoice, getCapabilities: (thread) => providerService.getThreadInputCapabilities(thread), onError })
    runner = new TopicAgentRunner({ bridge, registry: new DraftRegistry(), draftApi: api, delivery, contextService, onError, getRecentHubTargets: (sinceTs) => hubServer?.getRecentTargets(sinceTs) ?? [] })
    const contextCommands = contextService ? new ContextCommandsController({ contextService, delivery, enqueueAction: (thread, action) => runner!.enqueueAction(thread, action), onError }) : undefined
    taskWorker = new TaskWorker({
      store: taskStore, api, chatId: config.allowedUserId, timezone: config.timezone,
      ensureDaemonThread: async () => (await router.ensureSystemTopics()).daemon,
      onRunAgent: async (daemonThread, prompt) => { await runner?.run(daemonThread, prompt) }, onError,
    })
    const controller = new BotController(config.allowedUserId, router, delivery, runner, settings, media, widgets, { approvals, tasks: taskController, clarify, context: contextCommands })
    if (hubConfig.enabled && !signal.aborted) {
      hubServer = createHubServer({
        config: { ...hubConfig, botToken: config.token, allowedUserId: config.allowedUserId, chatId: config.allowedUserId, workspacesDir: config.workspacesDir, timezone: config.timezone },
        telegramApi: api, taskStore, providerService, logger,
        defaultThreadId: async () => (await router.ensureSystemTopics()).daemon.id,
        onRunAgent: async (prompt) => { const { daemon } = await router.ensureSystemTopics(); await runner?.run(daemon, prompt) },
      })
    }
    if (!signal.aborted) taskWorker.start()
    await poll(api, (update) => controller.handle(update), signal, undefined, logger)
  } finally {
    hubServer?.stop(); taskWorker?.stop(); approvals?.dispose(); clarify?.dispose(); media?.dispose()
    await runner?.abortAndDrain(); database.close()
  }
}

function createShutdownSignal(): { signal: AbortSignal; dispose: () => void } {
  const controller = new AbortController()
  const onSignal = () => { controller.abort() }
  process.on('SIGINT', onSignal)
  process.on('SIGTERM', onSignal)
  return { signal: controller.signal, dispose: () => { process.off('SIGINT', onSignal); process.off('SIGTERM', onSignal) } }
}

if (import.meta.main) {
  const shutdown = createShutdownSignal()
  runBot({ signal: shutdown.signal })
    .catch((error: unknown) => {
      console.error(error instanceof Error ? error.message : 'Fatal startup error')
      process.exitCode = 1
    })
    .finally(shutdown.dispose)
}
