import { afterEach, describe, expect, it } from 'bun:test'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHubServer, type IHubConfig, type IHubServerHandle } from '@/hub'
import { verifySceneBundle } from '@/hub/workspace/verify'

let tempRoot = ''; let server: IHubServerHandle | undefined
afterEach(async () => { server?.stop(); server = undefined; if (tempRoot) { await rm(tempRoot, { recursive: true, force: true }); tempRoot = '' } })

async function make2d(name: string, manifest: Record<string, unknown>, code: string, passport?: Record<string, unknown>) {
  tempRoot = await mkdtemp(join(tmpdir(), 'jarvis-h2d-'))
  const dir = join(tempRoot, name); await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'manifest.json'), JSON.stringify(manifest))
  await writeFile(join(dir, 'physics2d.ts'), code)
  if (passport) await writeFile(join(dir, 'scene-passport.json'), JSON.stringify(passport))
  return dir
}

const ATWOOD_MANIFEST = {
  id: 'atwood', title: 'Atwood Pulley', description: '2D pulley', engine: 'hybrid2d',
  params: [{ id: 'm1', min: 0.5, max: 10, step: 0.1, value: 3, unit: 'kg' }, { id: 'm2', min: 0.5, max: 10, step: 0.1, value: 1, unit: 'kg' }, { id: 'g', min: 1, max: 20, step: 0.1, value: 9.81, unit: 'm/s²' }],
  toggles: [], camera: { position: [0, 0, 5], target: [0, 0, 0] }, durationSec: 10,
}
const ATWOOD_PASSPORT = {
  domain: 'pulley_2d', gravity: [0, -9.81], units: 'SI', ambiguities: [],
  bodies: [{ id: 'm1', shape: 'box', mass: 3, pos: [-0.5, 2], vel: [0, 0], fixed: false }, { id: 'm2', shape: 'box', mass: 1, pos: [0.5, 2], vel: [0, 0], fixed: false }],
  constraints: [{ id: 'rope', type: 'rope', anchors: ['m1', 'p1', 'm2'], length: 4, unilateral: true, pulleyType: 'fixed' }], contacts: [],
}
const ATWOOD_CODE = `
export const meta = { title: 'Atwood Machine', integrator: 'RK4 + Event', substeps: 3, domain: 'pulley_2d', conservative: false }
export function atwoodAccel(p: Record<string, number>) { return ((p.m1 - p.m2) / (p.m1 + p.m2)) * p.g }
export function init() { return { s: 0, v: 0 } }
export function step(st: { s: number; v: number }, p: Record<string, number>, dt: number) {
  const a = atwoodAccel(p)
  const k1s = st.v, k2s = st.v + 0.5 * dt * a, k3s = st.v + 0.5 * dt * a, k4s = st.v + dt * a
  return { s: st.s + (dt / 6) * (k1s + 2 * k2s + 2 * k3s + k4s), v: st.v + dt * a }
}
export function observe(st: { s: number; v: number }, p: Record<string, number>) {
  const y1 = 2 - st.s, y2 = 2 + st.s, T = (2 * p.m1 * p.m2 * p.g) / (p.m1 + p.m2)
  const ek = 0.5 * (p.m1 + p.m2) * st.v * st.v, ep = p.m1 * p.g * y1 + p.m2 * p.g * y2
  return {
    bodies: [{ id: 'm1', x: -0.5, y: y1, vx: 0, vy: -st.v, mass: p.m1, shape: 'box' }, { id: 'm2', x: 0.5, y: y2, vx: 0, vy: st.v, mass: p.m2, shape: 'box' }],
    constraints: [{ id: 'rope', type: 'rope', unilateral: true, phase: 'taut', restLength: 4, currentLength: 4, tension: T, points: [[-0.5, y1], [-0.5, 4], [0.5, 4], [0.5, y2]] }],
    phases: { rope: 'taut' }, metrics: { ek, ep, T },
  }
}
export const formulas = [{ title: 'Atwood accel', description: 'a', formula: 'a=(m_1-m_2)g/(m_1+m_2)', fnName: 'atwoodAccel' }]
export const invariants = [{ label: 'Exact a & T', expected: '< 1e-6', run: ({ params }: { params: Record<string, number> }) => { const a = atwoodAccel(params); return { passed: Math.abs(a - ((params.m1 - params.m2) / (params.m1 + params.m2)) * params.g) < 1e-6, actual: a.toFixed(3) } } }]`

const COLLISION_MANIFEST = { id: 'col', title: 'Impact 2D', description: 'Bounce', engine: 'hybrid2d', params: [{ id: 'e', min: 0, max: 1, step: 0.05, value: 0.8 }], toggles: [], camera: { position: [0, 0, 5], target: [0, 0, 0] }, durationSec: 5 }
const COLLISION_CODE = `
export const meta = { title: '2D Collision', integrator: 'RK4 + Bisection', substeps: 2, domain: 'hybrid_2d', conservative: false }
export function grav() { return 0 }
export function init() { return { x1: -1, x2: 1, v1: 2, v2: -1, hit: false } }
export function step(s: { x1: number; x2: number; v1: number; v2: number; hit: boolean }, p: Record<string, number>, dt: number) {
  let x1 = s.x1 + s.v1 * dt, x2 = s.x2 + s.v2 * dt, v1 = s.v1, v2 = s.v2, hit = false
  if (x2 - x1 <= 0.4 && v1 - v2 > 0) {
    const tHit = (s.x2 - s.x1 - 0.4) / (s.v1 - s.v2), e = p.e
    v1 = 0.5 * (s.v1 + s.v2) - 0.5 * e * (s.v1 - s.v2)
    v2 = 0.5 * (s.v1 + s.v2) + 0.5 * e * (s.v1 - s.v2)
    x1 = s.x1 + s.v1 * tHit + v1 * (dt - tHit); x2 = s.x2 + s.v2 * tHit + v2 * (dt - tHit); hit = true
  }
  return { x1, x2, v1, v2, hit }
}
export function observe(s: { x1: number; x2: number; v1: number; v2: number; hit: boolean }, p: Record<string, number>) {
  const e = p.e
  const events = s.hit ? [{ kind: 'impact', pBefore: [1, 0] as [number, number], pAfter: [1, 0] as [number, number], vRelBefore: -3, vRelAfter: 3 * e, restitution: e, energyBefore: 2.5, energyAfter: 0.5 * (s.v1 * s.v1 + s.v2 * s.v2) }] : []
  return { bodies: [{ id: 'a', x: s.x1, y: grav(), vx: s.v1, vy: 0, mass: 1 }, { id: 'b', x: s.x2, y: 0, vx: s.v2, vy: 0, mass: 1 }], contacts: [{ pair: ['a', 'b'] as [string, string], distance: Math.max(0, s.x2 - s.x1 - 0.4) }], events, phases: { c: 'free' }, metrics: { ek: 0.5 * (s.v1 * s.v1 + s.v2 * s.v2), ep: 0 } }
}
export const formulas = [{ title: 'Zero g', description: 'Flat', formula: 'g=0', fnName: 'grav' }]
export const invariants = [{ label: 'Valid e', expected: '[0,1]', run: ({ params }: { params: Record<string, number> }) => ({ passed: params.e >= 0 && params.e <= 1, actual: String(params.e) }) }]`

const FRICTION_MANIFEST = { id: 'fr', title: 'Friction', description: 'Stick-slip', engine: 'hybrid2d', params: [{ id: 'mu', min: 0, max: 1, step: 0.05, value: 0.3 }], toggles: [], camera: { position: [0, 0, 5], target: [0, 0, 0] }, durationSec: 5 }
const FRICTION_CODE = `
export const meta = { title: 'Coulomb Friction', integrator: 'RK4', substeps: 2, domain: 'hybrid_2d', conservative: false }
export function fricForce(vx: number, p: Record<string, number>) { return vx > 0.01 ? -p.mu * 9.81 : 0 }
export function init() { return { x: 0, vx: 3 } }
export function step(s: { x: number; vx: number }, p: Record<string, number>, dt: number) {
  const f = fricForce(s.vx, p), vx = Math.max(0, s.vx + f * dt)
  return { x: s.x + 0.5 * (s.vx + vx) * dt, vx }
}
export function observe(s: { x: number; vx: number }, p: Record<string, number>) {
  const f = fricForce(s.vx, p), phase = s.vx > 0.01 ? 'slip' : 'stick'
  return { bodies: [{ id: 'blk', x: s.x, y: 0, vx: s.vx, vy: 0, mass: 1 }], contacts: [{ pair: ['blk', 'floor'] as [string, string], distance: 0, normalForce: 9.81, frictionForce: f, relVelTan: s.vx, muStatic: p.mu, phase }], phases: { blk: phase }, metrics: { ek: 0.5 * s.vx * s.vx, ep: 0 } }
}
export const formulas = [{ title: 'Friction', description: 'Coulomb', formula: 'F=-\\mu N', fnName: 'fricForce' }]
export const invariants = [{ label: 'Non-negative speed', expected: 'v >= 0', run: ({ params }: { params: Record<string, number> }) => ({ passed: params.mu >= 0, actual: String(params.mu) }) }]`

describe('Hybrid 2D verifier profiles: Golden + Mutant pairs', () => {
  it('atwood pulley passes passport/rope/order and catches negative T, stretch, and fake RK4', async () => {
    const ok = await verifySceneBundle(await make2d('atw.scene', ATWOOD_MANIFEST, ATWOOD_CODE, ATWOOD_PASSPORT))
    expect(ok.checks.find((c) => c.id === 'hybrid2d-passport')?.severity).toBe('pass')
    expect(ok.checks.find((c) => c.id === 'hybrid2d-rope-tension')?.severity).toBe('pass')
    expect(ok.checks.find((c) => c.id === 'hybrid2d-rope-length')?.severity).toBe('pass')
    expect(ok.checks.find((c) => c.id === 'hybrid2d-smooth-order')?.severity).toBe('pass')
    expect(ok.checks.find((c) => c.id === 'kinematic-sync')?.severity).toBe('pass')
    const negT = await verifySceneBundle(await make2d('negT.scene', ATWOOD_MANIFEST, ATWOOD_CODE.replace('tension: T', 'tension: -3')))
    expect(negT.checks.find((c) => c.id === 'hybrid2d-rope-tension')?.severity).toBe('fail')
    const stretch = await verifySceneBundle(await make2d('str.scene', ATWOOD_MANIFEST, ATWOOD_CODE.replace('currentLength: 4', 'currentLength: 4.08')))
    expect(stretch.checks.find((c) => c.id === 'hybrid2d-rope-length')?.severity).toBe('fail')
    const fakeRk4 = await verifySceneBundle(await make2d('eu.scene', ATWOOD_MANIFEST, ATWOOD_CODE.replace('return { s: st.s + (dt / 6) * (k1s + 2 * k2s + 2 * k3s + k4s), v: st.v + dt * a }', 'return { s: st.s + st.v * dt, v: st.v + dt * a }')))
    expect(fakeRk4.checks.find((c) => c.id === 'hybrid2d-smooth-order')?.severity).toBe('fail')
  })

  it('collision passes event laws and catches penetration and super-elastic e > 1', async () => {
    const ok = await verifySceneBundle(await make2d('col.scene', COLLISION_MANIFEST, COLLISION_CODE))
    expect(ok.checks.find((c) => c.id === 'hybrid2d-nonpenetration')?.severity).toBe('pass')
    expect(ok.checks.find((c) => c.id === 'hybrid2d-impact-law')?.severity).toBe('pass')
    expect(ok.checks.find((c) => c.id === 'hybrid2d-smooth-order')?.severity).toBe('pass')

    const pen = await verifySceneBundle(await make2d('pen.scene', COLLISION_MANIFEST, COLLISION_CODE.replace('Math.max(0, s.x2 - s.x1 - 0.4)', '-0.05')))
    expect(pen.checks.find((c) => c.id === 'hybrid2d-nonpenetration')?.severity).toBe('fail')

    const superEl = await verifySceneBundle(await make2d('se.scene', COLLISION_MANIFEST, COLLISION_CODE.replace('restitution: e', 'restitution: 1.2')))
    expect(superEl.checks.find((c) => c.id === 'hybrid2d-impact-law')?.severity).toBe('fail')
  })

  it('friction passes Coulomb laws and catches accelerating sign & stick-cone breach', async () => {
    const ok = await verifySceneBundle(await make2d('fr.scene', FRICTION_MANIFEST, FRICTION_CODE))
    expect(ok.checks.find((c) => c.id === 'hybrid2d-friction')?.severity).toBe('pass')

    const accel = await verifySceneBundle(await make2d('fra.scene', FRICTION_MANIFEST, FRICTION_CODE.replace('return vx > 0.01 ? -p.mu * 9.81 : 0', 'return vx > 0.01 ? p.mu * 9.81 : 0')))
    expect(accel.checks.find((c) => c.id === 'hybrid2d-friction')?.severity).toBe('fail')

    const stick = await verifySceneBundle(await make2d('frs.scene', FRICTION_MANIFEST, FRICTION_CODE.replace('frictionForce: f', "frictionForce: phase === 'stick' ? 99 : f")))
    expect(stick.checks.find((c) => c.id === 'hybrid2d-friction')?.severity).toBe('fail')
  })

  it('rejects unresolved mass=null in scene-passport.json and serves hybrid2d bundle via HTTP', async () => {
    const badP = { ...ATWOOD_PASSPORT, bodies: [{ ...ATWOOD_PASSPORT.bodies[0]!, mass: null }, ATWOOD_PASSPORT.bodies[1]!] }
    const bad = await verifySceneBundle(await make2d('badp.scene', ATWOOD_MANIFEST, ATWOOD_CODE, badP))
    expect(bad.checks.find((c) => c.id === 'hybrid2d-passport')?.severity).toBe('fail')

    tempRoot = await mkdtemp(join(tmpdir(), 'jarvis-h2d-http-'))
    const ws = join(tempRoot, 'workspaces'); const dir = join(ws, 'hub/projects/demo/atwood.scene')
    await mkdir(dir, { recursive: true })
    await writeFile(join(dir, 'manifest.json'), JSON.stringify(ATWOOD_MANIFEST))
    await writeFile(join(dir, 'physics2d.ts'), ATWOOD_CODE)
    await writeFile(join(dir, 'scene-passport.json'), JSON.stringify(ATWOOD_PASSPORT))
    const config: IHubConfig = { enabled: true, host: '127.0.0.1', port: 0, workspacesDir: ws, webDistDir: join(tempRoot, 'dist'), devLocalOnly: true, chatId: 1, timezone: 'Europe/Berlin', skillsDir: join(tempRoot, 'skills') }
    server = createHubServer({ config })
    const res = (await (await fetch(`${server.url}/api/lab/scene?project=demo&path=atwood.scene`)).json()) as { compiledJs?: string; passport?: { domain?: string }; verification?: { status: string } }
    expect(res.compiledJs).toContain('atwoodAccel')
    expect(res.passport?.domain).toBe('pulley_2d')
    expect(res.verification?.status).not.toBe('fail')
  })
})
