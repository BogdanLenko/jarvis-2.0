export {
  adaptBlackburnState,
  BLACKBURN_CONSTANTS,
  blackburnDerivatives,
  computeEffectiveLengths,
  createInitialBlackburnState,
  evaluateBlackburnRegime,
  sampleBlackburn,
  stepBlackburnRk4,
  type IBlackburnParams,
  type IBlackburnRegime,
  type IBlackburnSample,
  type IBlackburnState,
} from '@/features/lab/scene/engine/blackburn-physics'
export {
  buildBlackburnRig,
  readScenePalette,
  type IBlackburnRig,
  type IScenePalette,
} from '@/features/lab/scene/engine/three-scene-builder'
export { createTrailBuffer, type ITrailBuffer } from '@/features/lab/scene/engine/trail-buffer'
