import type { FC } from 'react'
import type { ICircuitWavePoint } from '@/features/lab/viewers/circuit/engine'

export interface ICircuitOscilloscopeProps {
  label: string
  points: ICircuitWavePoint[]
}

function toPolyline(points: ICircuitWavePoint[], pick: (pt: ICircuitWavePoint) => number, w: number, h: number): string {
  if (points.length < 2) return ''
  let min = Infinity; let max = -Infinity
  for (const pt of points) { const v = pick(pt); if (v < min) min = v; if (v > max) max = v }
  const span = Math.max(1e-4, max - min)
  const padMin = min - span * 0.15; const padMax = max + span * 0.15
  return points.map((pt, idx) => {
    const x = (idx / Math.max(1, points.length - 1)) * w
    const y = h - ((pick(pt) - padMin) / (padMax - padMin)) * h
    return `${x.toFixed(1)},${y.toFixed(1)}`
  }).join(' ')
}

export const CircuitOscilloscope: FC<ICircuitOscilloscopeProps> = ({ label, points }) => {
  const last = points[points.length - 1]
  const vLine = toPolyline(points, (pt) => pt.v, 480, 64)
  const iLine = toPolyline(points, (pt) => pt.i, 480, 64)

  return (
    <div className="flex h-28 shrink-0 flex-col gap-1 border-t border-hairline bg-surface px-4 py-2">
      <div className="flex items-center justify-between gap-4 text-xs">
        <span className="font-medium text-ink-secondary truncate">{label}</span>
        <div className="flex items-center gap-4 tabular-mono">
          <span className="text-slate">V = {(last?.v ?? 0).toFixed(2)} V</span>
          <span className="text-coral">I = {((last?.i ?? 0) * 1000).toFixed(1)} mA</span>
        </div>
      </div>
      <div className="relative min-h-0 flex-1 overflow-hidden rounded-lg bg-surface-2">
        <svg viewBox="0 0 480 64" preserveAspectRatio="none" className="h-full w-full">
          <line x1={0} y1={32} x2={480} y2={32} stroke="var(--hairline-strong)" strokeDasharray="3 3" />
          {vLine && <polyline points={vLine} fill="none" stroke="var(--slate)" strokeWidth={1.8} />}
          {iLine && <polyline points={iLine} fill="none" stroke="var(--coral)" strokeWidth={1.5} opacity={0.85} />}
        </svg>
      </div>
    </div>
  )
}
