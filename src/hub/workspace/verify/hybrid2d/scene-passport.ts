import type { IVerifiedCheck } from '../verify-types'

export const Hybrid2dDomainEnum = {
  Rigid2d: 'rigid_2d',
  Particles2d: 'particles_2d',
  Pulley2d: 'pulley_2d',
  Hybrid2d: 'hybrid_2d',
} as const

export type THybrid2dDomain = (typeof Hybrid2dDomainEnum)[keyof typeof Hybrid2dDomainEnum]

export interface IScenePassportBody {
  id: string
  shape: 'point' | 'box' | 'disk' | 'plane' | 'wedge'
  mass: number | null
  pos: [number, number]
  vel: [number, number]
  fixed: boolean
  props?: { w?: number; h?: number; r?: number; angle?: number }
}

export interface IScenePassportConstraint {
  id: string
  type: 'rope' | 'rod' | 'pulley' | 'spring'
  anchors: string[]
  length: number | null
  unilateral: boolean
  pulleyType?: 'fixed' | 'movable'
  stiffness?: number
}

export interface IScenePassportContact {
  pair: [string, string]
  restitution: number | null
  muStatic?: number | null
  muKinetic?: number | null
}

export interface IScenePassportAmbiguity {
  field: string
  question: string
  defaultAssumption: string
}

export interface IScenePassport {
  domain: THybrid2dDomain
  gravity: [number, number]
  bodies: IScenePassportBody[]
  constraints: IScenePassportConstraint[]
  contacts: IScenePassportContact[]
  phases?: string[]
  ambiguities: IScenePassportAmbiguity[]
  units: 'SI'
}

const VALID_DOMAINS = new Set<string>(Object.values(Hybrid2dDomainEnum))

export function isHybrid2dDomain(domain?: string): boolean {
  return typeof domain === 'string' && VALID_DOMAINS.has(domain)
}

export function validateScenePassport(raw: unknown): IVerifiedCheck {
  const errors: string[] = []
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { id: 'hybrid2d-passport', group: 'domain', label: 'ScenePassport schema & assumptions', expected: 'valid SI passport', actual: 'not an object', severity: 'fail' }
  }
  const p = raw as Partial<IScenePassport>
  if (!isHybrid2dDomain(p.domain)) errors.push(`invalid domain "${String(p.domain)}"`)
  if (p.units !== 'SI') errors.push(`units must be "SI" (got "${String(p.units)}")`)
  if (!Array.isArray(p.gravity) || p.gravity.length !== 2 || !p.gravity.every((v) => typeof v === 'number' && Number.isFinite(v))) {
    errors.push('gravity must be [gx, gy]')
  }
  const bodies = Array.isArray(p.bodies) ? p.bodies : []
  if (bodies.length === 0) errors.push('bodies[] must not be empty')
  for (const b of bodies) {
    if (!b.fixed && (typeof b.mass !== 'number' || !Number.isFinite(b.mass) || b.mass <= 0)) {
      errors.push(`body "${b.id}": unresolved or non-positive mass (${String(b.mass)})`)
    }
  }
  const constraints = Array.isArray(p.constraints) ? p.constraints : []
  for (const c of constraints) {
    if ((c.type === 'rope' || c.type === 'rod') && (typeof c.length !== 'number' || !Number.isFinite(c.length) || c.length <= 0)) {
      errors.push(`constraint "${c.id}": unresolved or non-positive length`)
    }
  }
  const contacts = Array.isArray(p.contacts) ? p.contacts : []
  for (const ct of contacts) {
    const label = `${ct.pair?.[0] ?? '?'}-${ct.pair?.[1] ?? '?'}`
    if (typeof ct.restitution === 'number' && (ct.restitution < 0 || ct.restitution > 1)) {
      errors.push(`contact ${label}: restitution ${ct.restitution} outside [0, 1]`)
    }
    if (typeof ct.muStatic === 'number' && ct.muStatic < 0) errors.push(`contact ${label}: muStatic < 0`)
    if (typeof ct.muKinetic === 'number' && ct.muKinetic < 0) errors.push(`contact ${label}: muKinetic < 0`)
    if (typeof ct.muStatic === 'number' && typeof ct.muKinetic === 'number' && ct.muStatic < ct.muKinetic) {
      errors.push(`contact ${label}: muStatic < muKinetic`)
    }
  }
  return {
    id: 'hybrid2d-passport',
    group: 'domain',
    label: 'ScenePassport schema & assumptions',
    expected: 'valid SI passport, 0 unresolved nulls',
    actual: errors.length === 0 ? `${bodies.length} bodies, ${constraints.length} constraints OK` : errors.join('; '),
    severity: errors.length === 0 ? 'pass' : 'fail',
  }
}
