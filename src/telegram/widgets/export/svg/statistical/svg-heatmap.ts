import {
  ACCENT_COLORS,
  type IHeatmapChartSpec,
  type TWidgetStateMap,
} from '@/telegram/widgets/widget-types'

const CHART_W = 736
const CHART_H = 320
const INK = '#1A1A19'
const INK_SECONDARY = '#575652'
const INK_MUTED = '#8C8B85'
const NEUTRAL = [242, 241, 236] as const

function escapeXml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '')
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ]
}

function mixRgb(from: readonly [number, number, number], to: readonly [number, number, number], ratio: number): string {
  const t = Math.max(0, Math.min(1, ratio))
  const r = Math.round(from[0] + (to[0] - from[0]) * t)
  const g = Math.round(from[1] + (to[1] - from[1]) * t)
  const b = Math.round(from[2] + (to[2] - from[2]) * t)
  return `rgb(${r},${g},${b})`
}

export function renderHeatmapSvg(spec: IHeatmapChartSpec, state: TWidgetStateMap): { body: string; pill: string } {
  const rows = spec.yLabels.length
  const cols = spec.xLabels.length
  const threshold = Number(state.threshold ?? state.thr ?? 0)
  const contrast = Math.max(0.2, Number(state.contrast ?? 1))
  const isActivity = Math.round(Number(state.hmode ?? (spec.mode === 'activity' ? 1 : 0))) === 1

  const flat = spec.matrix.flat()
  const minVal = Math.min(...flat)
  const maxVal = Math.max(...flat)
  const absMax = Math.max(1e-6, Math.abs(minVal), Math.abs(maxVal))
  const span = Math.max(1e-6, maxVal - minVal)

  const lowRgb = hexToRgb(ACCENT_COLORS[spec.options?.lowAccent ?? 'coral'])
  const highRgb = hexToRgb(ACCENT_COLORS[spec.options?.highAccent ?? 'teal'])

  const availW = CHART_W - 210
  const availH = CHART_H - 64
  const gap = 4
  const cellSize = Math.max(14, Math.min(44, Math.floor(Math.min((availW - gap * (cols - 1)) / cols, (availH - gap * (rows - 1)) / rows))))
  const gridW = cols * cellSize + (cols - 1) * gap
  const gridH = rows * cellSize + (rows - 1) * gap
  const startX = Math.round((CHART_W - gridW) / 2)
  const startY = Math.round((CHART_H - 28 - gridH) / 2)
  const showValues = rows <= 8 && cols <= 8 && spec.options?.showValues !== false
  const parts: string[] = []

  spec.matrix.forEach((row, rIdx) => {
    const ry = startY + rIdx * (cellSize + gap)
    parts.push(`<text x="${startX - 10}" y="${(ry + cellSize / 2 + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="${INK_SECONDARY}">${escapeXml(spec.yLabels[rIdx] ?? '')}</text>`)
    row.forEach((val, cIdx) => {
      const cx = startX + cIdx * (cellSize + gap)
      let fill = ''
      let intensity = 0
      if (isActivity) {
        intensity = Math.min(1, ((val - minVal) / span) * contrast)
        fill = mixRgb(NEUTRAL, highRgb, intensity)
      } else {
        const norm = Math.max(-1, Math.min(1, (val / absMax) * contrast))
        intensity = Math.abs(norm)
        fill = norm >= 0 ? mixRgb(NEUTRAL, highRgb, norm) : mixRgb(NEUTRAL, lowRgb, -norm)
      }
      const isDimmed = !isActivity && Math.abs(val) < threshold
      const opacity = isDimmed ? ' fill-opacity="0.22"' : ''
      parts.push(`<rect x="${cx}" y="${ry}" width="${cellSize}" height="${cellSize}" rx="6" fill="${fill}"${opacity}/>`)
      if (showValues && cellSize >= 26) {
        const label = Math.abs(val) >= 10 ? val.toFixed(0) : val.toFixed(2)
        const textColor = intensity > 0.62 && !isDimmed ? '#FFFFFF' : INK
        parts.push(`<text x="${(cx + cellSize / 2).toFixed(1)}" y="${(ry + cellSize / 2 + 3.5).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="600" fill="${textColor}" font-family="ui-monospace, monospace">${label}</text>`)
      }
    })
  })

  spec.xLabels.forEach((label, cIdx) => {
    const cx = startX + cIdx * (cellSize + gap) + cellSize / 2
    parts.push(`<text x="${cx.toFixed(1)}" y="${startY + gridH + 18}" text-anchor="middle" font-size="11" fill="${INK_SECONDARY}">${escapeXml(label)}</text>`)
  })

  const barX = startX + gridW + 28
  const barH = Math.max(80, Math.min(180, gridH))
  const barY = startY + Math.round((gridH - barH) / 2)
  const steps = 16
  for (let step = 0; step < steps; step++) {
    const ratio = 1 - step / (steps - 1)
    const segFill = isActivity
      ? mixRgb(NEUTRAL, highRgb, ratio)
      : ratio >= 0.5 ? mixRgb(NEUTRAL, highRgb, (ratio - 0.5) * 2) : mixRgb(NEUTRAL, lowRgb, (0.5 - ratio) * 2)
    parts.push(`<rect x="${barX}" y="${(barY + (step * barH) / steps).toFixed(1)}" width="10" height="${(barH / steps + 1).toFixed(1)}" fill="${segFill}"/>`)
  }
  const topLabel = isActivity ? maxVal.toFixed(1) : `+${absMax.toFixed(1)}`
  const botLabel = isActivity ? minVal.toFixed(1) : `-${absMax.toFixed(1)}`
  parts.push(`<text x="${barX + 16}" y="${barY + 8}" font-size="10" fill="${INK_MUTED}" font-family="ui-monospace, monospace">${topLabel}</text>`)
  parts.push(`<text x="${barX + 16}" y="${barY + barH}" font-size="10" fill="${INK_MUTED}" font-family="ui-monospace, monospace">${botLabel}</text>`)

  return { body: parts.join(''), pill: `${rows} × ${cols}` }
}
