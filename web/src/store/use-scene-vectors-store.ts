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
  resetParamIds: string[] | null
  showLabels: boolean
  showValues: boolean
  setVectors: (items: ISceneVectorItem[]) => void
  setVectorVisible: (id: string, visible: boolean) => void
  setResetParamIds: (ids: string[] | null) => void
  setShowLabels: (show: boolean) => void
  setShowValues: (show: boolean) => void
  resetSceneVectors: () => void
}

function buildVectorsSignature(items: ISceneVectorItem[]): string {
  return items.map((item) => `${item.id}|${item.label}|${item.unit ?? ''}|${item.color}`).join('||')
}

let lastSignature = ''
let lastResetSig = '__null__'

export const useSceneVectorsStore = create<ISceneVectorsState>((set) => ({
  vectors: [],
  hiddenIds: {},
  resetParamIds: null,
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
  setResetParamIds: (ids) => {
    const nextSig = ids ? ids.join('|') : '__null__'
    if (nextSig === lastResetSig) return
    lastResetSig = nextSig
    set({ resetParamIds: ids })
  },
  setShowLabels: (showLabels) => set({ showLabels }),
  setShowValues: (showValues) => set({ showValues }),
  resetSceneVectors: () => {
    lastSignature = ''
    lastResetSig = '__null__'
    set({ vectors: [], hiddenIds: {}, resetParamIds: null })
  },
}))
