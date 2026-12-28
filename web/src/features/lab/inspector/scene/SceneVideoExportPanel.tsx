import { useState, type FC } from 'react'
import { ArrowLeft, Film, FolderOutput } from 'lucide-react'
import { Button, SliderControl } from '@/components/ui'
import type { IVideoExportOptions, TVideoResolution } from '@/features/lab/scene/scene-export'
import { cn, useT } from '@/lib'

export interface ISceneVideoExportPanelProps {
  isExporting: boolean
  onBack: () => void
  onExport: (options: IVideoExportOptions) => void
}

const FPS_OPTIONS = [24, 30, 60] as const
const RESOLUTION_OPTIONS: ReadonlyArray<{ id: TVideoResolution; labelKey?: 'lab.resolutionSource'; text?: string }> = [
  { id: 'source', labelKey: 'lab.resolutionSource' },
  { id: '720p', text: '720p' },
  { id: '1080p', text: '1080p' },
]

export const SceneVideoExportPanel: FC<ISceneVideoExportPanelProps> = ({ isExporting, onBack, onExport }) => {
  const { t } = useT()
  const [durationSec, setDurationSec] = useState(5)
  const [fps, setFps] = useState<number>(30)
  const [resolution, setResolution] = useState<TVideoResolution>('720p')

  return (
    <div className="anim-fade-in flex flex-col gap-4 p-4">
      <div className="flex items-center gap-2 border-b border-hairline pb-3">
        <button
          type="button"
          onClick={onBack}
          disabled={isExporting}
          aria-label={t('common.cancel')}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-ink-secondary hover:bg-surface-2 hover:text-ink disabled:opacity-50"
        >
          <ArrowLeft size={16} aria-hidden="true" />
        </button>
        <Film size={16} className="shrink-0 text-slate" aria-hidden="true" />
        <h3 className="text-sm font-semibold text-ink">{t('lab.exportVideo')}</h3>
      </div>

      <SliderControl
        label={t('lab.duration')}
        value={durationSec}
        min={2}
        max={30}
        step={1}
        unit="s"
        accent="slate"
        onChange={setDurationSec}
      />

      <div className="flex flex-col gap-2">
        <span className="text-xs font-medium text-ink-secondary">{t('lab.fps')}</span>
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-surface-2 p-1">
          {FPS_OPTIONS.map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setFps(value)}
              className={cn(
                'h-8 rounded-lg text-xs font-medium tabular-mono transition-colors',
                fps === value ? 'bg-surface text-ink shadow-soft' : 'text-ink-muted hover:text-ink',
              )}
            >
              {value}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-xs font-medium text-ink-secondary">{t('lab.resolution')}</span>
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-surface-2 p-1">
          {RESOLUTION_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setResolution(opt.id)}
              className={cn(
                'h-8 rounded-lg text-xs font-medium transition-colors',
                resolution === opt.id ? 'bg-surface text-ink shadow-soft' : 'text-ink-muted hover:text-ink',
              )}
            >
              {opt.labelKey ? t(opt.labelKey) : opt.text}
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-2 rounded-xl border border-hairline bg-surface-2 px-3 py-2 text-xs text-ink-secondary">
        <FolderOutput size={14} className="shrink-0 text-amber" aria-hidden="true" />
        <span className="truncate">{t('lab.outputFolder')}</span>
      </div>

      <div className="flex flex-col gap-2 pt-1">
        <Button
          size="sm"
          variant="primary"
          disabled={isExporting}
          onClick={() => onExport({ durationSec, fps, resolution })}
        >
          <Film size={16} aria-hidden="true" />
          <span>{isExporting ? t('lab.encodingMp4') : t('lab.exportMp4')}</span>
        </Button>
        <Button size="sm" variant="ghost" disabled={isExporting} onClick={onBack}>
          {t('common.cancel')}
        </Button>
      </div>
    </div>
  )
}
