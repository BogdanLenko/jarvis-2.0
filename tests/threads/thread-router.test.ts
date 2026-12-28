import { describe, expect, test } from 'bun:test'
import { MemoryThreadStore } from '@/storage/MemoryThreadStore'
import { ThreadRouter } from '@/threads/ThreadRouter'

function createRouter() {
  const store = new MemoryThreadStore()
  const topics: Array<{ chatId: number; name: string }> = []
  const edits: Array<{ chatId: number; threadId: number; name: string }> = []
  const api = {
    createTopic: async (chatId: number, name: string) => {
      topics.push({ chatId, name })
      return 100 + topics.length
    },
    editTopic: async (chatId: number, threadId: number, name: string) => {
      edits.push({ chatId, threadId, name })
    },
  }
  const workspace = async (bot: number, chat: number, thread: number | null) => `/w/${bot}/${chat}/${thread ?? 'general'}`
  return { store, topics, edits, router: new ThreadRouter(store, api, workspace, 55, 77, 'Inbox', 'Daemon') }
}

describe('ThreadRouter', () => {
  test('creates system topics once and restores their saved IDs', async () => {
    const { router, topics } = createRouter()
    const first = await router.ensureSystemTopics()
    const second = await router.ensureSystemTopics()
    expect(first).toEqual(second)
    expect(topics).toEqual([{ chatId: 77, name: 'Inbox' }, { chatId: 77, name: 'Daemon' }])
    expect(first.inbox.messageThreadId).toBe(101)
    expect(first.daemon.messageThreadId).toBe(102)
  })

  test('concurrent bootstrap and topic lookup do not create duplicates', async () => {
    const { router, topics } = createRouter()
    const systems = await Promise.all([router.ensureSystemTopics(), router.ensureSystemTopics()])
    const dynamic = await Promise.all([router.resolve(201), router.resolve(201)])
    expect(systems[0]).toEqual(systems[1])
    expect(topics).toHaveLength(2)
    expect(dynamic[0]?.id).toBe(dynamic[1]?.id)
  })

  test('routes General and independent dynamic topics to stable workspaces', async () => {
    const { router } = createRouter()
    const general = await router.resolve(null)
    const first = await router.resolve(201)
    const second = await router.resolve(202)
    expect(general.kind).toBe('general')
    expect(first.workspacePath).toBe('/w/55/77/201')
    expect(second.workspacePath).toBe('/w/55/77/202')
    expect((await router.resolve(201)).id).toBe(first.id)
  })

  test('renames an implicitly named topic once after meaningful text', async () => {
    const { router, edits } = createRouter()
    await router.registerCreated(201, 'New topic', true)
    await router.renameFromText(201, '/start')
    await router.renameFromText(201, '  Исследование квантовой оптики  ')
    await router.renameFromText(201, 'Другой текст')
    expect(edits).toEqual([{ chatId: 77, threadId: 201, name: 'Исследование квантовой оптики' }])
  })

  test('preserves explicit and system names', async () => {
    const { router, edits } = createRouter()
    const { inbox } = await router.ensureSystemTopics()
    await router.registerCreated(201, 'Моя тема', false)
    await router.renameFromText(201, 'Название не менять')
    await router.renameFromText(inbox.messageThreadId!, 'Быстрая задача')
    expect(edits).toHaveLength(0)
  })
})
