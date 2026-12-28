import { useEffect, useMemo, useRef, useState, type FC, type PointerEvent, type WheelEvent } from 'react'
import { BookOpen, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui'
import {
  computeYRange, findNearestPoint, PlotOverlay, sampleLinePoints,
  svgToX, xToSvg, yToSvg, type IPlotBounds, type IPlotPoint,
} from '@/features/lab/viewers/plot'
import {
  ACCENT_VAR, PlotMatrixRadarView, PlotStatisticalView, type IPlotSpec,
} from '@/features/lab/viewers/plot/renderers'
import { useT } from '@/lib'
import { useWorkspaceStore, type ILabTab } from '@/store'

const BOUNDS: IPlotBounds = { width: 760, height: 420, left: 56, right: 24, top: 28, bottom: 44 }

export const PlotViewer: FC<{ rawJson: string; tab: ILabTab }> = ({ rawJson, tab }) => {
  const { t } = useT()
  const svgRef = useRef<SVGSVGElement>(null)
  const setPlotContext = useWorkspaceStore((state) => state.setPlotContext)
  const plotParams = useWorkspaceStore((state) => state.plotParams)
  const openLabTab = useWorkspaceStore((state) => state.openLabTab)
  const [zoomX, setZoomX] = useState<[number, number] | null>(null)
  const [hoverPoint, setHoverPoint] = useState<IPlotPoint | null>(null)
  const [hoverText, setHoverText] = useState<string | null>(null)
  const [dragStart, setDragStart] = useState<number | null>(null)
  const [dragCurrent, setDragCurrent] = useState<number | null>(null)

  const spec = useMemo<IPlotSpec>(() => { try { return JSON.parse(rawJson) as IPlotSpec } catch { return { title: 'Ошибка JSON графика' } } }, [rawJson])
  useEffect(() => { setPlotContext(spec.title ?? 'График', spec.params ?? []); setZoomX(null); setHoverText(null) }, [spec.title, spec.params, setPlotContext])

  const baseRange: [number, number] = spec.xRange ?? [0, 10]
  const activeRange: [number, number] = zoomX ?? baseRange
  const plotType = spec.type ?? 'line'
  const isBar = plotType === 'bar'
  const isStatistical = plotType === 'histogram' || plotType === 'scatter' || plotType === 'donut'
  const isMatrixOrRadar = plotType === 'heatmap' || plotType === 'radar'
  const isLine = !isBar && !isStatistical && !isMatrixOrRadar
  const linePoints = useMemo(() => (isLine ? sampleLinePoints(spec.formula, activeRange, plotParams) : []), [isLine, spec.formula, activeRange, plotParams])
  const yRange = useMemo(() => computeYRange(linePoints), [linePoints])
  const accent = ACCENT_VAR[spec.options?.accent ?? 'slate'] ?? 'var(--slate)'
  const plotW = BOUNDS.width - BOUNDS.left - BOUNDS.right; const plotH = BOUNDS.height - BOUNDS.top - BOUNDS.bottom

  const getSvgX = (clientX: number): number => {
    const rect = svgRef.current?.getBoundingClientRect()
    return rect ? Math.max(BOUNDS.left, Math.min(BOUNDS.width - BOUNDS.right, ((clientX - rect.left) / Math.max(1, rect.width)) * BOUNDS.width)) : BOUNDS.left
  }
  const handlePointerMove = (event: PointerEvent<SVGSVGElement>): void => {
    if (isBar) return
    const sx = getSvgX(event.clientX)
    if (dragStart !== null) { setDragCurrent(sx); return }
    setHoverPoint(findNearestPoint(linePoints, svgToX(sx, activeRange, BOUNDS)))
  }
  const handlePointerUp = (): void => {
    if (!isBar && dragStart !== null && dragCurrent !== null && Math.abs(dragCurrent - dragStart) > 12) {
      const a = svgToX(Math.min(dragStart, dragCurrent), activeRange, BOUNDS)
      const b = svgToX(Math.max(dragStart, dragCurrent), activeRange, BOUNDS)
      if (b - a > 1e-4) setZoomX([a, b])
    }
    setDragStart(null); setDragCurrent(null)
  }
  const handleWheel = (event: WheelEvent<SVGSVGElement>): void => {
    if (isBar) return
    event.preventDefault()
    const anchor = svgToX(getSvgX(event.clientX), activeRange, BOUNDS)
    const span = baseRange[1] - baseRange[0]
    const nextSpan = Math.min(span, Math.max(0.05, (activeRange[1] - activeRange[0]) * (event.deltaY > 0 ? 1.18 : 0.85)))
    const ratio = (anchor - activeRange[0]) / Math.max(1e-9, activeRange[1] - activeRange[0])
    const nextMin = Math.max(baseRange[0], anchor - ratio * nextSpan)
    const nextMax = Math.min(baseRange[1], nextMin + nextSpan)
    setZoomX(nextMax - nextMin >= span * 0.99 ? null : [nextMin, nextMax])
  }

  const linePath = linePoints.map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${xToSvg(pt.x, activeRange, BOUNDS).toFixed(1)} ${yToSvg(pt.y, yRange, BOUNDS).toFixed(1)}`).join(' ')
  const zeroY = Math.max(BOUNDS.top, Math.min(BOUNDS.top + plotH, yToSvg(0, yRange, BOUNDS)))
  const areaPath = linePoints.length > 0 ? `${linePath} L ${xToSvg(activeRange[1], activeRange, BOUNDS).toFixed(1)} ${zeroY.toFixed(1)} L ${xToSvg(activeRange[0], activeRange, BOUNDS).toFixed(1)} ${zeroY.toFixed(1)} Z` : ''
  const xTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => activeRange[0] + (activeRange[1] - activeRange[0]) * t)
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => yRange[0] + (yRange[1] - yRange[0]) * t)

  const renderBars = (): React.ReactNode => {
    const items = spec.data ?? []; const maxVal = Math.max(1, ...items.map((item) => item.value))
    const gap = 16; const barW = Math.max(20, (plotW - gap * (items.length + 1)) / Math.max(1, items.length))
    return items.map((item, idx) => {
      const h = (item.value / maxVal) * (plotH - 20); const x = BOUNDS.left + gap + idx * (barW + gap); const y = BOUNDS.top + plotH - h
      return (
        <g key={item.label} onPointerEnter={() => setHoverPoint({ x: idx, y: item.value, label: item.label })} onPointerLeave={() => setHoverPoint(null)}>
          <rect x={x} y={y} width={barW} height={h} rx="8" fill={ACCENT_VAR[item.accent ?? 'slate'] ?? 'var(--slate)'} className="transition-opacity hover:opacity-85" />
          <text x={x + barW / 2} y={y - 8} textAnchor="middle" fontSize="11" fill="var(--ink-secondary)" className="tabular-mono">{item.value}</text>
          <text x={x + barW / 2} y={BOUNDS.height - 16} textAnchor="middle" fontSize="12" fill="var(--ink-muted)">{item.label}</text>
        </g>
      )
    })
  }

  const badgeText = hoverText ?? (hoverPoint ? (hoverPoint.label ? `${hoverPoint.label}: ${hoverPoint.y.toFixed(2)}` : `x=${hoverPoint.x.toFixed(3)} · y=${hoverPoint.y.toFixed(3)}`) : null)
  const openLogic = (): void => openLabTab({ id: `logic:${tab.project ?? 'global'}:${tab.path}`, title: `${t('lab.modelLogic')}: ${spec.title ?? tab.title}`, kind: 'logic', ext: 'logic', scope: tab.scope, ...(tab.project ? { project: tab.project } : {}), path: tab.path, sourceKind: 'plot' })

  return (
    <div className="flex h-full flex-col items-center justify-center p-6 overflow-auto">
      <div className="w-full max-w-4xl rounded-2xl border border-hairline bg-surface p-6 shadow-soft">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-baseline gap-3">
            <h2 className="text-lg font-semibold text-ink">{spec.title ?? 'График'}</h2>
            {spec.formula && <span className="tabular-mono text-xs text-ink-muted">{spec.formula}</span>}
          </div>
          <div className="flex items-center gap-2">
            {badgeText && <span className="rounded-lg bg-surface-2 px-2 py-1 tabular-mono text-xs text-ink">{badgeText}</span>}
            {isLine && zoomX && <Button size="sm" variant="ghost" onClick={() => setZoomX(null)}><RotateCcw size={14} aria-hidden="true" /><span>{t('lab.resetZoom')}</span></Button>}
            <Button size="sm" variant="ghost" onClick={openLogic}><BookOpen size={14} className="text-slate" aria-hidden="true" /><span>{t('lab.modelLogic')}</span></Button>
          </div>
        </div>
        {isStatistical ? <PlotStatisticalView spec={spec} plotParams={plotParams} onHover={setHoverText} />
          : isMatrixOrRadar ? <PlotMatrixRadarView spec={spec} plotParams={plotParams} onHover={setHoverText} />
          : (
          <svg
            ref={svgRef} viewBox={`0 0 ${BOUNDS.width} ${BOUNDS.height}`}
            className="w-full h-auto select-none cursor-crosshair" role="img" aria-label={spec.title ?? 'График'}
            onPointerDown={(event) => { if (!isBar) { setDragStart(getSvgX(event.clientX)); setDragCurrent(getSvgX(event.clientX)) } }}
            onPointerMove={handlePointerMove} onPointerUp={handlePointerUp} onDoubleClick={() => setZoomX(null)}
            onPointerLeave={() => { setHoverPoint(null); setDragStart(null); setDragCurrent(null) }}
            onWheel={handleWheel}
          >
            {isBar ? renderBars() : (
              <>
                {yTicks.map((val) => (
                  <g key={val}>
                    <line x1={BOUNDS.left} x2={BOUNDS.width - BOUNDS.right} y1={yToSvg(val, yRange, BOUNDS)} y2={yToSvg(val, yRange, BOUNDS)} stroke="var(--hairline)" strokeDasharray={Math.abs(val) < 1e-4 ? undefined : '4 4'} />
                    <text x={BOUNDS.left - 8} y={yToSvg(val, yRange, BOUNDS) + 4} textAnchor="end" fontSize="11" fill="var(--ink-muted)" className="tabular-mono">{val.toFixed(2)}</text>
                  </g>
                ))}
                {xTicks.map((val) => (
                  <text key={val} x={xToSvg(val, activeRange, BOUNDS)} y={BOUNDS.height - 16} textAnchor="middle" fontSize="11" fill="var(--ink-muted)" className="tabular-mono">{val.toFixed(2)}</text>
                ))}
                {spec.options?.areaFill && <path d={areaPath} fill={accent} fillOpacity="0.12" />}
                <path d={linePath} fill="none" stroke={accent} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                <PlotOverlay bounds={BOUNDS} xRange={activeRange} yRange={yRange} hoverPoint={hoverPoint} dragStartSvgX={dragStart} dragCurrentSvgX={dragCurrent} />
              </>
            )}
          </svg>
        )}
        <div className="mt-2 flex items-center justify-between text-xs text-ink-muted">
          <span>{isLine ? t('lab.plotHint') : t('lab.barHint')}</span>
          <span>{spec.xLabel ?? ''}</span>
        </div>
      </div>
    </div>
  )
}
