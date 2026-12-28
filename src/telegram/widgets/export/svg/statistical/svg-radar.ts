import {
  ACCENT_COLORS,
  type IRadarChartSpec,
  type TAccentColor,
  type TWidgetStateMap,
} from '@/telegram/widgets/widget-types'

const CHART_H = 320
const INK = '#1A1A19'
const INK_SECONDARY = '#575652'
const SURFACE_2 = '#F2F1EC'
const HAIRLINE = 'rgba(26,26,25,0.12)'
const DEFAULT_ORDER: TAccentColor[] = ['slate', 'coral', 'sage', 'amber', 'plum', 'teal']

function escapeXml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function getEffectiveValues(spec: IRadarChartSpec, seriesIdx: number, state: TWidgetStateMap): number[] {
  const series = spec.series[seriesIdx]!
  return spec.axes.map((_, axisIdx) => {
    if (seriesIdx === 0) {
      const override = state[`a${axisIdx}`]
      if (typeof override === 'number' && Number.isFinite(override)) return override
    }
    return series.values[axisIdx] ?? 0
  })
}

export function renderRadarSvg(spec: IRadarChartSpec, state: TWidgetStateMap): { body: string; pill: string } {
  const axesCount = spec.axes.length
  const cx = 256
  const cy = CHART_H / 2
  const radius = 112
  const maxAll = Math.max(...spec.series.flatMap((_, idx) => getEffectiveValues(spec, idx, state)), 1)
  const maxVal = spec.maxValue && spec.maxValue > 0 ? spec.maxValue : maxAll * 1.1
  const parts: string[] = []

  const pointAt = (axisIdx: number, scale: number): [number, number] => {
    const angle = -Math.PI / 2 + (axisIdx * Math.PI * 2) / axesCount
    return [cx + Math.cos(angle) * radius * scale, cy + Math.sin(angle) * radius * scale]
  }

  for (let ring = 1; ring <= 4; ring++) {
    const scale = ring / 4
    const pts = spec.axes.map((_, idx) => {
      const [px, py] = pointAt(idx, scale)
      return `${px.toFixed(1)},${py.toFixed(1)}`
    }).join(' ')
    const dash = ring === 4 ? '' : ' stroke-dasharray="4 4"'
    parts.push(`<polygon points="${pts}" fill="none" stroke="${HAIRLINE}" stroke-width="1"${dash}/>`)
  }

  spec.axes.forEach((label, idx) => {
    const [ex, ey] = pointAt(idx, 1)
    const [lx, ly] = pointAt(idx, 1.18)
    const dx = lx - cx
    const anchor = Math.abs(dx) < 8 ? 'middle' : dx > 0 ? 'start' : 'end'
    parts.push(`<line x1="${cx}" y1="${cy}" x2="${ex.toFixed(1)}" y2="${ey.toFixed(1)}" stroke="${HAIRLINE}" stroke-width="1"/>`)
    parts.push(`<text x="${lx.toFixed(1)}" y="${(ly + 4).toFixed(1)}" text-anchor="${anchor}" font-size="11.5" fill="${INK_SECONDARY}">${escapeXml(label)}</text>`)
  })

  spec.series.slice(0, 4).forEach((series, sIdx) => {
    const accent = series.accent ?? DEFAULT_ORDER[sIdx % DEFAULT_ORDER.length] ?? 'slate'
    const color = ACCENT_COLORS[accent]
    const vals = getEffectiveValues(spec, sIdx, state)
    const coords = vals.map((val, aIdx) => pointAt(aIdx, Math.max(0, Math.min(1, val / maxVal))))
    const polyPts = coords.map(([px, py]) => `${px.toFixed(1)},${py.toFixed(1)}`).join(' ')
    parts.push(`<polygon points="${polyPts}" fill="${color}" fill-opacity="0.16" stroke="${color}" stroke-width="2.4" stroke-linejoin="round"/>`)
    coords.forEach(([px, py]) => {
      parts.push(`<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="4" fill="${color}" stroke="#FFFFFF" stroke-width="1.5"/>`)
    })

    const avg = vals.reduce((acc, value) => acc + value, 0) / (vals.length || 1)
    const ly = 96 + sIdx * 38
    parts.push(`<rect x="466" y="${ly}" width="234" height="30" rx="15" fill="${SURFACE_2}"/>`)
    parts.push(`<circle cx="484" cy="${ly + 15}" r="5.5" fill="${color}"/>`)
    parts.push(`<text x="498" y="${ly + 19}" font-size="13" fill="${INK_SECONDARY}">${escapeXml(series.label)}</text>`)
    parts.push(`<text x="684" y="${ly + 19}" text-anchor="end" font-size="12.5" font-weight="600" fill="${INK}" font-family="ui-monospace, monospace">avg ${avg.toFixed(0)}</text>`)
  })

  const pill = spec.series.length === 2 ? 'A vs B' : `${axesCount} axes`
  return { body: parts.join(''), pill }
}
