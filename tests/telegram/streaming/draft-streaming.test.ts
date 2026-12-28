import { describe, expect, test } from 'bun:test'
import { DraftRegistry } from '@/telegram/streaming/DraftRegistry'
import { createDraftSession } from '@/telegram/streaming/create-draft-session'
import type { ISendRichMessageDraftParams } from '@/telegram/api/types'

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

describe('DraftRegistry', () => {
  test('generates non-zero IDs, checks ownership, and interrupts only matching draft', () => {
    const registry = new DraftRegistry()
    let stoppedFirst = 0
    let stoppedSecond = 0
    const first = registry.register(77, 10, () => { stoppedFirst += 1 })
    const second = registry.register(77, 20, () => { stoppedSecond += 1 })

    expect(first.draftId).toBeGreaterThan(0)
    expect(second.draftId).toBeGreaterThan(0)
    expect(first.draftId).not.toBe(second.draftId)

    expect(registry.owns({ chat: { id: 77, type: 'private' }, message_thread_id: 10, draft_id: first.draftId })).toBe(true)
    expect(registry.owns({ chat: { id: 77, type: 'private' }, message_thread_id: 20, draft_id: first.draftId })).toBe(false)
    expect(registry.owns({ chat: { id: 88, type: 'private' }, message_thread_id: 10, draft_id: first.draftId })).toBe(false)

    expect(registry.stop({ chat: { id: 77, type: 'private' }, message_thread_id: 10, draft_id: first.draftId })).toBe(true)
    expect(first.signal.aborted).toBe(true)
    expect(stoppedFirst).toBe(1)
    expect(second.signal.aborted).toBe(false)
    expect(stoppedSecond).toBe(0)
    expect(registry.owns({ chat: { id: 77, type: 'private' }, message_thread_id: 10, draft_id: first.draftId })).toBe(false)

    second.unregister()
  })
})

describe('createDraftSession', () => {
  test('streams <tg-thinking> in draft only and sends clean final answer', async () => {
    const drafts: ISendRichMessageDraftParams[] = []
    const delivered: Array<{ threadId: number | null; text: string }> = []
    const registry = new DraftRegistry()
    const session = createDraftSession(
      { sendRichMessageDraft: async (params) => { drafts.push(params); return true } },
      { send: async (threadId, text) => { delivered.push({ threadId, text }) } },
      registry,
      { chatId: 77, threadId: 12, heartbeatMs: 1_000, minIntervalMs: 0 },
    )

    session.start('Анализирую задачу...')
    await sleep(10)
    session.updateText('Часть 1')
    await sleep(10)
    await session.finish('Итоговый ответ')

    expect(drafts.length).toBeGreaterThanOrEqual(2)
    expect(drafts[0]?.can_stop).toBe(true)
    expect(drafts[0]?.message_thread_id).toBe(12)
    expect(drafts[0]?.rich_message.markdown).toContain('<tg-thinking>Анализирую задачу...</tg-thinking>')
    expect(drafts.some((draft) => draft.rich_message.markdown === 'Часть 1')).toBe(true)
    expect(delivered).toEqual([{ threadId: 12, text: 'Итоговый ответ' }])
  })

  test('sends periodic heartbeat drafts during long quiet step', async () => {
    const drafts: ISendRichMessageDraftParams[] = []
    const registry = new DraftRegistry()
    const session = createDraftSession(
      { sendRichMessageDraft: async (params) => { drafts.push(params); return true } },
      { send: async () => {} },
      registry,
      { chatId: 77, threadId: null, heartbeatMs: 25, minIntervalMs: 0 },
    )

    session.start('Выполняю вычисления...')
    await sleep(90)
    await session.finish('Готово')

    expect(drafts.length).toBeGreaterThanOrEqual(3)
    expect(drafts.every((draft) => !('message_thread_id' in draft))).toBe(true)
  })

  test('cancels cleanly on Stop and suppresses late final delivery', async () => {
    const drafts: ISendRichMessageDraftParams[] = []
    const delivered: Array<{ threadId: number | null; text: string }> = []
    const registry = new DraftRegistry()
    let interrupted = false
    const session = createDraftSession(
      { sendRichMessageDraft: async (params) => { drafts.push(params); return true } },
      { send: async (threadId, text) => { delivered.push({ threadId, text }) } },
      registry,
      { chatId: 77, threadId: 5, heartbeatMs: 1_000, minIntervalMs: 0, onInterrupt: () => { interrupted = true } },
    )

    session.start('Думаю...')
    await sleep(10)
    const stopped = registry.stop({ chat: { id: 77, type: 'private' }, message_thread_id: 5, draft_id: session.draftId })
    expect(stopped).toBe(true)
    expect(interrupted).toBe(true)

    const countAtStop = drafts.length
    session.updateText('Поздний текст')
    await session.finish('Поздний финал')
    await sleep(10)

    expect(drafts).toHaveLength(countAtStop)
    expect(delivered).toHaveLength(0)
  })

  test('tolerates draft markup rejection and still delivers final text', async () => {
    const delivered: Array<{ threadId: number | null; text: string }> = []
    const registry = new DraftRegistry()
    const session = createDraftSession(
      { sendRichMessageDraft: async () => { throw new Error('bad draft markup') } },
      { send: async (threadId, text) => { delivered.push({ threadId, text }) } },
      registry,
      { chatId: 77, threadId: 9, heartbeatMs: 1_000, minIntervalMs: 0 },
    )

    session.start('Думаю...')
    session.updateText('**незакрытый markdown')
    await sleep(10)
    await session.finish('Финальный текст')

    expect(delivered).toEqual([{ threadId: 9, text: 'Финальный текст' }])
  })

  test('masks streaming tg-widget JSON blocks in drafts while preserving final text for delivery', async () => {
    const drafts: ISendRichMessageDraftParams[] = []
    const delivered: Array<{ threadId: number | null; text: string }> = []
    const registry = new DraftRegistry()
    const session = createDraftSession(
      { sendRichMessageDraft: async (params) => { drafts.push(params); return true } },
      { send: async (threadId, text) => { delivered.push({ threadId, text }) } },
      registry,
      { chatId: 77, threadId: 12, heartbeatMs: 1_000, minIntervalMs: 0 },
    )

    session.start('Думаю...')
    await sleep(10)
    session.updateText('Вот график:\n```tg-widget\n{"type":"line","title":"Test"')
    await sleep(10)
    const finalText = 'Вот график:\n```tg-widget\n{"type":"line","title":"Test","formula":"sin(x)"}\n```'
    await session.finish(finalText)

    const widgetDraft = drafts.find((draft) => draft.rich_message.markdown?.includes('Готовлю интерактивный график'))
    expect(widgetDraft).toBeDefined()
    expect(widgetDraft?.rich_message.markdown).not.toContain('"formula"')
    expect(delivered).toEqual([{ threadId: 12, text: finalText }])
  })
})
