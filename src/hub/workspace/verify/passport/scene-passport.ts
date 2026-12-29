import type { IVerifiedCheck } from '../verify-types'

export const Hybrid2dDomainEnum = {
  Rigid2d: 'rigid_2d',
  Particles2d: 'particles_2d',
  Pulley2d: 'pulley_2d',
  Hybrid2d: 'hybrid_2d',
} as const

export const Scene3dDomainEnum = {
  Mechanics: 'mechanics',
  Orbital: 'orbital',
  Em: 'em',
  RigidBody: 'rigid_body',
  Quantum: 'quantum',
  Waves: 'waves',
  Thermo: 'thermo',
  Relativity: 'relativity',
} as const

export type THybrid2dDomain = (typeof Hybrid2dDomainEnum)[keyof typeof Hybrid2dDomainEnum]
export type TScene3dDomain = (typeof Scene3dDomainEnum)[keyof typeof Scene3dDomainEnum]
export type TScenePassportDomain = THybrid2dDomain | TScene3dDomain

export interface IScenePassportBody {
  id: string
  shape: 'point' | 'box' | 'disk' | 'sphere' | 'cylinder' | 'plane' | 'wedge'
  mass: number | null
  pos: [number, number] | [number, number, number]
  vel: [number, number] | [number, number, number]
  fixed: boolean
  props?: { w?: number; h?: number; d?: number; r?: number; angle?: number }
}

export interface IScenePassportConstraint {
  id: string
  type: 'rope' | 'rod' | 'pulley' | 'spring' | 'hinge' | 'rail'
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

export interface IScenePassportField {
  id: string
  kind: 'gravity' | 'electric' | 'magnetic' | 'potential' | 'custom'
  value: number | number[] | null
  unit?: string
}

export interface IScenePassportAmbiguity {
  field: string
  question: string
  defaultAssumption: string
}

export interface IScenePassport {
  domain: TScenePassportDomain
  gravity?: [number, number] | [number, number, number]
  bodies: IScenePassportBody[]
  constraints: IScenePassportConstraint[]
  contacts: IScenePassportContact[]
  fields?: IScenePassportField[]
  phases?: string[]
  ambiguities: IScenePassportAmbiguity[]
  units: 'SI'
}

const HYBRID_2D_SET = new Set<string>(Object.values(Hybrid2dDomainEnum))
const SCENE_3D_SET = new Set<string>(Object.values(Scene3dDomainEnum))

export function isHybrid2dDomain(domain?: string): boolean {
  return typeof domain === 'string' && HYBRID_2D_SET.has(domain)
}

export function isScene3dDomain(domain?: string): boolean {
  return typeof domain === 'string' && SCENE_3D_SET.has(domain)
}

function isFiniteVec(val: unknown, len: 2 | 3): boolean {
  return Array.isArray(val) && val.length === len && val.every((item) => typeof item === 'number' && Number.isFinite(item))
}

export function validateScenePassport(raw: unknown): IVerifiedCheck {
  const errors: string[] = []
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { id: 'scene-passport', group: 'domain', label: 'ScenePassport schema & assumptions', expected: 'valid SI passport', actual: 'not an object', severity: 'fail' }
  }
  const p = raw as Partial<IScenePassport>
  const is2d = isHybrid2dDomain(p.domain)
  const is3d = isScene3dDomain(p.domain)
  const checkId = is2d ? 'hybrid2d-passport' : 'scene-passport'
  if (!is2d && !is3d) errors.push(`invalid domain "${String(p.domain)}"`)
  if (p.units !== 'SI') errors.push(`units must be "SI" (got "${String(p.units)}")`)
  if (is2d && !isFiniteVec(p.gravity, 2)) errors.push('gravity must be [gx, gy]')
  if (is3d && p.gravity !== undefined && !isFiniteVec(p.gravity, 3)) errors.push('3D gravity must be [gx, gy, gz]')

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
    if (typeof ct.restitution === 'number' && (ct.restitution < 0 || ct.restitution > 1)) errors.push(`contact ${label}: restitution ${ct.restitution} outside [0, 1]`)
    if (typeof ct.muStatic === 'number' && ct.muStatic < 0) errors.push(`contact ${label}: muStatic < 0`)
    if (typeof ct.muKinetic === 'number' && ct.muKinetic < 0) errors.push(`contact ${label}: muKinetic < 0`)
    if (typeof ct.muStatic === 'number' && typeof ct.muKinetic === 'number' && ct.muStatic < ct.muKinetic) errors.push(`contact ${label}: muStatic < muKinetic`)
  }
  for (const f of Array.isArray(p.fields) ? p.fields : []) {
    if (f.value === null || f.value === undefined) errors.push(`field "${f.id}": unresolved value`)
    else if (Array.isArray(f.value) && !f.value.every((n) => typeof n === 'number' && Number.isFinite(n))) errors.push(`field "${f.id}": non-finite vector`)
    else if (typeof f.value === 'number' && !Number.isFinite(f.value)) errors.push(`field "${f.id}": non-finite value`)
  }
  return {
    id: checkId,
    group: 'domain',
    label: 'ScenePassport schema & assumptions',
    expected: 'valid SI passport, 0 unresolved nulls',
    actual: errors.length === 0 ? `${bodies.length} bodies, ${constraints.length} constraints OK` : errors.join('; '),
    severity: errors.length === 0 ? 'pass' : 'fail',
  }
}
