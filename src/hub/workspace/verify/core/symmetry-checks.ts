import type { IVerifiedCheck } from '../verify-types'

interface IBodyLike { id?: string; x: number; y: number; z?: number; vx?: number; vy?: number; vz?: number }
interface IObsLike { bodies: IBodyLike[]; metrics: Record<string, number> }
type TInitFn = (p: Record<string, number>) => unknown
type TStepFn = (s: unknown, p: Record<string, number>, dt: number) => unknown
type TObsFn = (s: unknown, p: Record<string, number>) => IObsLike

export interface ISymmetryOpts { conservative?: boolean; nonSmooth?: boolean; forcingParams?: string[] }

const normVec = (v: number[]): number => Math.sqrt(v.reduce((acc, x) => acc + x * x, 0))
const diffNorm = (a: number[], b: number[]): number => Math.sqrt(a.reduce((acc, x, i) => acc + (x - (b[i] ?? 0)) ** 2, 0))
const obsVec = (obs: IObsLike): number[] => {
  const keys = Object.keys(obs.metrics).sort()
  return [...obs.bodies.flatMap((b) => [b.x, b.y, b.z ?? 0, b.vx ?? 0, b.vy ?? 0, b.vz ?? 0]), ...keys.map((k) => obs.metrics[k] ?? 0)]
}
function zeroDissipative(params: Record<string, number>, forcing?: string[]): Record<string, number> {
  const out: Record<string, number> = { ...params, damping: 0, gamma: 0, drag: 0, noise: 0 }
  for (const key of forcing ?? []) out[key] = 0
  return out
}

export function checkTimeReversibility(
  init: TInitFn, step: TStepFn, observe: TObsFn, params: Record<string, number>,
  substeps: number, periodSec: number | null, opts: ISymmetryOpts = {},
): IVerifiedCheck | null {
  if (opts.conservative === false || opts.nonSmooth === true) return null
  const cons = zeroDissipative(params, opts.forcingParams)
  const h = Math.min(0.008, Math.max(0.002, (periodSec ?? 2) / 160))
  const steps = 80
  let state = init(cons)
  const y0 = obsVec(observe(state, cons))
  if (y0.some((val) => !Number.isFinite(val))) {
    return { id: 'time-reversibility', group: 'auto', label: 'Time reversibility (t → −t)', expected: 'relErr < 1e-4', actual: 'NaN/Inf at t=0', severity: 'fail' }
  }
  for (let i = 0; i < steps; i++) for (let s = 0; s < substeps; s++) state = step(state, cons, h / substeps)
  const yMid = obsVec(observe(state, cons))
  for (let i = 0; i < steps; i++) for (let s = 0; s < substeps; s++) state = step(state, cons, -h / substeps)
  const yBack = obsVec(observe(state, cons))
  if (yBack.some((val) => !Number.isFinite(val)) || yMid.some((val) => !Number.isFinite(val))) {
    return { id: 'time-reversibility', group: 'auto', label: 'Time reversibility (t → −t)', expected: 'relErr < 1e-4', actual: 'NaN/Inf during reversal', severity: 'fail' }
  }
  const relErr = diffNorm(yBack, y0) / Math.max(1, normVec(y0), normVec(yMid))
  const severity = relErr < 1e-4 ? 'pass' : relErr < 5e-3 ? 'warn' : 'fail'
  return { id: 'time-reversibility', group: 'auto', label: 'Time reversibility (t → −t)', expected: 'relErr < 1e-4', actual: `relErr=${relErr.toExponential(2)} (${steps}×±${h.toFixed(4)}s)`, severity }
}

export function checkKinematicSync(
  init: TInitFn, step: TStepFn, observe: TObsFn, params: Record<string, number>, substeps: number,
): IVerifiedCheck | null {
  let state = init(params); let prev = observe(state, params)
  const dt = 0.005; const errs: number[] = []
  for (let i = 0; i < 120; i++) {
    for (let s = 0; s < substeps; s++) state = step(state, params, dt / substeps)
    const cur = observe(state, params)
    for (let bi = 0; bi < Math.min(prev.bodies.length, cur.bodies.length); bi++) {
      const a = prev.bodies[bi]!; const b = cur.bodies[bi]!
      if (typeof a.vx !== 'number' || typeof b.vx !== 'number' || typeof a.vy !== 'number' || typeof b.vy !== 'number') continue
      const drx = (b.x - a.x) / dt; const dry = (b.y - a.y) / dt; const drz = ((b.z ?? 0) - (a.z ?? 0)) / dt
      const avz = a.vz ?? 0; const bvz = b.vz ?? 0
      const mvx = 0.5 * (a.vx + b.vx); const mvy = 0.5 * (a.vy + b.vy); const mvz = 0.5 * (avz + bvz)
      const denom = Math.max(0.5, Math.hypot(a.vx, a.vy, avz), Math.hypot(b.vx, b.vy, bvz))
      errs.push(Math.hypot(drx - mvx, dry - mvy, drz - mvz) / denom)
    }
    prev = cur
  }
  if (errs.length === 0) return null
  errs.sort((a, b) => a - b)
  const p90 = errs[Math.min(errs.length - 1, Math.floor(errs.length * 0.9))] ?? 0
  if (!Number.isFinite(p90)) {
    return { id: 'kinematic-sync', group: 'auto', label: 'Kinematic sync dr/dt ≈ v (p90)', expected: '< 0.02', actual: 'NaN/Inf', severity: 'fail' }
  }
  const severity = p90 < 0.02 ? 'pass' : p90 < 0.05 ? 'warn' : 'fail'
  return { id: 'kinematic-sync', group: 'auto', label: 'Kinematic sync dr/dt ≈ v (p90)', expected: '< 0.02', actual: p90.toFixed(4), severity }
}

function rotateObjPair(obj: Record<string, unknown>, k1: string, k2: string, cos: number, sin: number): boolean {
  if (typeof obj[k1] !== 'number' || typeof obj[k2] !== 'number') return false
  const a = obj[k1] as number; const b = obj[k2] as number
  obj[k1] = cos * a - sin * b; obj[k2] = sin * a + cos * b
  return true
}

function rotVec2(a: number, b: number, cos: number, sin: number): [number, number] { return [cos * a - sin * b, sin * a + cos * b] }

export function checkSpatialInvariance(
  init: TInitFn, step: TStepFn, observe: TObsFn, params: Record<string, number>,
  substeps: number, symmetries: string[] = [], domain?: string,
): IVerifiedCheck[] {
  const wantRot = symmetries.includes('rotation') || domain === 'orbital'
  const wantTrans = symmetries.includes('translation')
  if (!wantRot && !wantTrans) return []
  const out: IVerifiedCheck[] = []
  const dt = 0.005; const nSteps = 60
  const s0Raw = init(params)
  if (!s0Raw || typeof s0Raw !== 'object' || Array.isArray(s0Raw)) return out
  const s0 = s0Raw as Record<string, unknown>

  if (wantRot) {
    const plane: ['x' | 'x', 'z' | 'y', 'vx', 'vz' | 'vy'] | null =
      (typeof s0.x === 'number' && typeof s0.z === 'number') ? ['x', 'z', 'vx', 'vz']
      : (typeof s0.x === 'number' && typeof s0.y === 'number') ? ['x', 'y', 'vx', 'vy'] : null
    if (plane) {
      const alpha = 0.73; const cos = Math.cos(alpha); const sin = Math.sin(alpha)
      let sb = init(params); const srObj: Record<string, unknown> = { ...s0 }
      rotateObjPair(srObj, plane[0], plane[1], cos, sin); rotateObjPair(srObj, plane[2], plane[3], cos, sin)
      let sr: unknown = srObj; let maxErr = 0
      for (let i = 0; i < nSteps; i++) {
        for (let s = 0; s < substeps; s++) { sb = step(sb, params, dt / substeps); sr = step(sr, params, dt / substeps) }
        const ob = observe(sb, params); const orot = observe(sr, params)
        const eb = (ob.metrics.ek ?? ob.metrics.E_k ?? 0) + (ob.metrics.ep ?? ob.metrics.E_p ?? 0)
        const er = (orot.metrics.ek ?? orot.metrics.E_k ?? 0) + (orot.metrics.ep ?? orot.metrics.E_p ?? 0)
        maxErr = Math.max(maxErr, Math.abs(eb - er) / Math.max(1, Math.abs(eb)))
        const b0 = ob.bodies[0]; const r0 = orot.bodies[0]
        if (b0 && r0) {
          const [rx, ryz] = rotVec2(b0.x, plane[1] === 'z' ? (b0.z ?? 0) : b0.y, cos, sin)
          maxErr = Math.max(maxErr, Math.hypot(rx - r0.x, ryz - (plane[1] === 'z' ? (r0.z ?? 0) : r0.y)) / Math.max(1, Math.hypot(b0.x, b0.y, b0.z ?? 0)))
        }
      }
      out.push({ id: 'spatial-rotation', group: 'auto', label: 'Rotational invariance (SO(2))', expected: '< 1e-4', actual: maxErr.toExponential(2), severity: maxErr < 1e-4 ? 'pass' : 'fail' })
    }
  }
  if (wantTrans) {
    const dx = 2.3; const dy = -1.7; const dz = 0.9
    const shift: Record<string, unknown> = { ...s0 }
    let didShift = false
    for (const key of Object.keys(shift)) {
      if (typeof shift[key] !== 'number') continue
      if (/^x\d*$/.test(key)) { shift[key] = (shift[key] as number) + dx; didShift = true }
      else if (/^y\d*$/.test(key)) { shift[key] = (shift[key] as number) + dy; didShift = true }
      else if (/^z\d*$/.test(key)) { shift[key] = (shift[key] as number) + dz; didShift = true }
    }
    if (didShift) {
      let sb = init(params); let st: unknown = shift
      const ob0 = observe(sb, params); const ot0 = observe(st, params); let maxErr = 0
      for (let i = 0; i < nSteps; i++) {
        for (let s = 0; s < substeps; s++) { sb = step(sb, params, dt / substeps); st = step(st, params, dt / substeps) }
        const ob = observe(sb, params); const ot = observe(st, params)
        const ekb = ob.metrics.ek ?? ob.metrics.E_k; const ekt = ot.metrics.ek ?? ot.metrics.E_k
        if (typeof ekb === 'number' && typeof ekt === 'number') maxErr = Math.max(maxErr, Math.abs(ekb - ekt) / Math.max(1, Math.abs(ekb)))
        const b0 = ob.bodies[0]; const t0 = ot.bodies[0]; const bi0 = ob0.bodies[0]; const ti0 = ot0.bodies[0]
        if (b0 && t0 && bi0 && ti0) maxErr = Math.max(maxErr, Math.hypot((b0.x - bi0.x) - (t0.x - ti0.x), (b0.y - bi0.y) - (t0.y - ti0.y), ((b0.z ?? 0) - (bi0.z ?? 0)) - ((t0.z ?? 0) - (ti0.z ?? 0))))
      }
      out.push({ id: 'spatial-translation', group: 'auto', label: 'Translational invariance', expected: '< 1e-4', actual: maxErr.toExponential(2), severity: maxErr < 1e-4 ? 'pass' : 'fail' })
    }
  }
  return out
}
