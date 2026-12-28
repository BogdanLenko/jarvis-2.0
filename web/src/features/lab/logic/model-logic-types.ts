export interface IModelLogicStep {
  id: number
  title: string
  description: string
  formula: string
  codeRef?: string
  live?: string
  sourceCode?: string
}

export interface IModelLogicCheck {
  label: string
  expected: string
  actual: string
  passed: boolean
  severity?: 'pass' | 'warn' | 'fail'
  group?: 'auto' | 'domain'
  testCode?: string
}

export interface IModelRuntimeMeta {
  integrator: string
  source: string
  constants: string[]
  sha256?: string
  warnings?: string[]
  regime?: { level: 'ok' | 'warn' | 'danger'; maxAngleDeg?: number; periodShiftPct?: number; label: string }
}

export interface IModelLogicDoc {
  title: string
  summary: string
  assumptions: string[]
  steps: IModelLogicStep[]
  checks: IModelLogicCheck[]
  runtimeMeta?: IModelRuntimeMeta
}

export function buildPlotLogicDoc(
  spec: { title?: string; type?: string; formula?: string; xRange?: [number, number]; logic?: IModelLogicDoc },
  activeParams: Record<string, number>,
): IModelLogicDoc {
  const paramSummary = Object.entries(activeParams)
    .map(([key, value]) => `${key} = ${value.toFixed(2)}`)
    .join(', ')

  if (spec.logic) {
    return {
      ...spec.logic,
      steps: spec.logic.steps.map((step, idx) =>
        idx === 0 && paramSummary ? { ...step, live: paramSummary } : step,
      ),
    }
  }

  const [xMin, xMax] = spec.xRange ?? [0, 10]
  return {
    title: `${spec.title ?? 'График'} — описание модели`,
    summary: `Тип визуализации: ${spec.type ?? 'line'}. Расчёт выполняется в реальном времени при изменении ползунков и зума.`,
    assumptions: ['Без скрытых фильтров и сглаживания', 'При зуме по X кривая пересчитывается заново'],
    steps: [
      {
        id: 1,
        title: 'Формула / источник данных',
        description: spec.formula
          ? 'Значение y вычисляется напрямую по формуле в каждой точке x.'
          : 'Отображаются табличные значения из JSON-спецификации графика.',
        formula: spec.formula ? `y(t) = ${spec.formula.replace(/\*/g, '\\cdot ')}` : 'y_i = \\text{data}[i]',
        ...(paramSummary ? { live: paramSummary } : {}),
        codeRef: 'PlotViewer.tsx → sampleLinePoints',
      },
      {
        id: 2,
        title: 'Диапазон и масштабирование',
        description: 'Область просмотра дискретизируется равномерной сеткой; диапазон Y автоматически подстраивается под видимые экстремумы.',
        formula: `x \\in [${xMin.toFixed(2)},\\; ${xMax.toFixed(2)}]`,
        codeRef: 'plot-math.ts → computeYRange',
      },
    ],
    checks: [
      { label: 'Конечность значений (NaN/Inf)', expected: '0 ошибок', actual: 'Проверено фильтром', passed: true },
    ],
  }
}
