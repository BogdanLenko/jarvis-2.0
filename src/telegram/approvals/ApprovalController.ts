import type { IPermissionAskedEvent } from '@/opencode/runner/event-watcher'
import type { IApprovalControllerOptions, IApprovalHandler } from '@/telegram/approvals/approval-types'
import type { ICallbackQuery } from '@/telegram/auth/update-types'
import type { IThread } from '@/threads/thread-types'

const DEFAULT_APPROVAL_TTL_MS = 300_000
const APPROVAL_CALLBACK_RE = /^apr:(once|reject):(\d+)$/
const MAX_RESOURCE_LENGTH = 500

function formatApprovalText(action: string, resource: string, message?: string): string {
  const safeResource = resource.slice(0, MAX_RESOURCE_LENGTH)
  const lines = [
    '⚠️ **Подтверждение опасного действия**',
    `Действие: \`${action}\``,
    safeResource ? `Ресурс: \`${safeResource}\`` : '',
    message ? `Детали: ${message.slice(0, 300)}` : '',
    'Авто-отклонение через 5 мин.',
  ].filter(Boolean)
  return lines.join('\n')
}

export class ApprovalController implements IApprovalHandler {
  private readonly ttlMs: number
  private readonly timers = new Map<number, ReturnType<typeof setTimeout>>()
  private readonly messageRefs = new Map<number, { chatId: number; messageId: number }>()

  constructor(private readonly options: IApprovalControllerOptions) {
    this.ttlMs = options.ttlMs ?? DEFAULT_APPROVAL_TTL_MS
  }

  private async replyOpenCode(sessionId: string, requestId: string, decision: 'once' | 'reject', message?: string): Promise<void> {
    await this.options.client.permission.reply({
      sessionID: sessionId,
      requestID: requestId,
      decision,
      ...(message ? { message } : {}),
    })
  }

  private async finalizeMessage(approvalId: number, statusText: string, ref?: { chatId: number; messageId: number }): Promise<void> {
    const target = ref ?? this.messageRefs.get(approvalId)
    this.messageRefs.delete(approvalId)
    if (!target) return
    await this.options.api.editMessageText({
      chat_id: target.chatId,
      message_id: target.messageId,
      text: statusText,
      reply_markup: { inline_keyboard: [] },
    }).catch(() => {})
  }

  private clearTimer(approvalId: number): void {
    const timer = this.timers.get(approvalId)
    if (!timer) return
    clearTimeout(timer)
    this.timers.delete(approvalId)
  }

  async onPermissionAsked(request: IPermissionAskedEvent, thread: IThread): Promise<void> {
    const resource = request.resources.join(', ')
    const expiresAt = new Date(Date.now() + this.ttlMs).toISOString()
    const approval = this.options.store.create({
      threadId: thread.id,
      opencodeSessionId: request.sessionId,
      permissionRequestId: request.requestId,
      action: request.action,
      resource,
      expiresAt,
    })
    const text = formatApprovalText(request.action, resource, request.message)
    const replyMarkup = {
      inline_keyboard: [[
        { text: '✅ Разрешить один раз', callback_data: `apr:once:${approval.id}` },
        { text: '❌ Отклонить', callback_data: `apr:reject:${approval.id}` },
      ]],
    }
    const target = thread.messageThreadId === null
      ? { chat_id: this.options.chatId }
      : { chat_id: this.options.chatId, message_thread_id: thread.messageThreadId }
    try {
      const sent = await this.options.api.sendRichMessage({ ...target, rich_message: { markdown: text }, reply_markup: replyMarkup })
        .catch(() => this.options.api.sendMessage({ ...target, text, reply_markup: replyMarkup }))
      this.messageRefs.set(approval.id, { chatId: this.options.chatId, messageId: sent.message_id })
    } catch (error: unknown) {
      this.options.onError?.(error)
      this.options.store.decide(approval.id, 'rejected')
      await this.replyOpenCode(request.sessionId, request.requestId, 'reject', 'Failed to send approval prompt').catch(() => {})
      return
    }

    const timer = setTimeout(() => {
      this.timers.delete(approval.id)
      if (!this.options.store.decide(approval.id, 'expired')) return
      void this.replyOpenCode(approval.opencodeSessionId, approval.permissionRequestId, 'reject', 'Approval timed out').catch((error: unknown) => {
        this.options.onError?.(error)
      })
      void this.finalizeMessage(approval.id, `⌛ Истекло время подтверждения: ${approval.action}`)
    }, this.ttlMs)
    this.timers.set(approval.id, timer)
  }

  async handleCallback(query: ICallbackQuery): Promise<boolean> {
    if (!query.data?.startsWith('apr:')) return false
    const match = query.data.match(APPROVAL_CALLBACK_RE)
    if (!match) {
      await this.options.api.answerCallbackQuery({ callback_query_id: query.id, text: 'Некорректная кнопка', show_alert: true }).catch(() => {})
      return true
    }
    const decision = match[1] as 'once' | 'reject'
    const approvalId = Number(match[2])
    const approval = this.options.store.getById(approvalId)
    const msgRef = query.message ? { chatId: query.message.chat.id, messageId: query.message.message_id } : undefined
    if (!approval || approval.status !== 'pending') {
      await this.options.api.answerCallbackQuery({ callback_query_id: query.id, text: 'Запрос уже обработан' }).catch(() => {})
      return true
    }
    this.clearTimer(approvalId)
    if (Date.parse(approval.expiresAt) <= Date.now()) {
      this.options.store.decide(approvalId, 'expired', query.from.id)
      await this.replyOpenCode(approval.opencodeSessionId, approval.permissionRequestId, 'reject', 'Approval expired').catch(() => {})
      await this.finalizeMessage(approvalId, `⌛ Истекло время подтверждения: ${approval.action}`, msgRef)
      await this.options.api.answerCallbackQuery({ callback_query_id: query.id, text: 'Срок истёк — отклонено' }).catch(() => {})
      return true
    }
    const dbStatus = decision === 'once' ? 'approved' : 'rejected'
    if (!this.options.store.decide(approvalId, dbStatus, query.from.id)) {
      await this.options.api.answerCallbackQuery({ callback_query_id: query.id, text: 'Уже обработано' }).catch(() => {})
      return true
    }
    try {
      await this.replyOpenCode(approval.opencodeSessionId, approval.permissionRequestId, decision)
    } catch (error: unknown) {
      this.options.onError?.(error)
    }
    const label = decision === 'once'
      ? `✅ Разрешено один раз: ${approval.action}`
      : `❌ Отклонено: ${approval.action}`
    await this.finalizeMessage(approvalId, label, msgRef)
    await this.options.api.answerCallbackQuery({ callback_query_id: query.id, text: decision === 'once' ? 'Разрешено' : 'Отклонено' }).catch(() => {})
    return true
  }

  dispose(): void {
    for (const timer of this.timers.values()) clearTimeout(timer)
    this.timers.clear()
    this.messageRefs.clear()
  }
}
