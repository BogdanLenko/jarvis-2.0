import {
  BLACKBURN_CONSTANTS,
  blackburnDerivatives,
  computeEffectiveLengths,
  createInitialBlackburnState,
  evaluateBlackburnRegime,
  sampleBlackburn,
  stepBlackburnRk4,
  type IBlackburnParams,
} from '../../scene/engine/blackburn-physics'
import type { IModelLogicCheck, IModelLogicDoc } from '../model-logic-types'

export function buildBlackburnLogicDoc(
  params: IBlackburnParams,
  checks: IModelLogicCheck[],
  peakAngleRad = 0,
): IModelLogicDoc {
  const { lx, lz, lUpper, isSwapped } = computeEffectiveLengths(params.ratio)
  const wx = Math.sqrt(Math.max(0.5, params.gravity) / lx)
  const wz = Math.sqrt(Math.max(0.5, params.gravity) / lz)
  const regime = evaluateBlackburnRegime(peakAngleRad, 0)
  const activeAxisNote = isSwapped
    ? `r < 1 ⇒ ось X верхняя (L_x = ${lx.toFixed(2)} м), ось Z нижняя (L_z = ${lz.toFixed(2)} м)`
    : `r ≥ 1 ⇒ ось Z верхняя (L_z = ${lz.toFixed(2)} м), ось X нижняя (L_x = ${lx.toFixed(2)} м)`

  return {
    title: 'Маятник Блэкберна — 3D-лагранжиан (Single Source of Truth)',
    summary: 'Отчёт строится напрямую из исполняемого модуля blackburn-physics.ts: каждая карточка привязана к реальной функции рантайма, а константы и проверка инвариантов берутся без дублирования.',
    assumptions: [
      'Точная 3D-кинематика Y-подвеса (R = L_upper + L_lower·cos α)',
      'Кориолисова и центробежная связь учтены в уравнениях Эйлера–Лагранжа',
      'Линейное вязкое трение −2γ·ω; шум выключен при noise = 0',
      activeAxisNote,
    ],
    runtimeMeta: {
      integrator: BLACKBURN_CONSTANTS.integrator,
      source: 'web/src/features/lab/scene/engine/blackburn-physics.ts',
      sha256: 'builtin-blackburn-rk4-v3',
      warnings: regime.level !== 'ok' ? [`θmax=${regime.maxAngleDeg.toFixed(1)}° (~${regime.periodShiftPct.toFixed(2)}% сдвиг периода относительно малоуглового предела).`] : [],
      constants: [
        `Lx=${lx.toFixed(3)}m`, `Lz=${lz.toFixed(3)}m`, `L_upper=${lUpper.toFixed(3)}m`,
        `y_top=${BLACKBURN_CONSTANTS.frameTop.toFixed(2)}m`, `g=${params.gravity.toFixed(2)}m/s²`,
        `γ=${params.damping.toFixed(3)}`, `m=${params.mass.toFixed(2)}kg`,
      ],
      regime: {
        level: regime.level, maxAngleDeg: regime.maxAngleDeg,
        periodShiftPct: regime.periodShiftPct, label: regime.messageKey,
      },
    },
    steps: [
      {
        id: 1, title: 'Эффективные длины Y-подвеса',
        description: 'Длины задаются строго из отношения частот r = ωx/ωz. При r < 1 оси подвеса симметрично меняются местами.',
        formula: 'r = \\frac{\\omega_x}{\\omega_z} = \\sqrt{\\frac{L_z}{L_x}}, \\quad L_{\\text{upper}} = |L_z - L_x|',
        codeRef: 'blackburn-physics.ts → computeEffectiveLengths',
        live: `r=${params.ratio.toFixed(2)} · Lx=${lx.toFixed(3)} м · Lz=${lz.toFixed(3)} м · L_upper=${lUpper.toFixed(3)} м`,
        sourceCode: computeEffectiveLengths.toString(),
      },
      {
        id: 2, title: 'Начальные условия (Лиссажу)',
        description: `Стартовый угол ограничен ${((BLACKBURN_CONSTANTS.maxInitAngleRad * 180) / Math.PI).toFixed(1)}° для старта в линейной зоне.`,
        formula: '\\theta(0)=\\theta_0\\sin\\delta,\\; \\dot\\theta(0)=\\theta_0\\omega_x\\cos\\delta,\\; \\phi(0)=0,\\; \\dot\\phi(0)=\\phi_0\\omega_z',
        codeRef: 'blackburn-physics.ts → createInitialBlackburnState',
        live: `ωx=${wx.toFixed(2)} рад/с · ωz=${wz.toFixed(2)} рад/с · δ=${(params.phase ?? 45).toFixed(0)}°`,
        sourceCode: createInitialBlackburnState.toString(),
      },
      {
        id: 3, title: 'Уравнения Эйлера–Лагранжа (3D)',
        description: 'Полные связанные уравнения для угла нижней нити α и угла Y-узла β с эффективным радиусом R(α).',
        formula: 'R(\\alpha)=L_{\\text{upper}}+L_{\\text{lower}}\\cos\\alpha,\\; \\ddot\\alpha=-\\frac{g}{L_{\\text{lower}}}\\sin\\alpha\\cos\\beta-\\frac{R}{L_{\\text{lower}}}\\sin\\alpha\\,\\dot\\beta^2-2\\gamma\\dot\\alpha',
        codeRef: 'blackburn-physics.ts → blackburnDerivatives',
        live: `g=${params.gravity.toFixed(2)} м/с² · γ=${params.damping.toFixed(3)} · noise=${params.noise.toFixed(2)}`,
        sourceCode: blackburnDerivatives.toString(),
      },
      {
        id: 4, title: 'Интегратор RK4 (3 подшага)',
        description: 'Классический метод Рунге–Кутты 4-го порядка с тремя подшагами на кадр; стохастический импульс применяется вне подшагов.',
        formula: 'y_{n+1} = y_n + \\frac{h}{6}(k_1 + 2k_2 + 2k_3 + k_4), \\quad h = \\frac{\\Delta t \\cdot \\text{speed}}{3}',
        codeRef: 'blackburn-physics.ts → stepBlackburnRk4',
        live: `speed=${params.speed.toFixed(1)}× · ${BLACKBURN_CONSTANTS.integrator}`,
        sourceCode: stepBlackburnRk4.toString(),
      },
      {
        id: 5, title: '3D-кинематика, скорость и энергия',
        description: 'Положение, 3D-скорость (vx, vy, vz), ускорение и полная механическая энергия Ek = ½m(vx² + vy² + vz²) считаются одной функцией.',
        formula: 'E_k = \\frac{1}{2}m(v_x^2 + v_y^2 + v_z^2), \\qquad E_p = mg(L_{\\text{total}} - R\\cos\\beta)',
        codeRef: 'blackburn-physics.ts → sampleBlackburn',
        live: `m=${params.mass.toFixed(2)} кг · L_lower=${(isSwapped ? lz : lx).toFixed(3)} м`,
        sourceCode: sampleBlackburn.toString(),
      },
    ],
    checks,
  }
}
