import { afterEach, describe, expect, it } from 'bun:test'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { verifySceneBundle } from '@/hub/workspace/verify'

let tempRoot = ''
afterEach(async () => { if (tempRoot) { await rm(tempRoot, { recursive: true, force: true }); tempRoot = '' } })

const MANIFEST_OBJ = {
  id: 'pendulum-golden', title: 'Simple Pendulum', description: 'Golden limit', engine: 'custom',
  params: [
    { id: 'L', label: 'L', min: 0.2, max: 5, step: 0.1, value: 1.0, unit: 'm', resetsTrajectory: true },
    { id: 'g', label: 'g', min: 1, max: 20, step: 0.1, value: 9.81, unit: 'm/s²', resetsTrajectory: true },
    { id: 'mass', label: 'm', min: 0.2, max: 5, step: 0.1, value: 1.0, unit: 'kg', resetsTrajectory: false },
  ],
  toggles: [], metrics: [{ id: 't' }, { id: 'E' }, { id: 'ek' }, { id: 'ep' }],
  camera: { position: [0, 1, 5], target: [0, 0, 0] }, durationSec: 10,
}

const PENDULUM_GOLDEN = `
export const meta = {
  title: 'Simple Pendulum', integrator: 'RK4 (3 substeps)', substeps: 3, domain: 'mechanics',
  dimensionalRelations: ['T_scale = sqrt(L / g)'],
  units: { T_scale: 's' },
}
export function pendAccel(theta: number, p: Record<string, number>) { return -(p.g / p.L) * Math.sin(theta) }
export function init() { return { theta: 0.15, w: 0 } }
export function step(s: { theta: number; w: number }, p: Record<string, number>, dt: number) {
  const k1t = s.w, k1w = pendAccel(s.theta, p)
  const k2t = s.w + 0.5 * dt * k1w, k2w = pendAccel(s.theta + 0.5 * dt * k1t, p)
  const k3t = s.w + 0.5 * dt * k2w, k3w = pendAccel(s.theta + 0.5 * dt * k2t, p)
  const k4t = s.w + dt * k3w, k4w = pendAccel(s.theta + dt * k3t, p)
  return { theta: s.theta + (dt / 6) * (k1t + 2 * k2t + 2 * k3t + k4t), w: s.w + (dt / 6) * (k1w + 2 * k2w + 2 * k3w + k4w) }
}
export function observe(s: { theta: number; w: number }, p: Record<string, number>) {
  const x = p.L * Math.sin(s.theta), y = 2 - p.L * Math.cos(s.theta)
  const vx = p.L * Math.cos(s.theta) * s.w, vy = p.L * Math.sin(s.theta) * s.w
  const ek = 0.5 * p.mass * (vx * vx + vy * vy), ep = p.mass * p.g * p.L * (1 - Math.cos(s.theta))
  return { bodies: [{ id: 'bob', x, y, z: 0, vx, vy, vz: 0, mass: p.mass, trail: true }], metrics: { ek, ep } }
}
export const formulas = [{ title: 'Torque ODE', description: 'Exact nonlinear', formula: '\\ddot\\theta = -(g/L)\\sin\\theta', fnName: 'pendAccel' }]
export const invariants = [{
  label: 'Small-angle period T = 2π√(L/g)', expected: '< 0.5%',
  run: ({ init, step, observe, params }: { init: (p: Record<string, number>) => unknown; step: (s: unknown, p: Record<string, number>, dt: number) => unknown; observe: (s: unknown, p: Record<string, number>) => { bodies: Array<{ x: number }> }; params: Record<string, number> }) => {
    const tExp = 2 * Math.PI * Math.sqrt(params.L / params.g)
    let s = init(params); const dt = 0.004; let prev = observe(s, params).bodies[0]!.x; const cross: number[] = []
    for (let i = 1; i <= 2500; i++) { s = step(s, params, dt); const cur = observe(s, params).bodies[0]!.x; if (prev > 0 && cur <= 0) cross.push(i * dt - dt * (cur / (cur - prev))); prev = cur }
    const err = Math.abs((cross[cross.length - 1]! - cross[0]!) / (cross.length - 1) - tExp) / tExp * 100
    return { passed: err < 0.5, actual: err.toFixed(3) + '%' }
  },
}]`

async function runTemp(name: string, code: string, manifestObj: Record<string, unknown> = MANIFEST_OBJ) {
  tempRoot = await mkdtemp(join(tmpdir(), 'jarvis-l1-'))
  const dir = join(tempRoot, name); await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'manifest.json'), JSON.stringify(manifestObj))
  await writeFile(join(dir, 'physics.ts'), code)
  return verifySceneBundle(dir)
}

describe('Layer 0 & 1 Golden Limit + Mutant Pairs', () => {
  it('passes golden simple pendulum with reversibility, kinematic sync, units & hits', async () => {
    const report = await runTemp('pend.scene', PENDULUM_GOLDEN)
    expect(report.status).toBe('pass')
    expect(report.domain).toBe('mechanics')
    expect(report.checks.find((c) => c.id === 'time-reversibility')?.severity).toBe('pass')
    expect(report.checks.find((c) => c.id === 'kinematic-sync')?.severity).toBe('pass')
    expect(report.checks.find((c) => c.id === 'dimensional-analysis')?.severity).toBe('pass')
    expect(report.checks.find((c) => c.id === 'convergence')?.severity).toBe('pass')
    expect(report.steps[0]?.hits).toBeGreaterThan(0)
  })

  it('catches irreversible mutant via time-reversibility check', async () => {
    const mut = PENDULUM_GOLDEN.replace(
      'w: s.w + (dt / 6) * (k1w + 2 * k2w + 2 * k3w + k4w)',
      'w: (s.w + (dt / 6) * (k1w + 2 * k2w + 2 * k3w + k4w)) * 0.999',
    )
    const report = await runTemp('irrev.scene', mut)
    expect(report.status).toBe('fail')
    expect(report.checks.find((c) => c.id === 'time-reversibility')?.severity).toBe('fail')
  })

  it('catches swapped/negated velocity mutant via kinematic sync check', async () => {
    const mut = PENDULUM_GOLDEN.replace('vx, vy, vz: 0', 'vx: vy, vy: -vx, vz: 0')
    const report = await runTemp('kin.scene', mut)
    expect(report.status).toBe('fail')
    expect(report.checks.find((c) => c.id === 'kinematic-sync')?.severity).toBe('fail')
  })

  it('catches wrong SI unit mutant via dimensional analysis', async () => {
    const badManifest = { ...MANIFEST_OBJ, params: MANIFEST_OBJ.params.map((p) => (p.id === 'g' ? { ...p, unit: 'm/s' } : p)) }
    const report = await runTemp('dim.scene', PENDULUM_GOLDEN, badManifest)
    expect(report.status).toBe('fail')
    expect(report.checks.find((c) => c.id === 'dimensional-analysis')?.severity).toBe('fail')
  })

  it('catches missing 0.5 factor in kinetic energy via ek-3d check', async () => {
    const mut = PENDULUM_GOLDEN.replace('ek = 0.5 * p.mass', 'ek = p.mass')
    const report = await runTemp('ek.scene', mut)
    expect(report.status).toBe('fail')
    expect(report.checks.find((c) => c.id === 'ek-3d')?.severity).toBe('fail')
  })

  it('surfaces honest agent disclaimer as explicit WARN instead of silent PASS', async () => {
    const withDisclaimer = PENDULUM_GOLDEN.replace("domain: 'mechanics',", "domain: 'mechanics', disclaimer: 'Valid only for small angles < 15°',")
    const report = await runTemp('disc.scene', withDisclaimer)
    expect(report.status).toBe('warn')
    expect(report.warnings.some((w) => w.includes('Model disclaimer'))).toBe(true)
  })

  it('blocks require(), dynamic import(), and process.exit() in Layer 0', async () => {
    for (const bad of ["const fs = require('node:fs');", "const os = await import('node:os');", 'process.exit(1);']) {
      const report = await runTemp('sec.scene', `${bad}\n${PENDULUM_GOLDEN}`)
      expect(report.status).toBe('fail')
      expect(report.checks.find((c) => c.id === 'sandbox-policy')?.severity).toBe('fail')
    }
  })
})
