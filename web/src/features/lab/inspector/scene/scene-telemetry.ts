import type { ISceneManifest, ISceneTelemetry } from '@/store'

export interface ITelemetryRow { id: string; label: string; value: string; unit: string }
interface IMetricMeta { label: string; unit: string; precision: number }

const KNOWN_METRIC_META: Record<string, IMetricMeta> = {
  E: { label: 'E', unit: 'J', precision: 2 }, E_tot: { label: 'E', unit: 'J', precision: 2 }, energy: { label: 'E', unit: 'J', precision: 2 },
  ek: { label: 'E_k', unit: 'J', precision: 2 }, E_k: { label: 'E_k', unit: 'J', precision: 2 },
  ep: { label: 'E_p', unit: 'J', precision: 2 }, E_p: { label: 'E_p', unit: 'J', precision: 2 },
  x: { label: 'x(t)', unit: 'm', precision: 3 }, y: { label: 'y(t)', unit: 'm', precision: 3 }, z: { label: 'z(t)', unit: 'm', precision: 3 }, r: { label: 'r', unit: 'm', precision: 3 },
  vx: { label: 'v_x', unit: 'm/s', precision: 2 }, v_x: { label: 'v_x', unit: 'm/s', precision: 2 },
  vy: { label: 'v_y', unit: 'm/s', precision: 2 }, v_y: { label: 'v_y', unit: 'm/s', precision: 2 },
  vz: { label: 'v_z', unit: 'm/s', precision: 2 }, v_z: { label: 'v_z', unit: 'm/s', precision: 2 },
  v: { label: 'v', unit: 'm/s', precision: 2 }, speed: { label: 'v', unit: 'm/s', precision: 2 },
  a: { label: 'a', unit: 'm/s^2', precision: 2 }, T: { label: 'T', unit: 'N', precision: 2 }, tension: { label: 'T', unit: 'N', precision: 2 }, F: { label: 'F', unit: 'N', precision: 2 },
  L: { label: 'L', unit: 'kg·m^2/s', precision: 2 }, lx: { label: 'L_x', unit: 'm', precision: 2 }, L_x: { label: 'L_x', unit: 'm', precision: 2 },
  lz: { label: 'L_z', unit: 'm', precision: 2 }, L_z: { label: 'L_z', unit: 'm', precision: 2 },
  maxAngleDeg: { label: 'θ_max', unit: '°', precision: 1 }, thetaMaxDeg: { label: 'θ_max', unit: '°', precision: 1 },
  theta: { label: 'θ', unit: 'rad', precision: 3 }, theta1: { label: 'θ_1', unit: 'rad', precision: 3 }, theta2: { label: 'θ_2', unit: 'rad', precision: 3 }, thetaDeg: { label: 'θ', unit: '°', precision: 1 },
  phi: { label: 'φ', unit: 'rad', precision: 3 }, omega: { label: 'ω', unit: 'rad/s', precision: 2 },
  ecc: { label: 'e', unit: '', precision: 3 }, e: { label: 'e', unit: '', precision: 3 },
  p: { label: 'p', unit: 'kg·m/s', precision: 2 }, momentum: { label: 'p', unit: 'kg·m/s', precision: 2 },
  dE: { label: 'ΔE', unit: 'J', precision: 4 }, drift: { label: 'drift', unit: '%', precision: 3 },
  impacts: { label: 'impacts', unit: '', precision: 0 }, hits: { label: 'hits', unit: '', precision: 0 },
}

const METRIC_ALIASES: Record<string, string[]> = {
  ek: ['E_k'], E_k: ['ek'], ep: ['E_p'], E_p: ['ep'], maxAngleDeg: ['thetaMaxDeg'], thetaMaxDeg: ['maxAngleDeg'],
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function readKinetic(metrics: Record<string, number>): number | null {
  if (isFiniteNumber(metrics.ek)) return metrics.ek
  if (isFiniteNumber(metrics.E_k)) return metrics.E_k
  return null
}

function readPotential(metrics: Record<string, number>): number | null {
  if (isFiniteNumber(metrics.ep)) return metrics.ep
  if (isFiniteNumber(metrics.E_p)) return metrics.E_p
  return null
}

function resolveMetricValue(metrics: Record<string, number>, id: string): number | null {
  if (isFiniteNumber(metrics[id])) return metrics[id]
  if (id === 'E') {
    const ek = readKinetic(metrics)
    const ep = readPotential(metrics)
    if (ek !== null && ep !== null) return ek + ep
  }
  const aliases = METRIC_ALIASES[id]
  if (aliases) {
    for (const alias of aliases) {
      if (isFiniteNumber(metrics[alias])) return metrics[alias]
    }
  }
  return null
}

function defaultPrecision(value: number): number {
  if (Number.isInteger(value) && Math.abs(value) < 1_000_000) return 0
  return Math.abs(value) > 0 && Math.abs(value) < 0.05 ? 3 : 2
}

export function extractFiniteMetrics(raw?: Record<string, unknown>): Record<string, number> {
  const clean: Record<string, number> = {}
  if (!raw) return clean
  for (const [key, value] of Object.entries(raw)) {
    if (isFiniteNumber(value)) clean[key] = value
  }
  return clean
}

export function buildTelemetryRows(
  manifest: Pick<ISceneManifest, 'metrics'> | null,
  telemetry: ISceneTelemetry,
): ITelemetryRow[] {
  const safeT = Number.isFinite(telemetry.t) ? telemetry.t : 0
  const metrics = telemetry.metrics ?? {}

  if (manifest?.metrics && manifest.metrics.length > 0) {
    const hasExplicitT = manifest.metrics.some((spec) => spec.id === 't')
    const rows: ITelemetryRow[] = hasExplicitT ? [] : [{ id: 't', label: 't', value: safeT.toFixed(2), unit: 's' }]
    for (const spec of manifest.metrics) {
      if (spec.id === 't') {
        rows.push({ id: 't', label: spec.label ?? 't', value: safeT.toFixed(spec.precision ?? 2), unit: spec.unit ?? 's' })
        continue
      }
      const val = resolveMetricValue(metrics, spec.id)
      if (val === null) continue
      const known = KNOWN_METRIC_META[spec.id]
      const precision = spec.precision ?? known?.precision ?? defaultPrecision(val)
      rows.push({ id: spec.id, label: spec.label ?? known?.label ?? spec.id, value: val.toFixed(precision), unit: spec.unit ?? known?.unit ?? '' })
    }
    return rows
  }

  const rows: ITelemetryRow[] = [{ id: 't', label: 't', value: safeT.toFixed(2), unit: 's' }]

  const hasTotalE = isFiniteNumber(metrics.E) || isFiniteNumber(metrics.E_tot) || isFiniteNumber(metrics.energy)
  if (!hasTotalE) {
    const ek = readKinetic(metrics)
    const ep = readPotential(metrics)
    if (ek !== null && ep !== null) {
      rows.push({ id: 'E', label: 'E', value: (ek + ep).toFixed(2), unit: 'J' })
    }
  }

  for (const [key, val] of Object.entries(metrics)) {
    if (!isFiniteNumber(val)) continue
    const known = KNOWN_METRIC_META[key]
    const precision = known?.precision ?? defaultPrecision(val)
    rows.push({
      id: key,
      label: known?.label ?? key,
      value: val.toFixed(precision),
      unit: known?.unit ?? '',
    })
  }
  return rows
}
