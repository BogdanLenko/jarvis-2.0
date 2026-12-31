import { afterEach, describe, expect, it } from 'bun:test'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { verifySceneBundle } from '@/hub/workspace/verify'
import { parseQuaternion } from '../../../../web/src/features/lab/scene/custom/custom-scene-runtime'

let tempRoot = ''
afterEach(async () => { if (tempRoot) { await rm(tempRoot, { recursive: true, force: true }); tempRoot = '' } })

async function verifyPair(name: string, params: Array<Record<string, unknown>>, code: string, metrics: Array<{ id: string }>) {
  tempRoot = await mkdtemp(join(tmpdir(), 'jarvis-dom-'))
  const dir = join(tempRoot, name); await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'manifest.json'), JSON.stringify({ id: name, title: name, description: 'd', engine: 'custom', params, toggles: [], metrics, camera: { position: [4, 4, 4], target: [0, 0, 0] }, durationSec: 10 }))
  await writeFile(join(dir, 'physics.ts'), code)
  return verifySceneBundle(dir)
}

const ORBITAL_PARAMS = [{ id: 'mu', min: 1, max: 20, step: 0.5, value: 4.0 }, { id: 'mass', min: 0.5, max: 5, step: 0.5, value: 1.0, unit: 'kg' }]
const ORBITAL_CODE = `
export const meta = { title: 'Kepler Orbit', integrator: 'RK4', substeps: 3, domain: 'orbital', symmetries: ['rotation'] }
export function gravity(x: number, z: number, p: Record<string, number>) { const r = Math.hypot(x, z), c = -p.mu / (r * r * r); return { ax: c * x, az: c * z } }
export function init() { return { x: 1.5, z: 0, vx: 0, vz: 1.4 } }
export function step(s: { x: number; z: number; vx: number; vz: number }, p: Record<string, number>, dt: number) {
  const f = (st: typeof s) => { const a = gravity(st.x, st.z, p); return { x: st.vx, z: st.vz, vx: a.ax, vz: a.az } }
  const add = (a: typeof s, b: typeof s, k: number) => ({ x: a.x + b.x * k, z: a.z + b.z * k, vx: a.vx + b.vx * k, vz: a.vz + b.vz * k })
  const k1 = f(s), k2 = f(add(s, k1, 0.5 * dt)), k3 = f(add(s, k2, 0.5 * dt)), k4 = f(add(s, k3, dt))
  return { x: s.x + (dt / 6) * (k1.x + 2 * k2.x + 2 * k3.x + k4.x), z: s.z + (dt / 6) * (k1.z + 2 * k2.z + 2 * k3.z + k4.z), vx: s.vx + (dt / 6) * (k1.vx + 2 * k2.vx + 2 * k3.vx + k4.vx), vz: s.vz + (dt / 6) * (k1.vz + 2 * k2.vz + 2 * k3.vz + k4.vz) }
}
export function observe(s: { x: number; z: number; vx: number; vz: number }, p: Record<string, number>) {
  const r = Math.hypot(s.x, s.z), ek = 0.5 * p.mass * (s.vx * s.vx + s.vz * s.vz), ep = -p.mu * p.mass / r
  return { bodies: [{ id: 'planet', x: s.x, y: 0, z: s.z, vx: s.vx, vy: 0, vz: s.vz, mass: p.mass, trail: true }], metrics: { ek, ep } }
}
export const formulas = [{ title: 'Newton gravity', description: 'Inverse-square', formula: 'a=-\\mu r/|r|^3', fnName: 'gravity' }]
export const invariants = [{ label: 'Bound orbit E < 0', expected: '< 0', run: ({ init, observe, params }: { init: (p: Record<string, number>) => unknown; observe: (s: unknown, p: Record<string, number>) => { metrics: Record<string, number> }; params: Record<string, number> }) => { const m = observe(init(params), params).metrics; const e = (m.ek ?? 0) + (m.ep ?? 0); return { passed: e < 0, actual: e.toFixed(3) } } }]`

const EM_PARAMS = [{ id: 'q', min: 0.1, max: 5, step: 0.1, value: 1.0, unit: 'C' }, { id: 'mass', min: 0.2, max: 5, step: 0.1, value: 1.0, unit: 'kg' }, { id: 'B', min: 0.5, max: 5, step: 0.1, value: 2.0, unit: 'T' }, { id: 'E', min: 0, max: 2, step: 0.1, value: 0.0, unit: 'V/m' }]
const EM_CODE = `
export const meta = { title: 'Cyclotron', integrator: 'RK4', substeps: 3, domain: 'em' }
export function lorentz(vx: number, vz: number, p: Record<string, number>) { const c = p.q / p.mass; return { ax: c * (p.E - vz * p.B), ay: 0, az: c * (vx * p.B) } }
export function init() { return { x: 0, y: 0, z: 0, vx: 1.2, vy: 0.4, vz: 0.2 } }
export function step(s: { x: number; y: number; z: number; vx: number; vy: number; vz: number }, p: Record<string, number>, dt: number) {
  const f = (st: typeof s) => { const a = lorentz(st.vx, st.vz, p); return { x: st.vx, y: st.vy, z: st.vz, vx: a.ax, vy: a.ay, vz: a.az } }
  const add = (a: typeof s, b: typeof s, k: number) => ({ x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k, vx: a.vx + b.vx * k, vy: a.vy + b.vy * k, vz: a.vz + b.vz * k })
  const k1 = f(s), k2 = f(add(s, k1, 0.5 * dt)), k3 = f(add(s, k2, 0.5 * dt)), k4 = f(add(s, k3, dt))
  return { x: s.x + (dt / 6) * (k1.x + 2 * k2.x + 2 * k3.x + k4.x), y: s.y + (dt / 6) * (k1.y + 2 * k2.y + 2 * k3.y + k4.y), z: s.z + (dt / 6) * (k1.z + 2 * k2.z + 2 * k3.z + k4.z), vx: s.vx + (dt / 6) * (k1.vx + 2 * k2.vx + 2 * k3.vx + k4.vx), vy: s.vy + (dt / 6) * (k1.vy + 2 * k2.vy + 2 * k3.vy + k4.vy), vz: s.vz + (dt / 6) * (k1.vz + 2 * k2.vz + 2 * k3.vz + k4.vz) }
}
export function observe(s: { x: number; y: number; z: number; vx: number; vy: number; vz: number }, p: Record<string, number>) {
  return { bodies: [{ id: 'ion', x: s.x, y: s.y, z: s.z, vx: s.vx, vy: s.vy, vz: s.vz, mass: p.mass }], metrics: { ek: 0.5 * p.mass * (s.vx * s.vx + s.vy * s.vy + s.vz * s.vz), ep: 0 } }
}
export const formulas = [{ title: 'Lorentz', description: 'q(E+v×B)', formula: 'F=q(E+v\\times B)', fnName: 'lorentz' }]
export const invariants = [{ label: 'Non-zero B', expected: '> 0', run: ({ params }: { params: Record<string, number> }) => ({ passed: params.B > 0, actual: String(params.B) }) }]`

const RIGID_PARAMS = [{ id: 'Ix', min: 0.5, max: 5, step: 0.1, value: 1.0 }, { id: 'Iy', min: 0.5, max: 5, step: 0.1, value: 2.0 }, { id: 'Iz', min: 0.5, max: 5, step: 0.1, value: 3.0 }]
const RIGID_CODE = `
export const meta = { title: 'Euler Top', integrator: 'RK4', substeps: 3, domain: 'rigid_body' }
export function eulerDeriv(s: { qw: number; qx: number; qy: number; qz: number; wx: number; wy: number; wz: number }, p: Record<string, number>) {
  return { qw: -0.5 * (s.qx * s.wx + s.qy * s.wy + s.qz * s.wz), qx: 0.5 * (s.qw * s.wx + s.qy * s.wz - s.qz * s.wy), qy: 0.5 * (s.qw * s.wy + s.qz * s.wx - s.qx * s.wz), qz: 0.5 * (s.qw * s.wz + s.qx * s.wy - s.qy * s.wx), wx: ((p.Iy - p.Iz) / p.Ix) * s.wy * s.wz, wy: ((p.Iz - p.Ix) / p.Iy) * s.wz * s.wx, wz: ((p.Ix - p.Iy) / p.Iz) * s.wx * s.wy }
}
export function init() { return { qw: 1, qx: 0, qy: 0, qz: 0, wx: 1.0, wy: 0.6, wz: 0.8 } }
export function step(s: { qw: number; qx: number; qy: number; qz: number; wx: number; wy: number; wz: number }, p: Record<string, number>, dt: number) {
  const add = (a: typeof s, b: typeof s, k: number) => ({ qw: a.qw + b.qw * k, qx: a.qx + b.qx * k, qy: a.qy + b.qy * k, qz: a.qz + b.qz * k, wx: a.wx + b.wx * k, wy: a.wy + b.wy * k, wz: a.wz + b.wz * k })
  const k1 = eulerDeriv(s, p), k2 = eulerDeriv(add(s, k1, 0.5 * dt), p), k3 = eulerDeriv(add(s, k2, 0.5 * dt), p), k4 = eulerDeriv(add(s, k3, dt), p)
  const raw = { qw: s.qw + (dt / 6) * (k1.qw + 2 * k2.qw + 2 * k3.qw + k4.qw), qx: s.qx + (dt / 6) * (k1.qx + 2 * k2.qx + 2 * k3.qx + k4.qx), qy: s.qy + (dt / 6) * (k1.qy + 2 * k2.qy + 2 * k3.qy + k4.qy), qz: s.qz + (dt / 6) * (k1.qz + 2 * k2.qz + 2 * k3.qz + k4.qz), wx: s.wx + (dt / 6) * (k1.wx + 2 * k2.wx + 2 * k3.wx + k4.wx), wy: s.wy + (dt / 6) * (k1.wy + 2 * k2.wy + 2 * k3.wy + k4.wy), wz: s.wz + (dt / 6) * (k1.wz + 2 * k2.wz + 2 * k3.wz + k4.wz) }
  const qn = Math.hypot(raw.qw, raw.qx, raw.qy, raw.qz); return { ...raw, qw: raw.qw / qn, qx: raw.qx / qn, qy: raw.qy / qn, qz: raw.qz / qn }
}
export function observe(s: { qw: number; qx: number; qy: number; qz: number; wx: number; wy: number; wz: number }, p: Record<string, number>) {
  const ek = 0.5 * (p.Ix * s.wx * s.wx + p.Iy * s.wy * s.wy + p.Iz * s.wz * s.wz)
  return { bodies: [{ id: 'top', x: 0, y: 1, z: 0 }], shapes: [{ id: 'top', kind: 'box', quat: { w: s.qw, x: s.qx, y: s.qy, z: s.qz } }], metrics: { ek, Lx: p.Ix * s.wx, Ly: p.Iy * s.wy, Lz: p.Iz * s.wz, qNorm: Math.hypot(s.qw, s.qx, s.qy, s.qz) } }
}
export const formulas = [{ title: 'Euler equations', description: 'Torque-free top', formula: 'I\\dot\\omega = (I\\omega)\\times\\omega', fnName: 'eulerDeriv' }]
export const invariants = [{ label: 'Principal moments > 0', expected: 'Ix,Iy,Iz>0', run: ({ params }: { params: Record<string, number> }) => ({ passed: params.Ix > 0 && params.Iy > 0 && params.Iz > 0, actual: 'OK' }) }]`

const QUANTUM_PARAMS = [{ id: 'delta', min: 0, max: 5, step: 0.1, value: 1.0 }, { id: 'Omega', min: 0.5, max: 5, step: 0.1, value: 2.0 }, { id: 'hbar', min: 0.5, max: 2, step: 0.1, value: 1.0 }]
const QUANTUM_CODE = `
export const meta = { title: 'Rabi 2-Level', integrator: 'RK4', substeps: 3, domain: 'quantum' }
export function schrod(re: number[], im: number[], p: Record<string, number>) {
  const d = p.delta * 0.5, o = p.Omega * 0.5
  return { dre: [d * im[0]! + o * im[1]!, o * im[0]! - d * im[1]!], dim: [-d * re[0]! - o * re[1]!, -o * re[0]! + d * re[1]!] }
}
export function init() { return { re: [1, 0], im: [0, 0] } }
export function step(s: { re: number[]; im: number[] }, p: Record<string, number>, dt: number) {
  const add = (a: typeof s, dr: number[], di: number[], k: number) => ({ re: [a.re[0]! + dr[0]! * k, a.re[1]! + dr[1]! * k], im: [a.im[0]! + di[0]! * k, a.im[1]! + di[1]! * k] })
  const k1 = schrod(s.re, s.im, p), s2 = add(s, k1.dre, k1.dim, 0.5 * dt), k2 = schrod(s2.re, s2.im, p), s3 = add(s, k2.dre, k2.dim, 0.5 * dt), k3 = schrod(s3.re, s3.im, p), s4 = add(s, k3.dre, k3.dim, dt), k4 = schrod(s4.re, s4.im, p)
  return { re: [s.re[0]! + (dt / 6) * (k1.dre[0]! + 2 * k2.dre[0]! + 2 * k3.dre[0]! + k4.dre[0]!), s.re[1]! + (dt / 6) * (k1.dre[1]! + 2 * k2.dre[1]! + 2 * k3.dre[1]! + k4.dre[1]!)], im: [s.im[0]! + (dt / 6) * (k1.dim[0]! + 2 * k2.dim[0]! + 2 * k3.dim[0]! + k4.dim[0]!), s.im[1]! + (dt / 6) * (k1.dim[1]! + 2 * k2.dim[1]! + 2 * k3.dim[1]! + k4.dim[1]!)] }
}
export function observe(s: { re: number[]; im: number[] }, p: Record<string, number>) {
  const p0 = s.re[0]! ** 2 + s.im[0]! ** 2, p1 = s.re[1]! ** 2 + s.im[1]! ** 2
  const expectH = 0.5 * p.delta * (p0 - p1) + p.Omega * (s.re[0]! * s.re[1]! + s.im[0]! * s.im[1]!)
  return { bodies: [{ id: 'psi', x: p0, y: p1, z: 0 }], metrics: { norm: p0 + p1, expectH, dx: 1.0, dp: 0.6 * p.hbar } }
}
export const formulas = [{ title: 'Schrodinger', description: 'iħ dψ/dt = Hψ', formula: 'i\\dot\\psi = H\\psi', fnName: 'schrod' }]
export const invariants = [{ label: 'Initial norm = 1', expected: '1.000', run: ({ init, observe, params }: { init: (p: Record<string, number>) => unknown; observe: (s: unknown, p: Record<string, number>) => { metrics: Record<string, number> }; params: Record<string, number> }) => { const n = observe(init(params), params).metrics.norm ?? 0; return { passed: Math.abs(n - 1) < 1e-6, actual: n.toFixed(4) } } }]`

describe('Layer 2 domain profiles: Golden + Mutant pairs', () => {
  it('orbital: passes Kepler golden orbit and catches 1/r^2.15 mutant via LRL', async () => {
    const passRep = await verifyPair('kepler.scene', ORBITAL_PARAMS, ORBITAL_CODE, [{ id: 't' }, { id: 'E' }, { id: 'ek' }, { id: 'ep' }])
    expect(passRep.status).toBe('pass')
    expect(passRep.checks.find((c) => c.id === 'orbital-angmom')?.severity).toBe('pass')
    expect(passRep.checks.find((c) => c.id === 'orbital-lrl')?.severity).toBe('pass')
    expect(passRep.checks.find((c) => c.id === 'spatial-rotation')?.severity).toBe('pass')
    const failRep = await verifyPair('kepler-mut.scene', ORBITAL_PARAMS, ORBITAL_CODE.replace('r * r * r', 'Math.pow(r, 3.15)'), [{ id: 't' }, { id: 'ek' }, { id: 'ep' }])
    expect(failRep.checks.find((c) => c.id === 'orbital-lrl')?.severity).toBe('fail')
  })

  it('em: passes cyclotron helix (E=0) and catches parallel force mutant', async () => {
    const passRep = await verifyPair('em.scene', EM_PARAMS, EM_CODE, [{ id: 't' }, { id: 'ek' }, { id: 'ep' }])
    expect(passRep.status).toBe('pass')
    expect(passRep.checks.find((c) => c.id === 'em-zero-work')?.severity).toBe('pass')
    const failRep = await verifyPair('em-mut.scene', EM_PARAMS, EM_CODE.replace('ay: 0', 'ay: 0.5'), [{ id: 't' }, { id: 'ek' }, { id: 'ep' }])
    expect(failRep.checks.find((c) => c.id === 'em-zero-work')?.severity).toBe('fail')
  })

  it('rigid_body: passes torque-free Euler top and catches drifting q & missing 0.5', async () => {
    const passRep = await verifyPair('top.scene', RIGID_PARAMS, RIGID_CODE, [{ id: 't' }, { id: 'ek' }, { id: 'Lx' }, { id: 'Ly' }, { id: 'Lz' }, { id: 'qNorm' }])
    expect(passRep.status).toBe('pass')
    expect(passRep.checks.find((c) => c.id === 'rigid-quat-norm')?.severity).toBe('pass')
    expect(passRep.checks.find((c) => c.id === 'rigid-angmom')?.severity).toBe('pass')
    expect(passRep.checks.find((c) => c.id === 'rigid-ek')?.severity).toBe('pass')
    const mut = RIGID_CODE.replace('qw: raw.qw / qn, qx: raw.qx / qn, qy: raw.qy / qn, qz: raw.qz / qn', 'qw: raw.qw * 1.002, qx: raw.qx, qy: raw.qy, qz: raw.qz').replace('const ek = 0.5 * (', 'const ek = (')
    const failRep = await verifyPair('top-mut.scene', RIGID_PARAMS, mut, [{ id: 't' }, { id: 'ek' }, { id: 'qNorm' }])
    expect(failRep.checks.find((c) => c.id === 'rigid-quat-norm')?.severity).toBe('fail')
    expect(failRep.checks.find((c) => c.id === 'rigid-ek')?.severity).toBe('fail')
  })

  it('quantum: passes unitary Rabi system and catches decay & Heisenberg violation', async () => {
    const passRep = await verifyPair('q.scene', QUANTUM_PARAMS, QUANTUM_CODE, [{ id: 't' }, { id: 'norm' }, { id: 'expectH' }])
    expect(passRep.status).toBe('pass')
    expect(passRep.checks.find((c) => c.id === 'quantum-unitarity')?.severity).toBe('pass')
    expect(passRep.checks.find((c) => c.id === 'quantum-energy')?.severity).toBe('pass')
    expect(passRep.checks.find((c) => c.id === 'quantum-heisenberg')?.severity).toBe('pass')
    const mut = QUANTUM_CODE.replace('re: [s.re[0]! +', 're: [0.995 * (s.re[0]! +').replace('s.re[1]! + (dt / 6) * (k1.dre[1]! + 2 * k2.dre[1]! + 2 * k3.dre[1]! + k4.dre[1]!)]', 's.re[1]! + (dt / 6) * (k1.dre[1]! + 2 * k2.dre[1]! + 2 * k3.dre[1]! + k4.dre[1]!))]').replace('dp: 0.6 * p.hbar', 'dp: 0.2 * p.hbar')
    const failRep = await verifyPair('q-mut.scene', QUANTUM_PARAMS, mut, [{ id: 't' }, { id: 'norm' }, { id: 'expectH' }])
    expect(failRep.checks.find((c) => c.id === 'quantum-unitarity')?.severity).toBe('fail')
    expect(failRep.checks.find((c) => c.id === 'quantum-heisenberg')?.severity).toBe('fail')
  })

  it('parseQuaternion normalizes all supported formats and rejects invalid input', () => {
    expect(parseQuaternion({ w: 2, x: 0, y: 0, z: 0 })).toEqual([0, 0, 0, 1])
    expect(parseQuaternion({ qw: 0, qx: 3, qy: 4, qz: 0 })).toEqual([0.6, 0.8, 0, 0])
    expect(parseQuaternion([0, 0, 2, 0])).toEqual([0, 0, 1, 0])
    expect(parseQuaternion({ w: 0, x: 0, y: 0, z: 0 })).toBeNull()
    expect(parseQuaternion({ w: Number.NaN, x: 0, y: 0, z: 0 })).toBeNull()
    expect(parseQuaternion(undefined)).toBeNull()
  })
})
