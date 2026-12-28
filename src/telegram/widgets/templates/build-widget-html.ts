import {
  DEFAULT_SURFACE_PITCH, DEFAULT_SURFACE_YAW, extractInitialState, getStateKeys,
} from '@/telegram/widgets/store'
import {
  BAR_CHART_JS, DONUT_CHART_JS, LINE_CHART_JS, packStatisticalWidget, SCATTER_CHART_JS, SURFACE3D_CHART_JS,
} from '@/telegram/widgets/templates/charts'
import { compileFormulaToJs } from '@/telegram/widgets/templates/formula-runtime'
import { buildWidgetShellHtml, type IWidgetShellOptions } from '@/telegram/widgets/templates/widget-shell'
import {
  ACCENT_COLOR_NAMES,
  type IWidgetParamSpec, type TAccentColor, type TChartWidgetSpec, type TWidgetStateMap,
} from '@/telegram/widgets/widget-types'

export const DEFAULT_WIDGET_HEIGHT = 360
const DEFAULT_SURFACE_HEIGHT = 392
const DEFAULT_DONUT_HEIGHT = 380
const DEFAULT_BAR_HEIGHT = 340
const DEFAULT_GRID_SIZE = 18

function accentIndex(accent: TAccentColor | undefined, fallback = 0): number {
  if (!accent) return fallback
  const found = ACCENT_COLOR_NAMES.indexOf(accent)
  return found >= 0 ? found : fallback
}

function packParam(param: IWidgetParamSpec, fallbackAccent = 0): Record<string, unknown> {
  return {
    id: param.id, l: param.label, mn: param.min, mx: param.max,
    ...(param.step !== undefined ? { st: param.step } : {}),
    v: param.value, ...(param.unit ? { u: param.unit } : {}),
    c: accentIndex(param.accent, fallbackAccent),
  }
}

function safeJsonForScript(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e')
}

export function resolveWidgetHeight(spec: TChartWidgetSpec): number {
  if (spec.height !== undefined) return spec.height
  if (spec.type === 'surface3d') return DEFAULT_SURFACE_HEIGHT
  if (spec.type === 'donut') return DEFAULT_DONUT_HEIGHT
  if (spec.type === 'bar') return DEFAULT_BAR_HEIGHT
  return DEFAULT_WIDGET_HEIGHT
}

export interface IBuiltWidgetHtml { html: string; height: number }

export function buildWidgetHtml(
  widgetId: string, spec: TChartWidgetSpec, currentState?: TWidgetStateMap,
): IBuiltWidgetHtml {
  const initialState = { ...extractInitialState(spec), ...currentState }
  const base: Record<string, unknown> = {
    id: widgetId, ti: spec.title, k: getStateKeys(spec), s0: initialState, ps: [],
  }
  let chartJs = LINE_CHART_JS
  let extraJs = ''
  let shellOptions: IWidgetShellOptions = {}

  if (spec.type === 'line') {
    base.ps = (spec.params ?? []).map((param, idx) => packParam(param, idx % ACCENT_COLOR_NAMES.length))
    base.ac = accentIndex(spec.options?.accent, 0)
    base.af = spec.options?.areaFill !== false
    if (spec.formula) {
      base.fm = spec.formula
      const hasDampedParams = Boolean(spec.params?.some((item) => item.id === 'A') && spec.params?.some((item) => item.id === 'gamma'))
      const hasEnv = Boolean(spec.options?.envelopeFormula || hasDampedParams)
      base.hasEnv = hasEnv
      const allowedVars = new Set(['x', 't', ...(spec.params?.map((item) => item.id) ?? [])])
      const envFormula = hasEnv ? (spec.options?.envelopeFormula ?? 'A*exp(-gamma*x)') : ''
      extraJs = `var fn=${compileFormulaToJs(spec.formula, allowedVars)}${envFormula ? `,efn=${compileFormulaToJs(envFormula, allowedVars)}` : ''};`
      shellOptions = { hasToggle: hasEnv }
    }
    if (spec.series) base.sr = spec.series.map((series, idx) => ({ p: series.points.map((pt) => [pt.x, pt.y]), c: accentIndex(series.accent, idx % 6) }))
    if (spec.xRange) base.xr = spec.xRange
    if (spec.yRange) base.yr = spec.yRange
  } else if (spec.type === 'bar') {
    const params = (spec.params ?? []).map((param, idx) => packParam(param, idx % ACCENT_COLOR_NAMES.length))
    if (spec.threshold !== undefined && !params.some((item) => item.id === 'thr')) {
      const maxVal = Math.max(spec.threshold, ...spec.data.map((item) => item.value), 1)
      params.unshift({ id: 'thr', l: spec.thresholdLabel ?? 'Target', mn: 0, mx: Math.ceil(maxVal * 1.3), st: 1, v: spec.threshold, c: 2 })
    }
    base.ps = params
    base.dt = spec.data.map((item) => ({ l: item.label, v: item.value, ...(item.accent ? { c: accentIndex(item.accent) } : {}) }))
    base.ac = accentIndex(spec.options?.accent, 0)
    base.al = accentIndex(spec.options?.alertAccent, 2)
    base.hasThr = spec.threshold !== undefined
    if (spec.threshold !== undefined) base.thr = spec.threshold
    if (spec.unit) base.u = spec.unit
    chartJs = BAR_CHART_JS
    shellOptions = { hasSeg: true }
  } else if (spec.type === 'donut') {
    const total = Math.max(spec.data.reduce((acc, item) => acc + Math.max(0, item.value), 0), 100)
    base.dt = spec.data.map((item, idx) => ({ l: item.label, v: item.value, c: accentIndex(item.accent, idx % ACCENT_COLOR_NAMES.length) }))
    base.ps = spec.data.map((item, idx) => ({ id: `d${idx}`, l: item.label, mn: 0, mx: Math.ceil(total), st: 1, v: item.value, u: spec.unit ?? '%', c: accentIndex(item.accent, idx % 6) }))
    base.cl = spec.centerLabel ?? 'total'
    chartJs = DONUT_CHART_JS
    shellOptions = { hasSeg: true, hasLegend: true }
  } else if (spec.type === 'scatter') {
    base.ps = (spec.params ?? []).map((param, idx) => packParam(param, idx % ACCENT_COLOR_NAMES.length))
    base.ac = accentIndex(spec.options?.accent, 0)
    base.tc = accentIndex(spec.options?.trendAccent, 2)
    base.tr = spec.options?.showTrend !== false
    if (spec.points) base.pts = spec.points.map((pt) => [pt.x, pt.y])
    if (spec.options?.seed !== undefined) base.sd = spec.options.seed
    chartJs = SCATTER_CHART_JS
  } else if (spec.type === 'histogram' || spec.type === 'heatmap' || spec.type === 'radar') {
    const packed = packStatisticalWidget(spec, base, packParam, accentIndex)
    chartJs = packed.chartJs
    shellOptions = packed.shellOptions
  } else {
    const params = (spec.params ?? []).map((param, idx) => packParam(param, idx % ACCENT_COLOR_NAMES.length))
    if (!params.some((item) => item.id === 'yaw')) params.push({ id: 'yaw', l: 'Yaw', mn: 0, mx: 360, st: 1, v: spec.yaw ?? DEFAULT_SURFACE_YAW, u: '°', c: 0 })
    if (!params.some((item) => item.id === 'pitch')) params.push({ id: 'pitch', l: 'Pitch', mn: 8, mx: 75, st: 1, v: spec.pitch ?? DEFAULT_SURFACE_PITCH, u: '°', c: 0 })
    base.ps = params
    const formula = spec.formula ?? 'cos(r*2.4)*exp(-r*r/5.2)'
    base.fm = formula
    base.xr = spec.xRange ?? [-4, 4]
    base.yr = spec.yRange ?? [-4, 4]
    base.gn = Math.min(24, Math.max(10, spec.options?.gridSize ?? DEFAULT_GRID_SIZE))
    const allowedVars = new Set(['x', 'y', 'r', ...(spec.params?.map((item) => item.id) ?? [])])
    extraJs = `var fn=${compileFormulaToJs(formula, allowedVars)};`
    chartJs = SURFACE3D_CHART_JS
    shellOptions = { hasSeg: true, hasHint: true }
  }

  return { html: buildWidgetShellHtml(safeJsonForScript(base), chartJs, extraJs, shellOptions), height: resolveWidgetHeight(spec) }
}
