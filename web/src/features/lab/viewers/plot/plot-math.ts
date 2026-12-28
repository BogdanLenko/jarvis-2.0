import { evaluateSafeMath } from '@/features/lab/viewers/plot/safe-math-eval'

export interface IPlotPoint {
  x: number
  y: number
  label?: string
}

export interface IPlotBounds {
  width: number
  height: number
  left: number
  right: number
  top: number
  bottom: number
}

export function evalPlotFormula(expr: string, t: number, params: Record<string, number>): number {
  return evaluateSafeMath(expr, t, params)
}

export function sampleLinePoints(
  formula: string | undefined,
  xRange: [number, number],
  params: Record<string, number>,
  count = 220,
): IPlotPoint[] {
  const [xMin, xMax] = xRange
  const span = Math.max(1e-9, xMax - xMin)
  const points: IPlotPoint[] = []
  for (let index = 0; index <= count; index++) {
    const x = xMin + (span * index) / count
    points.push({ x, y: formula ? evalPlotFormula(formula, x, params) : Math.sin(x) })
  }
  return points
}

export function xToSvg(x: number, xRange: [number, number], bounds: IPlotBounds): number {
  const plotW = bounds.width - bounds.left - bounds.right
  return bounds.left + ((x - xRange[0]) / Math.max(1e-9, xRange[1] - xRange[0])) * plotW
}

export function svgToX(svgX: number, xRange: [number, number], bounds: IPlotBounds): number {
  const plotW = bounds.width - bounds.left - bounds.right
  const ratio = Math.max(0, Math.min(1, (svgX - bounds.left) / Math.max(1, plotW)))
  return xRange[0] + ratio * (xRange[1] - xRange[0])
}

export function yToSvg(y: number, yRange: [number, number], bounds: IPlotBounds): number {
  const plotH = bounds.height - bounds.top - bounds.bottom
  return bounds.top + plotH - ((y - yRange[0]) / Math.max(1e-9, yRange[1] - yRange[0])) * plotH
}

export function findNearestPoint(points: IPlotPoint[], targetX: number): IPlotPoint | null {
  if (points.length === 0) return null
  let best = points[0]!
  let bestDist = Math.abs(best.x - targetX)
  for (let index = 1; index < points.length; index++) {
    const candidate = points[index]!
    const dist = Math.abs(candidate.x - targetX)
    if (dist < bestDist) {
      best = candidate
      bestDist = dist
    }
  }
  return best
}

export function computeYRange(points: IPlotPoint[]): [number, number] {
  if (points.length === 0) return [-1, 1]
  let minY = points[0]!.y
  let maxY = points[0]!.y
  for (const pt of points) {
    if (pt.y < minY) minY = pt.y
    if (pt.y > maxY) maxY = pt.y
  }
  const absMax = Math.max(Math.abs(minY), Math.abs(maxY), 0.1) * 1.15
  if (minY < 0 && maxY > 0) return [-absMax, absMax]
  const pad = Math.max(0.1, (maxY - minY) * 0.15)
  return [minY - pad, maxY + pad]
}
