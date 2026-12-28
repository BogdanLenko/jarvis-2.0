import { deflateSync } from 'node:zlib'
import { ACCENT_COLOR_NAMES, type TChartWidgetSpec } from '@/telegram/widgets/widget-types'

export const MAX_WIDGET_RAW_BYTES = 32_768
export const MAX_WIDGET_ZLIB_BYTES = 4_096
export const ZLIB_MAX_LEVEL = 9
export const MIN_WIDGET_HEIGHT = 120
export const MAX_WIDGET_HEIGHT = 600

const ALLOWED_TYPES = new Set(['line', 'bar', 'donut', 'scatter', 'surface3d', 'histogram', 'heatmap', 'radar'])

const FORBIDDEN_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /<\s*(input|select|textarea)\b/i, reason: 'Interactive form tags (<input>/<select>/<textarea>) are forbidden' },
  { pattern: /\bfetch\s*\(/i, reason: 'fetch() is forbidden in sandboxed widgets' },
  { pattern: /\bXMLHttpRequest\b/i, reason: 'XMLHttpRequest is forbidden in sandboxed widgets' },
  { pattern: /\bWebSocket\b/i, reason: 'WebSocket is forbidden in sandboxed widgets' },
  { pattern: /\b(src|href)\s*=\s*["']?\s*https?:/i, reason: 'External http/https URLs are forbidden' },
  { pattern: /\burl\s*\(\s*["']?\s*https?:/i, reason: 'External CSS url() resources are forbidden' },
]

export interface IWidgetHtmlValidation {
  ok: boolean
  rawBytes: number
  compressedBytes: number
  error?: string
}

export function validateWidgetHtml(html: string): IWidgetHtmlValidation {
  const bytes = Buffer.from(html, 'utf8')
  const rawBytes = bytes.byteLength
  if (rawBytes === 0) return { ok: false, rawBytes, compressedBytes: 0, error: 'Widget HTML is empty' }
  if (bytes.includes(0)) return { ok: false, rawBytes, compressedBytes: 0, error: 'Widget HTML contains NUL byte' }
  for (const rule of FORBIDDEN_PATTERNS) {
    if (rule.pattern.test(html)) {
      return { ok: false, rawBytes, compressedBytes: 0, error: rule.reason }
    }
  }
  const compressedBytes = deflateSync(bytes, { level: ZLIB_MAX_LEVEL }).byteLength
  if (rawBytes > MAX_WIDGET_RAW_BYTES) {
    return { ok: false, rawBytes, compressedBytes, error: `Widget HTML exceeds ${MAX_WIDGET_RAW_BYTES} bytes (${rawBytes})` }
  }
  if (compressedBytes > MAX_WIDGET_ZLIB_BYTES) {
    return {
      ok: false,
      rawBytes,
      compressedBytes,
      error: `Widget HTML zlib size exceeds ${MAX_WIDGET_ZLIB_BYTES} bytes (${compressedBytes})`,
    }
  }
  return { ok: true, rawBytes, compressedBytes }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isFiniteRange(value: unknown): value is [number, number] {
  return Array.isArray(value) && value.length === 2
    && typeof value[0] === 'number' && Number.isFinite(value[0])
    && typeof value[1] === 'number' && Number.isFinite(value[1])
    && value[1] > value[0]
}

function hasValidParams(value: unknown): boolean {
  if (value === undefined) return true
  if (!Array.isArray(value)) return false
  return value.every((item) => (
    isPlainObject(item)
    && typeof item.id === 'string' && item.id.length > 0
    && typeof item.label === 'string'
    && typeof item.min === 'number' && Number.isFinite(item.min)
    && typeof item.max === 'number' && Number.isFinite(item.max)
    && item.max >= item.min
    && typeof item.value === 'number' && Number.isFinite(item.value)
    && (item.accent === undefined || ACCENT_COLOR_NAMES.includes(item.accent as never))
  ))
}

function hasValidDataList(value: unknown): boolean {
  return Array.isArray(value) && value.length > 0 && value.every((item) => (
    isPlainObject(item) && typeof item.label === 'string' && typeof item.value === 'number' && Number.isFinite(item.value)
  ))
}
const isStrList = (v: unknown, min = 1): v is string[] => Array.isArray(v) && v.length >= min && v.every((x) => typeof x === 'string' && x.length > 0)
const isNumList = (v: unknown): v is number[] => Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === 'number' && Number.isFinite(x))

function validateStatisticalSpec(type: string, raw: Record<string, unknown>): string | null {
  if (type === 'histogram') {
    if (raw.values !== undefined && !isNumList(raw.values)) return 'histogram values must be non-empty finite numbers'
    if (raw.bins !== undefined && (typeof raw.bins !== 'number' || !Number.isInteger(raw.bins) || raw.bins < 2 || raw.bins > 60)) return 'histogram bins must be integer 2..60'
  } else if (type === 'heatmap') {
    if (!isStrList(raw.xLabels) || !isStrList(raw.yLabels)) return 'heatmap requires non-empty xLabels and yLabels'
    const cols = raw.xLabels.length
    const isOk = Array.isArray(raw.matrix) && raw.matrix.length === raw.yLabels.length
      && raw.matrix.every((row) => Array.isArray(row) && row.length === cols && row.every((cell) => typeof cell === 'number' && Number.isFinite(cell)))
    if (!isOk) return 'heatmap matrix must match yLabels × xLabels with finite numbers'
  } else if (type === 'radar') {
    if (!isStrList(raw.axes, 3)) return 'radar requires axes array with at least 3 labels'
    const len = raw.axes.length
    const isOk = Array.isArray(raw.series) && raw.series.length > 0 && raw.series.every((item) => (
      isPlainObject(item) && typeof item.label === 'string' && Array.isArray(item.values)
      && item.values.length === len && item.values.every((val) => typeof val === 'number' && Number.isFinite(val))
    ))
    if (!isOk) return 'radar series must have label and values matching axes length'
  }
  return null
}

export type TWidgetSpecResult = { ok: true; spec: TChartWidgetSpec } | { ok: false; error: string }

export function parseWidgetSpec(input: unknown): TWidgetSpecResult {
  let raw: unknown = input
  if (typeof input === 'string') {
    try {
      raw = JSON.parse(input) as unknown
    } catch {
      return { ok: false, error: 'Widget JSON is invalid' }
    }
  }
  if (!isPlainObject(raw)) return { ok: false, error: 'Widget spec must be a JSON object' }
  const type = raw.type
  const title = raw.title
  if (typeof type !== 'string' || !ALLOWED_TYPES.has(type)) {
    return { ok: false, error: `Unsupported widget type: ${String(type)}` }
  }
  if (typeof title !== 'string' || title.trim().length === 0) {
    return { ok: false, error: 'Widget title must be a non-empty string' }
  }
  if (!hasValidParams(raw.params)) return { ok: false, error: 'Widget params array is malformed' }
  if (raw.xRange !== undefined && !isFiniteRange(raw.xRange)) return { ok: false, error: 'Invalid xRange' }
  if (raw.yRange !== undefined && !isFiniteRange(raw.yRange)) return { ok: false, error: 'Invalid yRange' }
  if (raw.height !== undefined) {
    if (typeof raw.height !== 'number' || raw.height < MIN_WIDGET_HEIGHT || raw.height > MAX_WIDGET_HEIGHT) {
      return { ok: false, error: `Widget height must be within ${MIN_WIDGET_HEIGHT}..${MAX_WIDGET_HEIGHT}` }
    }
  }
  if ((type === 'bar' || type === 'donut') && !hasValidDataList(raw.data)) {
    return { ok: false, error: `${type} widget requires non-empty data array of { label, value }` }
  }
  if (type === 'line' && typeof raw.formula !== 'string' && (!Array.isArray(raw.series) || raw.series.length === 0)) {
    return { ok: false, error: 'line widget requires formula or non-empty series' }
  }
  const statError = validateStatisticalSpec(type, raw)
  if (statError) return { ok: false, error: statError }
  return { ok: true, spec: raw as unknown as TChartWidgetSpec }
}
