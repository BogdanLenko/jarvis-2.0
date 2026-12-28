import { describe, expect, test } from 'bun:test'
import { buildWidgetHtml, evaluateFormula, parseWidgetSpec, validateWidgetHtml } from '@/telegram/widgets'
import { compileFormulaToJs } from '@/telegram/widgets/templates'
import type { TChartWidgetSpec } from '@/telegram/widgets/widget-types'
import {
  decodeCompactState,
  encodeCompactState,
  extractInitialState,
  parseWidgetQueryData,
} from '@/telegram/widgets/store'

const WAVE1_SPECS: TChartWidgetSpec[] = [
  {
    type: 'line',
    title: 'Затухающее колебание',
    formula: 'A*exp(-gamma*t)*cos(omega*t)',
    xRange: [0, 10],
    params: [
      { id: 'A', label: 'Амплитуда', min: 0.5, max: 3, step: 0.1, value: 1.8, accent: 'slate' },
      { id: 'gamma', label: 'Затухание', min: 0, max: 0.8, step: 0.02, value: 0.24, accent: 'coral' },
      { id: 'omega', label: 'Частота', min: 1, max: 8, step: 0.1, value: 3.6, accent: 'teal' },
    ],
    options: { showEnvelope: true, areaFill: true, accent: 'slate' },
  },
  {
    type: 'bar',
    title: 'Задержка ответа по модулям',
    orientation: 'vertical',
    threshold: 120,
    unit: 'мс',
    data: [
      { label: 'Поиск', value: 84 },
      { label: 'План', value: 112 },
      { label: 'Код', value: 148 },
      { label: 'График', value: 96 },
      { label: 'Парсер', value: 164 },
      { label: 'Сводка', value: 74 },
    ],
    params: [{ id: 'spread', label: 'Разброс', min: 0.4, max: 1.6, step: 0.1, value: 1 }],
  },
  {
    type: 'donut',
    title: 'Структура задач агента',
    mode: 'donut',
    centerLabel: 'всего задач',
    data: [
      { label: 'Разработка', value: 45, accent: 'slate' },
      { label: 'Физика', value: 30, accent: 'sage' },
      { label: 'Анализ', value: 25, accent: 'coral' },
    ],
  },
  {
    type: 'scatter',
    title: 'Линейная регрессия',
    params: [
      { id: 'sigma', label: 'Шум (σ)', min: 0.1, max: 3, step: 0.1, value: 0.9, accent: 'slate' },
      { id: 'm', label: 'Наклон (m)', min: -1, max: 2, step: 0.05, value: 0.85, accent: 'coral' },
      { id: 'N', label: 'Точек (N)', min: 10, max: 80, step: 2, value: 56, accent: 'slate' },
    ],
    options: { showTrend: true, seed: 7 },
  },
  {
    type: 'surface3d',
    title: 'Радиальная волна 3D',
    formula: 'cos(k*r)*exp(-r*r/(sigma*sigma))',
    view: 'mesh',
    yaw: 38,
    pitch: 28,
    params: [
      { id: 'k', label: 'Частота (k)', min: 0.5, max: 5, step: 0.1, value: 2.4, accent: 'teal' },
      { id: 'sigma', label: 'Ширина (σ)', min: 1, max: 4, step: 0.1, value: 2.3, accent: 'slate' },
    ],
  },
]

describe('widget engine', () => {
  test('compiles all 5 Wave 1 chart specs within Telegram 4096-byte zlib budget', () => {
    for (const spec of WAVE1_SPECS) {
      const parsed = parseWidgetSpec(spec)
      expect(parsed.ok).toBe(true)
      const built = buildWidgetHtml('a1b2c3', spec)
      const validation = validateWidgetHtml(built.html)
      expect(validation.ok).toBe(true)
      expect(validation.compressedBytes).toBeLessThanOrEqual(4096)
      expect(built.html).toContain('#F7F6F3')
      expect(built.html).toContain('#0F0F11')
      expect(built.html).toContain('we:')
      expect(built.html).toContain('ws:')
    }
  })

  test('evaluates math formulas safely without eval', () => {
    expect(evaluateFormula('A*exp(-gamma*t)*cos(omega*t)', { A: 2, gamma: 0, omega: 0, t: 3 })).toBeCloseTo(2, 6)
    expect(evaluateFormula('sqrt(pow(3,2)+pow(4,2))', {})).toBeCloseTo(5, 6)
    expect(evaluateFormula('sin(pi/2)+ln(e)', {})).toBeCloseTo(2, 6)
    expect(evaluateFormula('-2^2', {})).toBeCloseTo(-4, 6)
    expect(evaluateFormula('1/0', {})).toBe(0)
  })

  test('rejects forbidden form tags, network calls, external URLs, and oversized HTML', () => {
    expect(validateWidgetHtml('<input type="range"/>').ok).toBe(false)
    expect(validateWidgetHtml('<select></select>').ok).toBe(false)
    expect(validateWidgetHtml('<textarea></textarea>').ok).toBe(false)
    expect(validateWidgetHtml('<script>fetch("/x")</script>').ok).toBe(false)
    expect(validateWidgetHtml('<script>new XMLHttpRequest()</script>').ok).toBe(false)
    expect(validateWidgetHtml('<script>new WebSocket("wss://x")</script>').ok).toBe(false)
    expect(validateWidgetHtml('<script src="https://cdn.example/a.js"></script>').ok).toBe(false)
    expect(validateWidgetHtml('<style>body{background:url(https://x/a.png)}</style>').ok).toBe(false)
    expect(validateWidgetHtml('a\0b').ok).toBe(false)
    expect(validateWidgetHtml('x'.repeat(33_000)).ok).toBe(false)
  })

  test('validates specs and round-trips compact state & query protocol', () => {
    expect(parseWidgetSpec('not-json').ok).toBe(false)
    expect(parseWidgetSpec({ type: 'unknown', title: 'x' }).ok).toBe(false)
    expect(parseWidgetSpec({ type: 'bar', title: 'x', data: [] }).ok).toBe(false)
    expect(parseWidgetSpec({ type: 'line', title: 'x' }).ok).toBe(false)

    const lineSpec = WAVE1_SPECS[0]!
    const initial = extractInitialState(lineSpec)
    const compact = encodeCompactState(lineSpec, { ...initial, A: 2.5, env: 1 })
    const decoded = decodeCompactState(lineSpec, compact.split(','))
    expect(decoded.A).toBe(2.5)
    expect(decoded.env).toBe(1)

    expect(parseWidgetQueryData('ws:a1b2c3:2.5,0.3,4,1')).toEqual({
      kind: 'sync',
      widgetId: 'a1b2c3',
      values: ['2.5', '0.3', '4', '1'],
    })
    expect(parseWidgetQueryData('we:a1b2c3:2.5,0.3,4,1')).toEqual({
      kind: 'export',
      widgetId: 'a1b2c3',
      values: ['2.5', '0.3', '4', '1'],
    })
    expect(parseWidgetQueryData('bad:id:1')).toBeNull()
  })

  test('precompiles formulas safely and neutralizes untrusted identifiers or calls', () => {
    const vars = new Set(['A', 'gamma', 'omega', 't'])
    const compiled = compileFormulaToJs('A*exp(-gamma*t)*cos(omega*t)', vars)
    const evalFn = new Function('M', `return ${compiled}`)(Math) as (input: Record<string, number>) => number
    const sample = { A: 1.8, gamma: 0.24, omega: 3.6, t: 2.5 }
    expect(evalFn(sample)).toBeCloseTo(evaluateFormula('A*exp(-gamma*t)*cos(omega*t)', sample), 6)

    const hostile = compileFormulaToJs('alert(1)+window.location+fetch("x")+constructor', vars)
    expect(hostile).not.toContain('alert')
    expect(hostile).not.toContain('window')
    expect(hostile).not.toContain('location')
    expect(hostile).not.toContain('fetch')
    expect(hostile).not.toContain('constructor')
    expect(validateWidgetHtml(`<script>var f=${hostile};</script>`).ok).toBe(true)
  })
})
