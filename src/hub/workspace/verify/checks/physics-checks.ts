import type { IVerifiedCheck, TCheckSeverity } from '../verify-types'

interface IBodyLike { x: number; y: number; z?: number; vx?: number; vy?: number; vz?: number; mass?: number }
interface IObsLike { bodies: IBodyLike[]; metrics: Record<string, number> }
export interface IPeriodInfo { periodSec: number | null; isPeriodic: boolean; beatPeriodSec: number | null }
export interface IPhysicsCheckOptions {
  conservative?: boolean; forcingParams?: string[]
  paramSpecs?: Array<{ id: string; min: number; max: number; step: number; value: number }>
}

type TInitFn = (p: Record<string, number>) => unknown
type TStepFn = (s: unknown, p: Record<string, number>, dt: number) => unknown
type TObsFn = (s: unknown, p: Record<string, number>) => IObsLike
const VEL_KEY_REGEX = /^(v[xyz]?|omega[xyz]?|d(theta|phi|psi|[xyz])|vel.*)$/i

export const relativeFloat32TrailTolerance = (x: number, y: number, z: number): number => Math.max(1e-5, 5e-6 * Math.max(1, Math.hypot(x, y, z)))

function axisPeriod(samples: number[], dt: number): number | null {
  if (samples.length < 10) return null
  let min = samples[0]!; let max = samples[0]!; let sum = 0
  for (const v of samples) { if (v < min) min = v; if (v > max) max = v; sum += v }
  if (max - min < 1e-6) return null
  const mean = sum / samples.length
  const crossings: number[] = []
  for (let i = 1; i < samples.length; i++) {
    const prev = samples[i - 1]! - mean; const cur = samples[i]! - mean
    if (prev > 0 && cur <= 0) {
      crossings.push(i * dt - dt * (1 - prev / Math.max(1e-12, prev - cur)))
      if (crossings.length >= 4) break
    }
  }
  if (crossings.length < 2) return null
  const p = (crossings[crossings.length - 1]! - crossings[0]!) / (crossings.length - 1)
  return p >= 0.2 && p <= 20 ? p : null
}

export function estimateCharPeriod(init: TInitFn, step: TStepFn, observe: TObsFn, params: Record<string, number>): IPeriodInfo {
  const cons = { ...params, damping: 0, gamma: 0, noise: 0 }
  let state = init(cons); const dt = 0.005
  const xs: number[] = []; const ys: number[] = []; const zs: number[] = []
  for (let i = 0; i < 4000; i++) {
    const b = observe(state, cons).bodies[0]; if (!b) break
    xs.push(b.x); ys.push(b.y); zs.push(b.z ?? 0)
    state = step(state, cons, dt)
  }
  const periods = [axisPeriod(xs, dt), axisPeriod(ys, dt), axisPeriod(zs, dt)].filter((p): p is number => p !== null)
  if (periods.length === 0) return { periodSec: null, isPeriodic: false, beatPeriodSec: null }
  const fast = Math.min(...periods); const slow = Math.max(...periods)
  const beatRatio = slow > 0 ? (slow - fast) / slow : 0
  const beat = periods.length >= 2 && beatRatio > 0.02 && beatRatio < 0.25 ? (fast * slow) / (slow - fast) : null
  return { periodSec: fast, isPeriodic: true, beatPeriodSec: beat }
}

function zeroVelocityFields(state: unknown): unknown | null {
  if (!state || typeof state !== 'object' || Array.isArray(state)) return null
  const copy = { ...(state as Record<string, unknown>) }; let didZero = false
  for (const key of Object.keys(copy)) {
    if (VEL_KEY_REGEX.test(key) && typeof copy[key] === 'number' && Math.abs(copy[key] as number) > 1e-9) { copy[key] = 0; didZero = true }
  }
  return didZero ? copy : null
}

export function runAdaptiveEnergyAndPotentialChecks(
  init: TInitFn, step: TStepFn, observe: TObsFn, params: Record<string, number>,
  substeps: number, periodInfo: IPeriodInfo, opts: IPhysicsCheckOptions = {},
): IVerifiedCheck[] {
  if (opts.conservative === false) {
    return [{ id: 'energy', group: 'auto', label: 'Energy conservation', expected: 'conservative model', actual: 'relaxed: non-conservative declared', severity: 'warn' }]
  }
  const cons: Record<string, number> = { ...params, damping: 0, gamma: 0, drag: 0, noise: 0 }
  for (const fk of opts.forcingParams ?? []) cons[fk] = 0
  let state = init(cons); const c0 = observe(state, cons)
  const ek0 = c0.metrics.ek ?? c0.metrics.E_k; const ep0 = c0.metrics.ep ?? c0.metrics.E_p
  if (typeof ek0 !== 'number' || typeof ep0 !== 'number' || !Number.isFinite(ek0 + ep0) || Math.abs(ek0 + ep0) <= 1e-9) return []

  const e0 = ek0 + ep0; const dt = 0.005
  const rawDur = periodInfo.isPeriodic && periodInfo.periodSec
    ? (periodInfo.beatPeriodSec ? Math.min(45, Math.max(5 * periodInfo.periodSec, 1.2 * periodInfo.beatPeriodSec)) : Math.min(35, Math.max(10, 5 * periodInfo.periodSec)))
    : 12
  const totalSteps = Math.min(9000, Math.round(rawDur / dt))
  const windowLabel = periodInfo.isPeriodic && periodInfo.periodSec
    ? (periodInfo.beatPeriodSec ? `${((totalSteps * dt) / periodInfo.periodSec).toFixed(1)}T + beat, ${(totalSteps * dt).toFixed(1)}s` : `${((totalSteps * dt) / periodInfo.periodSec).toFixed(1)}T, ${(totalSteps * dt).toFixed(1)}s`)
    : `fixed window ${(totalSteps * dt).toFixed(1)}s, non-periodic`

  let eMin = e0; let eMax = e0; let maxVelIndepErr = 0; let checkedVelIndep = false
  let prevEk = ek0; let prevEp = ep0; let prevBodies = c0.bodies; const workErrors: number[] = []
  for (let i = 1; i <= totalSteps; i++) {
    for (let s = 0; s < substeps; s++) state = step(state, cons, dt / substeps)
    const obs = observe(state, cons)
    const ek = obs.metrics.ek ?? obs.metrics.E_k ?? 0; const ep = obs.metrics.ep ?? obs.metrics.E_p ?? 0; const e = ek + ep
    if (e < eMin) eMin = e; if (e > eMax) eMax = e
    if (!checkedVelIndep && ek > 1e-5) {
      const rest = zeroVelocityFields(state)
      if (rest) { maxVelIndepErr = Math.abs((observe(rest, cons).metrics.ep ?? observe(rest, cons).metrics.E_p ?? 0) - ep) / Math.max(1, Math.abs(e0)); checkedVelIndep = true }
    }
    const dEk = ek - prevEk; const dEp = ep - prevEp
    if (Math.abs(dEk) > Math.abs(e0) * 1e-4) {
      let workSum = 0; let canWork = false
      for (let bi = 0; bi < Math.min(obs.bodies.length, prevBodies.length); bi++) {
        const cur = obs.bodies[bi]!; const prv = prevBodies[bi]!
        if (typeof cur.mass === 'number' && typeof cur.vx === 'number' && typeof prv.vx === 'number') {
          canWork = true
          workSum += cur.mass * (0.5 * (cur.vx + prv.vx) * (cur.vx - prv.vx) + 0.5 * ((cur.vy ?? 0) + (prv.vy ?? 0)) * ((cur.vy ?? 0) - (prv.vy ?? 0)) + 0.5 * ((cur.vz ?? 0) + (prv.vz ?? 0)) * ((cur.vz ?? 0) - (prv.vz ?? 0)))
        }
      }
      if (canWork) workErrors.push(Math.abs(dEp + workSum) / Math.max(1e-9, Math.abs(dEk) + Math.abs(dEp)))
    }
    prevEk = ek; prevEp = ep; prevBodies = obs.bodies
  }

  const spanPct = ((eMax - eMin) / Math.abs(e0)) * 100
  const spanSev: TCheckSeverity = spanPct < 0.1 ? 'pass' : spanPct < 0.5 ? 'warn' : 'fail'
  const out: IVerifiedCheck[] = [{ id: 'energy', group: 'auto', label: 'Energy span (Emax−Emin)/E₀ (γ=0)', expected: periodInfo.isPeriodic ? '< 0.10% (≥5T)' : '< 0.10% (fixed)', actual: `${spanPct.toFixed(4)}% (${windowLabel})`, severity: spanSev }]
  if (checkedVelIndep) out.push({ id: 'ep-vel-indep', group: 'auto', label: 'Potential ∂Ep/∂v = 0 (anti-cheat)', expected: '< 1e-6', actual: maxVelIndepErr.toExponential(1), severity: maxVelIndepErr < 1e-6 ? 'pass' : 'fail' })
  if (workErrors.length > 0) {
    workErrors.sort((a, b) => a - b); const p99 = workErrors[Math.min(workErrors.length - 1, Math.floor(workErrors.length * 0.99))] ?? 0
    out.push({ id: 'ep-work', group: 'auto', label: 'Work–energy consistency (p99)', expected: '< 0.05', actual: p99.toFixed(4), severity: p99 < 0.05 ? 'pass' : p99 < 0.15 ? 'warn' : 'fail' })
  }

  const dampKey = 'damping' in params ? 'damping' : 'gamma' in params ? 'gamma' : null
  if (dampKey && Math.abs(e0) > 1e-6) {
    const spec = opts.paramSpecs?.find((p) => p.id === dampKey)
    const dampVal = spec && spec.max > 0 ? Math.max(spec.step || 0.01, spec.max * 0.5) : 0.25
    const dampParams = { ...cons, [dampKey]: dampVal }
    let dState = init(dampParams); const d0 = observe(dState, dampParams)
    const dE0 = (d0.metrics.ek ?? d0.metrics.E_k ?? 0) + (d0.metrics.ep ?? d0.metrics.E_p ?? 0)
    const dampSteps = Math.min(2000, Math.round((1.5 * (periodInfo.periodSec ?? 2)) / dt))
    for (let i = 0; i < dampSteps; i++) for (let s = 0; s < substeps; s++) dState = step(dState, dampParams, dt / substeps)
    const dEnd = observe(dState, dampParams); const dEEnd = (dEnd.metrics.ek ?? dEnd.metrics.E_k ?? 0) + (dEnd.metrics.ep ?? dEnd.metrics.E_p ?? 0)
    const decreased = dEEnd < dE0 - 1e-6 * Math.max(1, Math.abs(dE0))
    out.push({ id: 'dissipation', group: 'auto', label: `Dissipation sanity (${dampKey}=${dampVal.toFixed(2)})`, expected: 'E_end < E₀', actual: `E_end/E₀ = ${(dEEnd / Math.max(1e-9, Math.abs(dE0))).toFixed(4)}`, severity: decreased ? 'pass' : 'fail' })
  }
  return out
}
