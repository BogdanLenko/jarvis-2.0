import { describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createDelivery } from '@/telegram/delivery/create-delivery'

describe('rich delivery', () => {
  test('uses rich messages with the same topic ID', async () => {
    const calls: unknown[] = []
    const api = {
      sendRichMessage: async (payload: unknown) => { calls.push(payload) },
      sendMessage: async () => { throw new Error('unexpected fallback') },
    }
    await createDelivery(api, 77).send(12, 'Ответ')
    expect(calls).toEqual([{ chat_id: 77, message_thread_id: 12, rich_message: { markdown: 'Ответ' } }])
  })

  test('falls back to bounded plain text and omits General topic id', async () => {
    const calls: Array<{ chat_id: number; message_thread_id?: number; text: string }> = []
    const api = {
      sendRichMessage: async () => { throw new Error('bad markup') },
      sendMessage: async (payload: { chat_id: number; message_thread_id?: number; text: string }) => { calls.push(payload) },
    }
    const text = 'а'.repeat(5000)
    await createDelivery(api, 77).send(null, text)
    expect(calls.map((call) => call.text).join('')).toBe(text)
    expect(calls.every((call) => call.text.length <= 4096 && !('message_thread_id' in call))).toBe(true)
  })

  test('omits message_thread_id in rich messages for General', async () => {
    const calls: unknown[] = []
    const api = {
      sendRichMessage: async (payload: unknown) => { calls.push(payload) },
      sendMessage: async () => { throw new Error('unexpected fallback') },
    }
    await createDelivery(api, 77).send(null, 'Привет')
    expect(calls).toEqual([{ chat_id: 77, rich_message: { markdown: 'Привет' } }])
  })

  test('preserves message_thread_id in fallback and avoids splitting surrogate pairs', async () => {
    const calls: Array<{ chat_id: number; message_thread_id?: number; text: string }> = []
    const api = {
      sendRichMessage: async () => { throw new Error('bad markup') },
      sendMessage: async (payload: { chat_id: number; message_thread_id?: number; text: string }) => { calls.push(payload) },
    }
    const text = `${'a'.repeat(4095)}🚀tail`
    await createDelivery(api, 77).send(15, text)
    expect(calls).toHaveLength(2)
    expect(calls[0]).toEqual({ chat_id: 77, message_thread_id: 15, text: 'a'.repeat(4095) })
    expect(calls[1]).toEqual({ chat_id: 77, message_thread_id: 15, text: '🚀tail' })
  })

  test('embeds inline workspace images in sendRichMessage and sends uncompressed documents separately', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'jarvis-delivery-'))
    const outsideDir = mkdtempSync(join(tmpdir(), 'jarvis-outside-'))
    try {
      const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])
      const pdf = new Uint8Array([37, 80, 68, 70])
      writeFileSync(join(dir, 'chart.png'), png)
      writeFileSync(join(dir, 'report.pdf'), pdf)
      writeFileSync(join(outsideDir, 'secret.png'), png)
      symlinkSync(join(outsideDir, 'secret.png'), join(dir, 'escape.png'))

      const richCalls: unknown[] = []
      const docCalls: unknown[] = []
      const api = {
        sendRichMessage: async (payload: unknown) => { richCalls.push(payload) },
        sendMessage: async () => { throw new Error('unexpected fallback') },
        sendDocument: async (payload: unknown) => { docCalls.push(payload) },
      }

      const text = [
        'График:',
        '![Loss curve](chart.png)',
        'Оригинал: [Full PNG](tg-document:chart.png)',
        'PDF как картинка: ![Report](report.pdf)',
        'Внешняя: ![Web](https://example.com/a.png)',
        '```md',
        '![Code example](chart.png)',
        '```',
        'Escape: ![Bad](../outside/secret.png) ![Link](escape.png)',
      ].join('\n')

      await createDelivery(api, 77).send(22, text, { workspacePath: dir })

      expect(richCalls).toHaveLength(1)
      const rich = richCalls[0] as {
        message_thread_id: number
        rich_message: { markdown: string; media: Array<{ id: string; media: { type: string; media: string } }> }
        attachments: Array<{ fieldName: string; fileName: string; mimeType: string }>
      }
      expect(rich.message_thread_id).toBe(22)
      expect(rich.rich_message.markdown).toContain('![](tg://photo?id=media_1 "Loss curve")')
      expect(rich.rich_message.markdown).toContain('![Web](https://example.com/a.png)')
      expect(rich.rich_message.markdown).toContain('![Code example](chart.png)')
      expect(rich.rich_message.markdown).toContain('⚠️ Файл недоступен или вне рабочей папки: secret.png')
      expect(rich.rich_message.markdown).toContain('⚠️ Файл недоступен или вне рабочей папки: escape.png')
      expect(rich.rich_message.media).toEqual([{ id: 'media_1', media: { type: 'photo', media: 'attach://media_1' } }])
      expect(rich.attachments[0]?.fileName).toBe('chart.png')
      expect(rich.attachments[0]?.mimeType).toBe('image/png')

      expect(docCalls).toHaveLength(2)
      const docs = docCalls as Array<{ document: { fileName: string; mimeType: string }; caption?: string }>
      expect(docs.map((item) => item.document.fileName)).toEqual(['chart.png', 'report.pdf'])
      expect(docs[0]?.caption).toBe('Full PNG')
      expect(docs[1]?.document.mimeType).toBe('application/pdf')
    } finally {
      rmSync(dir, { recursive: true, force: true })
      rmSync(outsideDir, { recursive: true, force: true })
    }
  })

  test('falls back to text and sendPhoto when sendRichMessage with media fails', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'jarvis-delivery-'))
    try {
      writeFileSync(join(dir, 'plot.png'), new Uint8Array([1, 2, 3]))
      const calls: string[] = []
      const api = {
        sendRichMessage: async (payload: { attachments?: unknown[] }) => {
          if (payload.attachments?.length) {
            calls.push('rich-media-fail')
            throw new Error('unsupported')
          }
          calls.push('rich-text')
        },
        sendMessage: async () => { calls.push('plain-text') },
        sendPhoto: async () => { calls.push('photo') },
      }

      await createDelivery(api, 77).send(30, 'Result ![Plot](plot.png)', { workspacePath: dir })
      expect(calls).toEqual(['rich-media-fail', 'rich-text', 'photo'])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('extracts tg-widget code fences and workspace tg-widget links for widget delivery', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'jarvis-delivery-widget-'))
    try {
      const specJson = JSON.stringify({ type: 'donut', title: 'Tasks', data: [{ label: 'A', value: 1 }] })
      writeFileSync(join(dir, 'chart.json'), specJson)
      const richTexts: string[] = []
      const widgets: Array<{ rawSpec: string; caption?: string }> = []
      const api = {
        sendRichMessage: async (payload: { rich_message: { markdown?: string } }) => {
          richTexts.push(payload.rich_message.markdown ?? '')
        },
        sendMessage: async () => { throw new Error('unexpected') },
      }
      const delivery = createDelivery(api, 77, async (input) => {
        widgets.push({ rawSpec: input.rawSpec, caption: input.caption })
        return { ok: true }
      })
      const text = [
        'Вот графики:',
        '```tg-widget',
        specJson,
        '```',
        'И ещё: [Сводка](tg-widget:chart.json)',
      ].join('\n')
      await delivery.send(22, text, { workspacePath: dir })
      expect(richTexts).toHaveLength(1)
      expect(richTexts[0]).not.toContain('tg-widget')
      expect(widgets).toHaveLength(2)
      expect(widgets[0]?.rawSpec).toBe(specJson)
      expect(widgets[1]?.caption).toBe('Сводка')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
