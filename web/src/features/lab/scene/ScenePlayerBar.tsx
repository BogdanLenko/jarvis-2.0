import { useState, type FC } from 'react'
import { Camera, Pause, Play, RotateCcw } from 'lucide-react'
import { SceneTimelinePopover } from '@/features/lab/scene/timeline'
import { cn, useT } from '@/lib'
import { useWorkspaceStore } from '@/store'

export interface IScenePlayerBarProps {
  onExportPng: () => void
  isExporting: boolean
}

export const ScenePlayerBar: FC<IScenePlayerBarProps> = ({ onExportPng, isExporting }) => {
  const { t } = useT()
  const [isTimelineOpen, setIsTimelineOpen] = useState(false)
  const isPlaying = useWorkspaceStore((state) => state.scenePlaying)
  const telemetry = useWorkspaceStore((state) => state.sceneTelemetry)
  const isLive = useWorkspaceStore((state) => state.sceneTimeline.isLive)
  const currentT = useWorkspaceStore((state) => state.sceneTimeline.currentT)
  const displayT = isLive ? telemetry.t : currentT
  const setPlaying = useWorkspaceStore((state) => state.setScenePlaying)
  const triggerReset = useWorkspaceStore((state) => state.triggerSceneReset)

  return (
    <div className="absolute bottom-3 left-1/2 z-20 -translate-x-1/2 sm:bottom-4">
      <SceneTimelinePopover isOpen={isTimelineOpen} onClose={() => setIsTimelineOpen(false)} />
      <div className="flex items-center gap-1 rounded-full bg-surface/88 pl-1 pr-2 py-1 shadow-float backdrop-blur-md">
        <button
          type="button"
          onClick={() => setPlaying(!isPlaying)}
          aria-label={isPlaying ? t('lab.pause') : t('lab.play')}
          title={isPlaying ? t('lab.pause') : t('lab.play')}
          className="play-btn-press relative flex h-7 w-7 items-center justify-center rounded-full bg-slate text-white shadow-soft hover:opacity-95"
        >
          <Play
            size={14}
            aria-hidden="true"
            className={cn(
              'absolute inset-0 m-auto fill-current transition-all duration-200',
              isPlaying ? '-rotate-45 scale-75 opacity-0' : 'rotate-0 scale-100 opacity-100',
            )}
          />
          <Pause
            size={14}
            aria-hidden="true"
            className={cn(
              'absolute inset-0 m-auto fill-current transition-all duration-200',
              isPlaying ? 'rotate-0 scale-100 opacity-100' : 'rotate-45 scale-75 opacity-0',
            )}
          />
        </button>
        <button
          type="button"
          onClick={() => setIsTimelineOpen((prev) => !prev)}
          aria-expanded={isTimelineOpen}
          title={t('lab.timeline')}
          className={cn(
            'inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 tabular-mono text-xs whitespace-nowrap',
            isTimelineOpen ? 'bg-surface-2 text-ink' : 'text-ink-secondary hover:bg-surface-2/70 hover:text-ink',
          )}
        >
          {!isLive && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-slate" aria-hidden="true" />}
          <span>t = {displayT.toFixed(2)} s</span>
        </button>
        <button
          type="button"
          onClick={triggerReset}
          aria-label={t('common.reset')}
          title={t('common.reset')}
          className="flex h-7 w-7 items-center justify-center rounded-full text-ink-secondary hover:bg-surface-2 hover:text-ink"
        >
          <RotateCcw size={14} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onExportPng}
          disabled={isExporting}
          aria-label={t('lab.quickScreenshot')}
          title={t('lab.quickScreenshot')}
          className="inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-xs font-medium text-ink-secondary hover:bg-surface-2 hover:text-ink disabled:opacity-50"
        >
          <Camera size={14} aria-hidden="true" />
          <span className="hidden sm:inline">{t('lab.snapshot')}</span>
        </button>
      </div>
    </div>
  )
}
