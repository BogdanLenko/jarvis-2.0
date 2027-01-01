import type { FC, CSSProperties } from 'react'
import { MathSymbol, formatDisplayUnit } from '@/components/MathSymbol'
import { TruncatedText } from '@/components/ui/feedback/TruncatedText'
import { cn } from '@/lib'

export interface ISliderControlProps {
  label: string
  value: number
  min: number
  max: number
  step: number
  unit?: string
  accent?: string
  title?: string
  onChange: (value: number) => void
}

const ACCENT_MAP: Record<string, string> = {
  slate: 'var(--slate)',
  teal: 'var(--teal)',
  cyan: 'var(--teal)',
}

export const SliderControl: FC<ISliderControlProps> = ({
  label,
  value,
  min,
  max,
  step,
  unit,
  accent = 'slate',
  title,
  onChange,
}) => {
  const displayUnit = formatDisplayUnit(unit)
  const decimals = step < 0.01 ? 3 : step < 0.1 ? 2 : step < 1 ? 1 : 0
  const pct = max > min ? Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100)) : 0
  const style = {
    '--slider-accent': ACCENT_MAP[accent] ?? 'var(--slate)',
    '--slider-pct': `${pct}%`,
  } as CSSProperties

  return (
    <label title={title} className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2 text-sm">
        <TruncatedText className="text-ink-secondary"><MathSymbol text={label} /></TruncatedText>
        <span className="tabular-mono text-ink shrink-0">
          {value.toFixed(decimals)}
          {displayUnit && (
            <>
              {' '}
              <MathSymbol text={displayUnit} className="text-ink-muted" />
            </>
          )}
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
