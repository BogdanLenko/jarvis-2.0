import { isHybrid2dDomain, runHybrid2dPhysicsChecks } from '../hybrid2d'
import type { IVerifiedCheck } from '../verify-types'
import { runEmChecks, runQuantumChecks } from './em-quantum-checks'
import { runOrbitalChecks, runRigidBodyChecks } from './orbital-rigid-checks'

export const PhysicsDomainEnum = {
  Mechanics: 'mechanics',
  Orbital: 'orbital',
  Em: 'em',
  RigidBody: 'rigid_body',
  Quantum: 'quantum',
  Rigid2d: 'rigid_2d',
  Particles2d: 'particles_2d',
  Pulley2d: 'pulley_2d',
  Hybrid2d: 'hybrid_2d',
} as const

export type TPhysicsDomain = (typeof PhysicsDomainEnum)[keyof typeof PhysicsDomainEnum]

export interface IDomainBody {
  id: string; x: number; y: number; z?: number
  vx?: number; vy?: number; vz?: number; mass?: number
  quat?: unknown; quaternion?: unknown
}

export interface IDomainObs {
  bodies: IDomainBody[]
  shapes?: Array<{ id?: string; quat?: unknown; quaternion?: unknown }>
  metrics: Record<string, number>
}

export interface IDomainCheckContext {
  init: (p: Record<string, number>) => unknown
  step: (s: unknown, p: Record<string, number>, dt: number) => unknown
  observe: (s: unknown, p: Record<string, number>) => IDomainObs
  params: Record<string, number>
  substeps: number
  conservative?: boolean
}

export function runDomainProfileChecks(domain: string | undefined, ctx: IDomainCheckContext): IVerifiedCheck[] {
  if (!domain || domain === PhysicsDomainEnum.Mechanics) return []
  if (isHybrid2dDomain(domain)) {
    return runHybrid2dPhysicsChecks({
      init: ctx.init, step: ctx.step, observe: ctx.observe,
      params: ctx.params, substeps: ctx.substeps,
    })
  }
  switch (domain) {
    case PhysicsDomainEnum.Orbital:
      return runOrbitalChecks(ctx)
    case PhysicsDomainEnum.RigidBody:
      return runRigidBodyChecks(ctx)
    case PhysicsDomainEnum.Em:
      return runEmChecks(ctx)
    case PhysicsDomainEnum.Quantum:
      return runQuantumChecks(ctx)
    default:
      return [{
        id: 'domain-profile',
        group: 'domain',
        label: `Domain profile "${domain}"`,
        expected: Object.values(PhysicsDomainEnum).join(', '),
        actual: `unrecognized profile "${domain}"`,
        severity: 'warn',
      }]
  }
}
