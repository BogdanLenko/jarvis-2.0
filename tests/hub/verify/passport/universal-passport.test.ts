import { afterEach, describe, expect, it } from 'bun:test'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { verifySceneBundle } from '@/hub/workspace/verify'
import { validateCircuitFile, validateCircuitPassport, validateScenePassport, validateUniversalPassport } from '@/hub/workspace/verify/passport'

const WORKER_SCRIPT = resolve(import.meta.dir, '../../../../src/hub/workspace/verify/verify-worker.ts')
let tempRoot = ''
afterEach(async () => { if (tempRoot) { await rm(tempRoot, { recursive: true, force: true }); tempRoot = '' } })

const VALID_3D_PASSPORT = {
  domain: 'orbital', gravity: [0, 0, 0], units: 'SI', ambiguities: [],
  bodies: [{ id: 'planet', shape: 'sphere', mass: 1, pos: [1.5, 0, 0], vel: [0, 0, 1.4], fixed: false }],
  constraints: [], contacts: [],
  fields: [{ id: 'mu', kind: 'gravity', value: 4.0, unit: 'm³/s²' }],
}

const VALID_CIRCUIT_PASSPORT = {
  domain: 'circuit', sourceType: 'dc', units: 'SI', ambiguities: [],
  components: [
    { id: 'v1', kind: 'voltage_source', value: 9, unit: 'V', polarity: 'top +' },
    { id: 'r1', kind: 'resistor', value: 330, unit: 'Ohm' },
    { id: 'gnd1', kind: 'ground', value: 0 },
  ],
  connections: [{ from: 'v1:a', to: 'r1:a' }, { from: 'r1:b', to: 'v1:b' }, { from: 'v1:b', to: 'gnd1:gnd' }],
}

const VALID_CIRCUIT = {
  title: 'RC Test',
  components: [
    { id: 'v1', kind: 'voltage_source', voltage: 9 },
    { id: 'r1', kind: 'resistor', resistance: 330 },
    { id: 'gnd1', kind: 'ground' },
  ],
  wires: [
    { from: 'v1:a', to: 'r1:a' },
    { from: 'r1:b', to: 'v1:b' },
    { from: 'v1:b', to: 'gnd1:gnd' },
  ],
}

describe('Universal passport verification (3D, 2D & circuits)', () => {
  it('validates 3D ScenePassport with gravity[3] and fields[], rejects unresolved nulls', () => {
    expect(validateScenePassport(VALID_3D_PASSPORT).id).toBe('scene-passport')
    expect(validateScenePassport(VALID_3D_PASSPORT).severity).toBe('pass')
    expect(validateScenePassport({ ...VALID_3D_PASSPORT, gravity: [0, -9.81] }).severity).toBe('fail')
    expect(validateScenePassport({ ...VALID_3D_PASSPORT, bodies: [{ ...VALID_3D_PASSPORT.bodies[0]!, mass: null }] }).severity).toBe('fail')
    expect(validateScenePassport({ ...VALID_3D_PASSPORT, fields: [{ id: 'B', kind: 'magnetic', value: null }] }).severity).toBe('fail')
  })

  it('validates CircuitPassport and rejects missing ground, null values, and bad links', () => {
    expect(validateCircuitPassport(VALID_CIRCUIT_PASSPORT).severity).toBe('pass')
    expect(validateUniversalPassport(VALID_CIRCUIT_PASSPORT).id).toBe('circuit-passport')
    expect(validateCircuitPassport({ ...VALID_CIRCUIT_PASSPORT, components: VALID_CIRCUIT_PASSPORT.components.slice(0, 2) }).severity).toBe('fail')
    expect(validateCircuitPassport({ ...VALID_CIRCUIT_PASSPORT, components: [{ id: 'r1', kind: 'resistor', value: null }, { id: 'gnd', kind: 'ground', value: 0 }] }).severity).toBe('fail')
    expect(validateCircuitPassport({ ...VALID_CIRCUIT_PASSPORT, connections: [{ from: 'v1:a', to: 'ghost:b' }] }).severity).toBe('fail')
    expect(validateCircuitFile(VALID_CIRCUIT, VALID_CIRCUIT_PASSPORT).every((ch) => ch.severity === 'pass')).toBe(true)
    expect(validateCircuitFile({ ...VALID_CIRCUIT, wires: [{ from: 'v1:a', to: 'missing:b' }] })[0]?.severity).toBe('fail')
  })

  it('runs 3D scene-passport.json check inside verifySceneBundle()', async () => {
    tempRoot = await mkdtemp(join(tmpdir(), 'jarvis-p3d-'))
    const dir = join(tempRoot, 'orb.scene'); await mkdir(dir, { recursive: true })
    await writeFile(join(dir, 'manifest.json'), JSON.stringify({ id: 'orb', title: 'Orb', description: 'd', engine: 'custom', params: [{ id: 'mu', min: 1, max: 10, step: 0.5, value: 4 }], toggles: [], camera: { position: [0, 3, 5], target: [0, 0, 0] }, durationSec: 5 }))
    await writeFile(join(dir, 'scene-passport.json'), JSON.stringify({ ...VALID_3D_PASSPORT, bodies: [{ ...VALID_3D_PASSPORT.bodies[0]!, mass: null }] }))
    await writeFile(join(dir, 'physics.ts'), `
export const meta = { title: 'Orb', integrator: 'RK4', substeps: 2, domain: 'mechanics' }
export function acc(x: number) { return -x }
export function init() { return { x: 1, vx: 0 } }
export function step(s: { x: number; vx: number }, _p: Record<string, number>, dt: number) {
  const k1x = s.vx, k1v = acc(s.x), k2x = s.vx + 0.5 * dt * k1v, k2v = acc(s.x + 0.5 * dt * k1x)
  const k3x = s.vx + 0.5 * dt * k2v, k3v = acc(s.x + 0.5 * dt * k2x), k4x = s.vx + dt * k3v, k4v = acc(s.x + dt * k3x)
  return { x: s.x + (dt / 6) * (k1x + 2 * k2x + 2 * k3x + k4x), vx: s.vx + (dt / 6) * (k1v + 2 * k2v + 2 * k3v + k4v) }
}
export function observe(s: { x: number; vx: number }) { return { bodies: [{ id: 'p', x: s.x, y: 0, z: 0, vx: s.vx, vy: 0, vz: 0, mass: 1 }], metrics: { ek: 0.5 * s.vx * s.vx, ep: 0.5 * s.x * s.x } } }
export const formulas = [{ title: 'HO', description: 'a=-x', formula: 'a=-x', fnName: 'acc' }]`)
    const rep = await verifySceneBundle(dir)
    expect(rep.status).toBe('fail')
    expect(rep.checks.find((c) => c.id === 'scene-passport')?.severity).toBe('fail')
  })

  it('validates .circuit + sibling .passport.json via verify-worker CLI', async () => {
    tempRoot = await mkdtemp(join(tmpdir(), 'jarvis-ccli-'))
    const okPath = join(tempRoot, 'led.circuit'); const badPath = join(tempRoot, 'bad.circuit')
    await writeFile(okPath, JSON.stringify(VALID_CIRCUIT))
    await writeFile(join(tempRoot, 'led.passport.json'), JSON.stringify(VALID_CIRCUIT_PASSPORT))
    await writeFile(badPath, JSON.stringify({ components: [{ id: 'r1', kind: 'resistor', resistance: 100 }], wires: [{ from: 'r1:a', to: 'ghost:b' }] }))

    const okProc = Bun.spawn(['bun', WORKER_SCRIPT, '--json', okPath], { stdout: 'pipe', stderr: 'pipe' })
    expect(await okProc.exited).toBe(0)
    const okRep = JSON.parse(await new Response(okProc.stdout).text()) as { status: string; domain: string; checks: Array<{ id: string; severity: string }> }
    expect(okRep.status).toBe('pass')
    expect(okRep.domain).toBe('circuit')
    expect(okRep.checks.find((c) => c.id === 'circuit-passport')?.severity).toBe('pass')

    const badProc = Bun.spawn(['bun', WORKER_SCRIPT, '--json', badPath], { stdout: 'pipe', stderr: 'pipe' })
    expect(await badProc.exited).toBe(1)
    const badRep = JSON.parse(await new Response(badProc.stdout).text()) as { status: string }
    expect(badRep.status).toBe('fail')
  })
})
