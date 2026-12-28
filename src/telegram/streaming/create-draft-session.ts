import type { IDelivery, IDeliveryOptions } from '@/telegram/delivery/delivery-types'
import type { DraftRegistry } from '@/telegram/streaming/DraftRegistry'
import type { IDraftApi, IDraftSession, IDraftSessionOptions } from '@/telegram/streaming/streaming-types'

const DEFAULT_HEARTBEAT_MS = 15_000
const DEFAULT_MIN_INTERVAL_MS = 350
const MAX_DRAFT_MARKDOWN_LENGTH = 32_000
const DEFAULT_THINKING_TEXT = 'Думаю...'

function sanitizeThinking(text: string): string {
  return text.replace(/<\/?tg-thinking>/gi, '').trim() || DEFAULT_THINKING_TEXT
}

const WIDGET_DRAFT_BLOCK_RE = /```tg-widget[\s\S]*?(?:```|$)/gi
const WIDGET_DRAFT_PLACEHOLDER = '\n📊 Готовлю интерактивный график...\n'
const TASK_DRAFT_BLOCK_RE = /```tg-task[\s\S]*?(?:```|$)/gi
const TASK_DRAFT_PLACEHOLDER = '\n🗓 Обновляю задачи...\n'

function formatDraftMarkdown(answerText: string, thinkingText: string): string {
  if (!answerText) return `<tg-thinking>${sanitizeThinking(thinkingText)}</tg-thinking>`
  let masked = answerText.includes('tg-widget')
    ? answerText.replace(WIDGET_DRAFT_BLOCK_RE, WIDGET_DRAFT_PLACEHOLDER)
    : answerText
  if (masked.includes('tg-task')) masked = masked.replace(TASK_DRAFT_BLOCK_RE, TASK_DRAFT_PLACEHOLDER)
  if (masked.length <= MAX_DRAFT_MARKDOWN_LENGTH) return masked
  return `...${masked.slice(-(MAX_DRAFT_MARKDOWN_LENGTH - 3))}`
}

export function createDraftSession(
  api: IDraftApi,
  delivery: IDelivery,
  registry: DraftRegistry,
  options: IDraftSessionOptions,
): IDraftSession {
  const heartbeatMs = options.heartbeatMs ?? DEFAULT_HEARTBEAT_MS
  const minIntervalMs = options.minIntervalMs ?? DEFAULT_MIN_INTERVAL_MS
  const registration = registry.register(options.chatId, options.threadId, options.onInterrupt)
  const target = options.threadId === null ? { chat_id: options.chatId } : { chat_id: options.chatId, message_thread_id: options.threadId }

  let thinkingText = DEFAULT_THINKING_TEXT
  let answerText = ''
  let isClosed = false
  let dirty = false
  let lastSentAt = 0
  let inFlight: Promise<void> | null = null
  let throttleTimer: ReturnType<typeof setTimeout> | null = null
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null

  const clearTimers = () => {
    if (throttleTimer !== null) { clearTimeout(throttleTimer); throttleTimer = null }
    if (heartbeatTimer !== null) { clearInterval(heartbeatTimer); heartbeatTimer = null }
  }

  registration.signal.addEventListener('abort', clearTimers, { once: true })

  const sendOnce = async () => {
    while (dirty && !isClosed && !registration.signal.aborted) {
      dirty = false
      lastSentAt = Date.now()
      const markdown = formatDraftMarkdown(answerText, thinkingText)
      try {
        await api.sendRichMessageDraft({ ...target, draft_id: registration.draftId, rich_message: { markdown }, can_stop: true })
      } catch {
        // Ignore transient draft formatting errors; final delivery falls back to plain text.
      }
    }
  }

  const scheduleFlush = (immediate: boolean) => {
    if (isClosed || registration.signal.aborted) return
    dirty = true
    if (inFlight || throttleTimer !== null) return
    const waitMs = immediate ? 0 : Math.max(0, minIntervalMs - (Date.now() - lastSentAt))
    if (waitMs === 0) {
      inFlight = sendOnce().finally(() => {
        inFlight = null
        if (dirty && !isClosed && !registration.signal.aborted) scheduleFlush(false)
      })
      return
    }
    throttleTimer = setTimeout(() => {
      throttleTimer = null
      scheduleFlush(true)
    }, waitMs)
  }

  const closeAndDeliver = async (text: string, extra?: Pick<IDeliveryOptions, 'hubTargets'>) => {
    if (isClosed || registration.signal.aborted) {
      clearTimers()
      registration.unregister()
      return
    }
    isClosed = true
    clearTimers()
    if (inFlight) await inFlight
    registration.unregister()
    if (registration.signal.aborted || text.length === 0) return
    const deliveryOptions: IDeliveryOptions = {
      ...(options.workspacePath ? { workspacePath: options.workspacePath } : {}),
      ...(extra?.hubTargets?.length ? { hubTargets: extra.hubTargets } : {}),
    }
    await delivery.send(options.threadId, text, Object.keys(deliveryOptions).length > 0 ? deliveryOptions : undefined)
  }

  return {
    draftId: registration.draftId,
    signal: registration.signal,
    start(initialThinking = DEFAULT_THINKING_TEXT) {
      thinkingText = initialThinking
      if (heartbeatTimer === null && !isClosed && !registration.signal.aborted) {
        heartbeatTimer = setInterval(() => { scheduleFlush(true) }, heartbeatMs)
      }
      scheduleFlush(true)
    },
    updateThinking(status: string) {
      thinkingText = status
      if (!answerText) scheduleFlush(false)
    },
    updateText(markdown: string) {
      answerText = markdown
      scheduleFlush(false)
    },
    finish: (finalText: string, extra?: Pick<IDeliveryOptions, 'hubTargets'>) => closeAndDeliver(finalText, extra),
    fail: (errorMessage: string) => closeAndDeliver(errorMessage),
    dispose() {
      isClosed = true
      clearTimers()
      registration.unregister()
    },
  }
}
