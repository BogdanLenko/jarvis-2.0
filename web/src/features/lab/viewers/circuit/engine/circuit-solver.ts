import type { ICircuitComponent, ICircuitDocument, ICircuitMemory, ICircuitReading, ICircuitSolution } from './circuit-types'
import { buildNodeMap, solveLinearSystem, sourceVoltageAt } from './solver/circuit-matrix'

const G_ON_SWITCH = 1e3
const G_OFF_SWITCH = 1e-9
const G_AMMETER = 1e4
const G_VOLTMETER = 1e-9
const G_DIODE_ON = 0.2
const G_DIODE_OFF = 1e-8
const G_LEAK = 1e-12
const MAX_DIODE_ITERS = 6

export function createCircuitMemory(): ICircuitMemory {
  return { capVoltages: {}, indCurrents: {}, diodeStates: {} }
}

function getBranchG(comp: ICircuitComponent, dtSec: number): number {
  if (comp.kind === 'resistor' || comp.kind === 'lamp' || comp.kind === 'buzzer') return 1 / Math.max(1e-4, comp.resistance ?? 100)
  if (comp.kind === 'switch') return comp.isClosed !== false ? G_ON_SWITCH : G_OFF_SWITCH
  if (comp.kind === 'ammeter') return G_AMMETER
  if (comp.kind === 'voltmeter') return G_VOLTMETER
  if (comp.kind === 'capacitor') return Math.max(1e-12, comp.capacitance ?? 1e-4) / dtSec
  if (comp.kind === 'inductor') return dtSec / Math.max(1e-9, comp.inductance ?? 0.1)
  return 0
}

export function solveCircuitStep(doc: ICircuitDocument, memory: ICircuitMemory, timeSec: number, dtSec: number): ICircuitSolution {
  const dt = Math.max(1e-6, dtSec)
  const { pinNode, nodeCount } = buildNodeMap(doc)
  const sources = doc.components.filter((c) => c.kind === 'voltage_source')
  const diodes = doc.components.filter((c) => c.kind === 'diode' || c.kind === 'led')
  const unkCount = Math.max(0, nodeCount - 1) + sources.length
  if (unkCount === 0) return { time: timeSec, nodeVoltages: {}, readings: {}, kclResidualA: 0, powerSourceW: 0, powerLoadW: 0, isValid: true }

  const diodeState = new Map<string, boolean>()
  for (const d of diodes) diodeState.set(d.id, Boolean(memory.diodeStates[d.id]))

  let x: number[] | null = null
  for (let iter = 0; iter < MAX_DIODE_ITERS; iter++) {
    const mat = Array.from({ length: unkCount }, () => new Array<number>(unkCount).fill(0))
    const rhs = new Array<number>(unkCount).fill(0)
    const stampG = (na: number, nb: number, g: number): void => {
      if (na > 0) mat[na - 1]![na - 1]! += g
      if (nb > 0) mat[nb - 1]![nb - 1]! += g
      if (na > 0 && nb > 0) { mat[na - 1]![nb - 1]! -= g; mat[nb - 1]![na - 1]! -= g }
    }
    const stampI = (na: number, nb: number, iAB: number): void => {
      if (na > 0) rhs[na - 1]! -= iAB
      if (nb > 0) rhs[nb - 1]! += iAB
    }
    for (let i = 0; i < nodeCount - 1; i++) mat[i]![i]! += G_LEAK
    for (const c of doc.components) {
      if (c.kind === 'ground' || c.kind === 'voltage_source') continue
      const na = pinNode[`${c.id}:a`] ?? 0; const nb = pinNode[`${c.id}:b`] ?? 0
      if (c.kind === 'diode' || c.kind === 'led') {
        const vf = c.forwardVoltage ?? (c.kind === 'led' ? 2.0 : 0.7)
        if (diodeState.get(c.id)) { stampG(na, nb, G_DIODE_ON); stampI(na, nb, -G_DIODE_ON * vf) }
        else stampG(na, nb, G_DIODE_OFF)
      } else {
        const g = getBranchG(c, dt); stampG(na, nb, g)
        if (c.kind === 'capacitor') stampI(na, nb, -g * (memory.capVoltages[c.id] ?? 0))
        if (c.kind === 'inductor') stampI(na, nb, memory.indCurrents[c.id] ?? 0)
      }
    }
    sources.forEach((src, sIdx) => {
      const row = nodeCount - 1 + sIdx
      const na = pinNode[`${src.id}:a`] ?? 0; const nb = pinNode[`${src.id}:b`] ?? 0
      if (na > 0) { mat[row]![na - 1]! += 1; mat[na - 1]![row]! += 1 }
      if (nb > 0) { mat[row]![nb - 1]! -= 1; mat[nb - 1]![row]! -= 1 }
      rhs[row] = sourceVoltageAt(src, timeSec)
    })
    x = solveLinearSystem(mat, rhs)
    if (!x) return { time: timeSec, nodeVoltages: {}, readings: {}, kclResidualA: Infinity, powerSourceW: 0, powerLoadW: 0, isValid: false, error: 'Singular circuit (missing ground or shorted source)' }
    if (diodes.length === 0) break
    let changed = false
    for (const d of diodes) {
      const na = pinNode[`${d.id}:a`] ?? 0; const nb = pinNode[`${d.id}:b`] ?? 0
      const va = na > 0 ? x[na - 1]! : 0; const vb = nb > 0 ? x[nb - 1]! : 0
      const vf = d.forwardVoltage ?? (d.kind === 'led' ? 2.0 : 0.7)
      const prev = Boolean(diodeState.get(d.id)); const next = va - vb > vf
      if (next !== prev) { diodeState.set(d.id, next); changed = true }
    }
    if (!changed) break
  }

  const sol = x!; const vOf = (n: number): number => (n > 0 ? sol[n - 1]! : 0)
  const readings: Record<string, ICircuitReading> = {}
  const kcl = new Array<number>(nodeCount).fill(0)
  let powerSourceW = 0; let powerLoadW = 0
  sources.forEach((src, sIdx) => {
    const na = pinNode[`${src.id}:a`] ?? 0; const nb = pinNode[`${src.id}:b`] ?? 0
    const va = vOf(na); const vb = vOf(nb); const iLeaveA = sol[nodeCount - 1 + sIdx]!
    const iIntoA = -iLeaveA; kcl[na] = kcl[na]! + iLeaveA; kcl[nb] = kcl[nb]! - iLeaveA
    const power = (va - vb) * iIntoA; if (power > 0) powerSourceW += power
    readings[src.id] = { id: src.id, va, vb, voltage: va - vb, current: iIntoA, power: -power, glow: 0 }
  })
  for (const c of doc.components) {
    if (c.kind === 'ground' || c.kind === 'voltage_source') continue
    const na = pinNode[`${c.id}:a`] ?? 0; const nb = pinNode[`${c.id}:b`] ?? 0
    const va = vOf(na); const vb = vOf(nb); const dv = va - vb
    let current = 0; let glow = 0; let isConducting: boolean | undefined
    if (c.kind === 'diode' || c.kind === 'led') {
      isConducting = Boolean(diodeState.get(c.id)); memory.diodeStates[c.id] = isConducting
      const vf = c.forwardVoltage ?? (c.kind === 'led' ? 2.0 : 0.7)
      current = isConducting ? G_DIODE_ON * (dv - vf) : G_DIODE_OFF * dv
      if (c.kind === 'led') glow = Math.min(1, Math.max(0, current / 0.02))
    } else {
      const g = getBranchG(c, dt)
      if (c.kind === 'capacitor') { current = g * (dv - (memory.capVoltages[c.id] ?? 0)); memory.capVoltages[c.id] = dv }
      else if (c.kind === 'inductor') { current = (memory.indCurrents[c.id] ?? 0) + g * dv; memory.indCurrents[c.id] = current }
      else current = g * dv
    }
    const power = dv * current; kcl[na] = kcl[na]! + current; kcl[nb] = kcl[nb]! - current
    if (c.kind === 'lamp') glow = Math.min(1, Math.max(0, power / Math.max(0.01, c.ratedPower ?? 0.35)))
    if (c.kind === 'buzzer') glow = Math.min(1, Math.max(0, power / 0.1))
    powerLoadW += power
    readings[c.id] = { id: c.id, va, vb, voltage: dv, current, power, glow, ...(isConducting !== undefined ? { isConducting } : {}) }
  }
  const nodeVoltages: Record<string, number> = {}
  for (let i = 0; i < nodeCount; i++) nodeVoltages[`N${i}`] = vOf(i)
  let kclResidualA = 0
  for (let i = 1; i < nodeCount; i++) kclResidualA = Math.max(kclResidualA, Math.abs(kcl[i]!))
  return { time: timeSec, nodeVoltages, readings, kclResidualA, powerSourceW, powerLoadW, isValid: true }
}
