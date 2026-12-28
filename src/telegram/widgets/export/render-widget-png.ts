import { chmod, lstat, mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { extractInitialState } from '@/telegram/widgets/store'
import {
  renderBarSvg, renderDonutSvg, renderHeatmapSvg, renderHistogramSvg,
  renderLineSvg, renderRadarSvg, renderScatterSvg, renderSurface3DSvg,
} from '@/telegram/widgets/export/svg'
import type { TChartWidgetSpec, TWidgetStateMap } from '@/telegram/widgets/widget-types'

export const EXPORT_PNG_WIDTH = 2400
const CARD_WIDTH = 800
const CARD_HEIGHT = 480
const EXPORTS_DIR_NAME = 'exports'
const FILE_MODE = 0o600
const DIR_MODE = 0o700

function escapeXml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function slugifyTitle(title: string): string {
  const cleaned = title.toLowerCase().replace(/[^a-z0-9а-яё_-]+/gi, '-').replace(/^-+|-+$/g, '')
  return (cleaned || 'chart').slice(0, 40)
}

function formatStateSummary(spec: TChartWidgetSpec, state: TWidgetStateMap): string {
  if ('params' in spec && spec.params && spec.params.length > 0) {
    return spec.params.slice(0, 5).map((param) => {
      const value = state[param.id] ?? param.value
      const text = typeof value === 'number' ? String(Number(value.toFixed(2))) : String(value)
      return `${param.label}: ${text}${param.unit ?? ''}`
    }).join('  ·  ')
  }
  if (spec.type === 'donut') {
    const values = spec.data.map((item, idx) => Math.max(0, Number(state[`d${idx}`] ?? item.value)))
    const sum = values.reduce((acc, value) => acc + value, 0) || 1
    return spec.data.slice(0, 5).map((item, idx) => `${item.label}: ${Math.round(((values[idx] ?? 0) / sum) * 100)}%`).join('  ·  ')
  }
  if (spec.type === 'heatmap') {
    const flat = spec.matrix.flat()
    return `range: ${Math.min(...flat).toFixed(2)} … ${Math.max(...flat).toFixed(2)}`
  }
  if (spec.type === 'radar') {
    return spec.series.slice(0, 4).map((series) => {
      const avg = series.values.reduce((acc, value) => acc + value, 0) / (series.values.length || 1)
      return `${series.label}: ${avg.toFixed(0)}`
    }).join('  ·  ')
  }
  return spec.subtitle ?? ''
}

export function buildWidgetSvgCard(spec: TChartWidgetSpec, currentState?: TWidgetStateMap): string {
  const state: TWidgetStateMap = { ...extractInitialState(spec), ...currentState }
  const rendered = spec.type === 'line'
    ? renderLineSvg(spec, state)
    : spec.type === 'bar'
      ? renderBarSvg(spec, state)
      : spec.type === 'donut'
        ? renderDonutSvg(spec, state)
        : spec.type === 'scatter'
          ? renderScatterSvg(spec, state)
          : spec.type === 'histogram'
            ? renderHistogramSvg(spec, state)
            : spec.type === 'heatmap'
              ? renderHeatmapSvg(spec, state)
              : spec.type === 'radar'
                ? renderRadarSvg(spec, state)
                : renderSurface3DSvg(spec, state)
  const footer = formatStateSummary(spec, state)

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_WIDTH}" height="${CARD_HEIGHT}" viewBox="0 0 ${CARD_WIDTH} ${CARD_HEIGHT}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif">
<rect width="${CARD_WIDTH}" height="${CARD_HEIGHT}" fill="#F7F6F3"/>
<rect x="16" y="16" width="${CARD_WIDTH - 32}" height="${CARD_HEIGHT - 32}" rx="20" fill="#FFFFFF" stroke="rgba(26,26,25,0.08)" stroke-width="1"/>
<text x="36" y="56" font-size="22" font-weight="600" fill="#1A1A19">${escapeXml(spec.title)}</text>
<rect x="${CARD_WIDTH - 156}" y="32" width="120" height="32" rx="16" fill="#F2F1EC" stroke="rgba(26,26,25,0.08)"/>
<text x="${CARD_WIDTH - 96}" y="53" text-anchor="middle" font-size="13" font-weight="600" fill="#1A1A19" font-family="ui-monospace, monospace">${escapeXml(rendered.pill)}</text>
<g transform="translate(32, 84)">${rendered.body}</g>
${footer ? `<rect x="32" y="${CARD_HEIGHT - 60}" width="${CARD_WIDTH - 64}" height="32" rx="10" fill="#F2F1EC"/><text x="48" y="${CARD_HEIGHT - 40}" font-size="12" fill="#575652" font-family="ui-monospace, monospace">${escapeXml(footer)}</text>` : ''}
</svg>`
}

export async function defaultRasterizeSvg(svg: string): Promise<Uint8Array> {
  const proc = Bun.spawn(['rsvg-convert', '-w', String(EXPORT_PNG_WIDTH), '-f', 'png'], {
    stdin: new Response(svg),
    stdout: 'pipe',
    stderr: 'pipe',
  })
  const [output, stderrText, exitCode] = await Promise.all([
    new Response(proc.stdout).arrayBuffer(),
    new Response(proc.stderr).text(),
    proc.exited,
  ])
  if (exitCode !== 0 || output.byteLength === 0) {
    throw new Error(`rsvg-convert failed (exit ${exitCode}): ${stderrText.trim() || 'empty output'}`)
  }
  return new Uint8Array(output)
}

export interface IRenderedWidgetPng {
  filePath: string
  fileName: string
  data: Uint8Array
}

export async function renderWidgetPng(options: {
  widgetId: string
  spec: TChartWidgetSpec
  state?: TWidgetStateMap
  workspacePath: string
  rasterize?: (svg: string) => Promise<Uint8Array>
}): Promise<IRenderedWidgetPng> {
  const svg = buildWidgetSvgCard(options.spec, options.state)
  const rasterize = options.rasterize ?? defaultRasterizeSvg
  const data = await rasterize(svg)
  const exportsDir = join(options.workspacePath, EXPORTS_DIR_NAME)
  await mkdir(exportsDir, { recursive: true, mode: DIR_MODE })
  const fileName = `${slugifyTitle(options.spec.title)}-${options.widgetId}.png`
  const filePath = join(exportsDir, fileName)
  try {
    const existing = await lstat(filePath)
    if (existing.isSymbolicLink()) throw new Error(`Refusing to overwrite symlink: ${filePath}`)
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException)?.code !== 'ENOENT') throw error
  }
  await writeFile(filePath, data, { mode: FILE_MODE })
  await chmod(filePath, FILE_MODE)
  return { filePath, fileName, data }
}
