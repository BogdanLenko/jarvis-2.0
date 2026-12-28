import {
  ACCENT_COLORS,
  type IHistogramChartSpec,
  type TWidgetStateMap,
} from '@/telegram/widgets/widget-types'

const CHART_W = 736
const CHART_H = 320
const INK_MUTED = '#8C8B85'
const HAIRLINE = 'rgba(26,26,25,0.10)'

function generateNormalSamples(count: number, mu: number, sigma: number, seed: number): number[] {
  let state = (seed || 11) >>> 0
  const nextRand = (): number => {
    state = (state * 1664525 + 1013904223) >>> 0
    return Math.max(1e-6, state / 4294967296)
  }
  const out: number[] = []
  for (let index = 0; index < count; index += 2) {
    const u1 = nextRand()
    const u2 = nextRand()
    const mag = Math.sqrt(-2 * Math.log(u1))
    out.push(mu + sigma * mag * Math.cos(2 * Math.PI * u2))
    if (out.length < count) out.push(mu + sigma * mag * Math.sin(2 * Math.PI * u2))
  }
  return out
}

function computeStats(values: number[]): { mean: number; std: number } {
  const mean = values.reduce((acc, value) => acc + value, 0) / (values.length || 1)
  const variance = values.reduce((acc, value) => acc + (value - mean) * (value - mean), 0) / (values.length || 1)
  return { mean, std: Math.max(1e-4, Math.sqrt(variance)) }
}

export function renderHistogramSvg(spec: IHistogramChartSpec, state: TWidgetStateMap): { body: string; pill: string } {
  const muParam = Number(state.mu ?? 0)
  const sigmaParam = Math.max(0.1, Number(state.sigma ?? 1))
  const binCount = Math.max(4, Math.min(40, Math.round(Number(state.bins ?? spec.bins ?? 16))))
  const hasRawValues = Boolean(spec.values && spec.values.length > 0)
  const values = hasRawValues
    ? spec.values!
    : generateNormalSamples(240, muParam, sigmaParam, spec.options?.seed ?? 11)
  const stats = hasRawValues ? computeStats(values) : { mean: muParam, std: sigmaParam }
  const rawMin = Math.min(...values)
  const rawMax = Math.max(...values)
  const rawSpan = Math.max(1e-4, rawMax - rawMin)
  const xMin = hasRawValues ? rawMin - rawSpan * 0.08 : muParam - 4 * sigmaParam
  const xMax = hasRawValues ? rawMax + rawSpan * 0.08 : muParam + 4 * sigmaParam
  const xSpan = Math.max(1e-4, xMax - xMin)
  const binWidth = xSpan / binCount

  const counts = new Array<number>(binCount).fill(0)
  for (const val of values) {
    const idx = Math.max(0, Math.min(binCount - 1, Math.floor((val - xMin) / binWidth)))
    counts[idx] = (counts[idx] ?? 0) + 1
  }
  const maxCount = Math.max(1, ...counts)
  const padL = 44
  const padR = 24
  const padT = 26
  const padB = 42
  const plotW = CHART_W - padL - padR
  const plotH = CHART_H - padT - padB
  const toX = (value: number): number => padL + ((value - xMin) / xSpan) * plotW
  const barColor = ACCENT_COLORS[spec.options?.accent ?? 'slate']
  const curveColor = ACCENT_COLORS[spec.options?.curveAccent ?? 'sage']
  const parts: string[] = []

  for (let tick = 0; tick <= 3; tick++) {
    const gy = padT + (plotH * tick) / 3
    parts.push(`<line x1="${padL}" x2="${CHART_W - padR}" y1="${gy.toFixed(1)}" y2="${gy.toFixed(1)}" stroke="${HAIRLINE}"/>`)
  }
  for (let tick = 0; tick <= 4; tick++) {
    const val = xMin + (xSpan * tick) / 4
    const gx = toX(val)
    const label = Math.abs(val) >= 10 ? val.toFixed(0) : val.toFixed(1)
    parts.push(`<text x="${gx.toFixed(1)}" y="${CHART_H - 14}" text-anchor="middle" font-size="11" fill="${INK_MUTED}" font-family="ui-monospace, monospace">${label}</text>`)
  }

  if (spec.options?.showSigmaBand !== false) {
    const leftX = Math.max(padL, toX(stats.mean - stats.std))
    const rightX = Math.min(CHART_W - padR, toX(stats.mean + stats.std))
    if (rightX > leftX) {
      parts.push(`<rect x="${leftX.toFixed(1)}" y="${padT}" width="${(rightX - leftX).toFixed(1)}" height="${plotH}" fill="${curveColor}" fill-opacity="0.09"/>`)
    }
    const meanX = Math.max(padL, Math.min(CHART_W - padR, toX(stats.mean)))
    parts.push(`<line x1="${meanX.toFixed(1)}" x2="${meanX.toFixed(1)}" y1="${padT}" y2="${padT + plotH}" stroke="${curveColor}" stroke-width="2" stroke-dasharray="5 4"/>`)
  }

  const slotW = plotW / binCount
  const gap = Math.min(6, slotW * 0.14)
  counts.forEach((count, idx) => {
    if (count <= 0) return
    const barH = (count / maxCount) * (plotH - 12)
    const xPos = padL + idx * slotW + gap / 2
    const yPos = padT + plotH - barH
    parts.push(`<rect x="${xPos.toFixed(1)}" y="${yPos.toFixed(1)}" width="${Math.max(2, slotW - gap).toFixed(1)}" height="${barH.toFixed(1)}" rx="6" fill="${barColor}" fill-opacity="0.62"/>`)
  })

  if (spec.options?.showCurve !== false) {
    const samples = 72
    const peakScale = (plotH - 18)
    const points: string[] = []
    for (let index = 0; index <= samples; index++) {
      const xVal = xMin + (xSpan * index) / samples
      const zVal = (xVal - stats.mean) / stats.std
      const density = Math.exp(-0.5 * zVal * zVal)
      const px = toX(xVal)
      const py = padT + plotH - density * peakScale
      points.push(`${index === 0 ? 'M' : 'L'}${px.toFixed(1)} ${py.toFixed(1)}`)
    }
    parts.push(`<path d="${points.join(' ')}" fill="none" stroke="${curveColor}" stroke-width="2.6" stroke-linecap="round"/>`)
  }

  return { body: parts.join(''), pill: `μ ${stats.mean.toFixed(1)} · σ ${stats.std.toFixed(2)}` }
}
