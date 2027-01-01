import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import {
  checkParamAdapter, checkStaticSandboxPolicy, checkTelemetryContract, estimateCharPeriod, extractFormulaFnNames,
  instrumentExportedFunctions, measureIntegratorOrder,
  relativeFloat32TrailTolerance, runAdaptiveEnergyAndPotentialChecks, type IManifestMetricRef,
} from './checks'
import {
  checkDimensionalConsistency, checkKinematicSync, checkSpatialInvariance,
  checkTimeReversibility, mutateValue, runMutationBindingCheck, type IFormulaSpec,
} from './core'
import { runDomainProfileChecks } from './domains'
import { isHybrid2dDomain, measureSmoothSubintervalOrder, type IHybrid2dObs } from './hybrid2d'
import { buildPassportCliReport, validateCircuitFile, validateScenePassport, validateUniversalPassport } from './passport'
import type { IVerificationReport, IVerifiedCheck, TCheckSeverity } from './verify-types'

interface IBody { id: string; x: number; y: number; z?: number; vx?: number; vy?: number; vz?: number; mass?: number; trail?: boolean }
interface ILink { from: [number, number, number]; to: [number, number, number]; rigidLength?: number }
interface IObs extends IHybrid2dObs { bodies: IBody[]; links?: ILink[]; regime?: { level: 'ok' | 'warn' | 'danger'; note: string } }
interface IParamSpec { id: string; min: number; max: number; step: number; value: number; unit?: string }
interface IInvariantSpec { id?: string; label: string; expected?: string; run: (ctx: { init: (p: Record<string, number>) => unknown; step: (s: unknown, p: Record<string, number>, dt: number) => unknown; observe: (s: unknown, p: Record<string, number>) => IObs; params: Record<string, number> }) => { passed: boolean; actual: string; expected?: string; severity?: TCheckSeverity } }
interface IModelMeta {
  title?: string; integrator?: string; substeps?: number; domain?: string; nonSmooth?: boolean; conservative?: boolean
  forcingParams?: string[]; symmetries?: string[]; units?: Record<string, string>; dimensionalRelations?: string[]
  disclaimer?: string; assumptions?: string[]; constants?: string[]
}
interface IModelModule { meta?: IModelMeta; init?: (p: Record<string, number>) => unknown; step?: (s: unknown, p: Record<string, number>, dt: number) => unknown; smoothStep?: (s: unknown, p: Record<string, number>, dt: number) => unknown; observe?: (s: unknown, p: Record<string, number>) => IObs; onParamChange?: (s: unknown, prev: Record<string, number>, next: Record<string, number>) => unknown; adaptParams?: (s: unknown, prev: Record<string, number>, next: Record<string, number>) => unknown; formulas?: IFormulaSpec[]; invariants?: IInvariantSpec[]; [key: string]: unknown }

function sha256Hex(text: string): string { const h = new Bun.CryptoHasher('sha256'); h.update(text); return h.digest('hex') }
function failReport(sha256: string, sourcePath: string, error: string, checks: IVerifiedCheck[], domain?: string): IVerificationReport {
  return { status: 'fail', sha256, verifiedAt: new Date().toISOString(), integrator: 'blocked', ...(domain ? { domain } : {}), sourcePath, constants: [], assumptions: [], warnings: [error], checks, steps: [], error }
}

async function runVerification(physicsPath: string, manifestPath: string): Promise<IVerificationReport> {
  const code = await readFile(physicsPath, 'utf8'); const sha256 = sha256Hex(code)
  const policyCheck = checkStaticSandboxPolicy(code)
  if (policyCheck.severity === 'fail') return failReport(sha256, physicsPath, policyCheck.actual, [policyCheck])

  const manifest = JSON.parse(await readFile(manifestPath, 'utf8').catch(() => '{}')) as { engine?: string; params?: IParamSpec[]; metrics?: IManifestMetricRef[] }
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
  const meta = mod.meta
  if (typeof mod.init !== 'function' || typeof mod.step !== 'function' || typeof mod.observe !== 'function') {
    return failReport(sha256, physicsPath, 'Missing required exports: init, step, observe', [policyCheck], meta?.domain)
  }
  const init = mod.init; const step = mod.step; const observe = mod.observe
  const checks: IVerifiedCheck[] = [policyCheck]; const warnings: string[] = []
  const substeps = Math.max(1, Math.min(8, meta?.substeps ?? 3))
  const dt = 0.005; let state = init(params); let isFiniteOk = true; let maxEkDiff = 0; let maxLinkDiff = 0; let maxTrailRatio = 0
  let hasEkCheck = false; let hasLinkCheck = false; let hasTrailCheck = false; let lastRegime: IObs['regime']; const observedMetricKeys = new Set<string>()
  try {
    for (let i = 0; i < 600; i++) {
      for (let sub = 0; sub < substeps; sub++) state = step(state, params, dt / substeps)
      if (i % 5 !== 0) continue
      const obs = observe(state, params); lastRegime = obs.regime ?? lastRegime; let ekSum = 0; let canSumEk = false
      for (const b of obs.bodies) {
        const bz = b.z ?? 0; const bvz = b.vz ?? 0
        if (!Number.isFinite(b.x) || !Number.isFinite(b.y) || !Number.isFinite(bz)) isFiniteOk = false
        if (b.trail) { hasTrailCheck = true; const f32 = new Float32Array([b.x, b.y, bz]); maxTrailRatio = Math.max(maxTrailRatio, Math.hypot(f32[0]! - b.x, f32[1]! - b.y, f32[2]! - bz) / relativeFloat32TrailTolerance(b.x, b.y, bz)) }
        if (typeof b.mass === 'number' && typeof b.vx === 'number' && typeof b.vy === 'number') { canSumEk = true; ekSum += 0.5 * b.mass * (b.vx * b.vx + b.vy * b.vy + bvz * bvz) }
      }
      const ekMetric = obs.metrics.ek ?? obs.metrics.E_k; if (canSumEk && typeof ekMetric === 'number' && Number.isFinite(ekMetric)) { hasEkCheck = true; maxEkDiff = Math.max(maxEkDiff, Math.abs(ekMetric - ekSum)) }
      for (const [mKey, mVal] of Object.entries(obs.metrics)) { if (Number.isFinite(mVal)) observedMetricKeys.add(mKey); else isFiniteOk = false }
      for (const l of obs.links ?? []) if (typeof l.rigidLength === 'number' && l.rigidLength > 0) { hasLinkCheck = true; maxLinkDiff = Math.max(maxLinkDiff, Math.abs(Math.hypot(l.to[0] - l.from[0], l.to[1] - l.from[1], l.to[2] - l.from[2]) - l.rigidLength)) }
    }
  } catch (err: unknown) { return failReport(sha256, physicsPath, `Simulation crash: ${err instanceof Error ? err.message : String(err)}`, checks, meta?.domain) }

  // Layer 1: Binding, Stability, Period, Energy/Potential, Order, Reversibility, Kinematics, Symmetry, Units
  const origMap = (g.__jarvisOrig ?? {}) as Record<string, (...args: unknown[]) => unknown>
  const binding = runMutationBindingCheck(mod, Array.isArray(mod.formulas) ? mod.formulas : [], init, step, observe, params, substeps, hitCounts, origMap, (t) => { mutateTarget = t })
  checks.push(binding.check)
  checks.push({ id: 'finite', group: 'auto', label: 'Numerical stability (No NaN/Inf)', expected: '0 NaN/Inf', actual: isFiniteOk ? 'all finite' : 'NaN/Inf detected', severity: isFiniteOk ? 'pass' : 'fail' })
  const isHybrid2d = isHybrid2dDomain(meta?.domain) || manifest.engine === 'hybrid2d'
  const periodInfo = estimateCharPeriod(init, step, observe, params)
  const integratorName = meta?.integrator ?? `Custom (${substeps} substeps)`
  checks.push(...runAdaptiveEnergyAndPotentialChecks(init, step, observe, params, substeps, periodInfo, { conservative: meta?.conservative, forcingParams: meta?.forcingParams, paramSpecs }))
  checks.push(isHybrid2d
    ? measureSmoothSubintervalOrder(init, step, observe, params, integratorName, mod.smoothStep)
    : measureIntegratorOrder(init, step, observe, params, integratorName, periodInfo.periodSec ?? 2.0, meta?.nonSmooth ?? false))
  const rawPassport = await readFile(resolve(physicsPath, '..', 'scene-passport.json'), 'utf8').catch(() => null)
  if (rawPassport) {
    try { checks.push(validateScenePassport(JSON.parse(rawPassport))) } catch { checks.push({ id: isHybrid2d ? 'hybrid2d-passport' : 'scene-passport', group: 'domain', label: 'ScenePassport schema & assumptions', expected: 'valid JSON', actual: 'invalid JSON', severity: 'fail' }) }
  }
  const revCheck = checkTimeReversibility(init, step, observe, params, substeps, periodInfo.periodSec, { conservative: meta?.conservative, nonSmooth: meta?.nonSmooth, forcingParams: meta?.forcingParams })
  if (revCheck) checks.push(revCheck)
  const kinCheck = checkKinematicSync(init, step, observe, params, substeps)
  if (kinCheck) checks.push(kinCheck)
  checks.push(...checkSpatialInvariance(init, step, observe, params, substeps, meta?.symmetries, meta?.domain))
  const dimCheck = checkDimensionalConsistency(paramSpecs, meta?.units, meta?.dimensionalRelations)
  if (dimCheck) checks.push(dimCheck)
  if (hasEkCheck) checks.push({ id: 'ek-3d', group: 'auto', label: 'Kinetic energy Ek = Σ½m‖v‖² (3D)', expected: '< 1e-6 J', actual: `${maxEkDiff.toExponential(1)} J`, severity: maxEkDiff < 1e-6 ? 'pass' : 'fail' })
  if (hasLinkCheck) checks.push({ id: 'links', group: 'auto', label: 'Rigid link conservation', expected: '< 1e-6 m', actual: `${maxLinkDiff.toExponential(1)} m`, severity: maxLinkDiff < 1e-6 ? 'pass' : 'fail' })
  if (hasTrailCheck) checks.push({ id: 'trail', group: 'auto', label: 'Trail ↔ body sync (relative Float32)', expected: 'err/tol ≤ 1.0', actual: `${maxTrailRatio.toFixed(3)}× tol`, severity: maxTrailRatio <= 1.0 ? 'pass' : 'fail' })
  checks.push(checkTelemetryContract(manifest.metrics, observedMetricKeys))
  const adaptCheck = checkParamAdapter(mod.onParamChange ?? mod.adaptParams, init, step, observe, params, paramSpecs); if (adaptCheck) checks.push(adaptCheck)

  checks.push(...runDomainProfileChecks(meta?.domain ?? (isHybrid2d ? 'hybrid_2d' : undefined), { init, step, observe, params, substeps, conservative: meta?.conservative }))
  const invariants = Array.isArray(mod.invariants) ? mod.invariants : []
  if (invariants.length === 0) warnings.push('No domain edge-case invariants exported (add at least 3 in invariants[]).')
  for (let i = 0; i < invariants.length; i++) {
    const inv = invariants[i]!
    try { const res = inv.run({ init, step, observe, params }); checks.push({ id: inv.id ?? `domain-${i + 1}`, group: 'domain', label: inv.label, expected: res.expected ?? inv.expected ?? 'pass', actual: res.actual, severity: res.severity ?? (res.passed ? 'pass' : 'fail'), testCode: inv.run.toString() }) }
    catch (err: unknown) { checks.push({ id: inv.id ?? `domain-${i + 1}`, group: 'domain', label: inv.label, expected: inv.expected ?? 'pass', actual: err instanceof Error ? err.message : String(err), severity: 'fail', testCode: inv.run.toString() }) }
  }
  if (meta?.conservative === false) warnings.push('Relaxed check: meta.conservative=false skipped energy conservation & work-energy checks.')
  if (meta?.nonSmooth === true) warnings.push('Relaxed check: meta.nonSmooth=true lowered Richardson order requirement to 1st order.')
  if (typeof meta?.disclaimer === 'string' && meta.disclaimer.trim()) warnings.push(`Model disclaimer: ${meta.disclaimer.trim()}`)
  if (lastRegime && lastRegime.level !== 'ok') warnings.push(lastRegime.note)
  const hasFail = checks.some((c) => c.severity === 'fail')
  const hasWarn = checks.some((c) => c.severity === 'warn') || warnings.length > 0
  return { status: hasFail ? 'fail' : hasWarn ? 'warn' : 'pass', sha256, verifiedAt: new Date().toISOString(), integrator: integratorName, ...(meta?.domain ? { domain: meta.domain } : {}), sourcePath: physicsPath, constants: meta?.constants ?? Object.entries(params).map(([k, v]) => `${k}=${v}`), assumptions: meta?.assumptions ?? [], warnings, checks, steps: binding.steps, ...(lastRegime ? { regime: lastRegime } : {}) }
}

if (import.meta.main) {
  const { existsSync } = await import('node:fs')
  const args = process.argv.slice(2); const isJson = args[0] === '--json'; const target = isJson ? args[1] : args[0]
  if (!target) { console.error('Usage: bun run verify-scene <sceneDirOrPhysicsTs> [manifest.json]'); process.exit(1) }
  let report: IVerificationReport
  if (target.endsWith('.circuit')) {
    const absCircuit = resolve(target); const raw = await readFile(absCircuit, 'utf8')
    const rawP = await readFile(absCircuit.replace(/\.circuit$/, '.passport.json'), 'utf8').catch(() => null)
    report = buildPassportCliReport(absCircuit, sha256Hex(raw), 'circuit', validateCircuitFile(JSON.parse(raw), rawP ? JSON.parse(rawP) : undefined))
  } else if (target.endsWith('.passport.json') || target.endsWith('scene-passport.json')) {
    const absP = resolve(target); const raw = await readFile(absP, 'utf8')
    report = buildPassportCliReport(absP, sha256Hex(raw), 'passport', [validateUniversalPassport(JSON.parse(raw))])
  } else {
    const physicsPath = target.endsWith('.ts') || target.endsWith('.js')
      ? resolve(target)
      : (existsSync(resolve(target, 'physics2d.ts')) ? resolve(target, 'physics2d.ts') : resolve(target, 'physics.ts'))
    const manifestPath = isJson ? resolve(args[2] ?? resolve(physicsPath, '..', 'manifest.json')) : resolve(physicsPath, '..', 'manifest.json')
    report = await runVerification(physicsPath, manifestPath)
  }
  if (isJson) console.log(JSON.stringify(report))
  else { console.log(`Status: ${report.status.toUpperCase()} | SHA-256: ${report.sha256.slice(0, 16)}… | ${report.integrator}${report.domain ? ` [${report.domain}]` : ''}`); for (const c of report.checks) console.log(`  [${c.severity.toUpperCase()}] ${c.label}: actual=${c.actual} (expected ${c.expected})`); for (const w of report.warnings) console.log(`  [NOTE] ${w}`) }
  if (report.status === 'fail') process.exit(1)
}
