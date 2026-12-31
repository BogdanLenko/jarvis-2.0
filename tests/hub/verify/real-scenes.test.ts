import { afterEach, describe, expect, it } from 'bun:test'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { verifySceneBundle } from '@/hub/workspace/verify'

let tempRoot = ''
afterEach(async () => { if (tempRoot) { await rm(tempRoot, { recursive: true, force: true }); tempRoot = '' } })

async function verifyCustom(name: string, manifestObj: Record<string, unknown>, physicsCode: string) {
  tempRoot = await mkdtemp(join(tmpdir(), 'jarvis-real-'))
  const dir = join(tempRoot, name); await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'manifest.json'), JSON.stringify(manifestObj))
  await writeFile(join(dir, 'physics.ts'), physicsCode)
  return verifySceneBundle(dir)
}

const DOUBLE_PENDULUM = `
export const meta = { title: 'Double Pendulum', integrator: 'RK4 (3 substeps)', substeps: 3, assumptions: ['Exact 2-DOF Euler-Lagrange'] }
export function positiveLength(p: Record<string, number>) { return Math.max(0.2, p.l1 ?? 1.2) }
export function doublePendulumDeriv(s: { t1: number; t2: number; w1: number; w2: number }, p: Record<string, number>) {
  const m1 = p.m1 ?? 1, m2 = p.m2 ?? 1, L1 = positiveLength(p), L2 = p.l2 ?? 1, g = p.g ?? 9.81
  const d = s.t1 - s.t2, sd = Math.sin(d), cd = Math.cos(d), denom = 2 * m1 + m2 - m2 * Math.cos(2 * d)
  const a1 = (-g * (2 * m1 + m2) * Math.sin(s.t1) - m2 * g * Math.sin(s.t1 - 2 * s.t2) - 2 * sd * m2 * (s.w2 * s.w2 * L2 + s.w1 * s.w1 * L1 * cd)) / (L1 * denom)
  const a2 = (2 * sd * (s.w1 * s.w1 * L1 * (m1 + m2) + g * (m1 + m2) * Math.cos(s.t1) + s.w2 * s.w2 * L2 * m2 * cd)) / (L2 * denom)
  return { t1: s.w1, t2: s.w2, w1: a1, w2: a2 }
}
export function init() { return { t1: 0.7, t2: 0.4, w1: 0, w2: 0 } }
export function step(s: { t1: number; t2: number; w1: number; w2: number }, p: Record<string, number>, dt: number) {
  const add = (a: typeof s, b: typeof s, k: number) => ({ t1: a.t1 + b.t1 * k, t2: a.t2 + b.t2 * k, w1: a.w1 + b.w1 * k, w2: a.w2 + b.w2 * k })
  const k1 = doublePendulumDeriv(s, p), k2 = doublePendulumDeriv(add(s, k1, 0.5 * dt), p)
  const k3 = doublePendulumDeriv(add(s, k2, 0.5 * dt), p), k4 = doublePendulumDeriv(add(s, k3, dt), p)
  return { t1: s.t1 + (dt / 6) * (k1.t1 + 2 * k2.t1 + 2 * k3.t1 + k4.t1), t2: s.t2 + (dt / 6) * (k1.t2 + 2 * k2.t2 + 2 * k3.t2 + k4.t2), w1: s.w1 + (dt / 6) * (k1.w1 + 2 * k2.w1 + 2 * k3.w1 + k4.w1), w2: s.w2 + (dt / 6) * (k1.w2 + 2 * k2.w2 + 2 * k3.w2 + k4.w2) }
}
export function observe(s: { t1: number; t2: number; w1: number; w2: number }, p: Record<string, number>) {
  const m1 = p.m1 ?? 1, m2 = p.m2 ?? 1, L1 = Math.sqrt(positiveLength(p) ** 2), L2 = p.l2 ?? 1, g = p.g ?? 9.81
  const x1 = L1 * Math.sin(s.t1), y1 = 2.5 - L1 * Math.cos(s.t1), vx1 = L1 * Math.cos(s.t1) * s.w1, vy1 = L1 * Math.sin(s.t1) * s.w1
  const x2 = x1 + L2 * Math.sin(s.t2), y2 = y1 - L2 * Math.cos(s.t2), vx2 = vx1 + L2 * Math.cos(s.t2) * s.w2, vy2 = vy1 + L2 * Math.sin(s.t2) * s.w2
  const ek = 0.5 * m1 * (vx1 * vx1 + vy1 * vy1) + 0.5 * m2 * (vx2 * vx2 + vy2 * vy2)
  const ep = m1 * g * L1 * (1 - Math.cos(s.t1)) + m2 * g * (L1 * (1 - Math.cos(s.t1)) + L2 * (1 - Math.cos(s.t2)))
  return { bodies: [{ id: 'b1', x: x1, y: y1, z: 0, vx: vx1, vy: vy1, vz: 0, mass: m1 }, { id: 'b2', x: x2, y: y2, z: 0, vx: vx2, vy: vy2, vz: 0, mass: m2, trail: true }], links: [{ id: 'r1', from: [0, 2.5, 0], to: [x1, y1, 0], rigidLength: L1 }, { id: 'r2', from: [x1, y1, 0], to: [x2, y2, 0], rigidLength: L2 }], metrics: { ek, ep } }
}
export const formulas = [{ title: 'Positive length', description: 'L1', formula: 'L_1 > 0', fnName: 'positiveLength' }, { title: 'Euler-Lagrange', description: '2-DOF', formula: '\\ddot\\theta', fnName: 'doublePendulumDeriv' }]
export const invariants = [{ label: 'Initial energy > 0', expected: '> 0 J', run: ({ init, observe, params }: { init: (p: Record<string, number>) => unknown; observe: (s: unknown, p: Record<string, number>) => { metrics: Record<string, number> }; params: Record<string, number> }) => { const e = (observe(init(params), params).metrics.ek ?? 0) + (observe(init(params), params).metrics.ep ?? 0); return { passed: e > 0, actual: e.toFixed(3) + ' J' } } }]`

const VERTICAL_SPRING = `
export const meta = { title: 'Vertical Spring (y_eq != 0)', integrator: 'RK4', substeps: 3 }
export function verticalAccel(y: number, p: Record<string, number>) { return -(p.k / p.mass) * (y - p.y0) - p.g }
export function init(p: Record<string, number>) { return { y: p.y0 - (p.mass * p.g) / p.k + 0.8, vy: 0 } }
export function step(s: { y: number; vy: number }, p: Record<string, number>, dt: number) {
  const k1y = s.vy, k1v = verticalAccel(s.y, p), k2y = s.vy + 0.5 * dt * k1v, k2v = verticalAccel(s.y + 0.5 * dt * k1y, p)
  const k3y = s.vy + 0.5 * dt * k2v, k3v = verticalAccel(s.y + 0.5 * dt * k2y, p), k4y = s.vy + dt * k3v, k4v = verticalAccel(s.y + dt * k3y, p)
  return { y: s.y + (dt / 6) * (k1y + 2 * k2y + 2 * k3y + k4y), vy: s.vy + (dt / 6) * (k1v + 2 * k2v + 2 * k3v + k4v) }
}
export function observe(s: { y: number; vy: number }, p: Record<string, number>) {
  return { bodies: [{ id: 'm', x: 0, y: s.y, z: 0, vx: 0, vy: s.vy, vz: 0, mass: p.mass, trail: true }], metrics: { ek: 0.5 * p.mass * s.vy * s.vy, ep: 0.5 * p.k * (s.y - p.y0) ** 2 + p.mass * p.g * s.y } }
}
export const formulas = [{ title: 'Vertical force', description: 'Hooke+g', formula: 'a=-(k/m)(y-y_0)-g', fnName: 'verticalAccel' }]
export const invariants = [{ label: 'Period T=2π√(m/k)', expected: '< 0.5%', run: ({ init, step, observe, params }: { init: (p: Record<string, number>) => unknown; step: (s: unknown, p: Record<string, number>, dt: number) => unknown; observe: (s: unknown, p: Record<string, number>) => { bodies: Array<{ y: number }> }; params: Record<string, number> }) => {
  const tExp = 2 * Math.PI * Math.sqrt(params.mass / params.k), yEq = params.y0 - (params.mass * params.g) / params.k
  let s = init(params); const dt = 0.004; let prev = observe(s, params).bodies[0]!.y - yEq; const cross: number[] = []
  for (let i = 1; i <= 2500; i++) { s = step(s, params, dt); const cur = observe(s, params).bodies[0]!.y - yEq; if (prev > 0 && cur <= 0) cross.push(i * dt - dt * (cur / (cur - prev))); prev = cur }
  const err = Math.abs((cross[cross.length - 1]! - cross[0]!) / (cross.length - 1) - tExp) / tExp * 100
  return { passed: err < 0.5, actual: err.toFixed(3) + '%' }
} }]`

const DRIVEN_OSCILLATOR = `
export const meta = { title: 'Driven Damped Oscillator', integrator: 'RK4', substeps: 3, conservative: false, forcingParams: ['f0'] }
export function drivenAccel(x: number, v: number, t: number, p: Record<string, number>) { return -(p.k / p.mass) * x - 2 * p.gamma * v + (p.f0 / p.mass) * Math.cos(p.omega * t) }
export function init() { return { x: 0.5, vx: 0, t: 0 } }
export function step(s: { x: number; vx: number; t: number }, p: Record<string, number>, dt: number) {
  const k1x = s.vx, k1v = drivenAccel(s.x, s.vx, s.t, p), k2x = s.vx + 0.5 * dt * k1v, k2v = drivenAccel(s.x + 0.5 * dt * k1x, k2x, s.t + 0.5 * dt, p)
  const k3x = s.vx + 0.5 * dt * k2v, k3v = drivenAccel(s.x + 0.5 * dt * k2x, k3x, s.t + 0.5 * dt, p), k4x = s.vx + dt * k3v, k4v = drivenAccel(s.x + dt * k3x, k4x, s.t + dt, p)
  return { x: s.x + (dt / 6) * (k1x + 2 * k2x + 2 * k3x + k4x), vx: s.vx + (dt / 6) * (k1v + 2 * k2v + 2 * k3v + k4v), t: s.t + dt }
}
export function observe(s: { x: number; vx: number }) { return { bodies: [{ id: 'm', x: s.x, y: 1, z: 0, vx: s.vx, vy: 0, vz: 0, mass: 1, trail: true }], metrics: { x: s.x } } }
export const formulas = [{ title: 'Driven ODE', description: 'Forced', formula: 'F_0\\cos(\\Omega t)', fnName: 'drivenAccel' }]
export const invariants = [{ label: 'Bounded amplitude', expected: '< 5 m', run: ({ init, step, observe, params }: { init: (p: Record<string, number>) => unknown; step: (s: unknown, p: Record<string, number>, dt: number) => unknown; observe: (s: unknown, p: Record<string, number>) => { bodies: Array<{ x: number }> }; params: Record<string, number> }) => { let s = init(params), maxX = 0; for (let i = 0; i < 1000; i++) { s = step(s, params, 0.01); maxX = Math.max(maxX, Math.abs(observe(s, params).bodies[0]!.x)) }; return { passed: maxX < 5, actual: maxX.toFixed(2) + ' m' } } }]`

const BOUNCING_BALL = `
export const meta = { title: 'Bouncing Ball', integrator: 'Euler+Bounce', substeps: 2, nonSmooth: true, conservative: false }
export function gravity(p: Record<string, number>) { return -(p.g ?? 9.81) }
export function init() { return { y: 3, vy: 0 } }
export function step(s: { y: number; vy: number }, p: Record<string, number>, dt: number) {
  let vy = s.vy + gravity(p) * dt, y = s.y + vy * dt
  if (y < 0) { y = -y * (p.restitution ?? 0.8); vy = -vy * (p.restitution ?? 0.8) }
  return { y, vy }
}
export function observe(s: { y: number; vy: number }) { return { bodies: [{ id: 'ball', x: 0, y: s.y, z: 0, vx: 0, vy: s.vy, vz: 0, mass: 1, trail: true }], metrics: { h: s.y } } }
export const formulas = [{ title: 'Gravity', description: 'Free fall', formula: 'a=-g', fnName: 'gravity' }]
export const invariants = [{ label: 'Non-negative height', expected: 'y >= 0', run: ({ init, step, observe, params }: { init: (p: Record<string, number>) => unknown; step: (s: unknown, p: Record<string, number>, dt: number) => unknown; observe: (s: unknown, p: Record<string, number>) => { bodies: Array<{ y: number }> }; params: Record<string, number> }) => { let s = init(params), minY = Infinity; for (let i = 0; i < 1000; i++) { s = step(s, params, 0.005); minY = Math.min(minY, observe(s, params).bodies[0]!.y) }; return { passed: minY >= -1e-9, actual: minY.toFixed(4) + ' m' } } }]`

describe('Real-world physics scenes through universal verifier', () => {
  it('double pendulum (exact 2-DOF RK4 + rigid links + positive-quantity mutation safety)', async () => {
    const m = { id: 'dp', title: 'DP', description: 'd', engine: 'custom', params: [{ id: 'm1', min: 0.5, max: 3, step: 0.1, value: 1 }, { id: 'm2', min: 0.5, max: 3, step: 0.1, value: 1 }, { id: 'l1', min: 0.5, max: 2, step: 0.1, value: 1.2 }, { id: 'l2', min: 0.5, max: 2, step: 0.1, value: 1.0 }, { id: 'g', min: 1, max: 20, step: 0.1, value: 9.81 }], toggles: [], metrics: [{ id: 't' }, { id: 'E' }, { id: 'ek' }, { id: 'ep' }], camera: { position: [0, 2, 6], target: [0, 1, 0] }, durationSec: 10 }
    const report = await verifyCustom('dp.scene', m, DOUBLE_PENDULUM)
    expect(report.status).toBe('pass')
    expect(report.checks.find((c) => c.id === 'links')?.severity).toBe('pass')
    expect(report.checks.find((c) => c.id === 'convergence')?.severity).toBe('pass')
    expect(report.checks.find((c) => c.id === 'binding')?.severity).toBe('pass')
  })
  it('vertical spring under gravity (y_eq = y0 - mg/k != 0)', async () => {
    const m = { id: 'vs', title: 'VS', description: 'd', engine: 'custom', params: [{ id: 'k', min: 2, max: 30, step: 1, value: 10 }, { id: 'mass', min: 0.2, max: 5, step: 0.1, value: 1.5 }, { id: 'y0', min: 4, max: 10, step: 0.5, value: 6 }, { id: 'g', min: 1, max: 20, step: 0.1, value: 9.81 }], toggles: [], metrics: [{ id: 't' }, { id: 'E' }, { id: 'ek' }, { id: 'ep' }], camera: { position: [4, 4, 4], target: [0, 4, 0] }, durationSec: 10 }
    const report = await verifyCustom('vs.scene', m, VERTICAL_SPRING)
    expect(report.status).toBe('pass')
    expect(report.checks.find((c) => c.id === 'energy')?.actual).toContain('T,')
    expect(report.checks.find((c) => c.id === 'ep-vel-indep')?.severity).toBe('pass')
    expect(report.checks.find((c) => c.id === 'convergence')?.severity).toBe('pass')
  })
  it('driven damped oscillator (non-conservative -> explicit WARN + RK4 pass)', async () => {
    const m = { id: 'do', title: 'DO', description: 'd', engine: 'custom', params: [{ id: 'k', min: 1, max: 20, step: 1, value: 9 }, { id: 'mass', min: 0.5, max: 3, step: 0.1, value: 1 }, { id: 'gamma', min: 0, max: 1, step: 0.05, value: 0.15 }, { id: 'f0', min: 0, max: 5, step: 0.1, value: 1.2 }, { id: 'omega', min: 0.5, max: 6, step: 0.1, value: 2.2 }], toggles: [], camera: { position: [4, 2, 4], target: [0, 1, 0] }, durationSec: 10 }
    const report = await verifyCustom('do.scene', m, DRIVEN_OSCILLATOR)
    expect(report.status).toBe('warn')
    expect(report.checks.find((c) => c.id === 'convergence')?.severity).toBe('pass')
    expect(report.checks.find((c) => c.id === 'energy')?.severity).toBe('warn')
  })
  it('bouncing ball with restitution (non-smooth -> explicit WARN, no false FAIL)', async () => {
    const m = { id: 'bb', title: 'BB', description: 'd', engine: 'custom', params: [{ id: 'g', min: 1, max: 20, step: 0.1, value: 9.81 }, { id: 'restitution', min: 0.2, max: 0.98, step: 0.02, value: 0.8 }], toggles: [], camera: { position: [4, 2, 4], target: [0, 1, 0] }, durationSec: 10 }
    const report = await verifyCustom('bb.scene', m, BOUNCING_BALL)
    expect(report.status).toBe('warn')
    expect(report.checks.find((c) => c.id === 'convergence')?.severity).toBe('warn')
    expect(report.checks.find((c) => c.id === 'finite')?.severity).toBe('pass')
    expect(report.checks.find((c) => c.id === 'binding')?.severity).toBe('pass')
  })
})
