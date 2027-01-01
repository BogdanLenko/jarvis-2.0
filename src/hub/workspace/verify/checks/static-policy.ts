import type { IVerifiedCheck } from '../verify-types'

const FORBIDDEN_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'node:fs', regex: /['"]node:fs(\/promises)?['"]|\bfrom\s+['"]fs['"]/ },
  { label: 'node:child_process', regex: /['"]node:child_process['"]|\bfrom\s+['"]child_process['"]/ },
  { label: 'node:net/http', regex: /['"]node:(net|http|https|tls|dgram)['"]/ },
  { label: 'node:os/vm/dns/workers', regex: /['"]node:(os|vm|dns|worker_threads)['"]/ },
  { label: 'bun:sqlite', regex: /['"]bun:sqlite['"]/ },
  { label: 'Bun IO/spawn', regex: /\bBun\.(spawn|spawnSync|file|write|serve|connect|listen)\b/ },
  { label: 'process.env', regex: /\bprocess\.env\b|\bBun\.env\b/ },
  { label: 'process control', regex: /\bprocess\.(exit|kill|abort|chdir)\b/ },
  { label: 'Network API', regex: /\b(fetch|XMLHttpRequest|WebSocket|EventSource)\s*\(/ },
  { label: 'Dynamic code exec', regex: /\b(eval|Function)\s*\(/ },
  { label: 'CommonJS require', regex: /\brequire\s*\(/ },
  { label: 'Dynamic import', regex: /\bimport\s*\(/ },
]

export function checkStaticSandboxPolicy(code: string): IVerifiedCheck {
  const hits: string[] = []
  for (const rule of FORBIDDEN_PATTERNS) {
    if (rule.regex.test(code)) hits.push(rule.label)
  }
  return {
    id: 'sandbox-policy',
    group: 'auto',
    label: 'Sandbox static policy (no FS/net/env)',
    expected: '0 forbidden APIs',
    actual: hits.length === 0 ? 'clean' : `blocked: ${hits.join(', ')}`,
    severity: hits.length === 0 ? 'pass' : 'fail',
  }
}

export function extractFormulaFnNames(code: string): string[] {
  const names = new Set<string>()
  const regex = /\bfnName\s*:\s*['"]([A-Za-z_$][A-Za-z0-9_$]*)['"]/g
  let match: RegExpExecArray | null
  while ((match = regex.exec(code)) !== null) {
    if (match[1]) names.add(match[1])
  }
  return [...names]
}

export function instrumentExportedFunctions(compiledJs: string, fnNames: string[]): string {
  const regLines: string[] = ['globalThis.__jarvisOrig = globalThis.__jarvisOrig || {};']
  let out = compiledJs
  for (const name of fnNames) {
    const wrapper = `function ${name}(...__args) { return globalThis.__jarvisCall ? globalThis.__jarvisCall('${name}', __orig_${name}, __args) : __orig_${name}(...__args); }`
    const exportFn = new RegExp(`export\\s+function\\s+${name}\\s*\\(`)
    if (exportFn.test(out)) {
      out = out.replace(exportFn, `export ${wrapper}\nfunction __orig_${name}(`)
      regLines.push(`globalThis.__jarvisOrig['${name}'] = __orig_${name};`)
      continue
    }
    const plainFn = new RegExp(`(^|\\n)(\\s*)function\\s+${name}\\s*\\(`)
    if (plainFn.test(out)) {
      out = out.replace(plainFn, `$1$2${wrapper}\n$2function __orig_${name}(`)
      regLines.push(`globalThis.__jarvisOrig['${name}'] = __orig_${name};`)
      continue
    }
    const arrowDecl = new RegExp(`export\\s+const\\s+${name}\\s*=\\s*`)
    if (arrowDecl.test(out)) {
      out = out.replace(arrowDecl, `export const ${name} = (...__args) => globalThis.__jarvisCall ? globalThis.__jarvisCall('${name}', __orig_${name}, __args) : __orig_${name}(...__args);\nconst __orig_${name} = `)
      regLines.push(`globalThis.__jarvisOrig['${name}'] = __orig_${name};`)
    }
  }
  return `${out}\n${regLines.join('\n')}\n`
}

export interface IManifestMetricRef {
  id: string
  label?: string
  unit?: string
  precision?: number
}

export function checkTelemetryContract(
  manifestMetrics: IManifestMetricRef[] | undefined,
  observedKeys: ReadonlySet<string>,
): IVerifiedCheck {
  if (!Array.isArray(manifestMetrics) || manifestMetrics.length === 0) {
    return {
      id: 'telemetry-contract',
      group: 'auto',
      label: 'Telemetry contract (manifest.metrics)',
      expected: 'non-empty manifest.metrics[] declaring scene variables',
      actual: 'omitted — declare relevant variables in manifest.metrics[] like params[]',
      severity: 'warn',
    }
  }
  const hasEk = observedKeys.has('ek') || observedKeys.has('E_k')
  const hasEp = observedKeys.has('ep') || observedKeys.has('E_p')
  const missing: string[] = []
  for (const spec of manifestMetrics) {
    const id = typeof spec?.id === 'string' ? spec.id.trim() : ''
    if (!id || id === 't') continue
    const isDerivedE = id === 'E' && hasEk && hasEp
    const isAliasHit =
      (id === 'ek' && observedKeys.has('E_k')) || (id === 'E_k' && observedKeys.has('ek')) ||
      (id === 'ep' && observedKeys.has('E_p')) || (id === 'E_p' && observedKeys.has('ep')) ||
      (id === 'maxAngleDeg' && observedKeys.has('thetaMaxDeg')) ||
      (id === 'thetaMaxDeg' && observedKeys.has('maxAngleDeg'))
    if (!observedKeys.has(id) && !isDerivedE && !isAliasHit) missing.push(id)
  }
  return {
    id: 'telemetry-contract',
    group: 'auto',
    label: 'Telemetry contract (manifest.metrics)',
    expected: `all ${manifestMetrics.length} declared metric(s) emitted`,
    actual: missing.length === 0 ? 'all emitted' : `missing in observe().metrics: ${missing.join(', ')}`,
    severity: missing.length === 0 ? 'pass' : 'fail',
  }
}

interface IAdaptParamSpec { id: string; min: number; max: number; step: number; value: number }
interface IAdaptObs { bodies: Array<{ x: number; y: number; z?: number }>; metrics: Record<string, number> }

export function checkParamAdapter(
  adaptFn: ((state: unknown, prev: Record<string, number>, next: Record<string, number>) => unknown) | undefined,
  init: (params: Record<string, number>) => unknown,
  step: (state: unknown, params: Record<string, number>, dt: number) => unknown,
  observe: (state: unknown, params: Record<string, number>) => IAdaptObs,
  params: Record<string, number>,
  paramSpecs: IAdaptParamSpec[],
): IVerifiedCheck | null {
  if (typeof adaptFn !== 'function') return null
  const targets = paramSpecs.filter((spec) => spec.id !== 'speed' && spec.max > spec.min).slice(0, 4)
  try {
    let state = init(params)
    for (let i = 0; i < 10; i++) state = step(state, params, 0.01)
    for (const spec of targets) {
      const mid = (spec.min + spec.max) / 2
      const alt = Math.abs(spec.value - mid) > spec.step ? mid : Math.min(spec.max, spec.value + spec.step)
      const nextParams = { ...params, [spec.id]: alt }
      const adapted = adaptFn(state, params, nextParams) ?? state
      const obs = observe(step(adapted, nextParams, 0.01), nextParams)
      const isFiniteBodies = obs.bodies.every((body) => Number.isFinite(body.x) && Number.isFinite(body.y) && Number.isFinite(body.z ?? 0))
      const isFiniteMetrics = Object.values(obs.metrics).every((value) => Number.isFinite(value))
      if (!isFiniteBodies || !isFiniteMetrics) {
        return { id: 'live-param-adapter', group: 'auto', label: 'Live parameter adaptation (onParamChange)', expected: 'finite state across live slider changes', actual: `non-finite state after changing ${spec.id}`, severity: 'fail' }
      }
    }
    return { id: 'live-param-adapter', group: 'auto', label: 'Live parameter adaptation (onParamChange)', expected: 'finite state across live slider changes', actual: `verified ${targets.length} param(s)`, severity: 'pass' }
  } catch (err: unknown) {
    return { id: 'live-param-adapter', group: 'auto', label: 'Live parameter adaptation (onParamChange)', expected: 'finite state across live slider changes', actual: err instanceof Error ? err.message : String(err), severity: 'fail' }
  }
}
