import type { FC } from 'react'
import { ACCENT_LIST, ACCENT_VAR, type IPlotSpec } from '@/features/lab/viewers/plot/renderers/plot-spec-types'

interface IPlotStatisticalViewProps { spec: IPlotSpec; plotParams: Record<string, number>; onHover: (text: string | null) => void }
const W = 760
const H = 420
function makeRand(seed: number): () => number {
  let state = (seed || 11) >>> 0
  return () => { state = (state * 1664525 + 1013904223) >>> 0; return Math.max(1e-6, state / 4294967296) }
}

export const PlotStatisticalView: FC<IPlotStatisticalViewProps> = ({ spec, plotParams, onHover }) => {
  if (spec.type === 'donut') {
    const items = spec.data ?? []; const isPie = spec.mode === 'pie'
    const values = items.map((item, idx) => Math.max(0, plotParams[`d${idx}`] ?? item.value))
    const total = values.reduce((acc, value) => acc + value, 0) || 1
    const cx = 240; const cy = H / 2; const outerR = 136; const innerR = isPie ? 0 : 86; let angle = -Math.PI / 2
    return (
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto select-none" role="img" aria-label={spec.title ?? 'Donut'} onPointerLeave={() => onHover(null)}>
        {items.map((item, idx) => {
          const val = values[idx] ?? 0; const frac = val / total; const next = angle + frac * Math.PI * 2; const large = frac > 0.5 ? 1 : 0
          const color = ACCENT_VAR[item.accent ?? ''] ?? ACCENT_LIST[idx % ACCENT_LIST.length]
          const x1 = cx + outerR * Math.cos(angle); const y1 = cy + outerR * Math.sin(angle)
          const x2 = cx + outerR * Math.cos(next); const y2 = cy + outerR * Math.sin(next)
          const d = isPie
            ? `M${cx} ${cy}L${x1} ${y1}A${outerR} ${outerR} 0 ${large} 1 ${x2} ${y2}Z`
            : `M${x1} ${y1}A${outerR} ${outerR} 0 ${large} 1 ${x2} ${y2}L${cx + innerR * Math.cos(next)} ${cy + innerR * Math.sin(next)}A${innerR} ${innerR} 0 ${large} 0 ${cx + innerR * Math.cos(angle)} ${cy + innerR * Math.sin(angle)}Z`
          angle = next; const ly = 96 + idx * 42
          return (
            <g key={item.label} onPointerEnter={() => onHover(`${item.label}: ${Math.round(frac * 100)}% (${val.toFixed(1)})`)}>
              {frac > 0.001 && <path d={d} fill={color} stroke="var(--surface)" strokeWidth="3" className="transition-opacity hover:opacity-85" />}
              <rect x="432" y={ly} width="280" height="32" rx="16" fill="var(--surface-2)" />
              <circle cx="452" cy={ly + 16} r="6" fill={color} />
              <text x="468" y={ly + 20} fontSize="13" fill="var(--ink-secondary)">{item.label}</text>
              <text x="694" y={ly + 20} textAnchor="end" fontSize="13" fontWeight="600" fill="var(--ink)" className="tabular-mono">{Math.round(frac * 100)}%</text>
            </g>
          )
        })}
        {!isPie && (<><text x={cx} y={cy + 8} textAnchor="middle" fontSize="34" fontWeight="700" fill="var(--ink)">100%</text><text x={cx} y={cy + 32} textAnchor="middle" fontSize="13" fill="var(--ink-muted)">{spec.centerLabel ?? 'total'}</text></>)}
      </svg>
    )
  }

  if (spec.type === 'scatter') {
    const rand = makeRand(spec.options?.seed ?? 7)
    const sigma = plotParams.sigma ?? 0.9; const slope = plotParams.m ?? 0.85
    const count = Math.max(8, Math.min(120, Math.round(plotParams.N ?? 56)))
    const pts = spec.points && spec.points.length > 0
      ? spec.points
      : Array.from({ length: count }, () => { const x = rand() * 10; return { x, y: -2 + slope * x + Math.sqrt(-2 * Math.log(rand())) * Math.cos(2 * Math.PI * rand()) * sigma } })
    const n = pts.length || 1; const mx = pts.reduce((a, p) => a + p.x, 0) / n; const my = pts.reduce((a, p) => a + p.y, 0) / n
    const b1 = pts.reduce((a, p) => a + (p.x - mx) * (p.y - my), 0) / (pts.reduce((a, p) => a + (p.x - mx) ** 2, 0) || 1); const b0 = my - b1 * mx
    const minX = Math.min(...pts.map((p) => p.x)); const maxX = Math.max(...pts.map((p) => p.x))
    const minY = Math.min(...pts.map((p) => p.y)); const maxY = Math.max(...pts.map((p) => p.y))
    const padL = 56; const padR = 24; const padT = 28; const padB = 44
    const toX = (x: number) => padL + ((x - minX) / Math.max(1e-4, maxX - minX)) * (W - padL - padR)
    const toY = (y: number) => padT + (1 - (y - minY) / Math.max(1e-4, maxY - minY)) * (H - padT - padB)
    const dotColor = ACCENT_VAR[spec.options?.accent ?? 'slate'] ?? 'var(--slate)'
    const lineColor = ACCENT_VAR[spec.options?.trendAccent ?? 'coral'] ?? 'var(--coral)'
    return (
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto select-none" role="img" aria-label={spec.title ?? 'Scatter'} onPointerLeave={() => onHover(null)}>
        {[0, 0.25, 0.5, 0.75, 1].map((t) => { const gy = padT + (H - padT - padB) * t; return <g key={t}><line x1={padL} x2={W - padR} y1={gy} y2={gy} stroke="var(--hairline)" strokeDasharray="4 4" /><text x={padL - 8} y={gy + 4} textAnchor="end" fontSize="11" fill="var(--ink-muted)" className="tabular-mono">{(maxY - (maxY - minY) * t).toFixed(1)}</text></g> })}
        {spec.options?.showTrend !== false && <line x1={toX(minX)} y1={toY(b0 + b1 * minX)} x2={toX(maxX)} y2={toY(b0 + b1 * maxX)} stroke={lineColor} strokeWidth="2.5" />}
        {pts.map((pt, idx) => <circle key={`${idx}-${pt.x}`} cx={toX(pt.x)} cy={toY(pt.y)} r="5" fill={dotColor} fillOpacity="0.68" stroke={dotColor} strokeWidth="1" onPointerEnter={() => onHover(`x=${pt.x.toFixed(2)} · y=${pt.y.toFixed(2)}`)} />)}
      </svg>
    )
  }

  // histogram
  const muParam = plotParams.mu ?? 0
  const sigmaParam = Math.max(0.1, plotParams.sigma ?? 1)
  const bins = Math.max(4, Math.min(40, Math.round(plotParams.bins ?? spec.bins ?? 16)))
  const hasRaw = Boolean(spec.values && spec.values.length > 0)
  const rand = makeRand(spec.options?.seed ?? 11)
  const values = hasRaw
    ? spec.values!
    : Array.from({ length: 240 }, () => muParam + sigmaParam * Math.sqrt(-2 * Math.log(rand())) * Math.cos(2 * Math.PI * rand()))
  const mean = hasRaw ? values.reduce((a, b) => a + b, 0) / values.length : muParam
  const std = hasRaw ? Math.max(1e-4, Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length)) : sigmaParam
  const rawMin = Math.min(...values); const rawMax = Math.max(...values); const span0 = Math.max(1e-4, rawMax - rawMin)
  const xMin = hasRaw ? rawMin - span0 * 0.08 : mean - 4 * std
  const xMax = hasRaw ? rawMax + span0 * 0.08 : mean + 4 * std
  const xSpan = Math.max(1e-4, xMax - xMin)
  const counts = new Array<number>(bins).fill(0)
  values.forEach((v) => { const idx = Math.max(0, Math.min(bins - 1, Math.floor(((v - xMin) / xSpan) * bins))); counts[idx] = (counts[idx] ?? 0) + 1 })
  const maxC = Math.max(1, ...counts)
  const padL = 48; const padR = 24; const padT = 28; const padB = 44; const pw = W - padL - padR; const ph = H - padT - padB
  const toX = (v: number) => padL + ((v - xMin) / xSpan) * pw
  const barColor = ACCENT_VAR[spec.options?.accent ?? 'slate'] ?? 'var(--slate)'
  const curveColor = ACCENT_VAR[spec.options?.curveAccent ?? 'sage'] ?? 'var(--sage)'
  const slotW = pw / bins; const gap = Math.min(6, slotW * 0.14)
  const curvePath = Array.from({ length: 73 }, (_, i) => {
    const xv = xMin + (xSpan * i) / 72; const z = (xv - mean) / std
    return `${i === 0 ? 'M' : 'L'}${toX(xv).toFixed(1)} ${(padT + ph - Math.exp(-0.5 * z * z) * (ph - 18)).toFixed(1)}`
  }).join(' ')

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto select-none" role="img" aria-label={spec.title ?? 'Histogram'} onPointerLeave={() => onHover(null)}>
      {[0, 0.33, 0.66, 1].map((t) => <line key={t} x1={padL} x2={W - padR} y1={padT + ph * t} y2={padT + ph * t} stroke="var(--hairline)" />)}
      {spec.options?.showSigmaBand !== false && (
        <>
          <rect x={Math.max(padL, toX(mean - std))} y={padT} width={Math.max(0, Math.min(W - padR, toX(mean + std)) - Math.max(padL, toX(mean - std)))} height={ph} fill={curveColor} fillOpacity="0.1" />
          <line x1={toX(mean)} x2={toX(mean)} y1={padT} y2={padT + ph} stroke={curveColor} strokeWidth="2" strokeDasharray="5 4" />
        </>
      )}
      {counts.map((count, idx) => {
        const bh = (count / maxC) * (ph - 12); const lo = xMin + (idx * xSpan) / bins; const hi = xMin + ((idx + 1) * xSpan) / bins
        return <rect key={idx} x={padL + idx * slotW + gap / 2} y={padT + ph - bh} width={Math.max(2, slotW - gap)} height={bh} rx="6" fill={barColor} fillOpacity="0.62" className="transition-opacity hover:opacity-90" onPointerEnter={() => onHover(`[${lo.toFixed(2)}, ${hi.toFixed(2)}): n=${count}`)} />
      })}
      {spec.options?.showCurve !== false && <path d={curvePath} fill="none" stroke={curveColor} strokeWidth="2.6" strokeLinecap="round" />}
      {[0, 0.25, 0.5, 0.75, 1].map((t) => { const xv = xMin + xSpan * t; return <text key={t} x={toX(xv)} y={H - 16} textAnchor="middle" fontSize="11" fill="var(--ink-muted)" className="tabular-mono">{xv.toFixed(1)}</text> })}
    </svg>
  )
}
