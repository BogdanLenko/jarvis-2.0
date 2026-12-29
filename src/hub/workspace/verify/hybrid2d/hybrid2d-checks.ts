import type { IVerifiedCheck } from '../verify-types'

export interface IHybrid2dBody {
  id: string; x: number; y: number; z?: number
  vx?: number; vy?: number; vz?: number; mass?: number
  shape?: 'point' | 'box' | 'disk' | 'plane' | 'wedge'
}
export interface IHybrid2dConstraint {
  id: string; type: 'rope' | 'rod' | 'pulley' | 'spring'
  points?: Array<[number, number]>; unilateral?: boolean; phase?: 'taut' | 'slack'
  restLength?: number; currentLength?: number; tension?: number
}
export interface IHybrid2dForceVec {
  id?: string; bodyId?: string; kind: 'gravity' | 'normal' | 'tension' | 'friction' | 'spring' | 'external'
  origin: [number, number]; vec: [number, number]; label?: string
}
export interface IHybrid2dContact {
  pair: [string, string]; distance?: number; normalForce?: number; frictionForce?: number
  relVelTan?: number; frictionPower?: number; muStatic?: number; phase?: 'stick' | 'slip' | 'open'
}
export interface IHybrid2dEvent {
  kind: 'impact' | 'rope_taut' | 'rope_slack' | 'stick' | 'slip'; time?: number
  pBefore?: [number, number]; pAfter?: [number, number]; externalImpulse?: boolean
  vRelBefore?: number; vRelAfter?: number; restitution?: number
  energyBefore?: number; energyAfter?: number
}
export interface IHybrid2dObs {
  bodies: IHybrid2dBody[]; constraints?: IHybrid2dConstraint[]; forces?: IHybrid2dForceVec[]
  contacts?: IHybrid2dContact[]; events?: IHybrid2dEvent[]; phases?: Record<string, string>
  metrics: Record<string, number>
}
export interface IHybrid2dCheckCtx {
  init: (p: Record<string, number>) => unknown
  step: (s: unknown, p: Record<string, number>, dt: number) => unknown
  observe: (s: unknown, p: Record<string, number>) => IHybrid2dObs
  params: Record<string, number>; substeps: number
}

function polylineLength(pts?: Array<[number, number]>): number | null {
  if (!pts || pts.length < 2) return null
  let sum = 0
  for (let i = 1; i < pts.length; i++) sum += Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1])
  return sum
}

export function runHybrid2dPhysicsChecks(ctx: IHybrid2dCheckCtx): IVerifiedCheck[] {
  let state = ctx.init(ctx.params); const dt = 0.005
  let hasTension = false; let minTension = Infinity
  let hasLength = false; let maxLenErr = 0; let maxLenTol = 1e-4
  let hasContactDist = false; let minDist = Infinity
  let hasEvents = false; const impactErrors: string[] = []
  let hasFriction = false; let maxFricPower = -Infinity; let maxStickViolation = 0

  const inspect = (obs: IHybrid2dObs): void => {
    for (const c of obs.constraints ?? []) {
      const isUni = c.unilateral === true || (c.type === 'rope' && c.unilateral !== false)
      if (isUni && typeof c.tension === 'number') { hasTension = true; minTension = Math.min(minTension, c.tension) }
      if (isUni && (c.phase === 'taut' || (typeof c.tension === 'number' && c.tension > 1e-6)) && typeof c.restLength === 'number' && c.restLength > 0) {
        const len = c.currentLength ?? polylineLength(c.points)
        if (typeof len === 'number' && Number.isFinite(len)) {
          hasLength = true; const tol = Math.max(1e-4, 1e-4 * c.restLength)
          maxLenErr = Math.max(maxLenErr, Math.abs(len - c.restLength)); maxLenTol = Math.max(maxLenTol, tol)
        }
      }
    }
    let hasContactPower = false
    for (const ct of obs.contacts ?? []) {
      if (typeof ct.distance === 'number') { hasContactDist = true; minDist = Math.min(minDist, ct.distance) }
      const pwr = typeof ct.frictionPower === 'number' ? ct.frictionPower : (typeof ct.frictionForce === 'number' && typeof ct.relVelTan === 'number' ? ct.frictionForce * ct.relVelTan : null)
      if (pwr !== null && Number.isFinite(pwr)) { hasFriction = true; hasContactPower = true; maxFricPower = Math.max(maxFricPower, pwr) }
      if (ct.phase === 'stick' && typeof ct.muStatic === 'number' && typeof ct.normalForce === 'number' && typeof ct.frictionForce === 'number') {
        hasFriction = true
        maxStickViolation = Math.max(maxStickViolation, Math.abs(ct.frictionForce) - (ct.muStatic * Math.abs(ct.normalForce) + 1e-5 * Math.max(1, Math.abs(ct.normalForce))))
      }
    }
    if (!hasContactPower) {
      for (const f of obs.forces ?? []) {
        if (f.kind !== 'friction' || !f.bodyId) continue
        const body = obs.bodies.find((b) => b.id === f.bodyId)
        if (body && typeof body.vx === 'number' && typeof body.vy === 'number') {
          hasFriction = true; maxFricPower = Math.max(maxFricPower, f.vec[0] * body.vx + f.vec[1] * body.vy)
        }
      }
    }
    for (const ev of obs.events ?? []) {
      if (ev.kind !== 'impact' && ev.kind !== 'rope_taut') continue
      hasEvents = true
      if (!ev.externalImpulse && ev.pBefore && ev.pAfter) {
        const dp = Math.hypot(ev.pAfter[0] - ev.pBefore[0], ev.pAfter[1] - ev.pBefore[1])
        const pTol = Math.max(1e-4, 1e-4 * Math.hypot(ev.pBefore[0], ev.pBefore[1]))
        if (dp > pTol) impactErrors.push(`momentum Δp=${dp.toExponential(1)}`)
      }
      if (ev.kind === 'impact' && typeof ev.restitution === 'number' && (ev.restitution < 0 || ev.restitution > 1)) {
        impactErrors.push(`invalid e=${ev.restitution}`)
      }
      if (ev.kind === 'impact' && typeof ev.restitution === 'number' && typeof ev.vRelBefore === 'number' && typeof ev.vRelAfter === 'number') {
        const vErr = Math.abs(ev.vRelAfter + ev.restitution * ev.vRelBefore)
        if (vErr > Math.max(1e-3, 1e-2 * Math.abs(ev.vRelBefore))) impactErrors.push(`rebound err=${vErr.toExponential(1)}`)
      }
      if (typeof ev.energyBefore === 'number' && typeof ev.energyAfter === 'number') {
        const eTol = Math.max(1e-4, 1e-4 * Math.abs(ev.energyBefore))
        if (ev.energyAfter > ev.energyBefore + eTol) impactErrors.push(`energy gained +${(ev.energyAfter - ev.energyBefore).toExponential(1)} J`)
      }
    }
  }

  inspect(ctx.observe(state, ctx.params))
  for (let i = 0; i < 400; i++) {
    for (let s = 0; s < ctx.substeps; s++) state = ctx.step(state, ctx.params, dt / ctx.substeps)
    inspect(ctx.observe(state, ctx.params))
  }

  const out: IVerifiedCheck[] = []
  if (hasTension) out.push({ id: 'hybrid2d-rope-tension', group: 'domain', label: 'Unilateral rope tension T ≥ 0', expected: '≥ −1e-5 N', actual: `min T = ${minTension.toFixed(4)} N`, severity: minTension >= -1e-5 ? 'pass' : 'fail' })
  if (hasLength) out.push({ id: 'hybrid2d-rope-length', group: 'domain', label: 'Taut rope inextensibility |L − L₀|', expected: `≤ ${maxLenTol.toExponential(1)} m`, actual: `${maxLenErr.toExponential(2)} m`, severity: maxLenErr <= maxLenTol ? 'pass' : 'fail' })
  if (hasContactDist) out.push({ id: 'hybrid2d-nonpenetration', group: 'domain', label: 'Contact non-penetration d(t) ≥ 0', expected: '≥ −1e-3 m', actual: `min d = ${minDist.toExponential(2)} m`, severity: minDist >= -1e-3 ? 'pass' : 'fail' })
  if (hasEvents) out.push({ id: 'hybrid2d-impact-law', group: 'domain', label: 'Impact / rope-jerk laws (p, e, ΔE ≤ 0)', expected: '0 violations', actual: impactErrors.length === 0 ? 'all events valid' : [...new Set(impactErrors)].slice(0, 3).join('; '), severity: impactErrors.length === 0 ? 'pass' : 'fail' })
  if (hasFriction) {
    const fricOk = maxFricPower <= 1e-6 && maxStickViolation <= 0
    out.push({ id: 'hybrid2d-friction', group: 'domain', label: 'Coulomb friction (P_fr ≤ 0, stick cone)', expected: 'P ≤ 0, |F| ≤ μs|N|', actual: `max P=${maxFricPower.toExponential(1)} W${maxStickViolation > 0 ? `, cone+${maxStickViolation.toExponential(1)} N` : ''}`, severity: fricOk ? 'pass' : 'fail' })
  }
  return out
}
