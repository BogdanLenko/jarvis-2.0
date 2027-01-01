import type { FC } from 'react'
import { Film, Gauge } from 'lucide-react'
import { SliderControl, ToggleControl } from '@/components/ui'
import { useT } from '@/lib'

export interface IPrefsGeneralTabProps {
  lowPowerMode: boolean
  exportFps: number
  exportDurationSec: number
  onChangeLowPower: (enabled: boolean) => void
  onChangeFps: (fps: number) => void
  onChangeDuration: (durationSec: number) => void
}

export const PrefsGeneralTab: FC<IPrefsGeneralTabProps> = ({
  lowPowerMode,
  exportFps,
  exportDurationSec,
  onChangeLowPower,
  onChangeFps,
  onChangeDuration,
}) => {
  const { t } = useT()

  return (
    <div className="flex flex-col gap-5 p-5 sm:p-6">
      <div className="flex flex-col gap-1">
        <h3 className="text-base font-semibold text-ink">{t('prefs.performance')}</h3>
        <p className="text-sm text-ink-muted">{t('prefs.performanceHint')}</p>
      </div>

      <div className="flex flex-col gap-2 rounded-2xl bg-surface-2/65 p-4">
        <div className="flex items-center gap-2 text-xs font-medium text-ink-muted">
          <Gauge size={14} aria-hidden="true" />
          <span>{t('prefs.performance')}</span>
        </div>
        <ToggleControl
          label={t('prefs.lowPower')}
          checked={lowPowerMode}
          onChange={onChangeLowPower}
        />
        <p className="text-xs leading-relaxed text-ink-muted">{t('prefs.lowPowerHint')}</p>
      </div>

      <div className="flex flex-col gap-3 rounded-2xl bg-surface-2/65 p-4">
        <div className="flex items-center gap-2 text-xs font-medium text-ink-muted">
          <Film size={14} aria-hidden="true" />
          <span>{t('prefs.exportSection')}</span>
        </div>
        <SliderControl label={t('prefs.fps')} value={exportFps} min={15} max={60} step={5} onChange={onChangeFps} />
        <SliderControl label={t('prefs.duration')} value={exportDurationSec} min={3} max={20} step={1} unit="s" onChange={onChangeDuration} />
      </div>
    </div>
  )
}
