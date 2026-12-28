import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { HubEventBus, normalizeHubFileTarget } from '@/hub/sync'
import type { ISendMessageParams, ISendRichMessageParams } from '@/telegram/api/types'
import {
  buildHubDeepLinkUrl,
  buildHubReplyEnhancement,
  createDelivery,
  extractHubLinkTags,
} from '@/telegram/delivery'
import { buildRouteSearch, parseDeepLinkFromLocation } from '../../../web/src/lib/sync/deep-link'

describe('Telegram → Studio deep links', () => {
  test('builds safe deep-link URLs for scenes, plots, circuits, boards, and decks', () => {
    expect(buildHubDeepLinkUrl('https://hub.example.com', { kind: 'scene', project: 'demo', path: 'pendulum.scene' }))
      .toBe('https://hub.example.com/?project=demo&file=pendulum.scene')
    expect(buildHubDeepLinkUrl('https://hub.example.com', { kind: 'plot', project: 'demo', path: 'wave.plot' }))
      .toBe('https://hub.example.com/?project=demo&file=wave.plot')
    expect(buildHubDeepLinkUrl('https://hub.example.com', { kind: 'circuit', project: 'el', path: 'rc.circuit' }))
      .toBe('https://hub.example.com/?project=el&file=rc.circuit')
    expect(buildHubDeepLinkUrl('https://hub.example.com', { kind: 'board', boardId: 'b2' }))
      .toBe('https://hub.example.com/?tab=board&board=b2')
    expect(buildHubDeepLinkUrl('https://hub.example.com', { kind: 'deck', deck: 'Physics 1' }))
      .toBe('https://hub.example.com/?tab=study&deck=Physics+1')
    expect(buildHubDeepLinkUrl('https://hub.example.com', { kind: 'file', project: 'demo', path: '../secret' })).toBeNull()
    expect(buildHubDeepLinkUrl('javascript:alert(1)', { kind: 'board' })).toBeNull()
  })

  test('extracts and strips explicit tg-hub tags', () => {
    const res = extractHubLinkTags('Сцена готова!\n[Открыть маятник](tg-hub:demo/pendulum.scene)\n[Доска](tg-hub:board:main)')
    expect(res.cleanedText).toBe('Сцена готова!')
    expect(res.targets).toHaveLength(2)
    expect(res.targets[0]).toEqual({ kind: 'scene', project: 'demo', path: 'pendulum.scene', label: 'Открыть маятник' })
    expect(res.targets[1]).toEqual({ kind: 'board', boardId: 'main', label: 'Доска' })
  })

  test('normalizes nested .scene edits and tracks recent targets by timestamp', () => {
    expect(normalizeHubFileTarget('demo', 'blackburn.scene/physics.ts'))
      .toEqual({ kind: 'scene', project: 'demo', path: 'blackburn.scene' })
    expect(normalizeHubFileTarget('demo', 'plots/error.plot'))
      .toEqual({ kind: 'plot', project: 'demo', path: 'plots/error.plot' })
    expect(normalizeHubFileTarget('demo', 'notes/readme.md')).toBeNull()

    const bus = new HubEventBus('/tmp/jarvis-test-bus')
    const before = Date.now()
    bus.recordFileChange('demo', 'blackburn.scene/physics.ts')
    bus.recordFileChange('demo', 'blackburn.scene/manifest.json')
    bus.emit({ topic: 'ui-command', command: { action: 'open-file', project: 'el', path: 'rc.circuit' } })
    const targets = bus.getRecentTargets(before)
    expect(targets).toHaveLength(2)
    expect(targets[0]?.path).toBe('blackburn.scene')
    expect(targets[1]?.path).toBe('rc.circuit')
    expect(bus.getRecentTargets(Date.now() + 5000)).toHaveLength(0)
  })

  test('attaches web_app inline buttons for HTTPS and markdown footer for HTTP', async () => {
    const httpsExtra = buildHubReplyEnhancement('https://hub.example.com', [{ kind: 'scene', project: 'demo', path: 'pendulum.scene' }])
    expect(httpsExtra.replyMarkup?.inline_keyboard[0]?.[0]?.web_app?.url).toBe('https://hub.example.com/?project=demo&file=pendulum.scene')

    const httpExtra = buildHubReplyEnhancement('http://127.0.0.1:4098', [{ kind: 'plot', project: 'demo', path: 'err.plot' }])
    expect(httpExtra.replyMarkup).toBeUndefined()
    expect(httpExtra.footerMarkdown).toContain('http://127.0.0.1:4098/?project=demo&file=err.plot')

    const sentRich: ISendRichMessageParams[] = []
    const sentPlain: ISendMessageParams[] = []
    const delivery = createDelivery(
      {
        sendRichMessage: async (params) => { sentRich.push(params) },
        sendMessage: async (params) => { sentPlain.push(params) },
      },
      123,
      { hubPublicUrl: 'https://hub.example.com' },
    )
    await delivery.send(7, 'Готово!', {
      hubTargets: [{ kind: 'circuit', project: 'el', path: 'rc.circuit' }],
    })
    expect(sentRich).toHaveLength(1)
    expect(sentRich[0]?.reply_markup?.inline_keyboard[0]?.[0]?.web_app?.url)
      .toBe('https://hub.example.com/?project=el&file=rc.circuit')
    expect(sentPlain).toHaveLength(0)
  })

  test('frontend deep-link parser validates query params and blocks traversal', () => {
    expect(parseDeepLinkFromLocation('?project=demo&file=pendulum.scene'))
      .toEqual({ action: 'open-file', project: 'demo', path: 'pendulum.scene' })
    expect(parseDeepLinkFromLocation('?tab=board&board=b1'))
      .toEqual({ action: 'open-board', boardId: 'b1' })
    expect(parseDeepLinkFromLocation('?tab=study&deck=Optics'))
      .toEqual({ action: 'open-deck', deck: 'Optics' })
    expect(parseDeepLinkFromLocation('?project=demo&file=../etc/passwd')).toBeNull()
  })

  test('round-trips URL routes for scenes, logic reports, boards, decks, and dashboard', () => {
    const sceneQuery = buildRouteSearch({ activeTab: 'lab', activeProject: 'dp', activeFile: { project: 'dp', path: 'double.scene', kind: 'scene' }, activeBoardId: null, activeStudyDeck: null })
    expect(sceneQuery).toBe('?project=dp&file=double.scene')
    expect(parseDeepLinkFromLocation(sceneQuery)).toEqual({ action: 'open-file', project: 'dp', path: 'double.scene' })

    const logicQuery = buildRouteSearch({ activeTab: 'lab', activeProject: 'dp', activeFile: { project: 'dp', path: 'double.scene', kind: 'logic', sourceKind: 'scene' }, activeBoardId: null, activeStudyDeck: null })
    expect(logicQuery).toBe('?project=dp&file=double.scene&logic=1&source=scene')
    expect(parseDeepLinkFromLocation(logicQuery)).toEqual({ action: 'open-file', project: 'dp', path: 'double.scene', isLogic: true, sourceKind: 'scene' })

    expect(buildRouteSearch({ activeTab: 'board', activeProject: null, activeBoardId: 'b2', activeStudyDeck: null })).toBe('?tab=board&board=b2')
    expect(buildRouteSearch({ activeTab: 'study', activeProject: null, activeBoardId: null, activeStudyDeck: 'Optics' })).toBe('?tab=study&deck=Optics')
    expect(buildRouteSearch({ activeTab: 'dashboard', activeProject: null, activeBoardId: null, activeStudyDeck: null })).toBe('?tab=dashboard')
  })

  test('custom scene worker uses CSP-safe blob URLs instead of data:text/javascript', () => {
    const src = readFileSync('web/src/features/lab/scene/custom/custom-scene-runtime.ts', 'utf8')
    expect(src).toContain('URL.createObjectURL(new Blob([compiledJs]')
    expect(src).toContain('URL.revokeObjectURL(moduleUrl)')
    expect(src).not.toContain('data:text/javascript')
  })
})
