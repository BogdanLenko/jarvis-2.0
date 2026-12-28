import {
  HEATMAP_CHART_JS, HISTOGRAM_CHART_JS, RADAR_CHART_JS,
} from '@/telegram/widgets/templates/charts/statistical/statistical-charts'
import type { IWidgetShellOptions } from '@/telegram/widgets/templates/widget-shell'
import {
  ACCENT_COLOR_NAMES,
  type IHeatmapChartSpec,
  type IHistogramChartSpec,
  type IRadarChartSpec,
  type IWidgetParamSpec,
  type TAccentColor,
} from '@/telegram/widgets/widget-types'

export type TStatisticalChartSpec = IHistogramChartSpec | IHeatmapChartSpec | IRadarChartSpec

export function packStatisticalWidget(
  spec: TStatisticalChartSpec,
  base: Record<string, unknown>,
  packParam: (param: IWidgetParamSpec, fallbackAccent?: number) => Record<string, unknown>,
  accentIndex: (accent: TAccentColor | undefined, fallback?: number) => number,
): { chartJs: string; shellOptions: IWidgetShellOptions } {
  base.ps = (spec.params ?? []).map((param, idx) => packParam(param, idx % ACCENT_COLOR_NAMES.length))

  if (spec.type === 'histogram') {
    if (spec.values && spec.values.length > 0) base.vs = spec.values.slice(0, 180)
    base.bn = spec.bins ?? 16
    base.cv = spec.options?.showCurve !== false
    base.sb = spec.options?.showSigmaBand !== false
    base.ac = accentIndex(spec.options?.accent, 0)
    base.cc = accentIndex(spec.options?.curveAccent, 1)
    if (spec.options?.seed !== undefined) base.sd = spec.options.seed
    return { chartJs: HISTOGRAM_CHART_JS, shellOptions: {} }
  }

  if (spec.type === 'heatmap') {
    base.xl = spec.xLabels
    base.yl = spec.yLabels
    base.mt = spec.matrix.map((row) => row.map((cell) => Number(cell.toFixed(2))))
    base.lc = accentIndex(spec.options?.lowAccent, 2)
    base.hc = accentIndex(spec.options?.highAccent, 5)
    return { chartJs: HEATMAP_CHART_JS, shellOptions: { hasSeg: true } }
  }

  const defaultOrder = [0, 2, 1, 3, 4, 5]
  base.ax = spec.axes
  base.sr = spec.series.slice(0, 4).map((series, idx) => ({
    l: series.label,
    v: series.values,
    c: accentIndex(series.accent, defaultOrder[idx % defaultOrder.length]),
  }))
  if (spec.maxValue !== undefined) base.mv = spec.maxValue
  return { chartJs: RADAR_CHART_JS, shellOptions: { hasLegend: true } }
}
