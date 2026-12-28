import { evaluateFormula } from '@/telegram/widgets/templates/formula-runtime'
import type { ISurface3DChartSpec, TWidgetStateMap } from '@/telegram/widgets/widget-types'

const CHART_W = 736
const CHART_H = 320
const HAIRLINE = 'rgba(26,26,25,0.10)'

function numericVars(state: TWidgetStateMap): Record<string, number> {
  const vars: Record<string, number> = {}
  for (const [key, value] of Object.entries(state)) {
    if (typeof value === 'number' && Number.isFinite(value)) vars[key] = value
  }
  return vars
}

function mixSurfaceColor(ratio: number): string {
  const clamped = Math.max(0, Math.min(1, ratio))
  const red = Math.round(74 + 126 * clamped)
  const green = Math.round(141 - 32 * clamped)
  const blue = Math.round(139 - 53 * clamped)
  const alpha = (0.48 + 0.42 * Math.abs(clamped - 0.5)).toFixed(2)
  return `rgba(${red},${green},${blue},${alpha})`
}

export function renderSurface3DSvg(spec: ISurface3DChartSpec, state: TWidgetStateMap): { body: string; pill: string } {
  const vars = numericVars(state)
  const formula = spec.formula ?? 'cos(r*2.4)*exp(-r*r/5.2)'
  const gridN = Math.min(24, Math.max(12, spec.options?.gridSize ?? 18))
  const xRange = spec.xRange ?? [-4, 4]
  const yRange = spec.yRange ?? [-4, 4]
  const yaw = Math.round(vars.yaw ?? spec.yaw ?? 38)
  const pitch = Math.round(vars.pitch ?? spec.pitch ?? 28)
  const isContour = Math.round(Number(state.view ?? (spec.view === 'contour' ? 1 : 0))) === 1
  const zGrid: number[][] = []
  let zMin = Infinity
  let zMax = -Infinity

  for (let row = 0; row <= gridN; row++) {
    const line: number[] = []
    const yVal = yRange[0] + ((yRange[1] - yRange[0]) * row) / gridN
    for (let col = 0; col <= gridN; col++) {
      const xVal = xRange[0] + ((xRange[1] - xRange[0]) * col) / gridN
      const zVal = evaluateFormula(formula, { ...vars, x: xVal, y: yVal, r: Math.hypot(xVal, yVal) })
      line.push(zVal)
      if (zVal < zMin) zMin = zVal
      if (zVal > zMax) zMax = zVal
    }
    zGrid.push(line)
  }

  const zSpan = zMax - zMin || 1
  if (isContour) {
    const size = Math.min(CHART_W - 80, CHART_H - 36)
    const ox = (CHART_W - size) / 2
    const oy = (CHART_H - size) / 2
    const cell = size / gridN
    const rects: string[] = []
    for (let row = 0; row < gridN; row++) {
      for (let col = 0; col < gridN; col++) {
        const ratio = ((zGrid[row]?.[col] ?? 0) - zMin) / zSpan
        rects.push(`<rect x="${(ox + col * cell).toFixed(1)}" y="${(oy + row * cell).toFixed(1)}" width="${(cell + 0.6).toFixed(1)}" height="${(cell + 0.6).toFixed(1)}" fill="${mixSurfaceColor(ratio)}"/>`)
      }
    }
    return { body: `${rects.join('')}<rect x="${ox}" y="${oy}" width="${size}" height="${size}" fill="none" stroke="${HAIRLINE}"/>`, pill: `${yaw}° / ${pitch}°` }
  }

  const ya = (yaw * Math.PI) / 180
  const pa = (pitch * Math.PI) / 180
  const scale = 56
  const project = (col: number, row: number, zVal: number): [number, number, number] => {
    const nx = (col / gridN - 0.5) * 5.2
    const ny = (row / gridN - 0.5) * 5.2
    const nz = ((zVal - zMin) / zSpan - 0.5) * 2.3
    const rx = nx * Math.cos(ya) - ny * Math.sin(ya)
    const ry = nx * Math.sin(ya) + ny * Math.cos(ya)
    return [CHART_W / 2 + rx * scale, CHART_H / 2 + (ry * Math.sin(pa) - nz * Math.cos(pa)) * scale, ry * Math.cos(pa) + nz * Math.sin(pa)]
  }

  const faces: Array<{ depth: number; color: string; poly: string }> = []
  for (let row = 0; row < gridN; row++) {
    for (let col = 0; col < gridN; col++) {
      const z0 = zGrid[row]![col]!
      const z1 = zGrid[row]![col + 1]!
      const z2 = zGrid[row + 1]![col + 1]!
      const z3 = zGrid[row + 1]![col]!
      const p0 = project(col, row, z0)
      const p1 = project(col + 1, row, z1)
      const p2 = project(col + 1, row + 1, z2)
      const p3 = project(col, row + 1, z3)
      const meanZ = (z0 + z1 + z2 + z3) / 4
      faces.push({
        depth: (p0[2] + p1[2] + p2[2] + p3[2]) / 4,
        color: mixSurfaceColor((meanZ - zMin) / zSpan),
        poly: `${p0[0].toFixed(1)},${p0[1].toFixed(1)} ${p1[0].toFixed(1)},${p1[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)} ${p3[0].toFixed(1)},${p3[1].toFixed(1)}`,
      })
    }
  }
  faces.sort((left, right) => left.depth - right.depth)
  return {
    body: faces.map((face) => `<polygon points="${face.poly}" fill="${face.color}" stroke="rgba(26,26,25,0.12)" stroke-width="0.6"/>`).join(''),
    pill: `${yaw}° / ${pitch}°`,
  }
}
