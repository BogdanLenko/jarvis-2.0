import type { IModelLogicDoc } from '@/features/lab/logic'
import type { ISceneParamSpec } from '@/store'

export type TPlotType =
  | 'line' | 'bar' | 'donut' | 'scatter' | 'surface3d'
  | 'histogram' | 'heatmap' | 'radar'

export interface IPlotBarDatum {
  label: string
  value: number
  accent?: string
}

export interface IPlotPointDatum {
  x: number
  y: number
}

export interface IPlotRadarSeries {
  label: string
  values: number[]
  accent?: string
}

export interface IPlotSpec {
  type?: TPlotType
  title?: string
  formula?: string
  xLabel?: string
  yLabel?: string
  xRange?: [number, number]
  mode?: 'donut' | 'pie' | 'correlation' | 'activity'
  centerLabel?: string
  params?: ISceneParamSpec[]
  data?: IPlotBarDatum[]
  points?: IPlotPointDatum[]
  values?: number[]
  bins?: number
  xLabels?: string[]
  yLabels?: string[]
  matrix?: number[][]
  axes?: string[]
  series?: IPlotRadarSeries[]
  maxValue?: number
  options?: {
    showEnvelope?: boolean
    areaFill?: boolean
    showCurve?: boolean
    showSigmaBand?: boolean
    showTrend?: boolean
    showValues?: boolean
    accent?: string
    curveAccent?: string
    trendAccent?: string
    lowAccent?: string
    highAccent?: string
    seed?: number
  }
  logic?: IModelLogicDoc
}

export const ACCENT_VAR: Record<string, string> = {
  slate: 'var(--slate)',
  sage: 'var(--sage)',
  coral: 'var(--coral)',
  amber: 'var(--amber)',
  plum: 'var(--plum)',
  teal: 'var(--teal)',
}

export const ACCENT_LIST = [
  'var(--slate)', 'var(--sage)', 'var(--coral)',
  'var(--amber)', 'var(--plum)', 'var(--teal)',
] as const

export const RADAR_ACCENT_ORDER = [
  'var(--slate)', 'var(--coral)', 'var(--sage)',
  'var(--amber)', 'var(--plum)', 'var(--teal)',
] as const
