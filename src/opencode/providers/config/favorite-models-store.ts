import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

export interface IFavoriteModel {
  providerId: string
  modelId: string
  name: string
}

export interface IFavoriteModelsStore {
  list(): Promise<IFavoriteModel[]>
  has(providerId: string, modelId: string): Promise<boolean>
  toggle(item: IFavoriteModel): Promise<{ added: boolean; items: IFavoriteModel[] }>
  remove(providerId: string, modelId: string): Promise<boolean>
}

interface IFavoriteFilePayload {
  models?: unknown
}

function modelKey(providerId: string, modelId: string): string {
  return `${providerId}::${modelId}`
}

function normalizeItems(raw: unknown): IFavoriteModel[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const result: IFavoriteModel[] = []
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue
    const rec = entry as Record<string, unknown>
    if (typeof rec.providerId !== 'string' || typeof rec.modelId !== 'string') continue
    const providerId = rec.providerId.trim()
    const modelId = rec.modelId.trim()
    if (!providerId || !modelId) continue
    const key = modelKey(providerId, modelId)
    if (seen.has(key)) continue
    seen.add(key)
    const name = typeof rec.name === 'string' && rec.name.trim() ? rec.name.trim() : modelId
    result.push({ providerId, modelId, name })
  }
  return result
}

export class FavoriteModelsStore implements IFavoriteModelsStore {
  private memory: IFavoriteModel[] = []
  private loaded = false

  constructor(private readonly filePath?: string) {}

  async list(): Promise<IFavoriteModel[]> {
    return [...(await this.read())]
  }

  async has(providerId: string, modelId: string): Promise<boolean> {
    const key = modelKey(providerId, modelId)
    return (await this.read()).some((item) => modelKey(item.providerId, item.modelId) === key)
  }

  async toggle(item: IFavoriteModel): Promise<{ added: boolean; items: IFavoriteModel[] }> {
    const current = await this.read()
    const key = modelKey(item.providerId, item.modelId)
    const exists = current.some((entry) => modelKey(entry.providerId, entry.modelId) === key)
    const next = exists
      ? current.filter((entry) => modelKey(entry.providerId, entry.modelId) !== key)
      : [...current, { providerId: item.providerId.trim(), modelId: item.modelId.trim(), name: item.name.trim() || item.modelId.trim() }]
    await this.write(next)
    return { added: !exists, items: [...next] }
  }

  async remove(providerId: string, modelId: string): Promise<boolean> {
    const current = await this.read()
    const key = modelKey(providerId, modelId)
    const next = current.filter((entry) => modelKey(entry.providerId, entry.modelId) !== key)
    if (next.length === current.length) return false
    await this.write(next)
    return true
  }

  private async read(): Promise<IFavoriteModel[]> {
    if (!this.filePath) return this.memory
    if (this.loaded) return this.memory
    try {
      const parsed = JSON.parse(await readFile(this.filePath, 'utf8')) as IFavoriteFilePayload
      this.memory = normalizeItems(parsed?.models)
    } catch {
      this.memory = []
    }
    this.loaded = true
    return this.memory
  }

  private async write(items: IFavoriteModel[]): Promise<void> {
    this.memory = items
    this.loaded = true
    if (!this.filePath) return
    await mkdir(dirname(this.filePath), { recursive: true, mode: 0o700 })
    await writeFile(this.filePath, JSON.stringify({ models: items }, null, 2), { encoding: 'utf8', mode: 0o600 })
  }
}
