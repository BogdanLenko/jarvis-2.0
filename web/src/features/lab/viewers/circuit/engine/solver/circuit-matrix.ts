import type { ICircuitComponent, ICircuitDocument } from '../circuit-types'

export function solveLinearSystem(matrix: number[][], rhs: number[]): number[] | null {
  const n = rhs.length
  const a = matrix.map((row) => row.slice())
  const b = rhs.slice()
  for (let col = 0; col < n; col++) {
    let pivot = col
    let best = Math.abs(a[col]![col]!)
    for (let row = col + 1; row < n; row++) {
      const mag = Math.abs(a[row]![col]!)
      if (mag > best) { best = mag; pivot = row }
    }
    if (best < 1e-14 || !Number.isFinite(best)) return null
    if (pivot !== col) {
      const tmpRow = a[col]!; a[col] = a[pivot]!; a[pivot] = tmpRow
      const tmpB = b[col]!; b[col] = b[pivot]!; b[pivot] = tmpB
    }
    const diag = a[col]![col]!
    for (let row = col + 1; row < n; row++) {
      const factor = a[row]![col]! / diag
      if (factor === 0) continue
      for (let k = col; k < n; k++) a[row]![k] = a[row]![k]! - factor * a[col]![k]!
      b[row] = b[row]! - factor * b[col]!
    }
  }
  const x = new Array<number>(n).fill(0)
  for (let row = n - 1; row >= 0; row--) {
    let sum = b[row]!
    for (let k = row + 1; k < n; k++) sum -= a[row]![k]! * x[k]!
    const val = sum / a[row]![row]!
    if (!Number.isFinite(val)) return null
    x[row] = val
  }
  return x
}

export function buildNodeMap(doc: ICircuitDocument): { pinNode: Record<string, number>; nodeCount: number } {
  const parent = new Map<string, string>()
  const ensure = (pin: string): void => { if (!parent.has(pin)) parent.set(pin, pin) }
  const find = (pin: string): string => {
    let cur = pin
    while (parent.get(cur) !== cur) cur = parent.get(cur)!
    let node = pin
    while (parent.get(node) !== cur) { const next = parent.get(node)!; parent.set(node, cur); node = next }
    return cur
  }
  const union = (a: string, b: string): void => { ensure(a); ensure(b); const ra = find(a); const rb = find(b); if (ra !== rb) parent.set(ra, rb) }
  for (const c of doc.components) {
    if (c.kind === 'ground') ensure(`${c.id}:gnd`)
    else { ensure(`${c.id}:a`); ensure(`${c.id}:b`) }
  }
  for (const w of doc.wires) union(w.from, w.to)
  const gndComp = doc.components.find((c) => c.kind === 'ground')
  const firstSrc = doc.components.find((c) => c.kind === 'voltage_source')
  const refPin = gndComp ? `${gndComp.id}:gnd` : firstSrc ? `${firstSrc.id}:b` : parent.keys().next().value
  const rootToIdx = new Map<string, number>()
  if (refPin) rootToIdx.set(find(refPin), 0)
  let nextIdx = 1
  for (const pin of parent.keys()) { const r = find(pin); if (!rootToIdx.has(r)) rootToIdx.set(r, nextIdx++) }
  const pinNode: Record<string, number> = {}
  for (const pin of parent.keys()) pinNode[pin] = rootToIdx.get(find(pin))!
  return { pinNode, nodeCount: nextIdx }
}

export function sourceVoltageAt(comp: ICircuitComponent, timeSec: number): number {
  const amp = comp.voltage ?? 5
  const freq = comp.freqHz ?? 0
  if (freq <= 0) return amp
  return amp * Math.sin(2 * Math.PI * freq * timeSec + ((comp.phaseDeg ?? 0) * Math.PI) / 180)
}
