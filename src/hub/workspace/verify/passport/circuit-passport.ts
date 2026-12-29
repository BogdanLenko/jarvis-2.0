import type { IVerificationReport, IVerifiedCheck } from '../verify-types'
import type { IScenePassportAmbiguity } from './scene-passport'

export const CIRCUIT_KINDS = [
  'voltage_source', 'resistor', 'capacitor', 'inductor',
  'lamp', 'led', 'diode', 'switch', 'ammeter', 'voltmeter', 'buzzer', 'ground',
] as const

export type TCircuitComponentKind = (typeof CIRCUIT_KINDS)[number]

export interface ICircuitPassportComponent {
  id: string
  kind: TCircuitComponentKind
  value: number | null
  unit?: string
  freqHz?: number
  polarity?: string
}

export interface ICircuitPassportConnection {
  from: string
  to: string
  note?: string
}

export interface ICircuitPassport {
  domain: 'circuit'
  sourceType: 'dc' | 'ac' | 'transient'
  components: ICircuitPassportComponent[]
  connections: ICircuitPassportConnection[]
  ambiguities: IScenePassportAmbiguity[]
  units: 'SI'
}

const VALID_KINDS = new Set<string>(CIRCUIT_KINDS)
const VALID_SOURCES = new Set<string>(['dc', 'ac', 'transient'])
const POSITIVE_VAL_KINDS = new Set<string>(['resistor', 'capacitor', 'inductor'])

function refComponentId(endpoint: string): string {
  const idx = endpoint.indexOf(':')
  return idx >= 0 ? endpoint.slice(0, idx).trim() : endpoint.trim()
}

export function validateCircuitPassport(raw: unknown): IVerifiedCheck {
  const errors: string[] = []
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { id: 'circuit-passport', group: 'domain', label: 'CircuitPassport schema & assumptions', expected: 'valid SI circuit passport', actual: 'not an object', severity: 'fail' }
  }
  const p = raw as Partial<ICircuitPassport>
  if (p.domain !== 'circuit') errors.push(`domain must be "circuit" (got "${String(p.domain)}")`)
  if (p.units !== 'SI') errors.push(`units must be "SI" (got "${String(p.units)}")`)
  if (!p.sourceType || !VALID_SOURCES.has(p.sourceType)) errors.push(`invalid sourceType "${String(p.sourceType)}"`)

  const comps = Array.isArray(p.components) ? p.components : []
  const ids = new Set<string>()
  let hasGround = false
  if (comps.length === 0) errors.push('components[] must not be empty')
  for (const c of comps) {
    ids.add(c.id)
    if (!VALID_KINDS.has(c.kind)) errors.push(`component "${c.id}": invalid kind "${String(c.kind)}"`)
    if (c.kind === 'ground') hasGround = true
    if (POSITIVE_VAL_KINDS.has(c.kind) && (typeof c.value !== 'number' || !Number.isFinite(c.value) || c.value <= 0)) {
      errors.push(`component "${c.id}": unresolved or non-positive value (${String(c.value)})`)
    }
    if (c.kind === 'voltage_source' && (typeof c.value !== 'number' || !Number.isFinite(c.value))) {
      errors.push(`component "${c.id}": unresolved source voltage (${String(c.value)})`)
    }
    if (typeof c.freqHz === 'number' && (!Number.isFinite(c.freqHz) || c.freqHz < 0)) {
      errors.push(`component "${c.id}": invalid freqHz (${c.freqHz})`)
    }
  }
  if (!hasGround) errors.push('missing ground reference')

  const conns = Array.isArray(p.connections) ? p.connections : []
  if (conns.length === 0) errors.push('connections[] must not be empty')
  for (const cn of conns) {
    if (!ids.has(refComponentId(cn.from))) errors.push(`connection from unknown "${cn.from}"`)
    if (!ids.has(refComponentId(cn.to))) errors.push(`connection to unknown "${cn.to}"`)
  }
  return {
    id: 'circuit-passport',
    group: 'domain',
    label: 'CircuitPassport schema & assumptions',
    expected: 'valid SI circuit passport, 0 unresolved nulls',
    actual: errors.length === 0 ? `${comps.length} components, ${conns.length} links OK` : errors.join('; '),
    severity: errors.length === 0 ? 'pass' : 'fail',
  }
}

interface IRawCircuitComp { id: string; kind: string; resistance?: number; capacitance?: number; inductance?: number; voltage?: number }
interface IRawCircuit { components?: IRawCircuitComp[]; wires?: Array<{ id?: string; from: string; to: string }>; passport?: unknown }

export function validateCircuitFile(rawCircuit: unknown, rawPassport?: unknown): IVerifiedCheck[] {
  const errors: string[] = []
  if (!rawCircuit || typeof rawCircuit !== 'object' || Array.isArray(rawCircuit)) {
    return [{ id: 'circuit-netlist', group: 'domain', label: 'Circuit netlist integrity', expected: 'valid circuit JSON', actual: 'not an object', severity: 'fail' }]
  }
  const c = rawCircuit as IRawCircuit
  const comps = Array.isArray(c.components) ? c.components : []
  const ids = new Set<string>(); let hasGround = false
  for (const item of comps) {
    ids.add(item.id)
    if (!VALID_KINDS.has(item.kind)) errors.push(`invalid kind "${item.kind}" on ${item.id}`)
    if (item.kind === 'ground') hasGround = true
    if (item.kind === 'resistor' && (typeof item.resistance !== 'number' || item.resistance <= 0)) errors.push(`${item.id}: resistance <= 0`)
    if (item.kind === 'capacitor' && (typeof item.capacitance !== 'number' || item.capacitance <= 0)) errors.push(`${item.id}: capacitance <= 0`)
    if (item.kind === 'inductor' && (typeof item.inductance !== 'number' || item.inductance <= 0)) errors.push(`${item.id}: inductance <= 0`)
  }
  if (!hasGround) errors.push('missing ground component')
  const wires = Array.isArray(c.wires) ? c.wires : []
  for (const w of wires) {
    if (!ids.has(refComponentId(w.from))) errors.push(`dangling wire from "${w.from}"`)
    if (!ids.has(refComponentId(w.to))) errors.push(`dangling wire to "${w.to}"`)
  }
  const checks: IVerifiedCheck[] = [{
    id: 'circuit-netlist', group: 'domain', label: 'Circuit netlist integrity',
    expected: 'valid kinds, ground & closed wires',
    actual: errors.length === 0 ? `${comps.length} parts, ${wires.length} wires OK` : errors.join('; '),
    severity: errors.length === 0 ? 'pass' : 'fail',
  }]
  const passport = rawPassport ?? c.passport
  if (passport !== undefined) checks.push(validateCircuitPassport(passport))
  return checks
}

export function buildPassportCliReport(sourcePath: string, sha256: string, domain: string, checks: IVerifiedCheck[]): IVerificationReport {
  const hasFail = checks.some((ch) => ch.severity === 'fail')
  const hasWarn = checks.some((ch) => ch.severity === 'warn')
  return {
    status: hasFail ? 'fail' : hasWarn ? 'warn' : 'pass',
    sha256, verifiedAt: new Date().toISOString(), integrator: 'passport-validator', domain,
    sourcePath, constants: [], assumptions: [], warnings: [], checks, steps: [],
  }
}
