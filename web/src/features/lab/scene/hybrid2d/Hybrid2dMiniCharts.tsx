import { useState, type FC } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { MathSymbol } from '@/features/lab/inspector/scene'
import type { IHybrid2dHistoryPoint } from '@/features/lab/scene/hybrid2d/renderer'

export interface IHybrid2dMiniChartsProps {
  history: IHybrid2dHistoryPoint[]
}

interface ISparkProps {
  label: string; value: string; unit: string
  series: number[]; secondary?: number[]; strokeClass: string; secondaryClass?: string
}

function buildPath(values: number[], minVal: number, maxVal: number, width: number, height: number): string {
  if (values.length < 2) return ''
  const span = Math.max(1e-6, maxVal - minVal)
  return values.map((val, idx) => {
    const x = (idx / Math.max(1, values.length - 1)) * width
    const y = height - ((val - minVal) / span) * (height - 8) - 4
    return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`
  }).join(' ')
}

const SparkCard: FC<ISparkProps> = ({ label, value, unit, series, secondary, strokeClass, secondaryClass }) => {
  const all = secondary ? [...series, ...secondary] : series
  const minVal = all.length > 0 ? Math.min(...all) : 0
  const maxVal = all.length > 0 ? Math.max(...all) : 1
  const pathMain = buildPath(series, minVal, maxVal, 160, 44)
  const pathSec = secondary ? buildPath(secondary, minVal, maxVal, 160, 44) : ''
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1 rounded-xl border border-hairline bg-surface px-3 py-2">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-ink-muted"><MathSymbol text={label} /></span>
        <span className="tabular-mono text-ink">{value} <span className="text-ink-muted">{unit}</span></span>
      </div>
      <svg viewBox="0 0 160 44" className="h-11 w-full overflow-visible" aria-hidden="true">
        {pathSec && <path d={pathSec} fill="none" strokeWidth="1.5" strokeDasharray="3 3" className={secondaryClass} />}
        {pathMain && <path d={pathMain} fill="none" strokeWidth="2" className={strokeClass} />}
      </svg>
    </div>
  )
}

export const Hybrid2dMiniCharts: FC<IHybrid2dMiniChartsProps> = ({ history }) => {
  const [isOpen, setIsOpen] = useState(true)
  const last = history[history.length - 1]
  const speeds = history.map((pt) => pt.speed)
  const tensions = history.map((pt) => pt.tension)
  const totals = history.map((pt) => pt.ek + pt.ep)
  const eks = history.map((pt) => pt.ek)

  return (
    <div className="shrink-0 border-t border-hairline bg-surface-2/60 px-3 py-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-ink-secondary">v(t) · T(t) · E(t)</span>
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          className="inline-flex h-6 items-center gap-1 rounded-lg px-2 text-xs text-ink-muted hover:bg-surface hover:text-ink"
          aria-label={isOpen ? 'Hide charts' : 'Show charts'}
        >
          {isOpen ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronUp size={14} aria-hidden="true" />}
        </button>
      </div>
      {isOpen && (
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
          <SparkCard label="v(t)" value={(last?.speed ?? 0).toFixed(2)} unit="m/s" series={speeds} strokeClass="stroke-slate" />
          <SparkCard label="T(t)" value={(last?.tension ?? 0).toFixed(2)} unit="N" series={tensions} strokeClass="stroke-amber" />
          <SparkCard label="E_k + E_p" value={((last?.ek ?? 0) + (last?.ep ?? 0)).toFixed(2)} unit="J" series={totals} secondary={eks} strokeClass="stroke-sage" secondaryClass="stroke-teal" />
        </div>
      )}
    </div>
  )
}
