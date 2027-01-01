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
    <div className="absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-surface/88 px-2.5 py-1.5 shadow-float backdrop-blur-md sm:bottom-5 sm:gap-2 sm:px-3 sm:py-2">
      <button
        type="button"
        onClick={() => setPlaying(!isPlaying)}
        aria-label={isPlaying ? 'Pause' : 'Play'}
        className="play-btn-press relative flex h-8 w-8 items-center justify-center rounded-full bg-slate text-white shadow-soft hover:opacity-95"
      >
        <Play
          size={14}
          aria-hidden="true"
          className={`absolute translate-x-px fill-current transition-all duration-200 ${isPlaying ? '-rotate-45 scale-75 opacity-0' : 'rotate-0 scale-100 opacity-100'}`}
        />
        <Pause
          size={14}
          aria-hidden="true"
          className={`absolute fill-current transition-all duration-200 ${isPlaying ? 'rotate-0 scale-100 opacity-100' : 'rotate-45 scale-75 opacity-0'}`}
        />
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
      <button
        type="button"
        onClick={onExportPng}
        disabled={isExporting}
        aria-label={t('lab.quickScreenshot')}
        title={t('lab.quickScreenshot')}
        className="inline-flex h-8 items-center gap-1 rounded-full px-3 text-xs font-medium text-ink-secondary hover:bg-surface-2 hover:text-ink disabled:opacity-50"
      >
        <Camera size={16} aria-hidden="true" />
        <span className="hidden sm:inline">{t('lab.snapshot')}</span>
      </button>
    </div>
  )
}
