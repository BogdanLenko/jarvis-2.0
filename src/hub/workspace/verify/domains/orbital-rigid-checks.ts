import type { IVerifiedCheck } from '../verify-types'
import type { IDomainBody, IDomainCheckContext } from './domain-registry'

type TVec3 = readonly [number, number, number]
const cross = (a: TVec3, b: TVec3): TVec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const vNorm = (a: TVec3): number => Math.hypot(a[0], a[1], a[2])
const vDiff = (a: TVec3, b: TVec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const CENTER_RE = /^(sun|star|center|origin)$/i

function pickOrbitalPair(bodies: IDomainBody[]): { r: TVec3; v: TVec3; m: number } | null {
  if (bodies.length === 0) return null
  let orbiter = bodies[0]!
  let center: IDomainBody | null = null
  if (bodies.length === 2) {
    const idx = bodies.findIndex((b) => CENTER_RE.test(b.id))
    if (idx >= 0) { center = bodies[idx]!; orbiter = bodies[1 - idx]! }
  }
  if (typeof orbiter.vx !== 'number' || typeof orbiter.vy !== 'number' || typeof orbiter.vz !== 'number') return null
  const r: TVec3 = [orbiter.x - (center?.x ?? 0), orbiter.y - (center?.y ?? 0), (orbiter.z ?? 0) - (center?.z ?? 0)]
  const v: TVec3 = [orbiter.vx - (center?.vx ?? 0), orbiter.vy - (center?.vy ?? 0), orbiter.vz - (center?.vz ?? 0)]
  return { r, v, m: typeof orbiter.mass === 'number' && orbiter.mass > 0 ? orbiter.mass : 1 }
}

export function runOrbitalChecks(ctx: IDomainCheckContext): IVerifiedCheck[] {
  const cons: Record<string, number> = { ...ctx.params, damping: 0, gamma: 0, drag: 0, noise: 0 }
  let state = ctx.init(cons); const obs0 = ctx.observe(state, cons)
  const p0 = pickOrbitalPair(obs0.bodies); if (!p0) return []
  const r0Norm = vNorm(p0.r); if (r0Norm < 1e-9) return []
  const L0 = cross(p0.r, [p0.m * p0.v[0], p0.m * p0.v[1], p0.m * p0.v[2]])
  const L0Norm = vNorm(L0)
  const ep0 = obs0.metrics.ep ?? obs0.metrics.E_p
  const mu = cons.mu ?? (cons.G && cons.M ? cons.G * cons.M : (typeof ep0 === 'number' && ep0 < 0 ? (-ep0 * r0Norm) / p0.m : undefined))
  const lrlAt = (r: TVec3, v: TVec3, L: TVec3, m: number): TVec3 | null => {
    if (typeof mu !== 'number' || !Number.isFinite(mu) || mu <= 0) return null
    const rn = vNorm(r); if (rn < 1e-9) return null
    const vxL = cross(v, L)
    return [vxL[0] - (mu * m * r[0]) / rn, vxL[1] - (mu * m * r[1]) / rn, vxL[2] - (mu * m * r[2]) / rn]
  }
  const A0 = lrlAt(p0.r, p0.v, L0, p0.m)
  const dt = 0.005; let maxLDrift = 0; let maxADrift = 0
  for (let i = 0; i < 400; i++) {
    for (let s = 0; s < ctx.substeps; s++) state = ctx.step(state, cons, dt / ctx.substeps)
    const pair = pickOrbitalPair(ctx.observe(state, cons).bodies); if (!pair) continue
    const L = cross(pair.r, [pair.m * pair.v[0], pair.m * pair.v[1], pair.m * pair.v[2]])
    maxLDrift = Math.max(maxLDrift, vDiff(L, L0) / Math.max(1e-9, L0Norm))
    if (A0) {
      const A = lrlAt(pair.r, pair.v, L, pair.m)
      if (A) maxADrift = Math.max(maxADrift, vDiff(A, A0) / Math.max(1, vNorm(A0), (mu ?? 1) * pair.m))
    }
  }
  const out: IVerifiedCheck[] = [{
    id: 'orbital-angmom', group: 'domain', label: 'Orbital angular momentum L = r × p',
    expected: 'relDrift < 1e-3', actual: maxLDrift.toExponential(2),
    severity: maxLDrift < 1e-3 ? 'pass' : maxLDrift < 5e-3 ? 'warn' : 'fail',
  }]
  if (A0) {
    out.push({
      id: 'orbital-lrl', group: 'domain', label: 'Laplace–Runge–Lenz vector conservation',
      expected: 'relDrift < 2e-3', actual: maxADrift.toExponential(2),
      severity: maxADrift < 2e-3 ? 'pass' : maxADrift < 1e-2 ? 'warn' : 'fail',
    })
  }
  return out
}

function readNum(obj: Record<string, unknown>, keys: string[]): number | undefined {
  for (const key of keys) if (typeof obj[key] === 'number' && Number.isFinite(obj[key] as number)) return obj[key] as number
  return undefined
}

function readQuatNormError(raw: unknown): number | null {
  if (!raw || typeof raw !== 'object') return null
  let x: unknown; let y: unknown; let z: unknown; let w: unknown
  if (Array.isArray(raw)) {
    if (raw.length !== 4) return null
    ;[x, y, z, w] = raw
  } else {
    const obj = raw as Record<string, unknown>
    if ('qw' in obj) { x = obj.qx; y = obj.qy; z = obj.qz; w = obj.qw }
    else if ('w' in obj) { x = obj.x; y = obj.y; z = obj.z; w = obj.w }
    else return null
  }
  if (typeof x !== 'number' || typeof y !== 'number' || typeof z !== 'number' || typeof w !== 'number') return null
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) || !Number.isFinite(w)) return Infinity
  return Math.abs(Math.hypot(x, y, z, w) - 1)
}

export function runRigidBodyChecks(ctx: IDomainCheckContext): IVerifiedCheck[] {
  const cons: Record<string, number> = { ...ctx.params, damping: 0, gamma: 0, drag: 0, noise: 0 }
  let state = ctx.init(cons); const obs0 = ctx.observe(state, cons)
  let hasQuat = false; let maxQuatErr = 0
  let hasL = false; let L0: number | null = null; let maxLDrift = 0
  let hasEk = false; let maxEkErr = 0
  const m0 = obs0.metrics
  const initL = (typeof m0.Lx === 'number' && typeof m0.Ly === 'number' && typeof m0.Lz === 'number')
    ? Math.hypot(m0.Lx, m0.Ly, m0.Lz)
    : (typeof m0.L === 'number' ? Math.abs(m0.L) : null)
  if (initL !== null) { hasL = true; L0 = initL }

  const dt = 0.005
  for (let i = 0; i < 300; i++) {
    for (let s = 0; s < ctx.substeps; s++) state = ctx.step(state, cons, dt / ctx.substeps)
    const obs = ctx.observe(state, cons); const m = obs.metrics
    const st = (state && typeof state === 'object' && !Array.isArray(state)) ? (state as Record<string, unknown>) : {}
    if (typeof st.qw === 'number' && typeof st.qx === 'number' && typeof st.qy === 'number' && typeof st.qz === 'number') {
      hasQuat = true; maxQuatErr = Math.max(maxQuatErr, Math.abs(Math.hypot(st.qw, st.qx, st.qy, st.qz) - 1))
    } else if (typeof m.qNorm === 'number') {
      hasQuat = true; maxQuatErr = Math.max(maxQuatErr, Math.abs(m.qNorm - 1))
    }
    for (const item of [...(obs.shapes ?? []), ...obs.bodies]) {
      const err = readQuatNormError(item.quat ?? item.quaternion)
      if (err !== null) { hasQuat = true; maxQuatErr = Math.max(maxQuatErr, err) }
    }
    if (hasL && L0 !== null) {
      const curL = (typeof m.Lx === 'number' && typeof m.Ly === 'number' && typeof m.Lz === 'number')
        ? Math.hypot(m.Lx, m.Ly, m.Lz)
        : (typeof m.L === 'number' ? Math.abs(m.L) : L0)
      maxLDrift = Math.max(maxLDrift, Math.abs(curL - L0) / Math.max(1e-9, L0))
    }
    const wx = readNum(st, ['wx', 'omegaX']); const wy = readNum(st, ['wy', 'omegaY']); const wz = readNum(st, ['wz', 'omegaZ'])
    const Ix = cons.Ix ?? m.Ix; const Iy = cons.Iy ?? m.Iy; const Iz = cons.Iz ?? m.Iz
    const ek = m.ek ?? m.E_k
    if (wx !== undefined && wy !== undefined && wz !== undefined && typeof Ix === 'number' && typeof Iy === 'number' && typeof Iz === 'number' && typeof ek === 'number') {
      hasEk = true; maxEkErr = Math.max(maxEkErr, Math.abs(ek - 0.5 * (Ix * wx * wx + Iy * wy * wy + Iz * wz * wz)))
    }
  }
  const out: IVerifiedCheck[] = []
  if (hasQuat) out.push({ id: 'rigid-quat-norm', group: 'domain', label: 'Quaternion unit norm |q| = 1', expected: '< 1e-4', actual: maxQuatErr.toExponential(2), severity: maxQuatErr < 1e-4 ? 'pass' : 'fail' })
  if (hasL) out.push({ id: 'rigid-angmom', group: 'domain', label: 'Rigid-body angular momentum |L|', expected: 'relDrift < 1e-3', actual: maxLDrift.toExponential(2), severity: maxLDrift < 1e-3 ? 'pass' : maxLDrift < 5e-3 ? 'warn' : 'fail' })
  if (hasEk) out.push({ id: 'rigid-ek', group: 'domain', label: 'Rotational energy ½ωᵀIω', expected: '< 1e-5 J', actual: maxEkErr.toExponential(2), severity: maxEkErr < 1e-5 ? 'pass' : 'fail' })
  return out
}
