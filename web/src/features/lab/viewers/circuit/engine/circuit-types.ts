export type TCircuitComponentKind =
  | 'voltage_source'
  | 'resistor'
  | 'capacitor'
  | 'inductor'
  | 'lamp'
  | 'led'
  | 'diode'
  | 'switch'
  | 'ammeter'
  | 'voltmeter'
  | 'buzzer'
  | 'ground'

export interface ICircuitComponent {
  id: string
  kind: TCircuitComponentKind
  label: string
  x: number
  y: number
  rotation?: number
  voltage?: number
  freqHz?: number
  phaseDeg?: number
  resistance?: number
  capacitance?: number
  inductance?: number
  ratedPower?: number
  forwardVoltage?: number
  isClosed?: boolean
  color?: string
}

export interface ICircuitWire {
  id: string
  from: string
  to: string
}

export interface ICircuitDocument {
  title: string
  description?: string
  dtMs?: number
  components: ICircuitComponent[]
  wires: ICircuitWire[]
}

export interface ICircuitReading {
  id: string
  va: number
  vb: number
  voltage: number
  current: number
  power: number
  glow: number
  isConducting?: boolean
}

export interface ICircuitSolution {
  time: number
  nodeVoltages: Record<string, number>
  readings: Record<string, ICircuitReading>
  kclResidualA: number
  powerSourceW: number
  powerLoadW: number
  isValid: boolean
  error?: string
}

export interface ICircuitWavePoint {
  t: number
  v: number
  i: number
}

export interface ICircuitMemory {
  capVoltages: Record<string, number>
  indCurrents: Record<string, number>
  diodeStates: Record<string, boolean>
}
