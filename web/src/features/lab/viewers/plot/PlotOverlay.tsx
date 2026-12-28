import type { FC } from 'react'
import { xToSvg, yToSvg, type IPlotBounds, type IPlotPoint } from '@/features/lab/viewers/plot/plot-math'

export interface IPlotOverlayProps {
  bounds: IPlotBounds
  xRange: [number, number]
  yRange: [number, number]
  hoverPoint: IPlotPoint | null
  dragStartSvgX: number | null
  dragCurrentSvgX: number | null
}

export const PlotOverlay: FC<IPlotOverlayProps> = ({
  bounds,
  xRange,
  yRange,
  hoverPoint,
  dragStartSvgX,
  dragCurrentSvgX,
}) => {
  const plotH = bounds.height - bounds.top - bounds.bottom
  const hasDrag = dragStartSvgX !== null && dragCurrentSvgX !== null && Math.abs(dragCurrentSvgX - dragStartSvgX) > 4
  const rectX = hasDrag ? Math.min(dragStartSvgX, dragCurrentSvgX) : 0
  const rectW = hasDrag ? Math.abs(dragCurrentSvgX - dragStartSvgX) : 0

  const renderHover = (): React.ReactNode => {
    if (!hoverPoint || hasDrag) return null
    const px = xToSvg(hoverPoint.x, xRange, bounds)
    const py = yToSvg(hoverPoint.y, yRange, bounds)
    const label = hoverPoint.label
      ? `${hoverPoint.label}: ${hoverPoint.y.toFixed(2)}`
      : `x = ${hoverPoint.x.toFixed(3)}, y = ${hoverPoint.y.toFixed(3)}`
    const badgeW = Math.max(120, label.length * 7.2)
    const badgeX = px + badgeW + 14 > bounds.width - bounds.right ? px - badgeW - 10 : px + 10
    const badgeY = py - 34 < bounds.top ? py + 12 : py - 32

    return (
      <g className="pointer-events-none">
        <line
          x1={px} x2={px} y1={bounds.top} y2={bounds.top + plotH}
          stroke="var(--hairline-strong)" strokeWidth="1" strokeDasharray="3 3"
        />
        <line
          x1={bounds.left} x2={bounds.width - bounds.right} y1={py} y2={py}
          stroke="var(--hairline-strong)" strokeWidth="1" strokeDasharray="3 3"
        />
        <circle cx={px} cy={py} r="5.5" fill="var(--slate)" stroke="var(--surface)" strokeWidth="2" />
        <rect
          x={badgeX} y={badgeY} width={badgeW} height="24" rx="8"
          fill="var(--surface)" stroke="var(--hairline-strong)" strokeWidth="1"
        />
        <text
          x={badgeX + badgeW / 2} y={badgeY + 16}
          textAnchor="middle" fontSize="11" fill="var(--ink)" className="tabular-mono"
        >
          {label}
        </text>
      </g>
    )
  }

  return (
    <>
      {hasDrag && (
        <rect
          x={rectX} y={bounds.top} width={rectW} height={plotH}
          fill="var(--slate-soft)" stroke="var(--slate)" strokeWidth="1" strokeOpacity="0.6"
          className="pointer-events-none"
        />
      )}
      {renderHover()}
    </>
  )
}
