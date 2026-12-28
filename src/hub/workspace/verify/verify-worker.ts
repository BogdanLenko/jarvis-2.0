import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import {
  checkStaticSandboxPolicy, estimateCharPeriod, extractFormulaFnNames,
  instrumentExportedFunctions, measureIntegratorOrder,
  relativeFloat32TrailTolerance, runAdaptiveEnergyAndPotentialChecks,
} from './checks'
import type { IVerificationReport, IVerifiedCheck, IVerifiedStep, TCheckSeverity } from './verify-types'

interface IBody { id: string; x: number; y: number; z: number; vx?: number; vy?: number; vz?: number; mass?: number; trail?: boolean }
interface ILink { from: [number, number, number]; to: [number, number, number]; rigidLength?: number }
interface IObs { bodies: IBody[]; links?: ILink[]; metrics: Record<string, number>; regime?: { level: 'ok' | 'warn' | 'danger'; note: string } }
interface IParamSpec { id: string; min: number; max: number; step: number; value: number }
interface IFormulaSpec { title: string; description: string; formula: string; fnName: string }
interface IInvariantSpec { id?: string; label: string; expected?: string; run: (ctx: { init: (p: Record<string, number>) => unknown; step: (s: unknown, p: Record<string, number>, dt: number) => unknown; observe: (s: unknown, p: Record<string, number>) => IObs; params: Record<string, number> }) => { passed: boolean; actual: string; expected?: string; severity?: TCheckSeverity } }
interface IModelModule { meta?: { title?: string; integrator?: string; substeps?: number; nonSmooth?: boolean; conservative?: boolean; forcingParams?: string[]; assumptions?: string[]; constants?: string[] }; init?: (p: Record<string, number>) => unknown; step?: (s: unknown, p: Record<string, number>, dt: number) => unknown; observe?: (s: unknown, p: Record<string, number>) => IObs; formulas?: IFormulaSpec[]; invariants?: IInvariantSpec[]; [key: string]: unknown }

const ROOT_FNS = new Set(['init', 'step', 'observe'])
function sha256Hex(text: string): string { const h = new Bun.CryptoHasher('sha256'); h.update(text); return h.digest('hex') }
function failReport(sha256: string, sourcePath: string, error: string, checks: IVerifiedCheck[]): IVerificationReport {
  return { status: 'fail', sha256, verifiedAt: new Date().toISOString(), integrator: 'blocked', sourcePath, constants: [], assumptions: [], warnings: [error], checks, steps: [], error }
}
function mutateValue(val: unknown): unknown {
  if (typeof val === 'boolean') return !val
  if (typeof val === 'number') return Number.isFinite(val) ? (Math.abs(val) < 1e-6 ? 0.37 : val * -1.35 + 0.37) : val
  if (Array.isArray(val)) return val.map((item) => (typeof item === 'number' || typeof item === 'boolean' ? mutateValue(item) : item))
  if (val && typeof val === 'object') {
    const proto = Object.getPrototypeOf(val); if (proto !== Object.prototype && proto !== null) return val
    const out: Record<string, unknown> = { ...(val as Record<string, unknown>) }
    for (const k of Object.keys(out)) if (typeof out[k] === 'number' || typeof out[k] === 'boolean') out[k] = mutateValue(out[k])
    return out
  }
  return val
}
function sampleTrajectory(init: (p: Record<string, number>) => unknown, step: (s: unknown, p: Record<string, number>, dt: number) => unknown, observe: (s: unknown, p: Record<string, number>) => IObs, params: Record<string, number>, substeps: number): number[][] {
  let s = init(params); const frames: number[][] = []
  for (let i = 1; i <= 40; i++) {
    for (let sub = 0; sub < substeps; sub++) s = step(s, params, 0.01 / substeps)
    if (i % 4 !== 0) continue
    const obs = observe(s, params); frames.push([...obs.bodies.flatMap((b) => [b.x, b.y, b.z, b.vx ?? 0, b.vy ?? 0, b.vz ?? 0]), ...Object.values(obs.metrics)])
  }
  return frames
}

async function runVerification(physicsPath: string, manifestPath: string): Promise<IVerificationReport> {
  const code = await readFile(physicsPath, 'utf8'); const sha256 = sha256Hex(code)
  const policyCheck = checkStaticSandboxPolicy(code)
  if (policyCheck.severity === 'fail') return failReport(sha256, physicsPath, policyCheck.actual, [policyCheck])

  const manifest = JSON.parse(await readFile(manifestPath, 'utf8').catch(() => '{}')) as { params?: IParamSpec[] }
  const paramSpecs = manifest.params ?? []; const params: Record<string, number> = {}
  for (const item of paramSpecs) params[item.id] = item.value
  const fnNames = extractFormulaFnNames(code)
  const hitCounts: Record<string, number> = {}; let mutateTarget: string | null = null
  const g = globalThis as Record<string, unknown>
  g.__jarvisCall = (name: string, fn: (...args: unknown[]) => unknown, args: unknown[]): unknown => { hitCounts[name] = (hitCounts[name] ?? 0) + 1; const res = fn(...args); return mutateTarget === name ? mutateValue(res) : res }
  g.fetch = () => { throw new Error('fetch() disabled in sandbox') }

  let mod: IModelModule
  try {
    const compiled = instrumentExportedFunctions(new Bun.Transpiler({ loader: 'ts' }).transformSync(code), fnNames)
    mod = (await import(`data:text/javascript;base64,${Buffer.from(compiled, 'utf8').toString('base64')}`)) as IModelModule
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    return failReport(sha256, physicsPath, msg, [policyCheck, { id: 'compile', group: 'auto', label: 'Compilation & import', expected: 'valid module', actual: msg, severity: 'fail' }])
  }
  if (typeof mod.init !== 'function' || typeof mod.step !== 'function' || typeof mod.observe !== 'function') {
    return failReport(sha256, physicsPath, 'Missing required exports: init, step, observe', [policyCheck])
  }
  const init = mod.init; const step = mod.step; const observe = mod.observe
  const checks: IVerifiedCheck[] = [policyCheck]; const steps: IVerifiedStep[] = []; const warnings: string[] = []
  const substeps = Math.max(1, Math.min(8, mod.meta?.substeps ?? 3))
  const dt = 0.005; let state = init(params); let isFiniteOk = true; let maxEkDiff = 0; let maxLinkDiff = 0; let maxTrailRatio = 0
  let hasEkCheck = false; let hasLinkCheck = false; let hasTrailCheck = false; let lastRegime: IObs['regime']
  try {
    for (let i = 0; i < 600; i++) {
      for (let sub = 0; sub < substeps; sub++) state = step(state, params, dt / substeps)
      if (i % 5 !== 0) continue
      const obs = observe(state, params); lastRegime = obs.regime ?? lastRegime; let ekSum = 0; let canSumEk = false
      for (const b of obs.bodies) {
        if (!Number.isFinite(b.x) || !Number.isFinite(b.y) || !Number.isFinite(b.z)) isFiniteOk = false
        if (b.trail) { hasTrailCheck = true; const f32 = new Float32Array([b.x, b.y, b.z]); maxTrailRatio = Math.max(maxTrailRatio, Math.hypot(f32[0]! - b.x, f32[1]! - b.y, f32[2]! - b.z) / relativeFloat32TrailTolerance(b.x, b.y, b.z)) }
        if (typeof b.mass === 'number' && typeof b.vx === 'number' && typeof b.vy === 'number' && typeof b.vz === 'number') { canSumEk = true; ekSum += 0.5 * b.mass * (b.vx * b.vx + b.vy * b.vy + b.vz * b.vz) }
      }
      const ekMetric = obs.metrics.ek ?? obs.metrics.E_k; if (canSumEk && typeof ekMetric === 'number' && Number.isFinite(ekMetric)) { hasEkCheck = true; maxEkDiff = Math.max(maxEkDiff, Math.abs(ekMetric - ekSum)) }
      for (const mVal of Object.values(obs.metrics)) if (!Number.isFinite(mVal)) isFiniteOk = false
      for (const l of obs.links ?? []) if (typeof l.rigidLength === 'number' && l.rigidLength > 0) { hasLinkCheck = true; maxLinkDiff = Math.max(maxLinkDiff, Math.abs(Math.hypot(l.to[0] - l.from[0], l.to[1] - l.from[1], l.to[2] - l.from[2]) - l.rigidLength)) }
    }
  } catch (err: unknown) { return failReport(sha256, physicsPath, `Simulation crash: ${err instanceof Error ? err.message : String(err)}`, checks) }
  const formulas = Array.isArray(mod.formulas) ? mod.formulas : []; const origMap = (g.__jarvisOrig ?? {}) as Record<string, (...args: unknown[]) => unknown>
  const baseline = sampleTrajectory(init, step, observe, params, substeps); let bindingErrors = 0; const badFns: string[] = []
  formulas.forEach((f, idx) => {
    const target = mod[f.fnName]; if (typeof target !== 'function') { bindingErrors += 1; badFns.push(`${f.fnName}(missing)`); return }
    const hits = hitCounts[f.fnName] ?? 0; let statusNote = `hits: ${hits}`
    if (hits === 0) { bindingErrors += 1; badFns.push(`${f.fnName}(never called)`) }
    else if (!ROOT_FNS.has(f.fnName)) {
      mutateTarget = f.fnName; let maxDelta = 0; let didDiverge = false
      try {
        const mut = sampleTrajectory(init, step, observe, params, substeps)
        for (let k = 0; k < Math.min(baseline.length, mut.length); k++) {
          const mutRow = mut[k]!; if (mutRow.some((val) => !Number.isFinite(val))) { didDiverge = true; break }
          const d = Math.sqrt(baseline[k]!.reduce((acc, v, i) => acc + (v - (mutRow[i] ?? 0)) ** 2, 0))
          if (!Number.isFinite(d)) { didDiverge = true; break }; if (d > maxDelta) maxDelta = d
        }
      } catch { didDiverge = true }
      mutateTarget = null
      if (!didDiverge && maxDelta < 1e-9) { bindingErrors += 1; badFns.push(`${f.fnName}(mutation had 0 effect)`) }
      else statusNote = didDiverge ? `hits: ${hits} · mutation diverged (NaN/Inf)` : `hits: ${hits} · max_t Δ=${maxDelta.toExponential(1)}`
    }
    steps.push({ id: idx + 1, title: f.title, description: f.description, formula: f.formula, fnName: f.fnName, codeRef: `physics.ts → ${f.fnName}`, sourceCode: (origMap[f.fnName] ?? target).toString(), live: statusNote })
  })
  checks.push({ id: 'binding', group: 'auto', label: 'Code ↔ Report binding (mutation-tested)', expected: '>=1 fn, all affect output', actual: badFns.length > 0 ? badFns.join(', ') : `${steps.length} verified`, severity: formulas.length > 0 && bindingErrors === 0 ? 'pass' : 'fail' })
  checks.push({ id: 'finite', group: 'auto', label: 'Numerical stability (No NaN/Inf)', expected: '0 NaN/Inf', actual: isFiniteOk ? 'all finite' : 'NaN/Inf detected', severity: isFiniteOk ? 'pass' : 'fail' })

  const periodInfo = estimateCharPeriod(init, step, observe, params)
  const integratorName = mod.meta?.integrator ?? `Custom (${substeps} substeps)`
  checks.push(...runAdaptiveEnergyAndPotentialChecks(init, step, observe, params, substeps, periodInfo, { conservative: mod.meta?.conservative, forcingParams: mod.meta?.forcingParams, paramSpecs }))
  checks.push(measureIntegratorOrder(init, step, observe, params, integratorName, periodInfo.periodSec ?? 2.0, mod.meta?.nonSmooth ?? false))
  if (hasEkCheck) checks.push({ id: 'ek-3d', group: 'auto', label: 'Kinetic energy Ek = Σ½m‖v‖² (3D)', expected: '< 1e-6 J', actual: `${maxEkDiff.toExponential(1)} J`, severity: maxEkDiff < 1e-6 ? 'pass' : 'fail' })
  if (hasLinkCheck) checks.push({ id: 'links', group: 'auto', label: 'Rigid link conservation', expected: '< 1e-6 m', actual: `${maxLinkDiff.toExponential(1)} m`, severity: maxLinkDiff < 1e-6 ? 'pass' : 'fail' })
  if (hasTrailCheck) checks.push({ id: 'trail', group: 'auto', label: 'Trail ↔ body sync (relative Float32)', expected: 'err/tol ≤ 1.0', actual: `${maxTrailRatio.toFixed(3)}× tol`, severity: maxTrailRatio <= 1.0 ? 'pass' : 'fail' })

  const invariants = Array.isArray(mod.invariants) ? mod.invariants : []
  if (invariants.length === 0) warnings.push('No domain edge-case invariants exported (add at least 3 in invariants[]).')
  for (let i = 0; i < invariants.length; i++) {
    const inv = invariants[i]!
    try { const res = inv.run({ init, step, observe, params }); checks.push({ id: inv.id ?? `domain-${i + 1}`, group: 'domain', label: inv.label, expected: res.expected ?? inv.expected ?? 'pass', actual: res.actual, severity: res.severity ?? (res.passed ? 'pass' : 'fail'), testCode: inv.run.toString() }) }
    catch (err: unknown) { checks.push({ id: inv.id ?? `domain-${i + 1}`, group: 'domain', label: inv.label, expected: inv.expected ?? 'pass', actual: err instanceof Error ? err.message : String(err), severity: 'fail', testCode: inv.run.toString() }) }
  }
  if (mod.meta?.conservative === false) warnings.push('Relaxed check: meta.conservative=false skipped energy conservation & work-energy checks.')
  if (mod.meta?.nonSmooth === true) warnings.push('Relaxed check: meta.nonSmooth=true lowered Richardson order requirement to 1st order.')
  if (lastRegime && lastRegime.level !== 'ok') warnings.push(lastRegime.note)
  const hasFail = checks.some((c) => c.severity === 'fail')
  const hasWarn = checks.some((c) => c.severity === 'warn') || warnings.length > 0
  return { status: hasFail ? 'fail' : hasWarn ? 'warn' : 'pass', sha256, verifiedAt: new Date().toISOString(), integrator: integratorName, sourcePath: physicsPath, constants: mod.meta?.constants ?? Object.entries(params).map(([k, v]) => `${k}=${v}`), assumptions: mod.meta?.assumptions ?? [], warnings, checks, steps, ...(lastRegime ? { regime: lastRegime } : {}) }
}

if (import.meta.main) {
  const args = process.argv.slice(2); const isJson = args[0] === '--json'; const target = isJson ? args[1] : args[0]
  if (!target) { console.error('Usage: bun run verify-scene <sceneDirOrPhysicsTs> [manifest.json]'); process.exit(1) }
  const physicsPath = target.endsWith('.ts') || target.endsWith('.js') ? resolve(target) : resolve(target, 'physics.ts')
  const manifestPath = isJson ? resolve(args[2] ?? resolve(physicsPath, '..', 'manifest.json')) : resolve(physicsPath, '..', 'manifest.json')
  const report = await runVerification(physicsPath, manifestPath)
  if (isJson) console.log(JSON.stringify(report))
  else { console.log(`Status: ${report.status.toUpperCase()} | SHA-256: ${report.sha256.slice(0, 16)}… | ${report.integrator}`); for (const c of report.checks) console.log(`  [${c.severity.toUpperCase()}] ${c.label}: actual=${c.actual} (expected ${c.expected})`); for (const w of report.warnings) console.log(`  [NOTE] ${w}`) }
  if (report.status === 'fail') process.exit(1)
}
