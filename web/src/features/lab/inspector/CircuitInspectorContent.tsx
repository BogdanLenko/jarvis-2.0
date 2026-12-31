import type { FC } from 'react'
import { Plus, Power, Trash2 } from 'lucide-react'
import { Button, CollapsibleSection, SliderControl } from '@/components/ui'
import { useCircuitStore, type TCircuitComponentKind } from '@/features/lab/viewers/circuit/engine'
import { useT } from '@/lib'

const ADD_LIST: ReadonlyArray<{ kind: TCircuitComponentKind; label: string }> = [
  { kind: 'resistor', label: 'R' },
  { kind: 'lamp', label: 'Lamp' },
  { kind: 'led', label: 'LED' },
  { kind: 'switch', label: 'SW' },
  { kind: 'capacitor', label: 'C' },
  { kind: 'inductor', label: 'L' },
  { kind: 'ammeter', label: 'A' },
  { kind: 'voltmeter', label: 'V' },
  { kind: 'buzzer', label: 'BZ' },
]

export const CircuitInspectorContent: FC = () => {
  const { t } = useT()
  const doc = useCircuitStore((s) => s.doc)
  const solution = useCircuitStore((s) => s.solution)
  const selectedId = useCircuitStore((s) => s.selectedId)
  const updateComponent = useCircuitStore((s) => s.updateComponent)
  const toggleSwitch = useCircuitStore((s) => s.toggleSwitch)
  const addComponent = useCircuitStore((s) => s.addComponent)
  const removeComponent = useCircuitStore((s) => s.removeComponent)
  const selectComponent = useCircuitStore((s) => s.selectComponent)

  if (!doc) return <div className="p-4 text-sm text-ink-muted">{t('lab.pickFile')}</div>
  const selected = doc.components.find((c) => c.id === selectedId)

  return (
    <div className="flex flex-col">
      <CollapsibleSection title={t('circuit.balance')} defaultOpen>
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="flex justify-between rounded-xl bg-surface-2 px-3 py-2">
            <span className="text-ink-muted">Psrc</span>
            <span className="tabular-mono text-sage">{(solution?.powerSourceW ?? 0).toFixed(3)} W</span>
          </div>
          <div className="flex justify-between rounded-xl bg-surface-2 px-3 py-2">
            <span className="text-ink-muted">Pload</span>
            <span className="tabular-mono text-amber">{(solution?.powerLoadW ?? 0).toFixed(3)} W</span>
          </div>
        </div>
      </CollapsibleSection>

      {selected && (
        <CollapsibleSection title={`${t('circuit.selected')}: ${selected.label}`} defaultOpen>
          {selected.kind === 'switch' && (
            <Button size="sm" variant={selected.isClosed !== false ? 'primary' : 'default'} onClick={() => toggleSwitch(selected.id)} className="w-full">
              <Power size={14} aria-hidden="true" />
              <span>{selected.isClosed !== false ? t('circuit.closed') : t('circuit.open')}</span>
            </Button>
          )}
          {selected.kind === 'voltage_source' && (
            <>
              <SliderControl label="V" value={selected.voltage ?? 9} min={1} max={24} step={0.5} unit="V" accent="slate" onChange={(v) => updateComponent(selected.id, { voltage: v })} />
              <SliderControl label="Freq" value={selected.freqHz ?? 0} min={0} max={50} step={1} unit="Hz" accent="teal" onChange={(v) => updateComponent(selected.id, { freqHz: v })} />
            </>
          )}
          {(selected.kind === 'resistor' || selected.kind === 'lamp' || selected.kind === 'buzzer') && (
            <SliderControl label="R" value={selected.resistance ?? 100} min={5} max={1000} step={5} unit="Ω" accent="slate" onChange={(v) => updateComponent(selected.id, { resistance: v })} />
          )}
          {selected.kind === 'capacitor' && (
            <SliderControl label="C" value={(selected.capacitance ?? 0.001) * 1000} min={0.1} max={10} step={0.1} unit="mF" accent="slate" onChange={(v) => updateComponent(selected.id, { capacitance: v / 1000 })} />
          )}
          {selected.kind === 'inductor' && (
            <SliderControl label="L" value={(selected.inductance ?? 0.1) * 1000} min={10} max={500} step={10} unit="mH" accent="slate" onChange={(v) => updateComponent(selected.id, { inductance: v / 1000 })} />
          )}
          {selected.kind !== 'ground' && (
            <Button size="sm" variant="danger" onClick={() => removeComponent(selected.id)} className="w-full">
              <Trash2 size={14} aria-hidden="true" /><span>{t('common.delete')}</span>
            </Button>
          )}
        </CollapsibleSection>
      )}

      <CollapsibleSection title={t('circuit.meters')} defaultOpen>
        <div className="flex flex-col gap-1">
          {doc.components.filter((c) => c.kind !== 'ground').map((c) => {
            const r = solution?.readings[c.id]
            return (
              <button
                key={c.id} type="button" onClick={() => selectComponent(c.id)}
                className="flex items-center justify-between rounded-lg bg-surface-2 px-3 py-2 text-xs hover:opacity-90"
              >
                <span className="font-medium text-ink">{c.label}</span>
                <span className="tabular-mono text-ink-secondary">{(r?.voltage ?? 0).toFixed(2)}V · {((r?.current ?? 0) * 1000).toFixed(1)}mA</span>
              </button>
            )
          })}
        </div>
      </CollapsibleSection>

      <CollapsibleSection title={t('circuit.addPart')} defaultOpen={false}>
        <div className="grid grid-cols-3 gap-1">
          {ADD_LIST.map((item) => (
            <button key={item.kind} type="button" onClick={() => addComponent(item.kind)} className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-hairline bg-surface-2 text-xs font-medium text-ink hover:border-slate">
              <Plus size={12} aria-hidden="true" /><span>{item.label}</span>
            </button>
          ))}
        </div>
      </CollapsibleSection>
    </div>
  )
}
