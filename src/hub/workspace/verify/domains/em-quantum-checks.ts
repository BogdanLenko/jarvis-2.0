import type { IVerifiedCheck } from '../verify-types'
import type { IDomainCheckContext } from './domain-registry'

const E_FIELD_KEYS = ['Ex', 'Ey', 'Ez', 'E', 'eField', 'damping', 'gamma', 'drag', 'noise']

export function runEmChecks(ctx: IDomainCheckContext): IVerifiedCheck[] {
  const bOnly: Record<string, number> = { ...ctx.params }
  for (const key of E_FIELD_KEYS) if (key in bOnly) bOnly[key] = 0
  let state = ctx.init(bOnly); let prev = ctx.observe(state, bOnly)
  const v0s = prev.bodies.map((b) => (typeof b.vx === 'number' && typeof b.vy === 'number' && typeof b.vz === 'number') ? Math.hypot(b.vx, b.vy, b.vz) : null)
  if (v0s.every((v) => v === null)) return []

  const dt = 0.005; let maxSpeedDrift = 0; const orthos: number[] = []
  for (let i = 0; i < 200; i++) {
    for (let s = 0; s < ctx.substeps; s++) state = ctx.step(state, bOnly, dt / ctx.substeps)
    const cur = ctx.observe(state, bOnly)
    for (let bi = 0; bi < Math.min(prev.bodies.length, cur.bodies.length); bi++) {
      const a = prev.bodies[bi]!; const b = cur.bodies[bi]!; const v0 = v0s[bi]
      if (v0 === null || v0 === undefined || typeof a.vx !== 'number' || typeof b.vx !== 'number') continue
      const avy = a.vy ?? 0; const avz = a.vz ?? 0; const bvy = b.vy ?? 0; const bvz = b.vz ?? 0
      const speed = Math.hypot(b.vx, bvy, bvz)
      maxSpeedDrift = Math.max(maxSpeedDrift, Math.abs(speed - v0) / Math.max(1e-6, v0))
      const dvx = b.vx - a.vx; const dvy = bvy - avy; const dvz = bvz - avz
      const mvx = 0.5 * (a.vx + b.vx); const mvy = 0.5 * (avy + bvy); const mvz = 0.5 * (avz + bvz)
      const dvNorm = Math.hypot(dvx, dvy, dvz); const mvNorm = Math.hypot(mvx, mvy, mvz)
      if (dvNorm > 1e-9 && mvNorm > 1e-9) orthos.push(Math.abs(dvx * mvx + dvy * mvy + dvz * mvz) / (dvNorm * mvNorm))
    }
    prev = cur
  }
  orthos.sort((a, b) => a - b)
  const medOrtho = orthos.length > 0 ? orthos[Math.floor(orthos.length / 2)]! : 0
  const ok = maxSpeedDrift < 1e-3 && medOrtho < 0.05
  return [{
    id: 'em-zero-work', group: 'domain', label: 'Magnetic Lorentz zero work (E=0: F⊥v, |v|=const)',
    expected: 'Δ|v|/|v| < 1e-3, cos < 0.05',
    actual: `Δ|v|=${maxSpeedDrift.toExponential(1)}, cos=${medOrtho.toFixed(4)}`,
    severity: ok ? 'pass' : 'fail',
  }]
}

function readNormFromState(state: unknown): number | null {
  if (!state || typeof state !== 'object' || Array.isArray(state)) return null
  const st = state as Record<string, unknown>
  if (!Array.isArray(st.re) || !Array.isArray(st.im) || st.re.length !== st.im.length) return null
  let sum = 0
  for (let i = 0; i < st.re.length; i++) {
    const r = Number(st.re[i]); const im = Number(st.im[i])
    if (!Number.isFinite(r) || !Number.isFinite(im)) return Number.NaN
    sum += r * r + im * im
  }
  return sum
}

export function runQuantumChecks(ctx: IDomainCheckContext): IVerifiedCheck[] {
  const params = ctx.params
  let state = ctx.init(params); const obs0 = ctx.observe(state, params)
  const readNorm = (st: unknown, metrics: Record<string, number>): number | null => {
    const m = metrics.norm ?? metrics.probSum ?? metrics.traceRho
    return typeof m === 'number' ? m : readNormFromState(st)
  }
  const readE = (metrics: Record<string, number>): number | null => {
    const e = metrics.expectH ?? metrics.energy ?? metrics.E
    return typeof e === 'number' && Number.isFinite(e) ? e : null
  }
  const n0 = readNorm(state, obs0.metrics)
  const e0 = ctx.conservative !== false ? readE(obs0.metrics) : null
  let hasNorm = n0 !== null; let maxNormErr = n0 !== null ? Math.abs(n0 - 1) : 0
  let hasE = e0 !== null; let maxEDrift = 0
  let hasHeis = false; let minProd = Infinity
  const hbar = typeof params.hbar === 'number' && params.hbar > 0 ? params.hbar : 1
  const dt = 0.005

  for (let i = 0; i < 300; i++) {
    for (let s = 0; s < ctx.substeps; s++) state = ctx.step(state, params, dt / ctx.substeps)
    const obs = ctx.observe(state, params); const m = obs.metrics
    const curN = readNorm(state, m)
    if (curN !== null) { hasNorm = true; maxNormErr = Math.max(maxNormErr, Number.isFinite(curN) ? Math.abs(curN - 1) : Infinity) }
    if (e0 !== null) {
      const curE = readE(m)
      if (curE !== null) maxEDrift = Math.max(maxEDrift, Math.abs(curE - e0) / Math.max(1e-9, Math.abs(e0)))
    }
    const dx = m.dx ?? m.sigmaX; const dp = m.dp ?? m.sigmaP
    if (typeof dx === 'number' && typeof dp === 'number' && Number.isFinite(dx) && Number.isFinite(dp)) {
      hasHeis = true; minProd = Math.min(minProd, dx * dp)
    }
  }
  const out: IVerifiedCheck[] = []
  if (hasNorm) out.push({ id: 'quantum-unitarity', group: 'domain', label: 'Unitarity (∫|ψ|²dV = 1 / Tr(ρ) = 1)', expected: '< 1e-4', actual: Number.isFinite(maxNormErr) ? maxNormErr.toExponential(2) : 'NaN/Inf', severity: maxNormErr < 1e-4 ? 'pass' : 'fail' })
  if (hasE) out.push({ id: 'quantum-energy', group: 'domain', label: 'Energy expectation ⟨H⟩ conservation', expected: 'relDrift < 1e-3', actual: maxEDrift.toExponential(2), severity: maxEDrift < 1e-3 ? 'pass' : maxEDrift < 5e-3 ? 'warn' : 'fail' })
  if (hasHeis) out.push({ id: 'quantum-heisenberg', group: 'domain', label: 'Heisenberg uncertainty Δx·Δp ≥ ħ/2', expected: `>= ${(0.5 * hbar).toFixed(4)}`, actual: minProd.toFixed(4), severity: minProd >= 0.5 * hbar * (1 - 1e-4) ? 'pass' : 'fail' })
  return out
}
