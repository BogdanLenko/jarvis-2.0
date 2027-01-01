export interface IBlackburnState { theta: number; phi: number; omegaX: number; omegaZ: number; t: number }
export interface IBlackburnParams { ratio: number; speed: number; damping: number; gravity: number; noise: number; mass: number; phase?: number }
export interface IBlackburnRegime { level: 'ok' | 'warn' | 'danger'; maxAngleDeg: number; periodShiftPct: number; messageKey: 'regime.linear' | 'regime.nonlinear' | 'regime.extreme' }
export interface IBlackburnSample {
  x: number; y: number; z: number; vx: number; vy: number; vz: number
  ax: number; ay: number; az: number; ek: number; ep: number
  lx: number; lz: number; knotX: number; knotY: number; knotZ: number
  thetaDeg: number; phiDeg: number; stringLength: number
}

export const BLACKBURN_CONSTANTS = {
  frameTop: 3.10, baseLength: 2.40, targetAmp: 0.52, maxInitAngleRad: 0.24,
  rk4Substeps: 3, integrator: 'RK4 (3 substeps/frame)', warnAngleDeg: 15, dangerAngleDeg: 25,
} as const

export function computeEffectiveLengths(ratio: number): { lx: number; lz: number; lUpper: number; isSwapped: boolean } {
  const r = Math.max(0.4, Math.min(3.0, ratio))
  if (r >= 1) {
    const lz = BLACKBURN_CONSTANTS.baseLength
    const lx = lz / (r * r)
    return { lx, lz, lUpper: lz - lx, isSwapped: false }
  }
  const lx = BLACKBURN_CONSTANTS.baseLength
  const lz = lx * r * r
  return { lx, lz, lUpper: lx - lz, isSwapped: true }
}

export function evaluateBlackburnRegime(thetaRad: number, phiRad: number): IBlackburnRegime {
  const maxRad = Math.max(Math.abs(thetaRad), Math.abs(phiRad))
  const maxAngleDeg = (maxRad * 180) / Math.PI
  const periodShiftPct = ((maxRad * maxRad) / 16) * 100
  if (maxAngleDeg >= BLACKBURN_CONSTANTS.dangerAngleDeg) return { level: 'danger', maxAngleDeg, periodShiftPct, messageKey: 'regime.extreme' }
  if (maxAngleDeg >= BLACKBURN_CONSTANTS.warnAngleDeg) return { level: 'warn', maxAngleDeg, periodShiftPct, messageKey: 'regime.nonlinear' }
  return { level: 'ok', maxAngleDeg, periodShiftPct, messageKey: 'regime.linear' }
}

export function createInitialBlackburnState(params?: Partial<IBlackburnParams>): IBlackburnState {
  const ratio = params?.ratio ?? 1.5
  const g = Math.max(0.5, params?.gravity ?? 9.81)
  const phaseDeg = params?.phase ?? 45
  const { lx, lz } = computeEffectiveLengths(ratio)
  const theta0 = Math.asin(Math.min(BLACKBURN_CONSTANTS.maxInitAngleRad, BLACKBURN_CONSTANTS.targetAmp / lx))
  const phi0 = Math.asin(Math.min(BLACKBURN_CONSTANTS.maxInitAngleRad, BLACKBURN_CONSTANTS.targetAmp / lz))
  const wx = Math.sqrt(g / lx)
  const wz = Math.sqrt(g / lz)
  const delta = (phaseDeg * Math.PI) / 180
  return { theta: theta0 * Math.sin(delta), omegaX: theta0 * wx * Math.cos(delta), phi: 0, omegaZ: phi0 * wz, t: 0 }
}

export function adaptBlackburnState(state: IBlackburnState, prev: IBlackburnParams, next: IBlackburnParams): IBlackburnState {
  const deltaDeg = (next.phase ?? 45) - (prev.phase ?? 45)
  if (Math.abs(deltaDeg) <= 1e-6) return state
  const { lx } = computeEffectiveLengths(next.ratio)
  const wx = Math.sqrt(Math.max(0.5, next.gravity) / lx)
  const deltaRad = (deltaDeg * Math.PI) / 180
  const cosD = Math.cos(deltaRad)
  const sinD = Math.sin(deltaRad)
  const scaledOmegaX = state.omegaX / wx
  return {
    ...state,
    theta: state.theta * cosD + scaledOmegaX * sinD,
    omegaX: (-state.theta * sinD + scaledOmegaX * cosD) * wx,
  }
}

export function blackburnDerivatives(
  theta: number, phi: number, omegaX: number, omegaZ: number, params: IBlackburnParams,
): { dTheta: number; dPhi: number; dOmegaX: number; dOmegaZ: number } {
  const g = Math.max(0.5, params.gravity)
  const { lx, lz, lUpper, isSwapped } = computeEffectiveLengths(params.ratio)
  const drag = 2 * Math.max(0, params.damping)
  const alpha = isSwapped ? phi : theta
  const beta = isSwapped ? theta : phi
  const dAlpha = isSwapped ? omegaZ : omegaX
  const dBeta = isSwapped ? omegaX : omegaZ
  const lLower = isSwapped ? lz : lx
  const radius = lUpper + lLower * Math.cos(alpha)
  const ddAlpha = -(g / lLower) * Math.sin(alpha) * Math.cos(beta) - (radius / lLower) * Math.sin(alpha) * dBeta * dBeta - drag * dAlpha
  const ddBeta = -(g / radius) * Math.sin(beta) + ((2 * lLower * Math.sin(alpha)) / radius) * dAlpha * dBeta - drag * dBeta
  return isSwapped
    ? { dTheta: omegaX, dPhi: omegaZ, dOmegaX: ddBeta, dOmegaZ: ddAlpha }
    : { dTheta: omegaX, dPhi: omegaZ, dOmegaX: ddAlpha, dOmegaZ: ddBeta }
}

export function stepBlackburnRk4(state: IBlackburnState, params: IBlackburnParams, dt: number): IBlackburnState {
  const h = dt * Math.max(0.1, params.speed)
  const k1 = blackburnDerivatives(state.theta, state.phi, state.omegaX, state.omegaZ, params)
  const k2 = blackburnDerivatives(state.theta + 0.5 * h * k1.dTheta, state.phi + 0.5 * h * k1.dPhi, state.omegaX + 0.5 * h * k1.dOmegaX, state.omegaZ + 0.5 * h * k1.dOmegaZ, params)
  const k3 = blackburnDerivatives(state.theta + 0.5 * h * k2.dTheta, state.phi + 0.5 * h * k2.dPhi, state.omegaX + 0.5 * h * k2.dOmegaX, state.omegaZ + 0.5 * h * k2.dOmegaZ, params)
  const k4 = blackburnDerivatives(state.theta + h * k3.dTheta, state.phi + h * k3.dPhi, state.omegaX + h * k3.dOmegaX, state.omegaZ + h * k3.dOmegaZ, params)
  const kickScale = params.noise > 0 ? params.noise * Math.sqrt(h) * 0.25 : 0
  const kickX = kickScale > 0 ? (Math.random() - 0.5) * 2 * kickScale : 0
  const kickZ = kickScale > 0 ? (Math.random() - 0.5) * 2 * kickScale : 0
  return {
    theta: state.theta + (h / 6) * (k1.dTheta + 2 * k2.dTheta + 2 * k3.dTheta + k4.dTheta),
    phi: state.phi + (h / 6) * (k1.dPhi + 2 * k2.dPhi + 2 * k3.dPhi + k4.dPhi),
    omegaX: state.omegaX + (h / 6) * (k1.dOmegaX + 2 * k2.dOmegaX + 2 * k3.dOmegaX + k4.dOmegaX) + kickX,
    omegaZ: state.omegaZ + (h / 6) * (k1.dOmegaZ + 2 * k2.dOmegaZ + 2 * k3.dOmegaZ + k4.dOmegaZ) + kickZ,
    t: state.t + h,
  }
}

export function sampleBlackburn(state: IBlackburnState, params: IBlackburnParams): IBlackburnSample {
  const g = Math.max(0.5, params.gravity)
  const { lx, lz, lUpper, isSwapped } = computeEffectiveLengths(params.ratio)
  const d = blackburnDerivatives(state.theta, state.phi, state.omegaX, state.omegaZ, params)
  const alpha = isSwapped ? state.phi : state.theta
  const beta = isSwapped ? state.theta : state.phi
  const dAlpha = isSwapped ? state.omegaZ : state.omegaX
  const dBeta = isSwapped ? state.omegaX : state.omegaZ
  const ddAlpha = isSwapped ? d.dOmegaZ : d.dOmegaX
  const ddBeta = isSwapped ? d.dOmegaX : d.dOmegaZ
  const lLower = isSwapped ? lz : lx
  const lTotal = lUpper + lLower
  const radius = lUpper + lLower * Math.cos(alpha)
  const dR = -lLower * Math.sin(alpha) * dAlpha
  const ddR = -lLower * (Math.cos(alpha) * dAlpha * dAlpha + Math.sin(alpha) * ddAlpha)

  const knotA = 0
  const knotB = lUpper * Math.sin(beta)
  const knotY = BLACKBURN_CONSTANTS.frameTop - lUpper * Math.cos(beta)
  const posA = lLower * Math.sin(alpha)
  const posB = radius * Math.sin(beta)
  const y = BLACKBURN_CONSTANTS.frameTop - radius * Math.cos(beta)
  const velA = lLower * Math.cos(alpha) * dAlpha
  const velB = dR * Math.sin(beta) + radius * Math.cos(beta) * dBeta
  const vy = -dR * Math.cos(beta) + radius * Math.sin(beta) * dBeta
  const accA = lLower * (Math.cos(alpha) * ddAlpha - Math.sin(alpha) * dAlpha * dAlpha)
  const accB = ddR * Math.sin(beta) + 2 * dR * Math.cos(beta) * dBeta - radius * Math.sin(beta) * dBeta * dBeta + radius * Math.cos(beta) * ddBeta
  const ay = -ddR * Math.cos(beta) + 2 * dR * Math.sin(beta) * dBeta + radius * Math.cos(beta) * dBeta * dBeta + radius * Math.sin(beta) * ddBeta

  const ek = 0.5 * params.mass * (velA * velA + vy * vy + velB * velB)
  const ep = params.mass * g * (lTotal - radius * Math.cos(beta))
  return {
    x: isSwapped ? posB : posA, y, z: isSwapped ? posA : posB,
    vx: isSwapped ? velB : velA, vy, vz: isSwapped ? velA : velB,
    ax: isSwapped ? accB : accA, ay, az: isSwapped ? accA : accB,
    ek, ep, lx, lz,
    knotX: isSwapped ? knotB : knotA, knotY, knotZ: isSwapped ? knotA : knotB,
    thetaDeg: (state.theta * 180) / Math.PI, phiDeg: (state.phi * 180) / Math.PI, stringLength: lLower,
  }
}
