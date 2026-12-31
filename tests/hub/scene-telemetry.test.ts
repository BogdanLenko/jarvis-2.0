import { describe, expect, test } from 'bun:test'
import { checkTelemetryContract } from '@/hub/workspace/verify/checks'
import { buildTelemetryRows, extractFiniteMetrics } from '../../web/src/features/lab/inspector/scene/scene-telemetry'

describe('scene telemetry builder', () => {
  test('never fabricates Blackburn rows (lx, lz, x, z, thetaMax) for custom scenes', () => {
    const rows = buildTelemetryRows(
      { metrics: undefined },
      { t: 167.47, metrics: { ek: 0.04, ep: 0.16, vy: -0.27 } },
    )
    expect(rows.map((r) => r.id)).toEqual(['t', 'E', 'ek', 'ep', 'vy'])
    expect(rows[1]).toEqual({ id: 'E', label: 'E', value: '0.20', unit: 'J' })
    expect(rows[4]).toEqual({ id: 'vy', label: 'v_y', value: '-0.27', unit: 'm/s' })
  })

  test('respects manifest.metrics order/labels/precision and omits missing keys instead of showing 0', () => {
    const rows = buildTelemetryRows(
      {
        metrics: [
          { id: 'E', label: 'E_tot', unit: 'J', precision: 3 },
          { id: 'thetaMaxDeg', label: 'θ_max', unit: '°', precision: 1 },
          { id: 'missingKey', label: 'ShouldNotAppear', unit: 'm' },
        ],
      },
      { t: 4.5, metrics: { ek: 0.125, ep: 0.375, maxAngleDeg: 18.44, ignoredExtra: 99 } },
    )
    expect(rows).toEqual([
      { id: 't', label: 't', value: '4.50', unit: 's' },
      { id: 'E', label: 'E_tot', value: '0.500', unit: 'J' },
      { id: 'thetaMaxDeg', label: 'θ_max', value: '18.4', unit: '°' },
    ])
  })

  test('respects explicit t inside manifest.metrics without duplicating it', () => {
    const rows = buildTelemetryRows(
      {
        metrics: [
          { id: 'E', label: 'E', unit: 'J', precision: 2 },
          { id: 't', label: 't', unit: 's', precision: 3 },
        ],
      },
      { t: 1.2345, metrics: { ek: 0.4, ep: 0.6 } },
    )
    expect(rows).toEqual([
      { id: 'E', label: 'E', value: '1.00', unit: 'J' },
      { id: 't', label: 't', value: '1.234', unit: 's' },
    ])
  })

  test('renders full 12 rows when Blackburn emits all its metrics', () => {
    const rows = buildTelemetryRows(
      null,
      {
        t: 2.5,
        metrics: { E: 0.65, x: 0.12, z: -0.05, vx: 0.3, vy: -0.01, vz: 0.4, maxAngleDeg: 12.3, ek: 0.25, ep: 0.4, lx: 1.07, lz: 2.4 },
      },
    )
    expect(rows).toHaveLength(12)
    expect(rows.map((r) => r.label)).toEqual([
      't', 'E', 'x(t)', 'z(t)', 'v_x', 'v_y', 'v_z', 'θ_max', 'E_k', 'E_p', 'L_x', 'L_z',
    ])
  })

  test('extractFiniteMetrics strips NaN/Infinity/non-numeric entries', () => {
    expect(extractFiniteMetrics({ ek: 1.2, bad: Number.NaN, inf: Number.POSITIVE_INFINITY, label: 'x' as unknown as number })).toEqual({ ek: 1.2 })
  })
})

describe('checkTelemetryContract', () => {
  test('warns when manifest.metrics is omitted or empty', () => {
    expect(checkTelemetryContract(undefined, new Set(['ek'])).severity).toBe('warn')
    expect(checkTelemetryContract([], new Set(['ek'])).severity).toBe('warn')
  })

  test('fails when declared metric id is missing from observe().metrics', () => {
    const res = checkTelemetryContract(
      [{ id: 't' }, { id: 'E' }, { id: 'maxAngleDeg' }, { id: 'tension' }],
      new Set(['ek', 'ep', 'thetaMaxDeg']),
    )
    expect(res.severity).toBe('fail')
    expect(res.actual).toBe('missing in observe().metrics: tension')
  })

  test('passes when all declared metrics (including t, derived E, and aliases) are observed', () => {
    const res = checkTelemetryContract(
      [{ id: 't' }, { id: 'E' }, { id: 'ek' }, { id: 'thetaMaxDeg' }],
      new Set(['E_k', 'ep', 'maxAngleDeg']),
    )
    expect(res.severity).toBe('pass')
  })
})
