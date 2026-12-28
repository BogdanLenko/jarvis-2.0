import type { TWizardState } from '@/telegram/settings/settings-types'

export const DEFAULT_WIZARD_TTL_MS = 120_000

export function formatWizardKey(chatId: number, threadId: number | null): string {
  return `${chatId}:${threadId ?? 'general'}`
}

export class WizardSessionStore {
  private readonly sessions = new Map<string, TWizardState>()

  constructor(
    private readonly ttlMs: number = DEFAULT_WIZARD_TTL_MS,
    private readonly now: () => number = () => Date.now(),
  ) {}

  nextExpiry(): number {
    return this.now() + this.ttlMs
  }

  set(key: string, state: TWizardState): void {
    this.sessions.set(key, state)
  }

  get(key: string): TWizardState | null {
    const state = this.sessions.get(key)
    if (!state) return null
    if (this.now() > state.expiresAt) {
      this.sessions.delete(key)
      return null
    }
    return state
  }

  clear(key: string): boolean {
    return this.sessions.delete(key)
  }
}
