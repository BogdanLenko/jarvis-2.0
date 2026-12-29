import type { IVerifiedCheck } from '../verify-types'
import type { IHybrid2dObs } from './hybrid2d-checks'

type TInitFn = (p: Record<string, number>) => unknown
type TStepFn = (s: unknown, p: Record<string, number>, dt: number) => unknown
type TObsFn = (s: unknown, p: Record<string, number>) => IHybrid2dObs

const normVec = (v: number[]): number => Math.sqrt(v.reduce((acc, x) => acc + x * x, 0))
const diffNorm = (a: number[], b: number[]): number => Math.sqrt(a.reduce((acc, x, i) => acc + (x - (b[i] ?? 0)) ** 2, 0))
const bodyVec = (obs: IHybrid2dObs): number[] => obs.bodies.flatMap((b) => [b.x, b.y, b.z ?? 0, b.vx ?? 0, b.vy ?? 0, b.vz ?? 0])

function integrateSub(start: unknown, step: TStepFn, observe: TObsFn, params: Record<string, number>, dur: number, steps: number): number[] {
  let state = start
  const h = dur / steps
  for (let i = 0; i < steps; i++) state = step(state, params, h)
  return bodyVec(observe(state, params))
}

export function measureSmoothSubintervalOrder(
  init: TInitFn,
  step: TStepFn,
  observe: TObsFn,
  params: Record<string, number>,
  claimedIntegrator: string,
  smoothStep?: TStepFn,
): IVerifiedCheck {
  const label = 'Smooth sub-interval integrator order (hybrid_2d)'
  const claimsRk4 = /rk4|runge[-\s]?kutta\s*4/i.test(claimedIntegrator)
  const expected = claimsRk4 ? 'p ≥ 3.5 (RK4)' : 'p ≥ 1.7 (≥2nd order)'
  const dt = 0.005; const needSteps = 40; const subDur = needSteps * dt
  let cur = init(params); let runStart: unknown = cur; let runLen = 0
  let lastPhase = JSON.stringify(observe(cur, params).phases ?? {})
  let foundStart: unknown = null

  for (let i = 0; i < 300; i++) {
    const next = step(cur, params, dt)
    const obs = observe(next, params)
    const phaseKey = JSON.stringify(obs.phases ?? {})
    const hasEvent = (obs.events?.length ?? 0) > 0
    if (hasEvent || phaseKey !== lastPhase) {
      runStart = next; runLen = 0; lastPhase = phaseKey
    } else {
      runLen += 1
      if (runLen >= needSteps) { foundStart = runStart; break }
    }
    cur = next
  }

  if (foundStart === null) {
    return { id: 'hybrid2d-smooth-order', group: 'auto', label, expected, actual: 'relaxed: no event-free smooth sub-interval found', severity: 'warn' }
  }
  const stepper = smoothStep ?? step
  const y1 = integrateSub(foundStart, stepper, observe, params, subDur, 16)
  const y2 = integrateSub(foundStart, stepper, observe, params, subDur, 32)
  const y4 = integrateSub(foundStart, stepper, observe, params, subDur, 64)
  const e1 = diffNorm(y1, y2); const e2 = diffNorm(y2, y4)
  if (!Number.isFinite(e1) || !Number.isFinite(e2)) {
    return { id: 'hybrid2d-smooth-order', group: 'auto', label, expected, actual: 'NaN/Inf', severity: 'fail' }
  }
  const relErr = e2 / Math.max(1, normVec(y4))
  if (Math.max(e1, e2) < 1e-11 || relErr < 1e-12) {
    return { id: 'hybrid2d-smooth-order', group: 'auto', label, expected, actual: `machine precision (e2=${e2.toExponential(1)})`, severity: 'pass' }
  }
  const order = Math.log2(e1 / Math.max(1e-15, e2))
  const severity = claimsRk4
    ? (order >= 3.5 ? 'pass' : order >= 2.8 ? 'warn' : 'fail')
    : (order >= 1.7 ? 'pass' : order >= 1.4 ? 'warn' : 'fail')
  return { id: 'hybrid2d-smooth-order', group: 'auto', label, expected, actual: `p ≈ ${order.toFixed(2)} (smooth T=${subDur.toFixed(2)}s)`, severity }
}
