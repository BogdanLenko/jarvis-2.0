export interface IDemoLogicDoc {
  title: string
  summary: string
  assumptions: string[]
  steps: Array<{ id: number; title: string; description: string; formula: string; codeRef: string; live?: string }>
  checks: Array<{ label: string; expected: string; actual: string; passed: boolean }>
}

export const DEMO_BLACKBURN_LOGIC: IDemoLogicDoc = {
  title: 'Маятник Блэкберна — 3D-лагранжиан (Single Source of Truth)',
  summary: 'Точная 3D-кинематика Y-подвеса с кориолисовой и центробежной связью между модами. Интегрирование — RK4 (3 подшага/кадр).',
  assumptions: [
    'Точный радиус R(α) = L_upper + L_lower·cos(α) без линеаризации',
    'Симметричная перестановка осей при ωx/ωz < 1',
    'Вязкое сопротивление линейно по скорости (−2γ·ω)',
    'Отчёт в UI строится напрямую из функций blackburn-physics.ts',
  ],
  steps: [
    {
      id: 1, title: 'Эффективные длины Y-подвеса',
      description: 'Длины выбираются из отношения частот r = ωx/ωz. При r < 1 оси подвеса симметрично меняются местами.',
      formula: 'r = \\frac{\\omega_x}{\\omega_z} = \\sqrt{\\frac{L_z}{L_x}}, \\quad L_{\\text{upper}} = |L_z - L_x|',
      codeRef: 'blackburn-physics.ts → computeEffectiveLengths',
    },
    {
      id: 2, title: 'Начальные условия (Лиссажу)',
      description: 'Стартовый угол ограничен 13.8° для старта в линейной зоне Лиссажу.',
      formula: '\\theta(0) = \\theta_0 \\sin\\delta,\\quad \\dot\\theta(0) = \\theta_0 \\omega_x \\cos\\delta,\\quad \\phi(0) = 0,\\quad \\dot\\phi(0) = \\phi_0 \\omega_z',
      codeRef: 'blackburn-physics.ts → createInitialBlackburnState',
    },
    {
      id: 3, title: 'Уравнения Эйлера–Лагранжа (3D)',
      description: 'Полные связанные уравнения для угла нижней нити α и угла Y-узла β с эффективным радиусом R(α).',
      formula: 'R(\\alpha)=L_{\\text{upper}}+L_{\\text{lower}}\\cos\\alpha,\\; \\ddot\\alpha=-\\frac{g}{L_{\\text{lower}}}\\sin\\alpha\\cos\\beta-\\frac{R}{L_{\\text{lower}}}\\sin\\alpha\\,\\dot\\beta^2-2\\gamma\\dot\\alpha',
      codeRef: 'blackburn-physics.ts → blackburnDerivatives',
    },
    {
      id: 4, title: 'Интегратор RK4 (3 подшага)',
      description: 'Три подшага классического Рунге–Кутты 4-го порядка на кадр. Стохастический импульс применяется вне подшагов.',
      formula: 'y_{n+1} = y_n + \\frac{h}{6}(k_1 + 2k_2 + 2k_3 + k_4)',
      codeRef: 'blackburn-physics.ts → stepBlackburnRk4',
    },
    {
      id: 5, title: '3D-кинематика, скорость и энергия',
      description: 'Позиция, аналитическая 3D-скорость (vx, vy, vz), ускорение и энергия считаются единой функцией.',
      formula: 'E_k = \\frac{1}{2}m(v_x^2 + v_y^2 + v_z^2), \\qquad E_p = mg(L_{\\text{total}} - R\\cos\\beta)',
      codeRef: 'blackburn-physics.ts → sampleBlackburn',
    },
  ],
  checks: [],
}

export const DEMO_PLOT_LOGIC: IDemoLogicDoc = {
  title: 'Затухающее колебание — модель графика',
  summary: 'Аналитическое решение линейного осциллятора со слабым вязким трением на заданном интервале времени.',
  assumptions: ['Слабое затухание (γ < ω)', 'Равномерная дискретизация (220 точек на текущем диапазоне зума)'],
  steps: [
    {
      id: 1,
      title: 'Аналитическая формула',
      description: 'Смещение вычисляется напрямую в каждой точке t текущего диапазона просмотра.',
      formula: 'x(t) = A \\cdot e^{-\\gamma t} \\cdot \\cos(\\omega t)',
      codeRef: 'PlotViewer.tsx → sampleLinePoints',
    },
    {
      id: 2,
      title: 'Дискретизация и автомасштаб Y',
      description: 'При зуме по оси X кривая пересчитывается заново на новом отрезке (220 точек), а диапазон Y подстраивается под экстремумы видимого участка.',
      formula: 't_i = t_{\\min} + \\frac{t_{\\max} - t_{\\min}}{N} i, \\qquad i = 0 \\dots N',
      codeRef: 'plot-math.ts → computeYRange',
    },
  ],
  checks: [],
}

export const DEMO_CIRCUIT = {
  title: 'RC Lamp & Meter Bench',
  description: '9 V DC source, switches, resistor, glowing lamp, parallel capacitor branch, ammeter, and voltmeter.',
  dtMs: 2,
  components: [
    { id: 'v1', kind: 'voltage_source', label: 'V1 9V', x: 100, y: 220, rotation: 90, voltage: 9, freqHz: 0 },
    { id: 'sw1', kind: 'switch', label: 'SW1', x: 220, y: 120, rotation: 0, isClosed: true },
    { id: 'r1', kind: 'resistor', label: 'R1', x: 360, y: 120, rotation: 0, resistance: 100 },
    { id: 'a1', kind: 'ammeter', label: 'A1', x: 500, y: 120, rotation: 0 },
    { id: 'l1', kind: 'lamp', label: 'L1', x: 600, y: 220, rotation: 90, resistance: 40, ratedPower: 0.35 },
    { id: 'vm1', kind: 'voltmeter', label: 'VM1', x: 740, y: 220, rotation: 90 },
    { id: 'sw2', kind: 'switch', label: 'SW2', x: 420, y: 200, rotation: 90, isClosed: true },
    { id: 'c1', kind: 'capacitor', label: 'C1', x: 420, y: 280, rotation: 90, capacitance: 0.0022 },
    { id: 'gnd1', kind: 'ground', label: 'GND', x: 100, y: 340, rotation: 0 },
  ],
  wires: [
    { id: 'w1', from: 'v1:a', to: 'sw1:a' },
    { id: 'w2', from: 'sw1:b', to: 'r1:a' },
    { id: 'w3', from: 'r1:b', to: 'a1:a' },
    { id: 'w4', from: 'a1:b', to: 'l1:a' },
    { id: 'w5', from: 'a1:b', to: 'vm1:a' },
    { id: 'w6', from: 'a1:b', to: 'sw2:a' },
    { id: 'w7', from: 'sw2:b', to: 'c1:a' },
    { id: 'w8', from: 'l1:b', to: 'v1:b' },
    { id: 'w9', from: 'vm1:b', to: 'v1:b' },
    { id: 'w10', from: 'c1:b', to: 'v1:b' },
    { id: 'w11', from: 'v1:b', to: 'gnd1:gnd' },
  ],
}
