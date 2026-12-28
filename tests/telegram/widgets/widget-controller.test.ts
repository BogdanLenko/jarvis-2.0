import { describe, expect, test } from 'bun:test'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { WidgetController, WidgetStateStore } from '@/telegram/widgets'
import { buildWidgetSvgCard } from '@/telegram/widgets/export'
import type { TWidgetApi } from '@/telegram/widgets/widget-types'
import { encodeCompactState } from '@/telegram/widgets/store'

const LINE_SPEC = {
  type: 'line' as const,
  title: 'Затухающее колебание',
  formula: 'A*exp(-gamma*t)*cos(omega*t)',
  xRange: [0, 10] as [number, number],
  params: [
    { id: 'A', label: 'A', min: 0.5, max: 3, step: 0.1, value: 1.8 },
    { id: 'gamma', label: 'γ', min: 0, max: 0.8, step: 0.02, value: 0.24 },
    { id: 'omega', label: 'ω', min: 1, max: 8, step: 0.1, value: 3.6 },
  ],
  options: { showEnvelope: true, areaFill: true, accent: 'slate' as const },
}

function createFakeWidgetApi(overrides: Partial<TWidgetApi> = {}) {
  const sentWidgets: unknown[] = []
  const edits: unknown[] = []
  const answers: unknown[] = []
  const docs: Array<{ document: { fileName: string; data: Uint8Array; mimeType: string }; caption?: string }> = []
  const photos: unknown[] = []
  const api: TWidgetApi = {
    sendWidget: async (params) => {
      sentWidgets.push(params)
      return { message_id: 500, date: 0, chat: { id: 77, type: 'private' } }
    },
    editMessageWidgetData: async (params) => { edits.push(params); return true },
    answerWidgetQuery: async (params) => { answers.push(params); return true },
    sendPhoto: async (params) => {
      photos.push(params)
      return { message_id: 501, date: 0, chat: { id: 77, type: 'private' } }
    },
    sendDocument: async (params) => {
      if (typeof params.document !== 'string') docs.push({ document: params.document, caption: params.caption })
      return { message_id: 502, date: 0, chat: { id: 77, type: 'private' } }
    },
    ...overrides,
  }
  return { api, sentWidgets, edits, answers, docs, photos }
}

describe('WidgetController', () => {
  test('delivers widget, persists state across store restart, syncs silently, and exports real HiDPI PNG', async () => {
    const root = mkdtempSync(join(tmpdir(), 'jarvis-widgets-'))
    const workspace = join(root, 'ws')
    try {
      const store = new WidgetStateStore(root)
      const { api, sentWidgets, edits, answers, docs } = createFakeWidgetApi()
      const controller = new WidgetController({ api, chatId: 77, store })

      const delivery = await controller.deliverWidget({ threadId: 22, workspacePath: workspace, rawSpec: LINE_SPEC })
      expect(delivery.ok).toBe(true)
      expect(delivery.mode).toBe('widget')
      expect(delivery.widgetId).toBeDefined()
      expect(sentWidgets).toHaveLength(1)
      expect((sentWidgets[0] as { caption?: string }).caption).toBe(LINE_SPEC.title)

      const widgetId = delivery.widgetId!
      const compactNext = encodeCompactState(LINE_SPEC, { A: 2.7, gamma: 0.1, omega: 4.5, env: 1 })

      // Re-open store from disk to prove persistence across restart
      const reopenedStore = new WidgetStateStore(root)
      const reopenedController = new WidgetController({ api, chatId: 77, store: reopenedStore })

      // Reject unauthorized / wrong-chat query silently
      await reopenedController.handleWidgetQuery({
        id: 'wq-bad', from: { id: 999, is_bot: false }, chat: { id: 999, type: 'private' }, message_id: 500, data: `ws:${widgetId}:${compactNext}`,
      })
      expect(edits).toHaveLength(0)

      // Silent sync updates widgets/state.json and Telegram chat_data
      await reopenedController.handleWidgetQuery({
        id: 'wq-sync', from: { id: 77, is_bot: false }, chat: { id: 77, type: 'private' }, message_id: 500, data: `ws:${widgetId}:${compactNext}`,
      })
      expect(edits).toHaveLength(1)
      const summary = JSON.parse(readFileSync(join(workspace, 'widgets', 'state.json'), 'utf8')) as Record<string, { state: Record<string, number> }>
      expect(summary[widgetId]?.state.A).toBe(2.7)
      expect(summary[widgetId]?.state.omega).toBe(4.5)

      // Real rsvg-convert HiDPI PNG export using live state
      await reopenedController.handleWidgetQuery({
        id: 'wq-exp', from: { id: 77, is_bot: false }, chat: { id: 77, type: 'private' }, message_id: 500, data: `we:${widgetId}:${compactNext}`,
      })
      expect(docs).toHaveLength(1)
      const pngBytes = docs[0]!.document.data
      expect([...pngBytes.slice(0, 4)]).toEqual([137, 80, 78, 71])
      expect(new DataView(pngBytes.buffer, pngBytes.byteOffset, pngBytes.byteLength).getUint32(16, false)).toBe(2400)
      expect(pngBytes.byteLength).toBeGreaterThan(5000)
      expect(docs[0]!.document.fileName).toContain(widgetId)
      expect(answers).toHaveLength(3)
      const svg = buildWidgetSvgCard(LINE_SPEC)
      expect(svg).not.toContain('LINE · JARVIS')
      expect(svg).not.toContain('JARVIS')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  test('falls back to photo with clean caption on INPUT_MEDIA_WIDGET_NOT_ALLOWED', async () => {
    const root = mkdtempSync(join(tmpdir(), 'jarvis-widgets-fb-'))
    const workspace = join(root, 'ws')
    try {
      const store = new WidgetStateStore(root)
      const errors: unknown[] = []
      const { api, docs, photos } = createFakeWidgetApi({
        sendWidget: async () => { throw new Error('Telegram sendWidget: INPUT_MEDIA_WIDGET_NOT_ALLOWED') },
      })
      const controller = new WidgetController({
        api,
        chatId: 77,
        store,
        rasterize: async () => new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
        onError: (error) => { errors.push(error) },
      })
      const result = await controller.deliverWidget({ threadId: 5, workspacePath: workspace, rawSpec: JSON.stringify(LINE_SPEC) })
      expect(result.ok).toBe(true)
      expect(result.mode).toBe('png_fallback')
      expect(photos).toHaveLength(1)
      expect(docs).toHaveLength(0)
      expect((photos[0] as { caption?: string }).caption).toBe(LINE_SPEC.title)
      expect(errors).toHaveLength(1)
      const summary = JSON.parse(readFileSync(join(workspace, 'widgets', 'state.json'), 'utf8')) as Record<string, { state: Record<string, number> }>
      expect(summary[result.widgetId!]?.state.A).toBe(1.8)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  test('includes short error reason in fallback photo caption for unexpected sendWidget errors', async () => {
    const root = mkdtempSync(join(tmpdir(), 'jarvis-widgets-err-'))
    const workspace = join(root, 'ws')
    try {
      const store = new WidgetStateStore(root)
      const { api, photos } = createFakeWidgetApi({
        sendWidget: async () => { throw new Error('Telegram sendWidget: INPUT_MEDIA_WIDGET_TOO_LARGE') },
      })
      const controller = new WidgetController({
        api,
        chatId: 77,
        store,
        rasterize: async () => new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
      })
      const result = await controller.deliverWidget({ threadId: 5, workspacePath: workspace, rawSpec: JSON.stringify(LINE_SPEC) })
      expect(result.ok).toBe(true)
      expect(photos).toHaveLength(1)
      expect((photos[0] as { caption?: string }).caption).toContain('INPUT_MEDIA_WIDGET_TOO_LARGE')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
