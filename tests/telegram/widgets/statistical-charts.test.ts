import { describe, expect, test } from 'bun:test'
import { buildWidgetHtml, parseWidgetSpec, validateWidgetHtml } from '@/telegram/widgets'
import { buildWidgetSvgCard } from '@/telegram/widgets/export'
import { decodeCompactState, encodeCompactState, extractInitialState } from '@/telegram/widgets/store'
import type { IHeatmapChartSpec, IHistogramChartSpec, IRadarChartSpec } from '@/telegram/widgets/widget-types'

const HISTOGRAM_SPEC: IHistogramChartSpec = {
  type: 'histogram',
  title: 'Распределение ошибок',
  bins: 16,
  params: [
    { id: 'mu', label: 'Среднее (μ)', min: -2, max: 2, step: 0.1, value: 0, accent: 'slate' },
    { id: 'sigma', label: 'Разброс (σ)', min: 0.3, max: 2.5, step: 0.1, value: 1, accent: 'sage' },
    { id: 'bins', label: 'Корзины', min: 6, max: 32, step: 1, value: 16, accent: 'slate' },
  ],
  options: { showCurve: true, showSigmaBand: true, seed: 11 },
}

const HISTOGRAM_RAW_SPEC: IHistogramChartSpec = {
  type: 'histogram',
  title: 'Замеры времени',
  values: [-1.4, -0.9, -0.3, -0.1, 0.0, 0.2, 0.4, 0.5, 0.9, 1.3, 1.8],
  bins: 8,
}

const HEATMAP_SPEC: IHeatmapChartSpec = {
  type: 'heatmap',
  title: 'Матрица корреляций',
  mode: 'correlation',
  xLabels: ['Точн', 'Скор', 'Пам', 'Кэш', 'Шум', 'Цена'],
  yLabels: ['Точн', 'Скор', 'Пам', 'Кэш', 'Шум', 'Цена'],
  matrix: [
    [1.0, -0.35, 0.42, 0.18, -0.68, 0.44],
    [-0.35, 1.0, -0.48, 0.56, 0.12, -0.32],
    [0.42, -0.48, 1.0, 0.31, -0.22, 0.38],
    [0.18, 0.56, 0.31, 1.0, -0.19, 0.15],
    [-0.68, 0.12, -0.22, -0.19, 1.0, -0.28],
    [0.44, -0.32, 0.38, 0.15, -0.28, 1.0],
  ],
  params: [
    { id: 'threshold', label: 'Порог', min: 0, max: 0.9, step: 0.05, value: 0, accent: 'slate' },
    { id: 'contrast', label: 'Контраст', min: 0.5, max: 2, step: 0.1, value: 1, accent: 'teal' },
  ],
}

const RADAR_SPEC: IRadarChartSpec = {
  type: 'radar',
  title: 'Сравнение профилей моделей',
  axes: ['Точность', 'Скорость', 'Память', 'Устойч.', 'UX', 'Цена'],
  maxValue: 100,
  series: [
    { label: 'Модель A', values: [88, 78, 64, 82, 79, 68], accent: 'slate' },
    { label: 'Модель B', values: [76, 84, 72, 68, 65, 86], accent: 'coral' },
  ],
  params: [
    { id: 'a0', label: 'Точность', min: 0, max: 100, step: 1, value: 88, accent: 'slate' },
  ],
}

describe('statistical chart widgets', () => {
  test('validates histogram, heatmap, and radar specs strictly', () => {
    expect(parseWidgetSpec(HISTOGRAM_SPEC).ok).toBe(true)
    expect(parseWidgetSpec(HISTOGRAM_RAW_SPEC).ok).toBe(true)
    expect(parseWidgetSpec(HEATMAP_SPEC).ok).toBe(true)
    expect(parseWidgetSpec(RADAR_SPEC).ok).toBe(true)

    expect(parseWidgetSpec({ type: 'histogram', title: 'Bad', values: [] }).ok).toBe(false)
    expect(parseWidgetSpec({ type: 'histogram', title: 'Bad', bins: 1 }).ok).toBe(false)
    expect(parseWidgetSpec({ type: 'heatmap', title: 'Bad', xLabels: ['a'], yLabels: ['b'], matrix: [[1, 2]] }).ok).toBe(false)
    expect(parseWidgetSpec({ type: 'radar', title: 'Bad', axes: ['a', 'b'], series: [{ label: 'x', values: [1, 2] }] }).ok).toBe(false)
    expect(parseWidgetSpec({ type: 'radar', title: 'Bad', axes: ['a', 'b', 'c'], series: [{ label: 'x', values: [1, 2] }] }).ok).toBe(false)
  })

  test('compiles histogram, heatmap, and radar HTML within 4096-byte zlib limit', () => {
    for (const spec of [HISTOGRAM_SPEC, HISTOGRAM_RAW_SPEC, HEATMAP_SPEC, RADAR_SPEC]) {
      const built = buildWidgetHtml('stat01', spec)
      const check = validateWidgetHtml(built.html)
      expect(check.ok).toBe(true)
      expect(check.compressedBytes).toBeLessThanOrEqual(4096)
    }
  })

  test('renders crisp SVG cards without NaN/Infinity for all statistical types', () => {
    const histSvg = buildWidgetSvgCard(HISTOGRAM_SPEC)
    expect(histSvg).toContain('Распределение ошибок')
    expect(histSvg).toContain('μ 0.0 · σ 1.00')
    expect(histSvg).not.toContain('NaN')
    expect(histSvg).not.toContain('Infinity')

    const rawHistSvg = buildWidgetSvgCard(HISTOGRAM_RAW_SPEC)
    expect(rawHistSvg).toContain('Замеры времени')
    expect(rawHistSvg).not.toContain('NaN')

    const heatSvg = buildWidgetSvgCard(HEATMAP_SPEC)
    expect(heatSvg).toContain('Матрица корреляций')
    expect(heatSvg).toContain('6 × 6')
    expect(heatSvg).toContain('Точн')
    expect(heatSvg).not.toContain('NaN')

    const radarSvg = buildWidgetSvgCard(RADAR_SPEC)
    expect(radarSvg).toContain('Сравнение профилей моделей')
    expect(radarSvg).toContain('A vs B')
    expect(radarSvg).toContain('Модель A')
    expect(radarSvg).not.toContain('NaN')
  })

  test('round-trips compact state for heatmap mode and histogram sliders', () => {
    const hInit = extractInitialState(HEATMAP_SPEC)
    expect(hInit.hmode).toBe(0)
    const hEncoded = encodeCompactState(HEATMAP_SPEC, { ...hInit, contrast: 1.5, hmode: 'activity' })
    const hDecoded = decodeCompactState(HEATMAP_SPEC, hEncoded.split(','))
    expect(hDecoded.contrast).toBe(1.5)
    expect(hDecoded.hmode).toBe(1)

    const gInit = extractInitialState(HISTOGRAM_SPEC)
    const gEncoded = encodeCompactState(HISTOGRAM_SPEC, { ...gInit, mu: 0.6, sigma: 1.4, bins: 20 })
    const gDecoded = decodeCompactState(HISTOGRAM_SPEC, gEncoded.split(','))
    expect(gDecoded.mu).toBe(0.6)
    expect(gDecoded.sigma).toBe(1.4)
    expect(gDecoded.bins).toBe(20)
  })
})
