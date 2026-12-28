import type { ITelegramApi } from '@/telegram/api/types'
import type { IWidgetQuery } from '@/telegram/auth/update-types'

export const ACCENT_COLORS = {
  slate: '#4D7CA8',
  sage: '#5C8D6B',
  coral: '#C86D56',
  amber: '#C79A4A',
  plum: '#846B9C',
  teal: '#4A8D8B',
} as const

export type TAccentColor = keyof typeof ACCENT_COLORS
export const ACCENT_COLOR_NAMES = Object.keys(ACCENT_COLORS) as TAccentColor[]

export interface IWidgetParamSpec {
  id: string
  label: string
  min: number
  max: number
  step?: number
  value: number
  unit?: string
  accent?: TAccentColor
}

export interface IBaseWidgetSpec { title: string; subtitle?: string; eyebrow?: string; height?: number }
export interface ILinePoint { x: number; y: number }
export interface ILineSeriesSpec { label: string; points: ILinePoint[]; accent?: TAccentColor }

export interface ILineChartSpec extends IBaseWidgetSpec {
  type: 'line'
  formula?: string
  xLabel?: string
  yLabel?: string
  xRange?: [number, number]
  yRange?: [number, number]
  params?: IWidgetParamSpec[]
  series?: ILineSeriesSpec[]
  options?: { showEnvelope?: boolean; envelopeFormula?: string; areaFill?: boolean; accent?: TAccentColor; unit?: string }
}

export interface IBarDatum { label: string; value: number; accent?: TAccentColor }
export interface IBarChartSpec extends IBaseWidgetSpec {
  type: 'bar'
  orientation?: 'vertical' | 'horizontal'
  threshold?: number
  thresholdLabel?: string
  unit?: string
  data: IBarDatum[]
  params?: IWidgetParamSpec[]
  options?: { accent?: TAccentColor; alertAccent?: TAccentColor }
}

export interface IDonutSegment { label: string; value: number; accent?: TAccentColor }
export interface IDonutChartSpec extends IBaseWidgetSpec {
  type: 'donut'
  mode?: 'donut' | 'pie'
  centerLabel?: string
  unit?: string
  data: IDonutSegment[]
  options?: { accent?: TAccentColor }
}

export interface IScatterPoint { x: number; y: number }
export interface IScatterChartSpec extends IBaseWidgetSpec {
  type: 'scatter'
  xLabel?: string
  yLabel?: string
  points?: IScatterPoint[]
  params?: IWidgetParamSpec[]
  options?: { accent?: TAccentColor; trendAccent?: TAccentColor; showTrend?: boolean; seed?: number }
}

export interface ISurface3DChartSpec extends IBaseWidgetSpec {
  type: 'surface3d'
  formula?: string
  view?: 'mesh' | 'contour'
  xRange?: [number, number]
  yRange?: [number, number]
  yaw?: number
  pitch?: number
  params?: IWidgetParamSpec[]
  options?: { accent?: TAccentColor; highAccent?: TAccentColor; gridSize?: number }
}

export interface IHistogramChartSpec extends IBaseWidgetSpec {
  type: 'histogram'
  values?: number[]
  xLabel?: string
  bins?: number
  params?: IWidgetParamSpec[]
  options?: { showCurve?: boolean; showSigmaBand?: boolean; accent?: TAccentColor; curveAccent?: TAccentColor; seed?: number }
}

export interface IHeatmapChartSpec extends IBaseWidgetSpec {
  type: 'heatmap'
  xLabels: string[]
  yLabels: string[]
  matrix: number[][]
  mode?: 'correlation' | 'activity'
  params?: IWidgetParamSpec[]
  options?: { lowAccent?: TAccentColor; highAccent?: TAccentColor; showValues?: boolean }
}

export interface IRadarSeriesSpec { label: string; values: number[]; accent?: TAccentColor }
export interface IRadarChartSpec extends IBaseWidgetSpec {
  type: 'radar'
  axes: string[]
  series: IRadarSeriesSpec[]
  maxValue?: number
  params?: IWidgetParamSpec[]
}

export type TChartWidgetSpec =
  | ILineChartSpec | IBarChartSpec | IDonutChartSpec | IScatterChartSpec
  | ISurface3DChartSpec | IHistogramChartSpec | IHeatmapChartSpec | IRadarChartSpec

export type TWidgetStateMap = Record<string, number | string | boolean>

export interface IStoredWidgetRecord {
  id: string
  chatId: number
  messageThreadId?: number
  messageId?: number
  workspacePath: string
  spec: TChartWidgetSpec
  state: TWidgetStateMap
  updatedAt: string
}

export type TWidgetApi = Pick<
  ITelegramApi,
  'sendWidget' | 'answerWidgetQuery' | 'editMessageWidgetData' | 'sendPhoto' | 'sendDocument'
>

export interface IWidgetQueryHandler {
  handleWidgetQuery(query: IWidgetQuery): Promise<void>
}
