import { DE_DICT, EN_DICT, RU_DICT, type TTranslationKey } from '@/lib/i18n/dict'
import { useWorkspaceStore } from '@/store'

export type TLanguage = 'en' | 'de' | 'ru'

export const LANGUAGE_OPTIONS: Array<{ id: TLanguage; label: string }> = [
  { id: 'en', label: 'English' },
  { id: 'de', label: 'Deutsch' },
  { id: 'ru', label: 'Русский' },
]

export const LOCALE_MAP: Record<TLanguage, string> = {
  en: 'en-US',
  de: 'de-DE',
  ru: 'ru-RU',
}

const DICTS: Record<TLanguage, Record<TTranslationKey, string>> = {
  en: EN_DICT,
  de: DE_DICT,
  ru: RU_DICT,
}

export function translate(lang: TLanguage, key: TTranslationKey): string {
  return DICTS[lang][key] ?? EN_DICT[key]
}

export function useT(): { t: (key: TTranslationKey) => string; language: TLanguage; locale: string } {
  const language = useWorkspaceStore((state) => state.language)
  return {
    t: (key) => translate(language, key),
    language,
    locale: LOCALE_MAP[language],
  }
}
