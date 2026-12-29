import type { IVerifiedCheck } from '../verify-types'

interface IBodyState { x: number; y: number; z?: number; vx?: number; vy?: number; vz?: number }
interface IObsLike { bodies: IBodyState[] }

function runAtStep(
  init: (p: Record<string, number>) => unknown,
  step: (s: unknown, p: Record<string, number>, dt: number) => unknown,
  observe: (s: unknown, p: Record<string, number>) => IObsLike,
  params: Record<string, number>,
  totalTime: number,
  steps: number,
): number[] {
  let state = init(params)
  const h = totalTime / steps
  for (let i = 0; i < steps; i++) state = step(state, params, h)
  const vec: number[] = []
  for (const b of observe(state, params).bodies) {
    vec.push(b.x, b.y, b.z ?? 0, b.vx ?? 0, b.vy ?? 0, b.vz ?? 0)
  }
  return vec
}

const vecNorm = (v: number[]): number => Math.sqrt(v.reduce((acc, x) => acc + x * x, 0))
const diffNorm = (a: number[], b: number[]): number => Math.sqrt(a.reduce((acc, x, i) => acc + (x - (b[i] ?? 0)) ** 2, 0))

export function measureIntegratorOrder(
  init: (p: Record<string, number>) => unknown,
  step: (s: unknown, p: Record<string, number>, dt: number) => unknown,
  observe: (s: unknown, p: Record<string, number>) => IObsLike,
  params: Record<string, number>,
  claimedIntegrator: string,
  charPeriodSec: number,
  nonSmooth = false,
): IVerifiedCheck {
  const consParams = { ...params, damping: 0, gamma: 0, noise: 0 }
  const totalTime = Math.min(1.6, Math.max(0.4, charPeriodSec * 0.4))
  const y1 = runAtStep(init, step, observe, consParams, totalTime, 20)
  const y2 = runAtStep(init, step, observe, consParams, totalTime, 40)
  const y4 = runAtStep(init, step, observe, consParams, totalTime, 80)
  const e1 = diffNorm(y1, y2)
  const e2 = diffNorm(y2, y4)
  const label = nonSmooth ? 'Empirical integrator order (non-smooth)' : 'Empirical integrator order'
  const claimsRk4 = !nonSmooth && /rk4|runge[-\s]?kutta\s*4/i.test(claimedIntegrator)
  const expected = nonSmooth ? 'convergent (p ≥ 0.8)' : claimsRk4 ? 'p ≥ 3.5 (RK4)' : 'p ≥ 1.7 (≥2nd order)'

  if (!Number.isFinite(e1) || !Number.isFinite(e2)) {
    return { id: 'convergence', group: 'auto', label, expected, actual: 'NaN/Inf', severity: 'fail' }
  }
  const relErr = e2 / Math.max(1, vecNorm(y4))
  if (Math.max(e1, e2) < 1e-11 || relErr < 1e-12) {
    return { id: 'convergence', group: 'auto', label, expected, actual: `machine precision (e2=${e2.toExponential(1)})`, severity: 'pass' }
  }
  const order = Math.log2(e1 / Math.max(1e-15, e2))
  const severity = nonSmooth
    ? (e2 < e1 && order >= 0.8 ? 'warn' : 'fail')
    : claimsRk4
      ? (order >= 3.5 ? 'pass' : order >= 2.8 ? 'warn' : 'fail')
      : (order >= 1.7 ? 'pass' : order >= 1.4 ? 'warn' : 'fail')

  const actual = nonSmooth
    ? `relaxed (non-smooth): p ≈ ${order.toFixed(2)} (T=${totalTime.toFixed(2)}s)`
    : `p ≈ ${order.toFixed(2)} (T=${totalTime.toFixed(2)}s)`
  return { id: 'convergence', group: 'auto', label, expected, actual, severity }
}
