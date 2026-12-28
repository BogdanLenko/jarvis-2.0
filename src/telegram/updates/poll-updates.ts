import type { IUpdate } from '@/telegram/auth/update-types'
import { parseUpdate } from '@/telegram/updates/parse-update'
import { updateKey } from '@/telegram/updates/update-key'

const POLL_TIMEOUT_SECONDS = 25
const RETRY_DELAY_MS = 2_000
const ALLOWED_UPDATES = ['message', 'callback_query', 'widget_query', 'stopped_message_generation']

interface IPollApi {
  getUpdates(request: { offset?: number; timeout: number; allowed_updates: string[] }, signal?: AbortSignal): Promise<unknown[]>
}

export interface IPollLogger {
  error(message: string): void
}

const defaultLogger: IPollLogger = {
  error: (message) => { console.error(message) },
}

async function defaultDelay(signal: AbortSignal): Promise<void> {
  if (signal.aborted) return
  await new Promise<void>((resolve) => {
    const onAbort = () => { clearTimeout(timer); resolve() }
    const timer = setTimeout(() => { signal.removeEventListener('abort', onAbort); resolve() }, RETRY_DELAY_MS)
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

async function handleBatch(updates: IUpdate[], handle: (update: IUpdate) => Promise<void>): Promise<void> {
  const groups = new Map<string, IUpdate[]>()
  for (const update of updates) {
    const key = updateKey(update)
    const group = groups.get(key) || []
    group.push(update)
    groups.set(key, group)
  }
  const results = await Promise.allSettled([...groups.values()].map(async (group) => {
    for (const update of group) await handle(update)
  }))
  if (results.some((result) => result.status === 'rejected')) throw new Error('Batch handling failed')
}

export async function pollUpdates(
  api: IPollApi,
  handle: (update: IUpdate) => Promise<void>,
  signal: AbortSignal,
  delay: (signal: AbortSignal) => Promise<void> = defaultDelay,
  logger: IPollLogger = defaultLogger,
): Promise<void> {
  let offset: number | undefined
  while (!signal.aborted) {
    try {
      const raw = await api.getUpdates({ offset, timeout: POLL_TIMEOUT_SECONDS, allowed_updates: ALLOWED_UPDATES }, signal)
      const updates = raw.map(parseUpdate)
      if (updates.some((update) => update === null)) throw new Error('Invalid Telegram update')
      const validUpdates = updates.filter((update): update is IUpdate => update !== null)
      await handleBatch(validUpdates, handle)
      if (validUpdates.length > 0) offset = Math.max(...validUpdates.map((update) => update.update_id)) + 1
    } catch (error: unknown) {
      if (signal.aborted) return
      const detail = error instanceof Error ? error.message : 'unknown error'
      logger.error(`Telegram polling or update handling failed; retrying: ${detail}`)
      await delay(signal)
    }
  }
}
