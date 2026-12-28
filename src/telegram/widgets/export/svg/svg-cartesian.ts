import { evaluateFormula, seededRandom } from '@/telegram/widgets/templates/formula-runtime'
import {
  ACCENT_COLORS,
  type ILineChartSpec,
  type IScatterChartSpec,
  type TWidgetStateMap,
} from '@/telegram/widgets/widget-types'

const CHART_W = 736
const CHART_H = 320
const PAD_L = 56
const PAD_R = 20
const PAD_T = 20
const PAD_B = 40
const PLOT_W = CHART_W - PAD_L - PAD_R
const PLOT_H = CHART_H - PAD_T - PAD_B
const HAIRLINE = 'rgba(26,26,25,0.10)'
const INK_MUTED = '#8C8B85'
const SURFACE = '#FFFFFF'

function formatTick(value: number): string {
  if (!Number.isFinite(value)) return '0'
  const decimals = Math.abs(value) >= 10 ? 0 : Math.abs(value) >= 1 ? 1 : 2
  return String(Number(value.toFixed(decimals)))
}

function numericVars(state: TWidgetStateMap): Record<string, number> {
  const vars: Record<string, number> = {}
  for (const [key, value] of Object.entries(state)) {
    if (typeof value === 'number' && Number.isFinite(value)) vars[key] = value
  }
  return vars
}

export function renderLineSvg(spec: ILineChartSpec, state: TWidgetStateMap): { body: string; pill: string } {
  const xRange = spec.xRange ?? [0, 10]
  const vars = numericVars(state)
  const series: Array<{ points: Array<[number, number]>; color: string }> = []
  let envelope: [Array<[number, number]>, Array<[number, number]>] | null = null
  if (spec.formula) {
    const steps = 120
    const pts: Array<[number, number]> = []
    for (let idx = 0; idx <= steps; idx++) {
      const xVal = xRange[0] + ((xRange[1] - xRange[0]) * idx) / steps
      pts.push([xVal, evaluateFormula(spec.formula, { ...vars, x: xVal, t: xVal })])
    }
    series.push({ points: pts, color: ACCENT_COLORS[spec.options?.accent ?? 'slate'] })
    const envFormula = spec.options?.envelopeFormula ?? (vars.A !== undefined && vars.gamma !== undefined ? 'A*exp(-gamma*x)' : '')
    if (envFormula && Number(state.env ?? (spec.options?.showEnvelope ? 1 : 0)) !== 0) {
      const upper: Array<[number, number]> = []
      const lower: Array<[number, number]> = []
      for (let idx = 0; idx <= steps; idx++) {
        const xVal = xRange[0] + ((xRange[1] - xRange[0]) * idx) / steps
        const envVal = Math.abs(evaluateFormula(envFormula, { ...vars, x: xVal, t: xVal }))
        upper.push([xVal, envVal]); lower.push([xVal, -envVal])
      }
      envelope = [upper, lower]
    }
  } else if (spec.series) {
    const palette = Object.values(ACCENT_COLORS)
    spec.series.forEach((item, idx) => {
      series.push({ points: item.points.map((pt) => [pt.x, pt.y]), color: item.accent ? ACCENT_COLORS[item.accent] : (palette[idx % palette.length] ?? ACCENT_COLORS.slate) })
    })
  }
  let yMin = Infinity; let yMax = -Infinity
  for (const item of series) for (const pt of item.points) { if (pt[1] < yMin) yMin = pt[1]; if (pt[1] > yMax) yMax = pt[1] }
  if (envelope) for (const line of envelope) for (const pt of line) { if (pt[1] < yMin) yMin = pt[1]; if (pt[1] > yMax) yMax = pt[1] }
  if (spec.yRange) { [yMin, yMax] = spec.yRange } else {
    if (!Number.isFinite(yMin) || yMin === yMax) { yMin = -1; yMax = 1 }
    const pad = (yMax - yMin) * 0.12; yMin -= pad; yMax += pad
  }
  const toX = (xVal: number): number => PAD_L + ((xVal - xRange[0]) / (xRange[1] - xRange[0])) * PLOT_W
  const toY = (yVal: number): number => PAD_T + PLOT_H - ((yVal - yMin) / (yMax - yMin)) * PLOT_H
  const parts: string[] = []
  for (let grid = 0; grid <= 4; grid++) {
    const gy = PAD_T + (PLOT_H * grid) / 4
    parts.push(`<line x1="${PAD_L}" x2="${CHART_W - PAD_R}" y1="${gy.toFixed(1)}" y2="${gy.toFixed(1)}" stroke="${HAIRLINE}" stroke-dasharray="3 4"/><text x="${PAD_L - 8}" y="${(gy + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="${INK_MUTED}">${formatTick(yMax - ((yMax - yMin) * grid) / 4)}</text>`)
  }
  for (let grid = 0; grid <= 4; grid++) {
    parts.push(`<text x="${(PAD_L + (PLOT_W * grid) / 4).toFixed(1)}" y="${CHART_H - 12}" text-anchor="middle" font-size="11" fill="${INK_MUTED}">${formatTick(xRange[0] + ((xRange[1] - xRange[0]) * grid) / 4)}</text>`)
  }
  if (envelope) {
    for (const line of envelope) {
      const path = line.map((pt, idx) => `${idx ? 'L' : 'M'}${toX(pt[0]).toFixed(1)} ${toY(pt[1]).toFixed(1)}`).join('')
      parts.push(`<path d="${path}" fill="none" stroke="${ACCENT_COLORS.coral}" stroke-width="1.5" stroke-dasharray="6 4" opacity="0.8"/>`)
    }
  }
  series.forEach((item, idx) => {
    const path = item.points.map((pt, ptIdx) => `${ptIdx ? 'L' : 'M'}${toX(pt[0]).toFixed(1)} ${toY(pt[1]).toFixed(1)}`).join('')
    if (idx === 0 && spec.options?.areaFill !== false && item.points.length > 1) {
      const baseY = toY(Math.max(yMin, Math.min(yMax, 0)))
      const firstPt = item.points[0]!; const lastPt = item.points[item.points.length - 1]!
      parts.push(`<path d="${path}L${toX(lastPt[0]).toFixed(1)} ${baseY.toFixed(1)}L${toX(firstPt[0]).toFixed(1)} ${baseY.toFixed(1)}Z" fill="${item.color}" opacity="0.12"/>`)
    }
    parts.push(`<path d="${path}" fill="none" stroke="${item.color}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`)
  })
  const firstY = series[0]?.points[0]?.[1]
  return { body: parts.join(''), pill: firstY !== undefined ? `f(0) = ${formatTick(firstY)}` : 'LINE' }
}

export function renderScatterSvg(spec: IScatterChartSpec, state: TWidgetStateMap): { body: string; pill: string } {
  const vars = numericVars(state)
  let pts: Array<[number, number]>
  if (spec.points && spec.points.length > 0) {
    pts = spec.points.map((pt) => [pt.x, pt.y])
  } else {
    const rand = seededRandom(spec.options?.seed ?? 42)
    const slope = vars.m ?? vars.slope ?? 0.85
    const noise = vars.sigma ?? vars.noise ?? 0.9
    const count = Math.max(6, Math.round(vars.N ?? vars.count ?? 48))
    pts = Array.from({ length: count }, () => {
      const xVal = rand() * 10; const uVal = Math.max(1e-5, rand())
      return [xVal, -2 + slope * xVal + Math.sqrt(-2 * Math.log(uVal)) * Math.cos(Math.PI * 2 * rand()) * noise]
    })
  }
  const count = pts.length || 1
  const meanX = pts.reduce((acc, pt) => acc + pt[0], 0) / count
  const meanY = pts.reduce((acc, pt) => acc + pt[1], 0) / count
  let num = 0; let den = 0; let ssTot = 0
  for (const pt of pts) { const dx = pt[0] - meanX; const dy = pt[1] - meanY; num += dx * dy; den += dx * dx; ssTot += dy * dy }
  const slope = den ? num / den : 0; const intercept = meanY - slope * meanX
  let ssRes = 0; for (const pt of pts) { const err = pt[1] - (intercept + slope * pt[0]); ssRes += err * err }
  const r2 = ssTot ? Math.max(0, 1 - ssRes / ssTot) : 1
  const se = pts.length > 2 ? Math.sqrt(ssRes / (pts.length - 2)) : 0
  let xMin = Math.min(...pts.map((pt) => pt[0])); let xMax = Math.max(...pts.map((pt) => pt[0]))
  let yMin = Math.min(...pts.map((pt) => pt[1])); let yMax = Math.max(...pts.map((pt) => pt[1]))
  if (xMin === xMax) { xMin -= 1; xMax += 1 }; if (yMin === yMax) { yMin -= 1; yMax += 1 }
  const pad = (yMax - yMin) * 0.14; yMin -= pad; yMax += pad
  const toX = (xVal: number): number => PAD_L + ((xVal - xMin) / (xMax - xMin)) * PLOT_W
  const toY = (yVal: number): number => PAD_T + PLOT_H - ((yVal - yMin) / (yMax - yMin)) * PLOT_H
  const parts: string[] = []
  for (let grid = 0; grid <= 3; grid++) {
    const gy = PAD_T + (PLOT_H * grid) / 3
    parts.push(`<line x1="${PAD_L}" x2="${CHART_W - PAD_R}" y1="${gy.toFixed(1)}" y2="${gy.toFixed(1)}" stroke="${HAIRLINE}" stroke-dasharray="3 4"/><text x="${PAD_L - 8}" y="${(gy + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="${INK_MUTED}">${formatTick(yMax - ((yMax - yMin) * grid) / 3)}</text>`)
  }
  if (spec.options?.showTrend !== false) {
    const trendColor = ACCENT_COLORS[spec.options?.trendAccent ?? 'coral']
    const y1 = intercept + slope * xMin; const y2 = intercept + slope * xMax
    if (se > 0) parts.push(`<polygon points="${toX(xMin).toFixed(1)},${toY(y1 + se).toFixed(1)} ${toX(xMax).toFixed(1)},${toY(y2 + se).toFixed(1)} ${toX(xMax).toFixed(1)},${toY(y2 - se).toFixed(1)} ${toX(xMin).toFixed(1)},${toY(y1 - se).toFixed(1)}" fill="${trendColor}" opacity="0.12"/>`)
    parts.push(`<line x1="${toX(xMin).toFixed(1)}" y1="${toY(y1).toFixed(1)}" x2="${toX(xMax).toFixed(1)}" y2="${toY(y2).toFixed(1)}" stroke="${trendColor}" stroke-width="2.4"/>`)
  }
  const dotColor = ACCENT_COLORS[spec.options?.accent ?? 'slate']
  for (const pt of pts) parts.push(`<circle cx="${toX(pt[0]).toFixed(1)}" cy="${toY(pt[1]).toFixed(1)}" r="4.5" fill="${dotColor}" opacity="0.78" stroke="${SURFACE}" stroke-width="1"/>`)
  return { body: parts.join(''), pill: `R² = ${r2.toFixed(2)}` }
}
