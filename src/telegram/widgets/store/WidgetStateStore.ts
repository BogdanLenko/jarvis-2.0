import { randomBytes } from 'node:crypto'
import { chmod, lstat, mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import type { IStoredWidgetRecord, TWidgetStateMap } from '@/telegram/widgets/widget-types'

const WIDGET_ID_BYTES = 3
const FILE_MODE = 0o600
const DIR_MODE = 0o700
const INDEX_FILE_NAME = 'widgets-index.json'
const WORKSPACE_WIDGETS_DIR = 'widgets'
const STATE_SUMMARY_FILE = 'state.json'

interface IIndexEntry {
  workspacePath: string
  chatId: number
  messageId?: number
}

interface IStateSummaryEntry {
  id: string
  title: string
  type: string
  messageId?: number
  state: TWidgetStateMap
  updatedAt: string
}

async function assertNotSymlink(filePath: string): Promise<void> {
  try {
    const info = await lstat(filePath)
    if (info.isSymbolicLink()) throw new Error(`Refusing to touch symlink: ${filePath}`)
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') return
    throw error
  }
}

async function atomicWriteJson(targetPath: string, data: unknown): Promise<void> {
  await assertNotSymlink(targetPath)
  const tempPath = `${targetPath}.${randomBytes(2).toString('hex')}.tmp`
  await writeFile(tempPath, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: FILE_MODE })
  await chmod(tempPath, FILE_MODE)
  await rename(tempPath, targetPath)
}

async function readJsonFile<TValue>(filePath: string): Promise<TValue | null> {
  try {
    await assertNotSymlink(filePath)
    const raw = await readFile(filePath, 'utf8')
    return JSON.parse(raw) as TValue
  } catch {
    return null
  }
}

export function generateWidgetId(): string {
  return randomBytes(WIDGET_ID_BYTES).toString('hex')
}

export class WidgetStateStore {
  private readonly workspacesDir: string
  private readonly indexPath: string
  private indexCache: Record<string, IIndexEntry> | null = null

  constructor(workspacesDir: string) {
    this.workspacesDir = resolve(workspacesDir)
    this.indexPath = join(this.workspacesDir, INDEX_FILE_NAME)
  }

  private async loadIndex(): Promise<Record<string, IIndexEntry>> {
    if (this.indexCache) return this.indexCache
    const loaded = await readJsonFile<Record<string, IIndexEntry>>(this.indexPath)
    this.indexCache = loaded ?? {}
    return this.indexCache
  }

  private async saveIndex(index: Record<string, IIndexEntry>): Promise<void> {
    await mkdir(this.workspacesDir, { recursive: true, mode: DIR_MODE })
    await atomicWriteJson(this.indexPath, index)
    this.indexCache = index
  }

  async save(record: IStoredWidgetRecord): Promise<void> {
    const widgetsDir = join(record.workspacePath, WORKSPACE_WIDGETS_DIR)
    await mkdir(widgetsDir, { recursive: true, mode: DIR_MODE })
    const recordPath = join(widgetsDir, `${record.id}.json`)
    await atomicWriteJson(recordPath, record)

    const summaryPath = join(widgetsDir, STATE_SUMMARY_FILE)
    const summary = (await readJsonFile<Record<string, IStateSummaryEntry>>(summaryPath)) ?? {}
    summary[record.id] = {
      id: record.id,
      title: record.spec.title,
      type: record.spec.type,
      ...(record.messageId !== undefined ? { messageId: record.messageId } : {}),
      state: record.state,
      updatedAt: record.updatedAt,
    }
    await atomicWriteJson(summaryPath, summary)

    const index = await this.loadIndex()
    index[record.id] = {
      workspacePath: record.workspacePath,
      chatId: record.chatId,
      ...(record.messageId !== undefined ? { messageId: record.messageId } : {}),
    }
    await this.saveIndex(index)
  }

  async getById(widgetId: string): Promise<IStoredWidgetRecord | null> {
    if (!/^[a-zA-Z0-9_-]{1,16}$/.test(widgetId)) return null
    const index = await this.loadIndex()
    const entry = index[widgetId]
    if (!entry) return null
    const recordPath = join(entry.workspacePath, WORKSPACE_WIDGETS_DIR, `${widgetId}.json`)
    return readJsonFile<IStoredWidgetRecord>(recordPath)
  }

  async updateState(widgetId: string, state: TWidgetStateMap): Promise<IStoredWidgetRecord | null> {
    const record = await this.getById(widgetId)
    if (!record) return null
    const updated: IStoredWidgetRecord = {
      ...record,
      state,
      updatedAt: new Date().toISOString(),
    }
    await this.save(updated)
    return updated
  }
}
