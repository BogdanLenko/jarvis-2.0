import type { FC } from 'react'
import { ArrowLeft, Check } from 'lucide-react'
import { cn, THEME_OPTIONS, useT } from '@/lib'
import type { TThemeMode } from '@/store'

export interface IThemePickerSubmenuProps {
  theme: TThemeMode
  onSelect: (theme: TThemeMode) => void
  onBack: () => void
}

export const ThemePickerSubmenu: FC<IThemePickerSubmenuProps> = ({
  theme,
  onSelect,
  onBack,
}) => {
  const { t } = useT()

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={onBack}
        className="flex h-8 items-center gap-2 rounded-xl px-2 text-xs font-medium text-ink-secondary hover:bg-surface-2/75 hover:text-ink"
      >
        <ArrowLeft size={14} aria-hidden="true" />
        <span>{t('prefs.theme')}</span>
      </button>

      {THEME_OPTIONS.map((option) => {
        const isSelected = theme === option.id
        return (
          <button
            key={option.id}
            type="button"
            role="menuitemradio"
            aria-checked={isSelected}
            onClick={() => onSelect(option.id)}
            className={cn(
              'flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-left',
              isSelected ? 'bg-slate-soft text-ink' : 'text-ink hover:bg-surface-2/75',
            )}
          >
            <span
              data-theme={option.id}
              aria-hidden="true"
              className={cn(
                option.isDark ? 'dark' : 'light',
                'flex h-6 w-9 shrink-0 items-center justify-between gap-1 rounded-md border border-hairline bg-bg p-1',
              )}
            >
              <span className="h-full w-3 rounded-sm border border-hairline bg-surface" />
              <span className="h-2.5 w-2.5 rounded-full bg-slate" />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-sm font-medium leading-tight text-ink">{t(option.labelKey)}</span>
              <span className="truncate text-xs text-ink-muted">{t(option.descKey)}</span>
            </span>
            {isSelected && <Check size={14} className="shrink-0 text-slate" aria-hidden="true" />}
          </button>
        )
      })}
    </div>
  )
}
