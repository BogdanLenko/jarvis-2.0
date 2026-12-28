import type { ICallbackQuery } from '@/telegram/auth/update-types'
import type { IClarifyControllerOptions, IClarifyHandler, IClarifyQuestion } from '@/telegram/clarify/clarify-types'

const ASK_CALLBACK_RE = /^aq:(\d+):(\d+)$/
const DEFAULT_TTL_MS = 30 * 60_000
const MAX_OPTIONS = 8
const MAX_LABEL_LEN = 48

interface IPendingAsk {
  question: string
  options: string[]
  threadId: number | null
  expiresAt: number
}

function parseAskSpec(rawSpec: string): IClarifyQuestion | null {
  let parsed: unknown
  try { parsed = JSON.parse(rawSpec) } catch { return null }
  if (!parsed || typeof parsed !== 'object') return null
  const record = parsed as Partial<IClarifyQuestion>
  const question = typeof record.question === 'string' ? record.question.trim() : ''
  if (!question || !Array.isArray(record.options)) return null
  const seen = new Set<string>()
  const options: string[] = []
  for (const item of record.options) {
    if (typeof item !== 'string') continue
    const clean = item.trim().slice(0, MAX_LABEL_LEN)
    if (!clean || seen.has(clean)) continue
    seen.add(clean)
    options.push(clean)
    if (options.length >= MAX_OPTIONS) break
  }
  if (options.length < 2) return null
  return { question, options, allowCustom: record.allowCustom !== false }
}

export class ClarifyController implements IClarifyHandler {
  private readonly pending = new Map<number, IPendingAsk>()
  private readonly ttlMs: number
  private seq = 1

  constructor(private readonly options: IClarifyControllerOptions) {
    this.ttlMs = options.ttlMs ?? DEFAULT_TTL_MS
  }

  private pruneExpired(): void {
    const now = Date.now()
    for (const [id, entry] of this.pending) {
      if (entry.expiresAt <= now) this.pending.delete(id)
    }
  }

  async deliverAsk(input: { threadId: number | null; rawSpec: string }): Promise<void> {
    const parsed = parseAskSpec(input.rawSpec)
    if (!parsed) {
      this.options.onError?.(new Error('Invalid tg-ask block'))
      return
    }
    this.pruneExpired()
    const id = this.seq++
    this.pending.set(id, {
      question: parsed.question,
      options: parsed.options,
      threadId: input.threadId,
      expiresAt: Date.now() + this.ttlMs,
    })

    const replyMarkup = {
      inline_keyboard: parsed.options.map((label, idx) => [{
        text: label,
        callback_data: `aq:${id}:${idx}`,
      }]),
    }
    const text = parsed.allowCustom
      ? `${parsed.question}\n\n_Можно также ответить текстом._`
      : parsed.question
    const target = input.threadId === null
      ? { chat_id: this.options.chatId }
      : { chat_id: this.options.chatId, message_thread_id: input.threadId }

    try {
      await this.options.api.sendRichMessage({ ...target, rich_message: { markdown: text }, reply_markup: replyMarkup })
        .catch(() => this.options.api.sendMessage({ ...target, text: parsed.allowCustom ? `${parsed.question}\n\nМожно также ответить текстом.` : parsed.question, reply_markup: replyMarkup }))
    } catch (error: unknown) {
      this.pending.delete(id)
      this.options.onError?.(error)
    }
  }

  async handleCallback(query: ICallbackQuery): Promise<boolean> {
    if (!query.data?.startsWith('aq:')) return false
    const match = query.data.match(ASK_CALLBACK_RE)
    if (!match) {
      await this.options.api.answerCallbackQuery({ callback_query_id: query.id, text: 'Некорректная кнопка', show_alert: true }).catch(() => {})
      return true
    }
    this.pruneExpired()
    const id = Number(match[1])
    const idx = Number(match[2])
    const entry = this.pending.get(id)
    if (!entry || !entry.options[idx]) {
      await this.options.api.answerCallbackQuery({ callback_query_id: query.id, text: 'Вопрос уже закрыт или устарел' }).catch(() => {})
      return true
    }
    this.pending.delete(id)
    const chosen = entry.options[idx]!
    if (query.message) {
      await this.options.api.editMessageText({
        chat_id: query.message.chat.id,
        message_id: query.message.message_id,
        text: `${entry.question}\n\n✅ Выбрано: ${chosen}`,
        reply_markup: { inline_keyboard: [] },
      }).catch(() => {})
    }
    await this.options.api.answerCallbackQuery({ callback_query_id: query.id, text: `Выбрано: ${chosen}` }).catch(() => {})

    const threadId = query.message?.message_thread_id ?? entry.threadId
    const thread = await this.options.resolveThread(threadId)
    void this.options.onAnswer(thread, `Пользователь выбрал вариант: "${chosen}" (на уточняющий вопрос: "${entry.question}")`).catch((error: unknown) => {
      this.options.onError?.(error)
    })
    return true
  }

  dispose(): void {
    this.pending.clear()
  }
}
