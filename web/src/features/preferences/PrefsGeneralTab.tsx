import type { FC } from 'react'
import { SliderControl, ToggleControl } from '@/components/ui'
import { cn, LANGUAGE_OPTIONS, useT, type TLanguage } from '@/lib'

export interface IPrefsGeneralTabProps {
  language: TLanguage
  theme: 'light' | 'dark'
  exportFps: number
  exportDurationSec: number
  onChangeLanguage: (lang: TLanguage) => void
  onChangeTheme: (theme: 'light' | 'dark') => void
  onChangeFps: (fps: number) => void
  onChangeDuration: (durationSec: number) => void
}

export const PrefsGeneralTab: FC<IPrefsGeneralTabProps> = ({
  language,
  theme,
  exportFps,
  exportDurationSec,
  onChangeLanguage,
  onChangeTheme,
  onChangeFps,
  onChangeDuration,
}) => {
  const { t } = useT()

  return (
    <div className="flex flex-col gap-5 p-6">
      <div className="flex flex-col gap-1">
        <h3 className="text-base font-semibold text-ink">{t('prefs.appearance')}</h3>
        <p className="text-sm text-ink-muted">{t('prefs.appearanceHint')}</p>
      </div>

      <div className="flex items-center justify-between gap-3 rounded-2xl border border-hairline bg-surface-2 p-4">
        <span className="text-sm text-ink-secondary">{t('prefs.language')}</span>
        <div className="inline-flex rounded-full border border-hairline bg-surface p-1">
          {LANGUAGE_OPTIONS.map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => onChangeLanguage(option.id)}
              className={cn(
                'rounded-full px-3 py-1 text-xs font-medium transition-colors',
                language === option.id ? 'bg-surface-2 text-ink shadow-soft' : 'text-ink-muted hover:text-ink',
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-2xl border border-hairline bg-surface-2 p-4">
        <ToggleControl
          label={t('prefs.darkMode')}
          checked={theme === 'dark'}
          onChange={(checked) => onChangeTheme(checked ? 'dark' : 'light')}
        />
      </div>

      <div className="flex flex-col gap-4 rounded-2xl border border-hairline bg-surface-2 p-4">
        <SliderControl label={t('prefs.fps')} value={exportFps} min={15} max={60} step={5} onChange={onChangeFps} />
        <SliderControl label={t('prefs.duration')} value={exportDurationSec} min={3} max={20} step={1} unit="s" onChange={onChangeDuration} />
      </div>
    </div>
  )
}
