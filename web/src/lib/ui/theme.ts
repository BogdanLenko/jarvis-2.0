import { flushSync } from 'react-dom'
import type { TTranslationKey } from '@/lib/i18n'
import type { TThemeMode } from '@/store/workspace-types'

export interface IThemeOption {
  id: TThemeMode
  isDark: boolean
  labelKey: TTranslationKey
  descKey: TTranslationKey
}

export const THEME_OPTIONS: readonly IThemeOption[] = [
  { id: 'graphite', isDark: true, labelKey: 'prefs.themeGraphite', descKey: 'prefs.themeGraphiteDesc' },
  { id: 'slate', isDark: true, labelKey: 'prefs.themeSlate', descKey: 'prefs.themeSlateDesc' },
  { id: 'light', isDark: false, labelKey: 'prefs.themeLight', descKey: 'prefs.themeLightDesc' },
] as const

export function normalizeTheme(raw: unknown): TThemeMode {
  if (raw === 'graphite' || raw === 'slate' || raw === 'light') return raw
  if (raw === 'dark') return 'graphite'
  return 'light'
}

export function isDarkThemeMode(theme: TThemeMode): boolean {
  return theme !== 'light'
}

export function applyDomTheme(theme: TThemeMode): void {
  const root = document.documentElement
  root.dataset.theme = theme
  const isDark = isDarkThemeMode(theme)
  root.classList.toggle('dark', isDark)
  root.classList.toggle('light', !isDark)
}

export function transitionTheme(
  next: TThemeMode,
  commit: (theme: TThemeMode) => void,
): void {
  const isReduced =
    document.documentElement.dataset.lowPower === 'true' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const doc = document as Document & {
    startViewTransition?: (update: () => void) => unknown
  }
  if (!isReduced && typeof doc.startViewTransition === 'function') {
    doc.startViewTransition(() => {
      applyDomTheme(next)
      flushSync(() => commit(next))
    })
    return
  }
  applyDomTheme(next)
  commit(next)
}
