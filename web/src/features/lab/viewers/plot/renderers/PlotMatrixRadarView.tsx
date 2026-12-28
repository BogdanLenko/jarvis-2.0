import type { FC } from 'react'
import { ACCENT_VAR, RADAR_ACCENT_ORDER, type IPlotSpec } from '@/features/lab/viewers/plot/renderers/plot-spec-types'

interface IPlotMatrixRadarViewProps {
  spec: IPlotSpec
  plotParams: Record<string, number>
  onHover: (text: string | null) => void
}

const W = 760
const H = 420

export const PlotMatrixRadarView: FC<IPlotMatrixRadarViewProps> = ({ spec, plotParams, onHover }) => {
  if (spec.type === 'heatmap') {
    const xLabels = spec.xLabels ?? []
    const yLabels = spec.yLabels ?? []
    const matrix = spec.matrix ?? []
    const rows = yLabels.length
    const cols = xLabels.length
    if (rows === 0 || cols === 0 || matrix.length === 0) {
      return <div className="py-16 text-center text-sm text-ink-muted">Пустая матрица тепловой карты</div>
    }
    const flat = matrix.flat()
    const minVal = Math.min(...flat)
    const maxVal = Math.max(...flat)
    const absMax = Math.max(1e-6, Math.abs(minVal), Math.abs(maxVal))
    const span = Math.max(1e-6, maxVal - minVal)
    const isActivity = spec.mode === 'activity'
    const threshold = plotParams.threshold ?? plotParams.thr ?? 0
    const contrast = Math.max(0.2, plotParams.contrast ?? 1)
    const lowVar = ACCENT_VAR[spec.options?.lowAccent ?? 'coral'] ?? 'var(--coral)'
    const highVar = ACCENT_VAR[spec.options?.highAccent ?? 'teal'] ?? 'var(--teal)'

    const gap = 6
    const cellSize = Math.max(18, Math.min(54, Math.floor(Math.min((W - 220 - gap * (cols - 1)) / cols, (H - 80 - gap * (rows - 1)) / rows))))
    const gridW = cols * cellSize + (cols - 1) * gap
    const gridH = rows * cellSize + (rows - 1) * gap
    const startX = Math.round((W - gridW) / 2)
    const startY = Math.round((H - 28 - gridH) / 2)
    const showValues = rows <= 8 && cols <= 8 && spec.options?.showValues !== false

    return (
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto select-none" role="img" aria-label={spec.title ?? 'Heatmap'} onPointerLeave={() => onHover(null)}>
        {matrix.map((row, rIdx) => {
          const ry = startY + rIdx * (cellSize + gap)
          return (
            <g key={`${rIdx}-${yLabels[rIdx]}`}>
              <text x={startX - 12} y={ry + cellSize / 2 + 4} textAnchor="end" fontSize="12" fill="var(--ink-secondary)">{yLabels[rIdx]}</text>
              {row.map((val, cIdx) => {
                const cx = startX + cIdx * (cellSize + gap)
                const ratio = isActivity
                  ? Math.max(0, Math.min(1, ((val - minVal) / span) * contrast))
                  : Math.max(-1, Math.min(1, (val / absMax) * contrast))
                const pct = Math.round(Math.abs(ratio) * 100)
                const fill = ratio >= 0
                  ? `color-mix(in srgb, ${highVar} ${pct}%, var(--surface-2))`
                  : `color-mix(in srgb, ${lowVar} ${pct}%, var(--surface-2))`
                const isDimmed = !isActivity && Math.abs(val) < threshold
                const textFill = pct > 62 && !isDimmed ? 'var(--surface)' : 'var(--ink)'
                return (
                  <g key={`${rIdx}-${cIdx}`} onPointerEnter={() => onHover(`${yLabels[rIdx]} × ${xLabels[cIdx]} = ${val.toFixed(2)}`)}>
                    <rect x={cx} y={ry} width={cellSize} height={cellSize} rx="8" fill={fill} fillOpacity={isDimmed ? 0.25 : 1} className="transition-opacity hover:opacity-90" />
                    {showValues && cellSize >= 30 && (
                      <text x={cx + cellSize / 2} y={ry + cellSize / 2 + 4} textAnchor="middle" fontSize="10" fontWeight="600" fill={textFill} className="tabular-mono">
                        {Math.abs(val) >= 10 ? val.toFixed(0) : val.toFixed(2)}
                      </text>
                    )}
                  </g>
                )
              })}
            </g>
          )
        })}
        {xLabels.map((label, cIdx) => (
          <text key={`${cIdx}-${label}`} x={startX + cIdx * (cellSize + gap) + cellSize / 2} y={startY + gridH + 20} textAnchor="middle" fontSize="12" fill="var(--ink-secondary)">{label}</text>
        ))}
      </svg>
    )
  }

  // radar
  const axes = spec.axes ?? []
  const seriesList = spec.series ?? []
  if (axes.length < 3 || seriesList.length === 0) {
    return <div className="py-16 text-center text-sm text-ink-muted">Недостаточно осей или серий для радар-графика</div>
  }
  const cx = 264; const cy = H / 2; const radius = 136
  const getVals = (sIdx: number): number[] => axes.map((_, aIdx) => (
    sIdx === 0 && plotParams[`a${aIdx}`] !== undefined ? plotParams[`a${aIdx}`]! : (seriesList[sIdx]?.values[aIdx] ?? 0)
  ))
  const allVals = seriesList.flatMap((_, sIdx) => getVals(sIdx))
  const maxVal = spec.maxValue && spec.maxValue > 0 ? spec.maxValue : Math.max(1, ...allVals) * 1.1
  const pointAt = (aIdx: number, scale: number): [number, number] => {
    const angle = -Math.PI / 2 + (aIdx * Math.PI * 2) / axes.length
    return [cx + Math.cos(angle) * radius * scale, cy + Math.sin(angle) * radius * scale]
  }

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto select-none" role="img" aria-label={spec.title ?? 'Radar'} onPointerLeave={() => onHover(null)}>
      {[0.25, 0.5, 0.75, 1].map((scale) => (
        <polygon
          key={scale}
          points={axes.map((_, idx) => pointAt(idx, scale).join(',')).join(' ')}
          fill="none" stroke="var(--hairline)" strokeWidth="1" strokeDasharray={scale < 1 ? '4 4' : undefined}
        />
      ))}
      {axes.map((label, aIdx) => {
        const [ex, ey] = pointAt(aIdx, 1)
        const [lx, ly] = pointAt(aIdx, 1.18)
        const anchor = Math.abs(lx - cx) < 10 ? 'middle' : lx > cx ? 'start' : 'end'
        const summary = seriesList.map((series, sIdx) => `${series.label}: ${(getVals(sIdx)[aIdx] ?? 0).toFixed(0)}`).join(' · ')
        return (
          <g key={label} onPointerEnter={() => onHover(`${label} — ${summary}`)}>
            <line x1={cx} y1={cy} x2={ex} y2={ey} stroke="var(--hairline)" strokeWidth="1" />
            <text x={lx} y={ly + 4} textAnchor={anchor} fontSize="12" fill="var(--ink-secondary)">{label}</text>
          </g>
        )
      })}
      {seriesList.slice(0, 4).map((series, sIdx) => {
        const color = ACCENT_VAR[series.accent ?? ''] ?? RADAR_ACCENT_ORDER[sIdx % RADAR_ACCENT_ORDER.length]
        const vals = getVals(sIdx)
        const coords = vals.map((val, aIdx) => pointAt(aIdx, Math.max(0, Math.min(1, val / maxVal))))
        const avg = vals.reduce((acc, v) => acc + v, 0) / (vals.length || 1)
        const ly = 120 + sIdx * 42
        return (
          <g key={series.label}>
            <polygon points={coords.map((pt) => pt.join(',')).join(' ')} fill={color} fillOpacity="0.16" stroke={color} strokeWidth="2.4" strokeLinejoin="round" />
            {coords.map(([px, py], aIdx) => (
              <circle key={aIdx} cx={px} cy={py} r="4.5" fill={color} stroke="var(--surface)" strokeWidth="1.5" onPointerEnter={() => onHover(`${series.label} · ${axes[aIdx]} = ${(vals[aIdx] ?? 0).toFixed(1)}`)} />
            ))}
            <rect x="488" y={ly} width="236" height="32" rx="16" fill="var(--surface-2)" />
            <circle cx="508" cy={ly + 16} r="6" fill={color} />
            <text x="524" y={ly + 20} fontSize="13" fill="var(--ink-secondary)">{series.label}</text>
            <text x="708" y={ly + 20} textAnchor="end" fontSize="12" fontWeight="600" fill="var(--ink)" className="tabular-mono">avg {avg.toFixed(0)}</text>
          </g>
        )
      })}
    </svg>
  )
}
