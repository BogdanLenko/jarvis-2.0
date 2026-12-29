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
  getSttModel(): Promise<IFavoriteModel | null>
  setSttModel(model: IFavoriteModel | null): Promise<void>
}

interface IFavoriteFilePayload {
  models?: unknown
  sttModel?: unknown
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
  private sttModel: IFavoriteModel | null = null
  private loaded = false

  constructor(private readonly filePath?: string) {}

  async list(): Promise<IFavoriteModel[]> { return [...(await this.read())] }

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
    await this.write(next, this.sttModel)
    return { added: !exists, items: [...next] }
  }

  async remove(providerId: string, modelId: string): Promise<boolean> {
    const current = await this.read()
    const key = modelKey(providerId, modelId)
    const next = current.filter((entry) => modelKey(entry.providerId, entry.modelId) !== key)
    if (next.length === current.length) return false
    await this.write(next, this.sttModel)
    return true
  }

  async getSttModel(): Promise<IFavoriteModel | null> {
    await this.read()
    return this.sttModel ? { ...this.sttModel } : null
  }

  async setSttModel(model: IFavoriteModel | null): Promise<void> {
    const current = await this.read()
    const clean = model ? { providerId: model.providerId.trim(), modelId: model.modelId.trim(), name: model.name.trim() || model.modelId.trim() } : null
    await this.write(current, clean)
  }

  private async read(): Promise<IFavoriteModel[]> {
    if (!this.filePath || this.loaded) return this.memory
    try {
      const parsed = JSON.parse(await readFile(this.filePath, 'utf8')) as IFavoriteFilePayload
      this.memory = normalizeItems(parsed?.models)
      const stt = normalizeItems(parsed?.sttModel ? [parsed.sttModel] : [])
      this.sttModel = stt[0] ?? null
    } catch { this.memory = []; this.sttModel = null }
    this.loaded = true
    return this.memory
  }

  private async write(items: IFavoriteModel[], sttModel: IFavoriteModel | null): Promise<void> {
    this.memory = items
    this.sttModel = sttModel
    this.loaded = true
    if (!this.filePath) return
    await mkdir(dirname(this.filePath), { recursive: true, mode: 0o700 })
    await writeFile(this.filePath, JSON.stringify({ models: items, sttModel }, null, 2), { encoding: 'utf8', mode: 0o600 })
  }
}
