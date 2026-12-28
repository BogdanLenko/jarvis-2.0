import { afterEach, describe, expect, it } from 'bun:test'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { verifySceneBundle } from '@/hub/workspace/verify'

let tempRoot = ''
afterEach(async () => { if (tempRoot) { await rm(tempRoot, { recursive: true, force: true }); tempRoot = '' } })

const MANIFEST = JSON.stringify({
  id: 'edge', title: 'Edge Case', description: 'Test', engine: 'custom',
  params: [{ id: 'g', label: 'g', min: 1, max: 20, step: 0.5, value: 9.81, resetsTrajectory: true }],
  toggles: [], camera: { position: [4, 3, 4], target: [0, 1, 0] }, durationSec: 5,
})
const RK4_SPRING = `
export function step(s: { x: number; vx: number }, p: Record<string, number>, dt: number) {
  const k1x = s.vx, k1v = accel(s.x, s.vx, p)
  const k2x = s.vx + 0.5 * dt * k1v, k2v = accel(s.x + 0.5 * dt * k1x, k2x, p)
  const k3x = s.vx + 0.5 * dt * k2v, k3v = accel(s.x + 0.5 * dt * k2x, k3x, p)
  const k4x = s.vx + dt * k3v, k4v = accel(s.x + dt * k3x, k4x, p)
  return { x: s.x + (dt / 6) * (k1x + 2 * k2x + 2 * k3x + k4x), vx: s.vx + (dt / 6) * (k1v + 2 * k2v + 2 * k3v + k4v) }
}`

async function makeScene(name: string, physicsCode: string, manifest = MANIFEST): Promise<string> {
  tempRoot = await mkdtemp(join(tmpdir(), 'jarvis-edge-'))
  const dir = join(tempRoot, name); await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'manifest.json'), manifest); await writeFile(join(dir, 'physics.ts'), physicsCode)
  return dir
}

describe('Scene verifier edge cases', () => {
  it('catches called-but-unused formula function via mutation test', async () => {
    const code = `export const meta = { title: 'Decoy', integrator: 'RK4', substeps: 2 }
export function decoy(_x: number) { return 999 }
export function accel(x: number, _v: number, _p: Record<string, number>) { decoy(x); return -4 * x }
export function init() { return { x: 1, vx: 0 } }
${RK4_SPRING}
export function observe(s: { x: number; vx: number }) { return { bodies: [{ id: 'b', x: s.x, y: 0, z: 0, vx: s.vx, vy: 0, vz: 0, mass: 1 }], metrics: { ek: 0.5 * s.vx * s.vx, ep: 2 * s.x * s.x } } }
export const formulas = [{ title: 'Decoy', description: 'Unused', formula: '999', fnName: 'decoy' }]`
    const report = await verifySceneBundle(await makeScene('decoy.scene', code))
    expect(report.status).toBe('fail')
    expect(report.checks.find((c) => c.id === 'binding')?.actual).toContain('mutation had 0 effect')
  })

  it('flags meta.nonSmooth and meta.conservative=false as explicit WARN (never silent PASS)', async () => {
    const code = `export const meta = { title: 'Bounce', integrator: 'RK4', substeps: 2, nonSmooth: true, conservative: false }
export function gravityForce(p: Record<string, number>) { return -(p.g ?? 9.81) }
export function init() { return { y: 2, vy: 0 } }
export function step(s: { y: number; vy: number }, p: Record<string, number>, dt: number) {
  let vy = s.vy + gravityForce(p) * dt; let y = s.y + vy * dt
  if (y < 0) { y = -y; vy = -vy * 0.9 }
  return { y, vy }
}
export function observe(s: { y: number; vy: number }) { return { bodies: [{ id: 'ball', x: 0, y: s.y, z: 0, vx: 0, vy: s.vy, vz: 0, mass: 1 }], metrics: { h: s.y } } }
export const formulas = [{ title: 'Gravity', description: 'Force', formula: 'a=-g', fnName: 'gravityForce' }]`
    const report = await verifySceneBundle(await makeScene('bounce.scene', code))
    expect(report.status).toBe('warn')
    expect(report.checks.find((c) => c.id === 'convergence')?.severity).toBe('warn')
    expect(report.checks.find((c) => c.id === 'energy')?.severity).toBe('warn')
    expect(report.warnings.some((w) => w.includes('Relaxed check'))).toBe(true)
  })

  it('passes mutation test on strongly damped system via max_t trajectory diff', async () => {
    const manifest = JSON.stringify({ id: 'hd', title: 'HD', description: 'd', engine: 'custom', params: [{ id: 'k', label: 'k', min: 1, max: 10, step: 1, value: 4 }, { id: 'gamma', label: 'γ', min: 0, max: 5, step: 0.5, value: 3 }], toggles: [], camera: { position: [4, 3, 4], target: [0, 1, 0] }, durationSec: 5 })
    const code = `export const meta = { title: 'HD', integrator: 'RK4', substeps: 3 }
export function accel(x: number, v: number, p: Record<string, number>) { return -(p.k ?? 4) * x - 2 * (p.gamma ?? 0) * v }
export function init() { return { x: 1, vx: 0 } }
${RK4_SPRING}
export function observe(s: { x: number; vx: number }, p: Record<string, number>) { return { bodies: [{ id: 'm', x: s.x, y: 1, z: 0, vx: s.vx, vy: 0, vz: 0, mass: 1 }], metrics: { ek: 0.5 * s.vx * s.vx, ep: 0.5 * (p.k ?? 4) * s.x * s.x } } }
export const formulas = [{ title: 'ODE', description: 'Damped', formula: 'a=-kx-2gv', fnName: 'accel' }]`
    const report = await verifySceneBundle(await makeScene('hd.scene', code, manifest))
    expect(report.checks.find((c) => c.id === 'binding')?.severity).toBe('pass')
    expect(report.steps[0]?.live).toContain('max_t Δ=')
  })

  it('detects periodicity around mean for offset-equilibrium spring (never crosses 0)', async () => {
    const code = `export const meta = { title: 'Offset', integrator: 'RK4', substeps: 3 }
export function accel(x: number, _v: number, _p: Record<string, number>) { return -4 * (x - 5.0) }
export function init() { return { x: 6.0, vx: 0 } }
${RK4_SPRING}
export function observe(s: { x: number; vx: number }) { return { bodies: [{ id: 'm', x: 0, y: s.x, z: 0, vx: 0, vy: s.vx, vz: 0, mass: 1 }], metrics: { ek: 0.5 * s.vx * s.vx, ep: 2 * (s.x - 5.0) * (s.x - 5.0) } } }
export const formulas = [{ title: 'Offset Hooke', description: 'y_eq=5', formula: 'a=-4(y-5)', fnName: 'accel' }]`
    const report = await verifySceneBundle(await makeScene('offset.scene', code))
    expect(report.checks.find((c) => c.id === 'energy')?.actual).toContain('T,')
    expect(report.checks.find((c) => c.id === 'energy')?.actual).not.toContain('non-periodic')
  })

  it('passes exact constant-velocity motion via machine-precision Richardson guard and reports non-periodic', async () => {
    const code = `export const meta = { title: 'Drift', integrator: 'RK4', substeps: 2 }
export function velocity() { return 1.5 }
export function init() { return { x: 0, vx: velocity() } }
export function step(s: { x: number; vx: number }, _p: Record<string, number>, dt: number) { return { x: s.x + s.vx * dt, vx: s.vx } }
export function observe(s: { x: number; vx: number }) { return { bodies: [{ id: 'p', x: s.x, y: 1, z: 0, vx: s.vx, vy: 0, vz: 0, mass: 1 }], metrics: { ek: 0.5 * s.vx * s.vx, ep: 0 } } }
export const formulas = [{ title: 'Drift', description: 'Const v', formula: 'v=1.5', fnName: 'velocity' }]`
    const report = await verifySceneBundle(await makeScene('drift.scene', code))
    expect(report.checks.find((c) => c.id === 'convergence')?.actual).toContain('machine precision')
    expect(report.checks.find((c) => c.id === 'energy')?.actual).toContain('non-periodic')
  })

  it('keeps damping test smart against small dimensionless slider ranges', async () => {
    const manifest = JSON.stringify({ id: 'td', title: 'TD', description: 'd', engine: 'custom', params: [{ id: 'k', label: 'k', min: 1, max: 10, step: 1, value: 4 }, { id: 'mass', label: 'm', min: 0.5, max: 5, step: 0.5, value: 1 }, { id: 'gamma', label: 'γ', min: 0, max: 0.02, step: 0.002, value: 0 }], toggles: [], camera: { position: [4, 3, 4], target: [0, 1, 0] }, durationSec: 5 })
    const code = `export const meta = { title: 'SG', integrator: 'RK4', substeps: 3 }
export function accel(x: number, v: number, p: Record<string, number>) { return -(p.k / p.mass) * x - 2 * (p.gamma ?? 0) * v }
export function init() { return { x: 1, vx: 0 } }
${RK4_SPRING}
export function observe(s: { x: number; vx: number }, p: Record<string, number>) { return { bodies: [{ id: 'm', x: s.x, y: 1, z: 0, vx: s.vx, vy: 0, vz: 0, mass: p.mass }], metrics: { ek: 0.5 * p.mass * s.vx * s.vx, ep: 0.5 * p.k * s.x * s.x } } }
export const formulas = [{ title: 'ODE', description: 'Spring', formula: 'a=-kx/m', fnName: 'accel' }]`
    const report = await verifySceneBundle(await makeScene('td.scene', code, manifest))
    expect(report.checks.find((c) => c.id === 'dissipation')?.label).toContain('gamma=0.01')
    expect(report.checks.find((c) => c.id === 'dissipation')?.severity).toBe('pass')
  })
})
