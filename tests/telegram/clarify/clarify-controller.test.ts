import { describe, expect, test } from 'bun:test'
import { ClarifyController } from '@/telegram/clarify'
import { extractAskBlocks } from '@/telegram/delivery/rich-media'
import type { IThread } from '@/threads/thread-types'

const DEMO_THREAD: IThread = {
  id: 1, botId: 10, chatId: 100, messageThreadId: 7, kind: 'dynamic',
  title: 'Lab', profile: 'default', workspacePath: '/tmp', opencodeSessionId: 's1', shouldRename: false,
}

describe('ClarifyController & tg-ask parser', () => {
  test('extracts tg-ask fences and cleans markdown text', () => {
    const input = 'Уточню перед правкой:\n```tg-ask\n{"question":"Какой проект?","options":["A","B"]}\n```\nГотово.'
    const res = extractAskBlocks(input)
    expect(res.asks).toHaveLength(1)
    expect(res.asks[0]).toContain('"Какой проект?"')
    expect(res.cleanedText).not.toContain('tg-ask')
    expect(res.cleanedText).toContain('Уточню перед правкой:')
  })

  test('sends inline keyboard, resolves choice once, edits message, and dispatches answer', async () => {
    const sent: Array<{ callbackData: string[] }> = []
    const edits: string[] = []
    const answers: string[] = []
    const controller = new ClarifyController({
      api: {
        sendRichMessage: async (params) => {
          const kb = (params.reply_markup as { inline_keyboard: Array<Array<{ callback_data: string }>> }).inline_keyboard
          sent.push({ callbackData: kb.flat().map((btn) => btn.callback_data) })
          return { message_id: 55, date: 0, chat: { id: 100, type: 'private' } }
        },
        sendMessage: async () => ({ message_id: 55, date: 0, chat: { id: 100, type: 'private' } }),
        editMessageText: async (params) => { edits.push(params.text ?? ''); return true },
        answerCallbackQuery: async () => true,
      },
      chatId: 100,
      resolveThread: async () => DEMO_THREAD,
      onAnswer: async (_thread, text) => { answers.push(text) },
    })

    await controller.deliverAsk({
      threadId: 7,
      rawSpec: JSON.stringify({ question: 'Какой проект обновить?', options: ['blackburn-pendulum', 'electric-lab'] }),
    })
    expect(sent).toHaveLength(1)
    expect(sent[0]!.callbackData).toEqual(['aq:1:0', 'aq:1:1'])
    for (const cb of sent[0]!.callbackData) expect(cb.length).toBeLessThanOrEqual(64)

    const handled = await controller.handleCallback({
      id: 'cb1',
      from: { id: 100, is_bot: false },
      data: 'aq:1:1',
      message: { message_id: 55, chat: { id: 100, type: 'private' }, message_thread_id: 7 },
    })
    expect(handled).toBe(true)
    expect(edits[0]).toContain('✅ Выбрано: electric-lab')
    expect(answers).toHaveLength(1)
    expect(answers[0]).toContain('electric-lab')

    // Duplicate click is ignored safely without firing onAnswer again.
    await controller.handleCallback({
      id: 'cb2',
      from: { id: 100, is_bot: false },
      data: 'aq:1:0',
      message: { message_id: 55, chat: { id: 100, type: 'private' }, message_thread_id: 7 },
    })
    expect(answers).toHaveLength(1)
    controller.dispose()
  })
})
