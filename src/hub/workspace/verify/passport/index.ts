import type { IVerifiedCheck } from '../verify-types'
import { validateCircuitPassport } from './circuit-passport'
import { validateScenePassport } from './scene-passport'

export {
  buildPassportCliReport,
  CIRCUIT_KINDS,
  validateCircuitFile,
  validateCircuitPassport,
  type ICircuitPassport,
  type ICircuitPassportComponent,
  type ICircuitPassportConnection,
  type TCircuitComponentKind,
} from './circuit-passport'
export {
  Hybrid2dDomainEnum,
  isHybrid2dDomain,
  isScene3dDomain,
  Scene3dDomainEnum,
  validateScenePassport,
  type IScenePassport,
  type IScenePassportAmbiguity,
  type IScenePassportBody,
  type IScenePassportConstraint,
  type IScenePassportContact,
  type IScenePassportField,
  type THybrid2dDomain,
  type TScene3dDomain,
  type TScenePassportDomain,
} from './scene-passport'

export function validateUniversalPassport(raw: unknown): IVerifiedCheck {
  if (raw && typeof raw === 'object' && !Array.isArray(raw) && (raw as { domain?: unknown }).domain === 'circuit') {
    return validateCircuitPassport(raw)
  }
  return validateScenePassport(raw)
}
