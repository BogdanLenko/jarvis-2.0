import { loadHubConfig } from '@/hub/auth'
import { createHubServer } from '@/hub/hub-server'
import { openStorage } from '@/storage/open-storage'
import type { ITaskStore } from '@/storage/tasks'

export function startStandaloneHub(): void {
  const config = loadHubConfig(process.env, process.cwd())
  let taskStore: ITaskStore | undefined
  let closeDb: (() => void) | undefined
  if (config.databasePath) {
    try {
      const opened = openStorage(config.databasePath)
      taskStore = opened.tasks
      closeDb = () => { opened.database.close() }
    } catch {
      console.info('Hub starting with JSON task store (SQLite DB unavailable or unmigrated).')
    }
  }
  const server = createHubServer({
    config,
    ...(taskStore ? { taskStore } : {}),
    logger: { info: (message) => { console.info(message) }, error: (message) => { console.error(message) } },
  })
  const shutdown = (): void => {
    server.stop()
    closeDb?.()
    process.exit(0)
  }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}

if (import.meta.main) {
  startStandaloneHub()
}
