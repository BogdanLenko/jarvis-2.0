import { create } from 'zustand'

export interface ISceneVectorItem {
  id: string
  label: string
  unit?: string
  color: string
}

interface ISceneVectorsState {
  vectors: ISceneVectorItem[]
  hiddenIds: Record<string, boolean>
  showLabels: boolean
  showValues: boolean
  setVectors: (items: ISceneVectorItem[]) => void
  setVectorVisible: (id: string, visible: boolean) => void
  setShowLabels: (show: boolean) => void
  setShowValues: (show: boolean) => void
  resetSceneVectors: () => void
}

function buildVectorsSignature(items: ISceneVectorItem[]): string {
  return items.map((item) => `${item.id}|${item.label}|${item.unit ?? ''}|${item.color}`).join('||')
}

let lastSignature = ''

export const useSceneVectorsStore = create<ISceneVectorsState>((set) => ({
  vectors: [],
  hiddenIds: {},
  showLabels: true,
  showValues: false,
  setVectors: (items) => {
    const nextSignature = buildVectorsSignature(items)
    if (nextSignature === lastSignature) return
    lastSignature = nextSignature
    set({ vectors: items })
  },
  setVectorVisible: (id, visible) => set((state) => {
    const nextHidden = { ...state.hiddenIds }
    if (visible) delete nextHidden[id]
    else nextHidden[id] = true
    return { hiddenIds: nextHidden }
  }),
  setShowLabels: (showLabels) => set({ showLabels }),
  setShowValues: (showValues) => set({ showValues }),
  resetSceneVectors: () => {
    lastSignature = ''
    set({ vectors: [], hiddenIds: {} })
  },
}))
