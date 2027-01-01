import { useEffect, useState, type CSSProperties, type FC } from 'react'
import { cn } from '@/lib'
import { useWorkspaceStore } from '@/store'

export interface ISceneTimelinePopoverProps {
  isOpen: boolean
  onClose: () => void
}

const EXIT_MS = 160

export const SceneTimelinePopover: FC<ISceneTimelinePopoverProps> = ({ isOpen, onClose }) => {
  const timeline = useWorkspaceStore((state) => state.sceneTimeline)
  const seekTimeline = useWorkspaceStore((state) => state.seekSceneTimeline)
  const setScrubbing = useWorkspaceStore((state) => state.setSceneScrubbing)
  const jumpLive = useWorkspaceStore((state) => state.jumpSceneLive)
  const [isRendered, setIsRendered] = useState(isOpen)

  useEffect(() => {
    if (isOpen) { setIsRendered(true); return }
    if (!isRendered) return
    if (document.documentElement.dataset.lowPower === 'true') { setIsRendered(false); return }
    const timer = window.setTimeout(() => setIsRendered(false), EXIT_MS)
    return () => window.clearTimeout(timer)
  }, [isOpen, isRendered])

  useEffect(() => {
    if (!isOpen) return
    const onKey = (event: KeyboardEvent): void => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isOpen, onClose])

  useEffect(() => {
    if (!timeline.isScrubbing) return
    const onRelease = (): void => {
      const latest = useWorkspaceStore.getState().sceneTimeline
      if (latest.currentT >= latest.maxT - 0.06) jumpLive()
      else setScrubbing(false)
    }
    window.addEventListener('pointerup', onRelease)
    window.addEventListener('pointercancel', onRelease)
    return () => {
      window.removeEventListener('pointerup', onRelease)
      window.removeEventListener('pointercancel', onRelease)
    }
  }, [timeline.isScrubbing, jumpLive, setScrubbing])

  if (!isRendered) return null

  const minT = timeline.minT
  const maxT = Math.max(minT + 0.05, timeline.maxT)
  const currentT = Math.max(minT, Math.min(maxT, timeline.isLive ? timeline.maxT : timeline.currentT))
  const span = Math.max(0.05, maxT - minT)
  const pct = Math.max(0, Math.min(100, ((currentT - minT) / span) * 100))
  const behindSec = Math.max(0, timeline.maxT - currentT)
  const sliderStyle = { '--slider-accent': 'var(--slate)', '--slider-pct': `${pct}%` } as CSSProperties

  return (
    <div
      className={cn(
        'absolute bottom-full left-1/2 z-30 mb-2 flex w-72 -translate-x-1/2 items-center gap-2 rounded-full px-3 py-1.5 apple-glass-menu sm:w-80',
        isOpen ? 'timeline-unfold-in' : 'timeline-unfold-out pointer-events-none',
      )}
    >
      <span className="shrink-0 tabular-mono text-xs text-ink-muted">{minT.toFixed(1)}s</span>
      <input
        type="range"
        aria-label="Timeline scrubber"
        min={minT}
        max={maxT}
        step="any"
        value={currentT}
        style={sliderStyle}
        onPointerDown={() => setScrubbing(true)}
        onChange={(event) => seekTimeline(Number(event.target.value))}
        className="editorial-range min-w-0 flex-1"
      />
      <button
        type="button"
        onClick={jumpLive}
        className={cn(
          'inline-flex h-5 shrink-0 items-center gap-1 rounded-full px-2 tabular-mono text-xs font-medium',
          timeline.isLive ? 'bg-slate-soft text-slate' : 'bg-surface-2 text-ink-secondary hover:text-ink',
        )}
      >
        <span className={cn('h-1.5 w-1.5 rounded-full', timeline.isLive ? 'bg-slate' : 'bg-ink-muted')} aria-hidden="true" />
        <span>{timeline.isLive ? 'LIVE' : `-${behindSec.toFixed(1)}s`}</span>
      </button>
    </div>
  )
}
