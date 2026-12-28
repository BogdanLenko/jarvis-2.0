import type { FC } from 'react'
import { Camera, Pause, Play, RotateCcw } from 'lucide-react'
import { useT } from '@/lib'
import { useWorkspaceStore } from '@/store'

export interface IScenePlayerBarProps {
  onExportPng: () => void
  isExporting: boolean
}

export const ScenePlayerBar: FC<IScenePlayerBarProps> = ({ onExportPng, isExporting }) => {
  const { t } = useT()
  const isPlaying = useWorkspaceStore((state) => state.scenePlaying)
  const telemetry = useWorkspaceStore((state) => state.sceneTelemetry)
  const setPlaying = useWorkspaceStore((state) => state.setScenePlaying)
  const triggerReset = useWorkspaceStore((state) => state.triggerSceneReset)

  return (
    <div className="absolute bottom-5 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border border-hairline bg-surface px-3 py-2 shadow-float">
      <button
        type="button"
        onClick={() => setPlaying(!isPlaying)}
        aria-label={isPlaying ? 'Pause' : 'Play'}
        className="flex h-8 w-8 items-center justify-center rounded-full bg-slate text-surface transition-transform active:scale-95"
      >
        {isPlaying ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
      </button>
      <span className="px-2 tabular-mono text-xs text-ink-secondary whitespace-nowrap">
        t = {telemetry.t.toFixed(2)} s
      </span>
      <button
        type="button"
        onClick={triggerReset}
        aria-label={t('common.reset')}
        className="flex h-8 w-8 items-center justify-center rounded-full text-ink-secondary hover:bg-surface-2 hover:text-ink"
      >
        <RotateCcw size={16} aria-hidden="true" />
      </button>
      <span className="h-5 w-px bg-hairline" aria-hidden="true" />
      <button
        type="button"
        onClick={onExportPng}
        disabled={isExporting}
        aria-label={t('lab.quickScreenshot')}
        title={t('lab.quickScreenshot')}
        className="inline-flex h-8 items-center gap-1 rounded-full px-3 text-xs font-medium text-ink-secondary hover:bg-surface-2 hover:text-ink disabled:opacity-50"
      >
        <Camera size={16} aria-hidden="true" />
        <span>{t('lab.snapshot')}</span>
      </button>
    </div>
  )
}
