import type { FC, CSSProperties } from 'react'
import { cn } from '@/lib'

export interface ISliderControlProps {
  label: string
  value: number
  min: number
  max: number
  step: number
  unit?: string
  accent?: string
  onChange: (value: number) => void
}

const ACCENT_MAP: Record<string, string> = {
  slate: 'var(--slate)',
  sage: 'var(--sage)',
  coral: 'var(--coral)',
  amber: 'var(--amber)',
  plum: 'var(--plum)',
  teal: 'var(--teal)',
}

export const SliderControl: FC<ISliderControlProps> = ({
  label,
  value,
  min,
  max,
  step,
  unit,
  accent = 'slate',
  onChange,
}) => {
  const decimals = step < 0.01 ? 3 : step < 0.1 ? 2 : step < 1 ? 1 : 0
  const pct = max > min ? Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100)) : 0
  const style = {
    '--slider-accent': ACCENT_MAP[accent] ?? 'var(--slate)',
    '--slider-pct': `${pct}%`,
  } as CSSProperties

  return (
    <label className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="text-ink-secondary truncate">{label}</span>
        <span className="tabular-mono text-ink shrink-0">
          {value.toFixed(decimals)}
          {unit ? ` ${unit}` : ''}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        style={style}
        onChange={(event) => onChange(Number(event.target.value))}
        className={cn('editorial-range')}
      />
    </label>
  )
}
