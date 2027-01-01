import { afterEach, describe, expect, it } from 'bun:test'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHubServer, type IHubConfig, type IHubServerHandle } from '@/hub'
import { verifySceneBundle } from '@/hub/workspace/verify'

let tempRoot = ''
let server: IHubServerHandle | undefined
afterEach(async () => {
  server?.stop(); server = undefined
  if (tempRoot) { await rm(tempRoot, { recursive: true, force: true }); tempRoot = '' }
})

const VALID_MANIFEST = JSON.stringify({
  id: 'spring-3d', title: '3D Spring', description: 'RK4 harmonic oscillator', engine: 'custom',
  params: [{ id: 'k', label: 'k', min: 1, max: 20, step: 0.5, value: 4 }, { id: 'mass', label: 'm', min: 0.2, max: 5, step: 0.1, value: 1 }, { id: 'damping', label: 'γ', min: 0, max: 0.5, step: 0.01, value: 0 }],
  toggles: [], metrics: [{ id: 't' }, { id: 'E' }, { id: 'ek' }, { id: 'ep' }],
  camera: { position: [4, 3, 4], target: [0, 1, 0] }, durationSec: 10,
})

const VALID_PHYSICS = `
export const meta = { title: '3D Spring', integrator: 'RK4 (3 substeps)', substeps: 3, assumptions: ['Linear Hooke'] }
export function accel(x: number, v: number, p: Record<string, number>) { return -(p.k / p.mass) * x - 2 * (p.damping ?? 0) * v }
export function init(_p: Record<string, number>) { return { x: 1, vx: 0 } }
export function step(s: { x: number; vx: number }, p: Record<string, number>, dt: number) {
  const k1x = s.vx, k1v = accel(s.x, s.vx, p)
  const k2x = s.vx + 0.5 * dt * k1v, k2v = accel(s.x + 0.5 * dt * k1x, k2x, p)
  const k3x = s.vx + 0.5 * dt * k2v, k3v = accel(s.x + 0.5 * dt * k2x, k3x, p)
  const k4x = s.vx + dt * k3v, k4v = accel(s.x + dt * k3x, k4x, p)
  return { x: s.x + (dt / 6) * (k1x + 2 * k2x + 2 * k3x + k4x), vx: s.vx + (dt / 6) * (k1v + 2 * k2v + 2 * k3v + k4v) }
}
export function observe(s: { x: number; vx: number }, p: Record<string, number>) {
  const ek = 0.5 * p.mass * s.vx * s.vx, ep = 0.5 * p.k * s.x * s.x
  return { bodies: [{ id: 'b1', x: s.x, y: 1, z: 0, vx: s.vx, vy: 0, vz: 0, mass: p.mass, trail: true }], metrics: { ek, ep } }
}
export const formulas = [
  { title: 'Hooke law', description: 'ODE', formula: 'a = -kx/m', fnName: 'accel' },
  { title: 'Energy', description: 'Kinetic + potential', formula: 'E = 0.5mv^2 + 0.5kx^2', fnName: 'observe' },
]
export const invariants = [{
  label: 'Period T = 2π√(m/k)', expected: '< 0.5%',
  run: ({ init, step, observe, params }: { init: (p: Record<string, number>) => unknown; step: (s: unknown, p: Record<string, number>, dt: number) => unknown; observe: (s: unknown, p: Record<string, number>) => { bodies: Array<{ x: number }> }; params: Record<string, number> }) => {
    const tExp = 2 * Math.PI * Math.sqrt(params.mass / params.k); let s = init(params); const dt = 0.004; let prev = observe(s, params).bodies[0]!.x; const cross: number[] = []
    for (let i = 1; i <= 2500; i++) { s = step(s, params, dt); const cur = observe(s, params).bodies[0]!.x; if (prev > 0 && cur <= 0) cross.push(i * dt - dt * (cur / (cur - prev))); prev = cur }
    const err = Math.abs((cross[cross.length - 1]! - cross[0]!) / (cross.length - 1) - tExp) / tExp * 100
    return { passed: err < 0.5, actual: err.toFixed(3) + '%' }
  },
}]
`

async function makeTempScene(name: string, physicsCode: string, manifest = VALID_MANIFEST): Promise<string> {
  tempRoot = await mkdtemp(join(tmpdir(), 'jarvis-verify-'))
  const dir = join(tempRoot, name)
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'manifest.json'), manifest)
  await writeFile(join(dir, 'physics.ts'), physicsCode)
  return dir
}

describe('Hardened universal scene verifier sandbox', () => {
  it('passes valid RK4 scene with runtime hits, order p>=3.5, anti-cheat Ep, and SHA-256', async () => {
    const report = await verifySceneBundle(await makeTempScene('spring.scene', VALID_PHYSICS))
    expect(report.status).toBe('pass')
    expect(report.sha256).toHaveLength(64)
    expect(report.checks.find((c) => c.id === 'binding')?.actual).toContain('verified')
    expect(report.checks.find((c) => c.id === 'convergence')?.severity).toBe('pass')
    expect(report.checks.find((c) => c.id === 'ep-vel-indep')?.severity).toBe('pass')
    expect(report.checks.find((c) => c.id === 'ep-work')?.severity).toBe('pass')
    expect(report.checks.find((c) => c.id === 'dissipation')?.severity).toBe('pass')
    expect(report.steps[0]?.live).toContain('max_t Δ=')
  })

  it('catches dead-code formula binding when exported fn is never called', async () => {
    const dead = VALID_PHYSICS.replace("export function accel", "export function fakeUnused() { return 42 }\nexport function accel").replace("fnName: 'accel'", "fnName: 'fakeUnused'")
    const report = await verifySceneBundle(await makeTempScene('dead.scene', dead))
    expect(report.status).toBe('fail')
    expect(report.checks.find((c) => c.id === 'binding')?.actual).toContain('never called')
  })

  it('catches cheated potential ep = 2 - ek via velocity independence & dissipation', async () => {
    const cheat = VALID_PHYSICS.replace('ep = 0.5 * p.k * s.x * s.x', 'ep = 2 - ek')
    const report = await verifySceneBundle(await makeTempScene('cheat.scene', cheat))
    expect(report.status).toBe('fail')
    expect(report.checks.find((c) => c.id === 'ep-vel-indep')?.severity).toBe('fail')
    expect(report.checks.find((c) => c.id === 'dissipation')?.severity).toBe('fail')
  })

  it('catches wrong-sign potential ep = -0.5*k*x^2 via work-energy consistency', async () => {
    const wrongSign = VALID_PHYSICS.replace('ep = 0.5 * p.k * s.x * s.x', 'ep = -0.5 * p.k * s.x * s.x')
    const report = await verifySceneBundle(await makeTempScene('sign.scene', wrongSign))
    expect(report.status).toBe('fail')
    expect(report.checks.find((c) => c.id === 'ep-work')?.severity).toBe('fail')
  })

  it('catches fake RK4 (explicit Euler disguised as RK4) via empirical convergence order', async () => {
    const euler = VALID_PHYSICS.replace(
      /export function step[\s\S]*?return \{ x:[\s\S]*?\}\n\}/,
      'export function step(s: { x: number; vx: number }, p: Record<string, number>, dt: number) { return { x: s.x + s.vx * dt, vx: s.vx + accel(s.x, s.vx, p) * dt } }',
    )
    const report = await verifySceneBundle(await makeTempScene('euler.scene', euler))
    expect(report.status).toBe('fail')
    expect(report.checks.find((c) => c.id === 'convergence')?.severity).toBe('fail')
  })

  it('blocks forbidden FS/env/network APIs before executing physics.ts', async () => {
    const evil = `const secret = process.env.SECRET;\n${VALID_PHYSICS}`
    const report = await verifySceneBundle(await makeTempScene('evil.scene', evil))
    expect(report.status).toBe('fail')
    expect(report.checks.find((c) => c.id === 'sandbox-policy')?.severity).toBe('fail')
  })

  it('handles large coordinates with relative Float32 trail tolerance without false fails', async () => {
    const large = VALID_PHYSICS.replace('x: s.x, y: 1, z: 0', 'x: s.x + 1e6, y: 1, z: 0')
    const report = await verifySceneBundle(await makeTempScene('large.scene', large))
    expect(report.checks.find((c) => c.id === 'trail')?.severity).toBe('pass')
  })

  it('serves compiledJs, sha256, and verification via /api/lab/scene and /api/lab/verify', async () => {
    tempRoot = await mkdtemp(join(tmpdir(), 'jarvis-verify-http-'))
    const workspacesDir = join(tempRoot, 'workspaces')
    const sceneDir = join(workspacesDir, 'hub/projects/blackburn-pendulum/spring.scene')
    await mkdir(sceneDir, { recursive: true })
    await writeFile(join(sceneDir, 'manifest.json'), VALID_MANIFEST)
    await writeFile(join(sceneDir, 'physics.ts'), VALID_PHYSICS)
    const config: IHubConfig = { enabled: true, host: '127.0.0.1', port: 0, workspacesDir, webDistDir: join(tempRoot, 'dist'), devLocalOnly: true, chatId: 1, timezone: 'Europe/Berlin', skillsDir: join(tempRoot, 'skills') }
    server = createHubServer({ config })
    const bundle = (await (await fetch(`${server.url}/api/lab/scene?project=blackburn-pendulum&path=spring.scene`)).json()) as { compiledJs?: string; sha256?: string; verification?: { status: string } }
    expect(bundle.compiledJs).toContain('export')
    expect(bundle.sha256).toHaveLength(64)
    expect(bundle.verification?.status).toBe('pass')
  })

  it('verifies Kepler onParamChange live adapter preserves true anomaly and vis-viva energy', async () => {
    const keplerManifest = JSON.stringify({
      id: 'kepler-live', title: 'Kepler Live', description: 'Live eccentricity morph', engine: 'custom',
      params: [{ id: 'a', label: 'a', min: 1, max: 3, step: 0.1, value: 2 }, { id: 'e', label: 'e', min: 0, max: 0.8, step: 0.05, value: 0.2 }],
      toggles: [], metrics: [{ id: 't' }, { id: 'E' }, { id: 'ek' }, { id: 'ep' }],
      camera: { position: [0, 4, 4], target: [0, 0, 0] }, durationSec: 10,
    })
    const keplerPhysics = `
      const MU = 4
      export const meta = { title: 'Kepler', domain: 'orbital', integrator: 'RK4 (4 substeps)', substeps: 4, assumptions: ['Two-body point mass'] }
      export function accel(x: number, z: number) { const r2 = x * x + z * z; const inv = -MU / (r2 * Math.sqrt(r2)); return [inv * x, inv * z] }
      export function init(p: Record<string, number>) { const r = p.a * (1 - p.e); const v = Math.sqrt(MU * (1 + p.e) / r); return { x: r, z: 0, vx: 0, vz: v } }
      export function onParamChange(s: { x: number; z: number; vx: number; vz: number }, _prev: Record<string, number>, next: Record<string, number>) {
        const nu = Math.atan2(s.z, s.x); const sense = (s.x * s.vz - s.z * s.vx) >= 0 ? 1 : -1
        const p = next.a * (1 - next.e * next.e); const r = p / (1 + next.e * Math.cos(nu)); const h = Math.sqrt(MU * p)
        const vr = (MU / h) * next.e * Math.sin(nu) * sense; const vt = (h / r) * sense
        const c = Math.cos(nu); const sn = Math.sin(nu)
        return { x: r * c, z: r * sn, vx: vr * c - vt * sn, vz: vr * sn + vt * c }
      }
      export function step(s: { x: number; z: number; vx: number; vz: number }, _p: Record<string, number>, dt: number) {
        const f = (st: typeof s) => { const [ax, az] = accel(st.x, st.z); return { x: st.vx, z: st.vz, vx: ax, vz: az } }
        const add = (a: typeof s, b: typeof s, k: number) => ({ x: a.x + b.x * k, z: a.z + b.z * k, vx: a.vx + b.vx * k, vz: a.vz + b.vz * k })
        const k1 = f(s), k2 = f(add(s, k1, 0.5 * dt)), k3 = f(add(s, k2, 0.5 * dt)), k4 = f(add(s, k3, dt))
        return { x: s.x + (dt / 6) * (k1.x + 2 * k2.x + 2 * k3.x + k4.x), z: s.z + (dt / 6) * (k1.z + 2 * k2.z + 2 * k3.z + k4.z), vx: s.vx + (dt / 6) * (k1.vx + 2 * k2.vx + 2 * k3.vx + k4.vx), vz: s.vz + (dt / 6) * (k1.vz + 2 * k2.vz + 2 * k3.vz + k4.vz) }
      }
      export function observe(s: { x: number; z: number; vx: number; vz: number }) {
        const r = Math.hypot(s.x, s.z); const ek = 0.5 * (s.vx * s.vx + s.vz * s.vz); const ep = -MU / r
        return { bodies: [{ id: 'p', x: s.x, y: 0, z: s.z, vx: s.vx, vy: 0, vz: s.vz, mass: 1, trail: true }], metrics: { ek, ep } }
      }
      export const formulas = [{ title: 'Gravity', description: 'Inverse square', formula: 'a=-μr/r^3', fnName: 'accel' }]
      export const invariants = [{ label: 'Vis-viva energy', expected: '< 1e-4', run: ({ init, observe, params }: { init: (p: Record<string, number>) => unknown; observe: (s: unknown) => { metrics: { ek: number; ep: number } }; params: Record<string, number> }) => { const m = observe(init(params)).metrics; const err = Math.abs((m.ek + m.ep) - (-MU / (2 * params.a))); return { passed: err < 1e-4, actual: err.toExponential(1) } } }]
    `
    const dir = await makeTempScene('kepler.scene', keplerPhysics, keplerManifest)
    const report = await verifySceneBundle(dir)
    expect(report.status).toBe('pass')
    expect(report.checks.find((check) => check.id === 'live-param-adapter')?.severity).toBe('pass')
    const mod = (await import(`data:text/javascript;base64,${Buffer.from(new Bun.Transpiler({ loader: 'ts' }).transformSync(keplerPhysics), 'utf8').toString('base64')}`)) as {
      init: (p: Record<string, number>) => { x: number; z: number; vx: number; vz: number }
      step: (s: { x: number; z: number; vx: number; vz: number }, p: Record<string, number>, dt: number) => { x: number; z: number; vx: number; vz: number }
      onParamChange: (s: { x: number; z: number; vx: number; vz: number }, prev: Record<string, number>, next: Record<string, number>) => { x: number; z: number; vx: number; vz: number }
    }
    const prev = { a: 2, e: 0.2 }; const next = { a: 2, e: 0.65 }
    let s = mod.init(prev); for (let i = 0; i < 60; i++) s = mod.step(s, prev, 0.02)
    const nuBefore = Math.atan2(s.z, s.x)
    const morphed = mod.onParamChange(s, prev, next)
    expect(Math.atan2(morphed.z, morphed.x)).toBeCloseTo(nuBefore, 10)
    const energy = 0.5 * (morphed.vx * morphed.vx + morphed.vz * morphed.vz) - 4 / Math.hypot(morphed.x, morphed.z)
    expect(energy).toBeCloseTo(-4 / (2 * next.a), 10)
  })
})
