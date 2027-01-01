import { describe, expect, it } from 'bun:test'
import {
  adaptBlackburnState,
  computeEffectiveLengths,
  createInitialBlackburnState,
  evaluateBlackburnRegime,
  sampleBlackburn,
  stepBlackburnRk4,
  type IBlackburnParams,
} from '../../web/src/features/lab/scene/engine/blackburn-physics'
import { classifyParamChange, paramsEqual } from '../../web/src/features/lab/scene/timeline/live-params'
import type { ISceneManifest } from '../../web/src/store/workspace-types'
import { buildBlackburnLogicDoc, runBlackburnSelfCheck } from '../../web/src/features/lab/logic/blackburn'

describe('Blackburn 3D Lagrangian physics & deterministic invariants', () => {
  it('computes effective lengths and axis-swap flag accurately', () => {
    const r15 = computeEffectiveLengths(1.5)
    expect(Math.sqrt(r15.lz / r15.lx)).toBeCloseTo(1.5, 6)
    expect(r15.isSwapped).toBe(false)

    const r075 = computeEffectiveLengths(0.75)
    expect(Math.sqrt(r075.lz / r075.lx)).toBeCloseTo(0.75, 6)
    expect(r075.isSwapped).toBe(true)
  })

  it('conserves 3D Ek = 0.5*m*(vx^2+vy^2+vz^2) and lower string length for both r>=1 and r<1', () => {
    for (const ratio of [1.5, 1.0, 0.75, 2.0]) {
      const params: IBlackburnParams = { ratio, speed: 1.0, damping: 0, gravity: 9.81, noise: 0, mass: 1.4, phase: 45 }
      let state = createInitialBlackburnState(params)
      const first = sampleBlackburn(state, params)
      const e0 = first.ek + first.ep
      let eMin = e0
      let eMax = e0
      for (let i = 0; i < 2000; i++) {
        state = stepBlackburnRk4(state, params, 0.005)
        const s = sampleBlackburn(state, params)
        const eTotal = s.ek + s.ep
        if (eTotal < eMin) eMin = eTotal
        if (eTotal > eMax) eMax = eTotal
        const ek3d = 0.5 * params.mass * (s.vx * s.vx + s.vy * s.vy + s.vz * s.vz)
        expect(Math.abs(s.ek - ek3d)).toBeLessThan(1e-10)
        const stringLen = Math.hypot(s.x - s.knotX, s.y - s.knotY, s.z - s.knotZ)
        expect(Math.abs(stringLen - s.stringLength)).toBeLessThan(1e-10)
      }
      expect(((eMax - eMin) / e0) * 100).toBeLessThan(0.01)
    }
  })

  it('passes all 6+1 deterministic invariants across ratios', () => {
    for (const ratio of [1.5, 1.0, 0.75, 2.0]) {
      const params: IBlackburnParams = { ratio, speed: 1.0, damping: 0.005, gravity: 9.81, noise: 0, mass: 1.2, phase: 45 }
      const checks = runBlackburnSelfCheck(params)
      expect(checks.length).toBeGreaterThanOrEqual(ratio === 1.5 ? 7 : 6)
      for (const check of checks) {
        expect(check.passed, `${ratio}: ${check.label} (${check.actual} vs ${check.expected})`).toBe(true)
      }
    }
  })

  it('flags angular applicability regimes accurately', () => {
    expect(evaluateBlackburnRegime((10 * Math.PI) / 180, 0).level).toBe('ok')
    expect(evaluateBlackburnRegime((18 * Math.PI) / 180, 0).level).toBe('warn')
    expect(evaluateBlackburnRegime(0, (28 * Math.PI) / 180).level).toBe('danger')
  })

  it('builds single-source-of-truth logic doc with live runtime sourceCode and constants', () => {
    const params: IBlackburnParams = { ratio: 1.5, speed: 1.0, damping: 0.005, gravity: 9.81, noise: 0, mass: 1.2, phase: 45 }
    const doc = buildBlackburnLogicDoc(params, runBlackburnSelfCheck(params), (18 * Math.PI) / 180)
    expect(doc.runtimeMeta?.integrator).toContain('RK4')
    expect(doc.runtimeMeta?.regime?.level).toBe('warn')
    expect(doc.steps.every((step) => Boolean(step.sourceCode && step.sourceCode.length > 20))).toBe(true)
    expect(doc.steps.some((step) => step.sourceCode?.includes('blackburnDerivatives'))).toBe(true)
  })

  it('adapts Blackburn phase live without resetting t, phi, omegaZ, or X-mode energy', () => {
    const prev: IBlackburnParams = { ratio: 1.5, speed: 1.0, damping: 0, gravity: 9.81, noise: 0, mass: 1.2, phase: 45 }
    const next: IBlackburnParams = { ...prev, phase: 110 }
    let state = createInitialBlackburnState(prev)
    for (let i = 0; i < 40; i++) state = stepBlackburnRk4(state, prev, 0.01)
    const { lx } = computeEffectiveLengths(next.ratio)
    const wx = Math.sqrt(next.gravity / lx)
    const eBefore = 0.5 * (state.omegaX * state.omegaX + wx * wx * state.theta * state.theta)
    const adapted = adaptBlackburnState(state, prev, next)
    const eAfter = 0.5 * (adapted.omegaX * adapted.omegaX + wx * wx * adapted.theta * adapted.theta)
    expect(adapted.t).toBe(state.t)
    expect(adapted.phi).toBe(state.phi)
    expect(adapted.omegaZ).toBe(state.omegaZ)
    expect(eAfter).toBeCloseTo(eBefore, 10)
    expect(adapted.theta).not.toBeCloseTo(state.theta, 4)
  })

  it('classifies live parameter changes cleanly across adapter and reset flags', () => {
    const makeManifest = (resets?: boolean): ISceneManifest => ({
      id: 'm', title: 'm', description: '', engine: 'custom', toggles: [], metrics: [],
      camera: { position: [0, 0, 1], target: [0, 0, 0] }, durationSec: 1,
      params: [{ id: 'e', label: 'e', min: 0, max: 0.9, step: 0.05, value: 0.2, ...(typeof resets === 'boolean' ? { resetsTrajectory: resets } : {}) }],
    })
    expect(paramsEqual({ e: 0.2 }, { e: 0.2000001 })).toBe(true)
    expect(classifyParamChange({ e: 0.2 }, { e: 0.5 }, makeManifest(true), { hasParamAdapter: true })).toBe('adapt')
    expect(classifyParamChange({ e: 0.2 }, { e: 0.5 }, makeManifest(true), { hasParamAdapter: false })).toBe('reset')
    expect(classifyParamChange({ e: 0.2 }, { e: 0.5 }, makeManifest(false), { hasParamAdapter: false })).toBe('none')
    expect(classifyParamChange({ e: 0.2 }, { e: 0.5 }, makeManifest(undefined), { hasParamAdapter: false })).toBe('none')
  })
})
