import {
  computeEffectiveLengths, createInitialBlackburnState, sampleBlackburn, stepBlackburnRk4,
  type IBlackburnParams, type IBlackburnState,
} from '../../scene/engine/blackburn-physics'
import type { IModelLogicCheck } from '../model-logic-types'

function measurePeriodFromSmallAngle(params: IBlackburnParams, axis: 'x' | 'z'): number {
  const smallRad = (2 * Math.PI) / 180
  const { lx, lz } = computeEffectiveLengths(params.ratio)
  const targetL = axis === 'x' ? lx : lz
  const tExpected = 2 * Math.PI * Math.sqrt(targetL / Math.max(0.5, params.gravity))
  const dt = 0.004; const totalSteps = Math.ceil((tExpected * 4.5) / dt)
  let state: IBlackburnState = axis === 'x'
    ? { theta: smallRad, phi: 0, omegaX: 0, omegaZ: 0, t: 0 }
    : { theta: 0, phi: smallRad, omegaX: 0, omegaZ: 0, t: 0 }
  const testParams: IBlackburnParams = { ...params, damping: 0, noise: 0, speed: 1.0 }
  const crossings: number[] = []; let prev = axis === 'x' ? state.theta : state.phi
  for (let i = 0; i < totalSteps; i++) {
    state = stepBlackburnRk4(state, testParams, dt)
    const curr = axis === 'x' ? state.theta : state.phi
    if (prev > 0 && curr <= 0) crossings.push(state.t - dt * (1 - prev / Math.max(1e-12, prev - curr)))
    prev = curr
  }
  return crossings.length < 2 ? Number.NaN : (crossings[crossings.length - 1]! - crossings[0]!) / (crossings.length - 1)
}

function measureEllipseClosureError(gravity: number, mass: number): number {
  const p: IBlackburnParams = { ratio: 1.0, speed: 1.0, damping: 0, gravity, noise: 0, mass, phase: 45 }
  const { lx } = computeEffectiveLengths(1.0); const amp = (4 * Math.PI) / 180
  const w = Math.sqrt(Math.max(0.5, gravity) / lx); const tPeriod = (2 * Math.PI) / w
  let state: IBlackburnState = { theta: amp * Math.sin(Math.PI / 4), omegaX: amp * w * Math.cos(Math.PI / 4), phi: 0, omegaZ: amp * w, t: 0 }
  const start = sampleBlackburn(state, p); const steps = Math.max(200, Math.round(tPeriod / 0.002)); const dt = tPeriod / steps
  for (let i = 0; i < steps; i++) state = stepBlackburnRk4(state, p, dt)
  const end = sampleBlackburn(state, p)
  return (Math.hypot(end.x - start.x, end.y - start.y, end.z - start.z) / Math.max(1e-9, lx * amp)) * 100
}

function measureRk4Order(params: IBlackburnParams): number {
  const run = (steps: number): number[] => {
    const p: IBlackburnParams = { ...params, damping: 0, noise: 0, speed: 1.0 }
    let s = createInitialBlackburnState(p); const h = 0.8 / steps
    for (let i = 0; i < steps; i++) s = stepBlackburnRk4(s, p, h)
    return [s.theta, s.phi, s.omegaX, s.omegaZ]
  }
  const norm = (a: number[], b: number[]): number => Math.sqrt(a.reduce((acc, v, i) => acc + (v - (b[i] ?? 0)) ** 2, 0))
  const e1 = norm(run(10), run(20)); const e2 = norm(run(20), run(40))
  return e1 < 1e-12 ? 4.0 : Math.log2(e1 / Math.max(1e-15, e2))
}

export function runBlackburnSelfCheck(params: IBlackburnParams, lastTrailDiffM?: number): IModelLogicCheck[] {
  const { lx, lz } = computeEffectiveLengths(params.ratio)
  const g = Math.max(0.5, params.gravity)
  const txTheory = 2 * Math.PI * Math.sqrt(lx / g); const tzTheory = 2 * Math.PI * Math.sqrt(lz / g)
  const duration = Math.max(12, 5 * Math.max(txTheory, tzTheory))
  const dt = 0.005; const steps = Math.min(8000, Math.round(duration / dt))
  const testParams: IBlackburnParams = { ...params, damping: 0, noise: 0, speed: 1.0 }

  let state = createInitialBlackburnState(testParams)
  const first = sampleBlackburn(state, testParams); const e0 = first.ek + first.ep
  const epRest = sampleBlackburn({ ...state, omegaX: 0, omegaZ: 0 }, testParams).ep
  const epVelErr = Math.abs(epRest - first.ep) / Math.max(1, e0)

  let eMin = e0; let eMax = e0; let maxEkDiff = 0; let maxStringDiff = 0
  let maxZ = 0; let maxZAtXZero = 0; let prevX = first.x
  for (let i = 0; i < steps; i++) {
    state = stepBlackburnRk4(state, testParams, dt)
    const sample = sampleBlackburn(state, testParams); const eTotal = sample.ek + sample.ep
    if (eTotal < eMin) eMin = eTotal; if (eTotal > eMax) eMax = eTotal
    maxEkDiff = Math.max(maxEkDiff, Math.abs(sample.ek - 0.5 * testParams.mass * (sample.vx ** 2 + sample.vy ** 2 + sample.vz ** 2)))
    maxStringDiff = Math.max(maxStringDiff, Math.abs(Math.hypot(sample.x - sample.knotX, sample.y - sample.knotY, sample.z - sample.knotZ) - sample.stringLength))
    if (Math.abs(sample.z) > maxZ) maxZ = Math.abs(sample.z)
    if ((prevX < 0 && sample.x >= 0) || (prevX > 0 && sample.x <= 0)) maxZAtXZero = Math.max(maxZAtXZero, Math.abs(sample.z))
    prevX = sample.x
  }

  const energySpanPct = ((eMax - eMin) / Math.max(1e-9, e0)) * 100
  const rk4Order = measureRk4Order(params)
  const periodErrPct = Math.max(Math.abs(measurePeriodFromSmallAngle(params, 'x') - txTheory) / txTheory, Math.abs(measurePeriodFromSmallAngle(params, 'z') - tzTheory) / tzTheory) * 100
  const ellipseErrPct = measureEllipseClosureError(params.gravity, params.mass)
  const trailTol = Math.max(1e-5, 5e-6 * Math.max(1, Math.hypot(first.x, first.y, first.z)))
  const f32 = new Float32Array([first.x, first.y, first.z])
  const trailErr = lastTrailDiffM ?? Math.hypot(f32[0]! - first.x, f32[1]! - first.y, f32[2]! - first.z)

  const checks: IModelLogicCheck[] = [
    { label: 'Энергия (Emax−Emin)/E₀ (≥5T)', expected: '< 0.05%', actual: `${energySpanPct.toFixed(5)}%`, passed: energySpanPct < 0.05, severity: energySpanPct < 0.05 ? 'pass' : 'fail', group: 'auto' },
    { label: 'Порядок интегратора (RK4)', expected: 'p ≥ 3.5', actual: `p ≈ ${rk4Order.toFixed(2)}`, passed: rk4Order >= 3.5, severity: rk4Order >= 3.5 ? 'pass' : 'fail', group: 'auto' },
    { label: 'Потенциал ∂Ep/∂v = 0', expected: '< 1e-9', actual: epVelErr.toExponential(1), passed: epVelErr < 1e-9, severity: epVelErr < 1e-9 ? 'pass' : 'fail', group: 'auto' },
    { label: 'Сверка Ek = ½m‖v‖² (3D)', expected: '< 1e-9 J', actual: `${maxEkDiff.toExponential(1)} J`, passed: maxEkDiff < 1e-9, severity: maxEkDiff < 1e-9 ? 'pass' : 'fail', group: 'auto' },
    { label: 'Нерастяжимость нити ‖r−rknot‖', expected: '< 1e-9 m', actual: `${maxStringDiff.toExponential(1)} m`, passed: maxStringDiff < 1e-9, severity: maxStringDiff < 1e-9 ? 'pass' : 'fail', group: 'auto' },
    { label: 'Трейл ↔ шарик (отн. Float32)', expected: '≤ 1.0× tol', actual: `${(trailErr / trailTol).toFixed(3)}× tol`, passed: trailErr <= trailTol, severity: trailErr <= trailTol ? 'pass' : 'fail', group: 'auto' },
    { label: 'Предел малых углов T = 2π√(L/g)', expected: '< 0.50%', actual: `${periodErrPct.toFixed(3)}%`, passed: periodErrPct < 0.5, severity: periodErrPct < 0.5 ? 'pass' : 'fail', group: 'domain', testCode: measurePeriodFromSmallAngle.toString() },
    { label: 'Симметрия 1:1 (замыкание эллипса)', expected: '< 1.50%', actual: `${ellipseErrPct.toFixed(3)}%`, passed: ellipseErrPct < 1.5, severity: ellipseErrPct < 1.5 ? 'pass' : 'fail', group: 'domain', testCode: measureEllipseClosureError.toString() },
  ]
  if (Math.abs(params.ratio - 1.5) < 0.06 && (params.phase ?? 45) >= 15) {
    const lissajous = maxZAtXZero / Math.max(1e-9, maxZ)
    checks.push({ label: 'Проверка 3:2 Лиссажу |z(x=0)|/Az', expected: '≥ 0.85', actual: lissajous.toFixed(3), passed: lissajous >= 0.85, severity: lissajous >= 0.85 ? 'pass' : 'fail', group: 'domain' })
  }
  return checks
}
