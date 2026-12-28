import { describe, expect, test } from 'bun:test'
import { createCircuitMemory, solveCircuitStep } from '../../../web/src/features/lab/viewers/circuit/engine/circuit-solver'
import type { ICircuitDocument } from '../../../web/src/features/lab/viewers/circuit/engine/circuit-types'

describe('Circuit MNA solver', () => {
  test('solves DC voltage divider with exact Ohm law, KCL residual, and power balance', () => {
    const doc: ICircuitDocument = {
      title: 'Divider',
      components: [
        { id: 'v1', kind: 'voltage_source', label: 'V1', x: 0, y: 0, voltage: 10 },
        { id: 'r1', kind: 'resistor', label: 'R1', x: 0, y: 0, resistance: 100 },
        { id: 'r2', kind: 'resistor', label: 'R2', x: 0, y: 0, resistance: 300 },
        { id: 'a1', kind: 'ammeter', label: 'A1', x: 0, y: 0 },
        { id: 'vm1', kind: 'voltmeter', label: 'VM1', x: 0, y: 0 },
        { id: 'g1', kind: 'ground', label: 'GND', x: 0, y: 0 },
      ],
      wires: [
        { id: 'w1', from: 'v1:a', to: 'a1:a' },
        { id: 'w2', from: 'a1:b', to: 'r1:a' },
        { id: 'w3', from: 'r1:b', to: 'r2:a' },
        { id: 'w4', from: 'r1:b', to: 'vm1:a' },
        { id: 'w5', from: 'r2:b', to: 'v1:b' },
        { id: 'w6', from: 'vm1:b', to: 'v1:b' },
        { id: 'w7', from: 'v1:b', to: 'g1:gnd' },
      ],
    }
    const sol = solveCircuitStep(doc, createCircuitMemory(), 0, 0.002)
    expect(sol.isValid).toBe(true)
    expect(sol.readings.a1!.current).toBeCloseTo(0.025, 5)
    expect(sol.readings.vm1!.voltage).toBeCloseTo(7.5, 4)
    expect(sol.kclResidualA).toBeLessThan(1e-9)
    expect(Math.abs(sol.powerSourceW - sol.powerLoadW)).toBeLessThan(1e-6)
  })

  test('simulates RC capacitor charging curve closely matching analytical 1 - exp(-t/RC)', () => {
    const R = 100
    const C = 0.001
    const doc: ICircuitDocument = {
      title: 'RC',
      components: [
        { id: 'v1', kind: 'voltage_source', label: 'V1', x: 0, y: 0, voltage: 10 },
        { id: 'r1', kind: 'resistor', label: 'R1', x: 0, y: 0, resistance: R },
        { id: 'c1', kind: 'capacitor', label: 'C1', x: 0, y: 0, capacitance: C },
        { id: 'g1', kind: 'ground', label: 'GND', x: 0, y: 0 },
      ],
      wires: [
        { id: 'w1', from: 'v1:a', to: 'r1:a' },
        { id: 'w2', from: 'r1:b', to: 'c1:a' },
        { id: 'w3', from: 'c1:b', to: 'v1:b' },
        { id: 'w4', from: 'v1:b', to: 'g1:gnd' },
      ],
    }
    const mem = createCircuitMemory()
    const dt = 0.0005
    let sol = solveCircuitStep(doc, mem, dt, dt)
    for (let i = 2; i <= 200; i++) sol = solveCircuitStep(doc, mem, i * dt, dt)
    const analytical = 10 * (1 - Math.exp(-0.1 / (R * C)))
    // Backward Euler global error O(dt/RC) = ~0.01 V at dt=0.5ms, RC=100ms
    expect(Math.abs(sol.readings.c1!.voltage - analytical)).toBeLessThan(0.015)
  })

  test('turns off lamp when switch opens and handles LED forward vs reverse bias', () => {
    const lampDoc: ICircuitDocument = {
      title: 'Switch Lamp',
      components: [
        { id: 'v1', kind: 'voltage_source', label: 'V1', x: 0, y: 0, voltage: 6 },
        { id: 'sw1', kind: 'switch', label: 'SW1', x: 0, y: 0, isClosed: false },
        { id: 'l1', kind: 'lamp', label: 'L1', x: 0, y: 0, resistance: 30, ratedPower: 1 },
        { id: 'g1', kind: 'ground', label: 'GND', x: 0, y: 0 },
      ],
      wires: [
        { id: 'w1', from: 'v1:a', to: 'sw1:a' },
        { id: 'w2', from: 'sw1:b', to: 'l1:a' },
        { id: 'w3', from: 'l1:b', to: 'v1:b' },
        { id: 'w4', from: 'v1:b', to: 'g1:gnd' },
      ],
    }
    const openSol = solveCircuitStep(lampDoc, createCircuitMemory(), 0, 0.002)
    expect(openSol.readings.l1!.glow).toBeCloseTo(0, 6)
    lampDoc.components[1]!.isClosed = true
    const closedSol = solveCircuitStep(lampDoc, createCircuitMemory(), 0, 0.002)
    expect(closedSol.readings.l1!.glow).toBeGreaterThan(0.9)

    const ledDoc: ICircuitDocument = {
      title: 'LED',
      components: [
        { id: 'v1', kind: 'voltage_source', label: 'V1', x: 0, y: 0, voltage: 5 },
        { id: 'r1', kind: 'resistor', label: 'R1', x: 0, y: 0, resistance: 150 },
        { id: 'd1', kind: 'led', label: 'LED1', x: 0, y: 0, forwardVoltage: 2.0 },
        { id: 'g1', kind: 'ground', label: 'GND', x: 0, y: 0 },
      ],
      wires: [
        { id: 'w1', from: 'v1:a', to: 'r1:a' },
        { id: 'w2', from: 'r1:b', to: 'd1:a' },
        { id: 'w3', from: 'd1:b', to: 'v1:b' },
        { id: 'w4', from: 'v1:b', to: 'g1:gnd' },
      ],
    }
    const fwd = solveCircuitStep(ledDoc, createCircuitMemory(), 0, 0.002)
    expect(fwd.readings.d1!.isConducting).toBe(true)
    expect(fwd.readings.d1!.current).toBeGreaterThan(0.015)

    ledDoc.components[0]!.voltage = -5
    const rev = solveCircuitStep(ledDoc, createCircuitMemory(), 0, 0.002)
    expect(rev.readings.d1!.isConducting).toBe(false)
    expect(Math.abs(rev.readings.d1!.current)).toBeLessThan(1e-6)
  })
})
