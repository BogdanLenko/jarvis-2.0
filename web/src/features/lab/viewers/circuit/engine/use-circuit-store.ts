import { create } from 'zustand'
import { createCircuitMemory, solveCircuitStep } from '@/features/lab/viewers/circuit/engine/circuit-solver'
import type {
  ICircuitComponent,
  ICircuitDocument,
  ICircuitMemory,
  ICircuitSolution,
  ICircuitWavePoint,
  TCircuitComponentKind,
} from '@/features/lab/viewers/circuit/engine/circuit-types'

const MAX_WAVE_POINTS = 180

interface ICircuitState {
  doc: ICircuitDocument | null; memory: ICircuitMemory; solution: ICircuitSolution | null
  selectedId: string | null; isPlaying: boolean; simTime: number; speed: number; showScope: boolean
  waveHistory: ICircuitWavePoint[]; isDirty: boolean; onSaveDoc: ((json: string) => Promise<void>) | null
  loadCircuit: (doc: ICircuitDocument, onSave: (json: string) => Promise<void>) => void
  selectComponent: (id: string | null) => void; toggleSwitch: (id: string) => void
  updateComponent: (id: string, patch: Partial<ICircuitComponent>) => void
  moveComponent: (id: string, x: number, y: number) => void
  addComponent: (kind: TCircuitComponentKind) => void; removeComponent: (id: string) => void
  setPlaying: (isPlaying: boolean) => void; setSpeed: (speed: number) => void; setShowScope: (show: boolean) => void
  stepFrame: (frameDtSec: number) => void; resetSim: () => void; saveNow: () => Promise<void>
}

const DEFAULT_VALUES: Record<TCircuitComponentKind, Partial<ICircuitComponent>> = {
  voltage_source: { label: 'V', voltage: 9, freqHz: 0, rotation: 90 },
  resistor: { label: 'R', resistance: 100 },
  capacitor: { label: 'C', capacitance: 0.001, rotation: 90 },
  inductor: { label: 'L', inductance: 0.1 },
  lamp: { label: 'Lamp', resistance: 40, ratedPower: 0.35 },
  led: { label: 'LED', forwardVoltage: 2.0, color: 'coral' },
  diode: { label: 'D', forwardVoltage: 0.7 },
  switch: { label: 'SW', isClosed: true },
  ammeter: { label: 'A' },
  voltmeter: { label: 'V' },
  buzzer: { label: 'BZ', resistance: 80 },
  ground: { label: 'GND' },
}

export const useCircuitStore = create<ICircuitState>((set, get) => ({
  doc: null,
  memory: createCircuitMemory(),
  solution: null,
  selectedId: null,
  isPlaying: true,
  simTime: 0,
  speed: 1,
  showScope: true,
  waveHistory: [],
  isDirty: false,
  onSaveDoc: null,

  loadCircuit: (doc, onSave) => {
    const memory = createCircuitMemory()
    const dt = (doc.dtMs ?? 2) / 1000
    const solution = solveCircuitStep(doc, memory, 0, dt)
    set({ doc, memory, solution, selectedId: doc.components[0]?.id ?? null, simTime: 0, waveHistory: [], isDirty: false, onSaveDoc: onSave })
  },
  selectComponent: (selectedId) => set((state) => ({
    selectedId,
    waveHistory: selectedId === state.selectedId ? state.waveHistory : [],
  })),
  toggleSwitch: (id) => set((state) => {
    if (!state.doc) return state
    const components = state.doc.components.map((c) => c.id === id ? { ...c, isClosed: c.isClosed === false } : c)
    const doc = { ...state.doc, components }
    const solution = solveCircuitStep(doc, state.memory, state.simTime, (doc.dtMs ?? 2) / 1000)
    return { doc, solution, isDirty: true }
  }),
  updateComponent: (id, patch) => set((state) => {
    if (!state.doc) return state
    const doc = { ...state.doc, components: state.doc.components.map((c) => c.id === id ? { ...c, ...patch } : c) }
    const solution = solveCircuitStep(doc, state.memory, state.simTime, (doc.dtMs ?? 2) / 1000)
    return { doc, solution, isDirty: true }
  }),
  moveComponent: (id, x, y) => set((state) => {
    if (!state.doc) return state
    return { doc: { ...state.doc, components: state.doc.components.map((c) => c.id === id ? { ...c, x, y } : c) }, isDirty: true }
  }),
  addComponent: (kind) => set((state) => {
    if (!state.doc) return state
    const id = `${kind.slice(0, 2)}${Date.now().toString().slice(-4)}`
    const base = DEFAULT_VALUES[kind]
    const comp: ICircuitComponent = {
      id, kind, label: `${base.label ?? kind.toUpperCase()}${state.doc.components.length + 1}`,
      x: 240 + ((state.doc.components.length * 40) % 240), y: 200 + ((state.doc.components.length * 20) % 120),
      ...base,
    }
    const doc = { ...state.doc, components: [...state.doc.components, comp] }
    const solution = solveCircuitStep(doc, state.memory, state.simTime, (doc.dtMs ?? 2) / 1000)
    return { doc, solution, selectedId: id, isDirty: true }
  }),
  removeComponent: (id) => set((state) => {
    if (!state.doc) return state
    const doc = {
      ...state.doc,
      components: state.doc.components.filter((c) => c.id !== id),
      wires: state.doc.wires.filter((w) => !w.from.startsWith(`${id}:`) && !w.to.startsWith(`${id}:`)),
    }
    const solution = solveCircuitStep(doc, state.memory, state.simTime, (doc.dtMs ?? 2) / 1000)
    return { doc, solution, selectedId: state.selectedId === id ? null : state.selectedId, isDirty: true }
  }),
  setPlaying: (isPlaying) => set({ isPlaying }),
  setSpeed: (speed) => set({ speed }),
  setShowScope: (showScope) => set({ showScope }),
  stepFrame: (frameDtSec) => {
    const state = get()
    if (!state.doc || !state.isPlaying) return
    const subDt = Math.max(0.0005, ((state.doc.dtMs ?? 2) / 1000) * Math.min(2.5, Math.max(0.2, state.speed)))
    const steps = Math.max(1, Math.min(6, Math.round(frameDtSec / subDt)))
    let simTime = state.simTime
    let sol = state.solution
    for (let i = 0; i < steps; i++) {
      simTime += subDt
      sol = solveCircuitStep(state.doc, state.memory, simTime, subDt)
    }
    let nextWave = state.waveHistory
    if (sol && state.selectedId && sol.readings[state.selectedId]) {
      const r = sol.readings[state.selectedId]!
      nextWave = [...state.waveHistory.slice(-(MAX_WAVE_POINTS - 1)), { t: simTime, v: r.voltage, i: r.current }]
    }
    set({ simTime, solution: sol, waveHistory: nextWave })
  },
  resetSim: () => set((state) => {
    if (!state.doc) return state
    const memory = createCircuitMemory()
    const solution = solveCircuitStep(state.doc, memory, 0, (state.doc.dtMs ?? 2) / 1000)
    return { memory, solution, simTime: 0, waveHistory: [] }
  }),
  saveNow: async () => {
    const { doc, onSaveDoc } = get()
    if (!doc || !onSaveDoc) return
    await onSaveDoc(JSON.stringify(doc, null, 2))
    set({ isDirty: false })
  },
}))
