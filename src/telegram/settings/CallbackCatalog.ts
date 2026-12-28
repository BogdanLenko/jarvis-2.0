import type { TSettingsAction } from '@/telegram/settings/settings-types'

const CALLBACK_PREFIX = 'cfg:'
const MAX_CATALOG_ENTRIES = 500
const RADIX_BASE36 = 36

export class CallbackCatalog {
  private sequence = 0
  private readonly entries = new Map<string, TSettingsAction>()

  isSettingsCallback(data: string | undefined): data is string {
    return typeof data === 'string' && data.startsWith(CALLBACK_PREFIX)
  }

  register(action: TSettingsAction): string {
    this.sequence += 1
    const token = `${CALLBACK_PREFIX}${this.sequence.toString(RADIX_BASE36)}`
    this.entries.set(token, action)
    if (this.entries.size > MAX_CATALOG_ENTRIES) {
      const oldest = this.entries.keys().next().value
      if (oldest !== undefined) this.entries.delete(oldest)
    }
    return token
  }

  resolve(data: string): TSettingsAction | null {
    return this.entries.get(data) ?? null
  }
}
