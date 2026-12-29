import type { IVerifiedCheck, IVerifiedStep } from '../verify-types'

export interface IBindingBody { x: number; y: number; z?: number; vx?: number; vy?: number; vz?: number }
export interface IBindingObs { bodies: IBindingBody[]; metrics: Record<string, number> }
export interface IFormulaSpec { title: string; description: string; formula: string; fnName: string }

const ROOT_FNS = new Set(['init', 'step', 'observe'])

export function mutateValue(val: unknown): unknown {
  if (typeof val === 'boolean') return !val
  if (typeof val === 'number') return Number.isFinite(val) ? (Math.abs(val) < 1e-6 ? 0.37 : val * -1.35 + 0.37) : val
  if (Array.isArray(val)) return val.map((item) => (typeof item === 'number' || typeof item === 'boolean' ? mutateValue(item) : item))
  if (val && typeof val === 'object') {
    const proto = Object.getPrototypeOf(val)
    if (proto !== Object.prototype && proto !== null) return val
    const out: Record<string, unknown> = { ...(val as Record<string, unknown>) }
    for (const key of Object.keys(out)) {
      const v = out[key]
      if (typeof v === 'number' || typeof v === 'boolean' || Array.isArray(v)) out[key] = mutateValue(v)
    }
    return out
  }
  return val
}

export function sampleTrajectory(
  init: (p: Record<string, number>) => unknown,
  step: (s: unknown, p: Record<string, number>, dt: number) => unknown,
  observe: (s: unknown, p: Record<string, number>) => IBindingObs,
  params: Record<string, number>,
  substeps: number,
): number[][] {
  let state = init(params)
  const frames: number[][] = []
  for (let i = 1; i <= 40; i++) {
    for (let sub = 0; sub < substeps; sub++) state = step(state, params, 0.01 / substeps)
    if (i % 4 !== 0) continue
    const obs = observe(state, params)
    frames.push([
      ...obs.bodies.flatMap((b) => [b.x, b.y, b.z ?? 0, b.vx ?? 0, b.vy ?? 0, b.vz ?? 0]),
      ...Object.values(obs.metrics),
    ])
  }
  return frames
}

export function runMutationBindingCheck(
  mod: Record<string, unknown>,
  formulas: IFormulaSpec[],
  init: (p: Record<string, number>) => unknown,
  step: (s: unknown, p: Record<string, number>, dt: number) => unknown,
  observe: (s: unknown, p: Record<string, number>) => IBindingObs,
  params: Record<string, number>,
  substeps: number,
  hitCounts: Record<string, number>,
  origMap: Record<string, (...args: unknown[]) => unknown>,
  setMutateTarget: (target: string | null) => void,
): { check: IVerifiedCheck; steps: IVerifiedStep[] } {
  const baseline = sampleTrajectory(init, step, observe, params, substeps)
  const steps: IVerifiedStep[] = []
  let bindingErrors = 0
  const badFns: string[] = []

  formulas.forEach((f, idx) => {
    const target = mod[f.fnName]
    if (typeof target !== 'function') { bindingErrors += 1; badFns.push(`${f.fnName}(missing)`); return }
    const hits = hitCounts[f.fnName] ?? 0
    let statusNote = `hits: ${hits}`
    if (hits === 0) {
      bindingErrors += 1
      badFns.push(`${f.fnName}(never called)`)
    } else if (!ROOT_FNS.has(f.fnName)) {
      setMutateTarget(f.fnName)
      let maxDelta = 0
      let didDiverge = false
      try {
        const mut = sampleTrajectory(init, step, observe, params, substeps)
        for (let k = 0; k < Math.min(baseline.length, mut.length); k++) {
          const mutRow = mut[k]!
          if (mutRow.some((val) => !Number.isFinite(val))) { didDiverge = true; break }
          const dist = Math.sqrt(baseline[k]!.reduce((acc, val, col) => acc + (val - (mutRow[col] ?? 0)) ** 2, 0))
          if (!Number.isFinite(dist)) { didDiverge = true; break }
          if (dist > maxDelta) maxDelta = dist
        }
      } catch {
        didDiverge = true
      }
      setMutateTarget(null)
      if (!didDiverge && maxDelta < 1e-9) {
        bindingErrors += 1
        badFns.push(`${f.fnName}(mutation had 0 effect)`)
      } else {
        statusNote = didDiverge ? `hits: ${hits} · mutation diverged (NaN/Inf)` : `hits: ${hits} · max_t Δ=${maxDelta.toExponential(1)}`
      }
    }
    steps.push({
      id: idx + 1, title: f.title, description: f.description, formula: f.formula,
      fnName: f.fnName, hits, codeRef: `physics.ts → ${f.fnName}`,
      sourceCode: (origMap[f.fnName] ?? (target as (...args: unknown[]) => unknown)).toString(),
      live: statusNote,
    })
  })

  return {
    check: {
      id: 'binding', group: 'auto', label: 'Code ↔ Report binding (mutation-tested)',
      expected: '>=1 fn, all affect output',
      actual: badFns.length > 0 ? badFns.join(', ') : `${steps.length} verified`,
      severity: formulas.length > 0 && bindingErrors === 0 ? 'pass' : 'fail',
    },
    steps,
  }
}
