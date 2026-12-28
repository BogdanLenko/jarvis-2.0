import type { TChartWidgetSpec, TWidgetStateMap } from '@/telegram/widgets/widget-types'

export const MAX_WIDGET_DATA_BYTES = 1_024
export const MAX_WIDGET_QUERY_BYTES = 64
export const WIDGET_SYNC_PREFIX = 'ws:'
export const WIDGET_EXPORT_PREFIX = 'we:'
export const DEFAULT_SURFACE_YAW = 38
export const DEFAULT_SURFACE_PITCH = 28

const COMPACT_DECIMALS = 2

export function formatCompactNumber(value: number): string {
  if (!Number.isFinite(value)) return '0'
  const rounded = Number(value.toFixed(COMPACT_DECIMALS))
  return Object.is(rounded, -0) ? '0' : String(rounded)
}

export function getStateKeys(spec: TChartWidgetSpec): string[] {
  const keys: string[] = []
  if (spec.type === 'line') {
    if (spec.params) for (const param of spec.params) keys.push(param.id)
    if (spec.formula || spec.options?.showEnvelope !== undefined) keys.push('env')
    return keys
  }
  if (spec.type === 'bar') {
    if (spec.params) for (const param of spec.params) keys.push(param.id)
    if (spec.threshold !== undefined && !keys.includes('thr')) keys.push('thr')
    keys.push('orient')
    return keys
  }
  if (spec.type === 'donut') {
    for (let index = 0; index < spec.data.length; index++) keys.push(`d${index}`)
    keys.push('mode')
    return keys
  }
  if (spec.type === 'scatter' || spec.type === 'histogram' || spec.type === 'radar') {
    if (spec.params) for (const param of spec.params) keys.push(param.id)
    return keys
  }
  if (spec.type === 'heatmap') {
    if (spec.params) for (const param of spec.params) keys.push(param.id)
    keys.push('hmode')
    return keys
  }
  if (spec.type === 'surface3d') {
    if (spec.params) for (const param of spec.params) keys.push(param.id)
    keys.push('view', 'yaw', 'pitch')
    return keys
  }
  return keys
}

export function extractInitialState(spec: TChartWidgetSpec): TWidgetStateMap {
  const state: TWidgetStateMap = {}
  if ('params' in spec && spec.params) {
    for (const param of spec.params) state[param.id] = param.value
  }
  if (spec.type === 'line') {
    if (spec.formula || spec.options?.showEnvelope !== undefined) {
      state.env = spec.options?.showEnvelope ? 1 : 0
    }
  } else if (spec.type === 'bar') {
    if (spec.threshold !== undefined && state.thr === undefined) state.thr = spec.threshold
    state.orient = spec.orientation === 'horizontal' ? 1 : 0
  } else if (spec.type === 'donut') {
    spec.data.forEach((segment, index) => { state[`d${index}`] = segment.value })
    state.mode = spec.mode === 'pie' ? 1 : 0
  } else if (spec.type === 'heatmap') {
    state.hmode = spec.mode === 'activity' ? 1 : 0
  } else if (spec.type === 'surface3d') {
    state.view = spec.view === 'contour' ? 1 : 0
    state.yaw = spec.yaw ?? DEFAULT_SURFACE_YAW
    state.pitch = spec.pitch ?? DEFAULT_SURFACE_PITCH
  }
  return state
}

export function encodeCompactState(spec: TChartWidgetSpec, state: TWidgetStateMap): string {
  const keys = getStateKeys(spec)
  const parts = keys.map((key) => {
    const value = state[key]
    if (typeof value === 'boolean') return value ? '1' : '0'
    if (typeof value === 'number') return formatCompactNumber(value)
    if (value === 'horizontal' || value === 'pie' || value === 'contour' || value === 'activity') return '1'
    if (value === 'vertical' || value === 'donut' || value === 'mesh' || value === 'correlation') return '0'
    return ''
  })
  const encoded = parts.join(',')
  return Buffer.byteLength(encoded, 'utf8') <= MAX_WIDGET_DATA_BYTES
    ? encoded
    : encoded.slice(0, MAX_WIDGET_DATA_BYTES)
}

export function decodeCompactState(
  spec: TChartWidgetSpec,
  rawValues: string[],
  baseState?: TWidgetStateMap,
): TWidgetStateMap {
  const state: TWidgetStateMap = { ...extractInitialState(spec), ...baseState }
  const keys = getStateKeys(spec)
  for (let index = 0; index < keys.length && index < rawValues.length; index++) {
    const key = keys[index]
    const token = rawValues[index]
    if (!key || token === undefined || token === '') continue
    const parsed = Number(token)
    if (!Number.isFinite(parsed)) continue
    state[key] = parsed
  }
  return state
}

export interface IParsedWidgetQuery {
  kind: 'sync' | 'export'
  widgetId: string
  values: string[]
}

export function parseWidgetQueryData(raw: string): IParsedWidgetQuery | null {
  if (!raw || Buffer.byteLength(raw, 'utf8') > MAX_WIDGET_QUERY_BYTES) return null
  const isSync = raw.startsWith(WIDGET_SYNC_PREFIX)
  const isExport = raw.startsWith(WIDGET_EXPORT_PREFIX)
  if (!isSync && !isExport) return null
  const rest = raw.slice(WIDGET_SYNC_PREFIX.length)
  const sepIndex = rest.indexOf(':')
  if (sepIndex <= 0) return null
  const widgetId = rest.slice(0, sepIndex)
  if (!/^[a-zA-Z0-9_-]{1,16}$/.test(widgetId)) return null
  const payload = rest.slice(sepIndex + 1)
  return {
    kind: isSync ? 'sync' : 'export',
    widgetId,
    values: payload.length > 0 ? payload.split(',') : [],
  }
}
