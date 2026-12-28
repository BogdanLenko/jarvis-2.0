import {
  ACCENT_COLORS,
  type IBarChartSpec,
  type IDonutChartSpec,
  type TWidgetStateMap,
} from '@/telegram/widgets/widget-types'

const CHART_W = 736
const CHART_H = 320
const INK = '#1A1A19'
const INK_SECONDARY = '#575652'
const INK_MUTED = '#8C8B85'
const SURFACE = '#FFFFFF'
const SURFACE_2 = '#F2F1EC'
const HAIRLINE = 'rgba(26,26,25,0.10)'

function escapeXml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export function renderBarSvg(spec: IBarChartSpec, state: TWidgetStateMap): { body: string; pill: string } {
  const isHorizontal = Math.round(Number(state.orient ?? (spec.orientation === 'horizontal' ? 1 : 0))) === 1
  const spread = typeof state.spread === 'number' ? state.spread : 1
  const threshold = typeof state.thr === 'number' ? state.thr : spec.threshold
  const mean = spec.data.reduce((acc, item) => acc + item.value, 0) / (spec.data.length || 1)
  const values = spec.data.map((item) => Math.max(0, mean + (item.value - mean) * spread))
  const maxValue = Math.max(...values, threshold ?? 0, 1) * 1.18
  const baseColor = ACCENT_COLORS[spec.options?.accent ?? 'slate']
  const alertColor = ACCENT_COLORS[spec.options?.alertAccent ?? 'coral']
  const parts: string[] = []

  if (!isHorizontal) {
    const padL = 54; const padR = 24; const padT = 24; const padB = 42
    const plotW = CHART_W - padL - padR; const plotH = CHART_H - padT - padB
    const slotW = plotW / spec.data.length
    for (let grid = 0; grid <= 3; grid++) {
      const gy = padT + (plotH * grid) / 3
      const gv = Math.round(maxValue * (1 - grid / 3))
      parts.push(`<line x1="${padL}" x2="${CHART_W - padR}" y1="${gy.toFixed(1)}" y2="${gy.toFixed(1)}" stroke="${HAIRLINE}"/><text x="${padL - 8}" y="${(gy + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="${INK_MUTED}">${gv}</text>`)
    }
    spec.data.forEach((item, idx) => {
      const val = values[idx] ?? 0
      const barH = (val / maxValue) * plotH
      const xPos = padL + idx * slotW + slotW * 0.22
      const barW = slotW * 0.56
      const yPos = padT + plotH - barH
      const color = threshold !== undefined && val > threshold ? alertColor : (item.accent ? ACCENT_COLORS[item.accent] : baseColor)
      parts.push(`<rect x="${xPos.toFixed(1)}" y="${padT}" width="${barW.toFixed(1)}" height="${plotH}" rx="8" fill="${SURFACE_2}"/>`)
      parts.push(`<rect x="${xPos.toFixed(1)}" y="${yPos.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(4, barH).toFixed(1)}" rx="8" fill="${color}"/>`)
      parts.push(`<text x="${(xPos + barW / 2).toFixed(1)}" y="${(yPos - 8).toFixed(1)}" text-anchor="middle" font-size="12" font-weight="600" fill="${INK_SECONDARY}">${Math.round(val)}</text>`)
      parts.push(`<text x="${(xPos + barW / 2).toFixed(1)}" y="${CHART_H - 14}" text-anchor="middle" font-size="12" fill="${INK_SECONDARY}">${escapeXml(item.label)}</text>`)
    })
    if (threshold !== undefined) {
      const ty = padT + plotH - (threshold / maxValue) * plotH
      parts.push(`<line x1="${padL}" x2="${CHART_W - padR}" y1="${ty.toFixed(1)}" y2="${ty.toFixed(1)}" stroke="${alertColor}" stroke-width="2" stroke-dasharray="6 4"/>`)
    }
  } else {
    const padL = 136; const padR = 56; const padT = 16; const padB = 20
    const plotW = CHART_W - padL - padR; const plotH = CHART_H - padT - padB
    const slotH = plotH / spec.data.length
    spec.data.forEach((item, idx) => {
      const val = values[idx] ?? 0
      const barW = (val / maxValue) * plotW
      const yPos = padT + idx * slotH + slotH * 0.22
      const barH = slotH * 0.56
      const color = threshold !== undefined && val > threshold ? alertColor : (item.accent ? ACCENT_COLORS[item.accent] : baseColor)
      parts.push(`<rect x="${padL}" y="${yPos.toFixed(1)}" width="${plotW}" height="${barH.toFixed(1)}" rx="8" fill="${SURFACE_2}"/>`)
      parts.push(`<rect x="${padL}" y="${yPos.toFixed(1)}" width="${Math.max(4, barW).toFixed(1)}" height="${barH.toFixed(1)}" rx="8" fill="${color}"/>`)
      parts.push(`<text x="${padL - 12}" y="${(yPos + barH / 2 + 4).toFixed(1)}" text-anchor="end" font-size="12" fill="${INK_SECONDARY}">${escapeXml(item.label)}</text>`)
      parts.push(`<text x="${(padL + barW + 10).toFixed(1)}" y="${(yPos + barH / 2 + 4).toFixed(1)}" font-size="12" font-weight="600" fill="${INK_SECONDARY}">${Math.round(val)}</text>`)
    })
    if (threshold !== undefined) {
      const tx = padL + (threshold / maxValue) * plotW
      parts.push(`<line x1="${tx.toFixed(1)}" x2="${tx.toFixed(1)}" y1="${padT}" y2="${CHART_H - padB}" stroke="${alertColor}" stroke-width="2" stroke-dasharray="6 4"/>`)
    }
  }
  const pill = threshold !== undefined ? `${Math.round(threshold)}${spec.unit ? ` ${spec.unit}` : ''}` : `${spec.data.length} items`
  return { body: parts.join(''), pill }
}

export function renderDonutSvg(spec: IDonutChartSpec, state: TWidgetStateMap): { body: string; pill: string } {
  const isPie = Math.round(Number(state.mode ?? (spec.mode === 'pie' ? 1 : 0))) === 1
  const palette = Object.values(ACCENT_COLORS)
  const values = spec.data.map((segment, idx) => Math.max(0, Number(state[`d${idx}`] ?? segment.value)))
  const total = values.reduce((acc, value) => acc + value, 0) || 1
  const outerR = 112
  const innerR = isPie ? 0 : 72
  const cx = 230
  const cy = CHART_H / 2
  let angle = -Math.PI / 2
  const parts: string[] = []

  values.forEach((value, idx) => {
    const frac = value / total
    const nextAngle = angle + frac * Math.PI * 2
    const segment = spec.data[idx]!
    const color = segment.accent ? ACCENT_COLORS[segment.accent] : (palette[idx % palette.length] ?? ACCENT_COLORS.slate)
    if (frac > 0.001) {
      const x1 = cx + outerR * Math.cos(angle); const y1 = cy + outerR * Math.sin(angle)
      const x2 = cx + outerR * Math.cos(nextAngle); const y2 = cy + outerR * Math.sin(nextAngle)
      const largeArc = frac > 0.5 ? 1 : 0
      if (isPie) {
        parts.push(`<path d="M${cx} ${cy}L${x1.toFixed(1)} ${y1.toFixed(1)}A${outerR} ${outerR} 0 ${largeArc} 1 ${x2.toFixed(1)} ${y2.toFixed(1)}Z" fill="${color}" stroke="${SURFACE}" stroke-width="2.5"/>`)
      } else {
        const x3 = cx + innerR * Math.cos(nextAngle); const y3 = cy + innerR * Math.sin(nextAngle)
        const x4 = cx + innerR * Math.cos(angle); const y4 = cy + innerR * Math.sin(angle)
        parts.push(`<path d="M${x1.toFixed(1)} ${y1.toFixed(1)}A${outerR} ${outerR} 0 ${largeArc} 1 ${x2.toFixed(1)} ${y2.toFixed(1)}L${x3.toFixed(1)} ${y3.toFixed(1)}A${innerR} ${innerR} 0 ${largeArc} 0 ${x4.toFixed(1)} ${y4.toFixed(1)}Z" fill="${color}" stroke="${SURFACE}" stroke-width="2.5"/>`)
      }
    }
    const pct = Math.round(frac * 100)
    const ly = 72 + idx * 36
    parts.push(`<rect x="404" y="${ly}" width="290" height="28" rx="14" fill="${SURFACE_2}"/>`)
    parts.push(`<circle cx="422" cy="${ly + 14}" r="5.5" fill="${color}"/>`)
    parts.push(`<text x="436" y="${ly + 18}" font-size="13" fill="${INK_SECONDARY}">${escapeXml(segment.label)}</text>`)
    parts.push(`<text x="676" y="${ly + 18}" text-anchor="end" font-size="13" font-weight="600" fill="${INK}">${pct}%</text>`)
    angle = nextAngle
  })

  if (!isPie) {
    parts.push(`<text x="${cx}" y="${cy + 6}" text-anchor="middle" font-size="30" font-weight="700" fill="${INK}">100%</text>`)
    parts.push(`<text x="${cx}" y="${cy + 26}" text-anchor="middle" font-size="12" fill="${INK_MUTED}">${escapeXml(spec.centerLabel ?? 'total')}</text>`)
  }
  return { body: parts.join(''), pill: '100%' }
}
