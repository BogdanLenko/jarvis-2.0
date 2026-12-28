import { useEffect, useRef, useState, type FC, type PointerEvent } from 'react'
import { Activity, Pause, Play, RotateCcw, Save } from 'lucide-react'
import { CircuitComponentSvg } from '@/features/lab/viewers/circuit/CircuitComponentSvg'
import { CircuitOscilloscope } from '@/features/lab/viewers/circuit/CircuitOscilloscope'
import { useCircuitStore, type ICircuitComponent, type ICircuitDocument } from '@/features/lab/viewers/circuit/engine'
import { cn, useT } from '@/lib'

export interface ICircuitViewerProps {
  rawJson: string
  onSave: (nextJson: string) => Promise<void>
}

function getPinCoords(pinRef: string, components: ICircuitComponent[]): { x: number; y: number } | null {
  const [id, pin] = pinRef.split(':')
  const comp = components.find((item) => item.id === id)
  if (!comp) return null
  if (comp.kind === 'ground') return { x: comp.x, y: comp.y - 20 }
  const offset = pin === 'b' ? 40 : -40
  const rad = ((comp.rotation ?? 0) * Math.PI) / 180
  return { x: comp.x + Math.cos(rad) * offset, y: comp.y + Math.sin(rad) * offset }
}

function buildWirePath(a: { x: number; y: number }, b: { x: number; y: number }): string {
  if (Math.abs(a.x - b.x) < 2 || Math.abs(a.y - b.y) < 2) return `M ${a.x} ${a.y} L ${b.x} ${b.y}`
  const midX = (a.x + b.x) / 2
  return `M ${a.x} ${a.y} L ${midX} ${a.y} L ${midX} ${b.y} L ${b.x} ${b.y}`
}

export const CircuitViewer: FC<ICircuitViewerProps> = ({ rawJson, onSave }) => {
  const { t } = useT()
  const svgRef = useRef<SVGSVGElement>(null)
  const dragRef = useRef<{ id: string; startX: number; startY: number; origX: number; origY: number } | null>(null)
  const [parseError, setParseError] = useState<string | null>(null)

  const doc = useCircuitStore((s) => s.doc); const solution = useCircuitStore((s) => s.solution)
  const selectedId = useCircuitStore((s) => s.selectedId); const isPlaying = useCircuitStore((s) => s.isPlaying)
  const simTime = useCircuitStore((s) => s.simTime); const showScope = useCircuitStore((s) => s.showScope)
  const waveHistory = useCircuitStore((s) => s.waveHistory); const isDirty = useCircuitStore((s) => s.isDirty)
  const loadCircuit = useCircuitStore((s) => s.loadCircuit); const selectComponent = useCircuitStore((s) => s.selectComponent)
  const toggleSwitch = useCircuitStore((s) => s.toggleSwitch); const moveComponent = useCircuitStore((s) => s.moveComponent)
  const setPlaying = useCircuitStore((s) => s.setPlaying); const setShowScope = useCircuitStore((s) => s.setShowScope)
  const stepFrame = useCircuitStore((s) => s.stepFrame); const resetSim = useCircuitStore((s) => s.resetSim)
  const saveNow = useCircuitStore((s) => s.saveNow)

  useEffect(() => {
    try {
      const parsed = JSON.parse(rawJson) as ICircuitDocument
      if (!Array.isArray(parsed.components) || !Array.isArray(parsed.wires)) throw new Error('Invalid .circuit JSON')
      setParseError(null); loadCircuit(parsed, onSave)
    } catch (err: unknown) { setParseError(err instanceof Error ? err.message : 'Invalid circuit') }
  }, [rawJson, loadCircuit, onSave])

  useEffect(() => {
    if (!isPlaying) return
    let rafId = 0; let last = performance.now()
    const tick = (now: number): void => {
      rafId = requestAnimationFrame(tick)
      const dt = Math.min(0.03, (now - last) / 1000); last = now
      stepFrame(dt)
    }
    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [isPlaying, stepFrame])

  const handleMove = (event: PointerEvent<SVGSVGElement>): void => {
    const drag = dragRef.current
    if (!drag) return
    const nextX = Math.round((drag.origX + (event.clientX - drag.startX)) / 20) * 20
    const nextY = Math.round((drag.origY + (event.clientY - drag.startY)) / 20) * 20
    moveComponent(drag.id, nextX, nextY)
  }

  if (parseError) return <div className="flex h-full items-center justify-center p-6 text-sm text-coral">{parseError}</div>
  if (!doc) return null

  const kclOk = Boolean(solution?.isValid && solution.kclResidualA < 1e-4)
  const selectedComp = doc.components.find((c) => c.id === selectedId)

  return (
    <div className="flex h-full w-full flex-col overflow-hidden">
      <div className="board-dots relative min-h-0 flex-1 overflow-hidden">
        <div className="absolute left-4 top-4 z-10 flex items-center gap-2">
          <div className="inline-flex h-9 items-center gap-2 rounded-full border border-hairline bg-surface/90 px-4 text-xs font-medium text-ink shadow-soft backdrop-blur">
            <span className={cn('h-2 w-2 rounded-full', kclOk ? 'bg-sage' : 'bg-coral')} aria-hidden="true" />
            <span>{kclOk ? t('circuit.kclOk') : t('circuit.kclFail')}</span>
            <span className="tabular-mono text-ink-muted">{solution?.kclResidualA.toExponential(1) ?? '0'} A</span>
          </div>
          {isDirty && (
            <button type="button" onClick={() => { void saveNow() }} className="inline-flex h-9 items-center gap-2 rounded-full border border-slate bg-slate px-4 text-xs font-medium text-surface shadow-soft">
              <Save size={14} aria-hidden="true" /><span>{t('common.save')}</span>
            </button>
          )}
        </div>

        <svg
          ref={svgRef} viewBox="0 0 880 440" className="h-full w-full"
          onPointerMove={handleMove} onPointerUp={() => { dragRef.current = null }}
          onClick={() => selectComponent(null)}
        >
          {doc.wires.map((wire) => {
            const a = getPinCoords(wire.from, doc.components)
            const b = getPinCoords(wire.to, doc.components)
            if (!a || !b) return null
            const srcId = wire.from.split(':')[0] ?? ''
            const current = Math.abs(solution?.readings[srcId]?.current ?? 0)
            return (
              <g key={wire.id}>
                <path d={buildWirePath(a, b)} fill="none" stroke="var(--ink-secondary)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
                {current > 0.002 && (
                  <path d={buildWirePath(a, b)} fill="none" stroke="var(--amber)" strokeWidth={2} strokeDasharray="4 14" opacity={Math.min(0.95, 0.35 + current * 3)} />
                )}
              </g>
            )
          })}
          {doc.components.map((comp) => (
            <CircuitComponentSvg
              key={comp.id} component={comp} reading={solution?.readings[comp.id]}
              isSelected={comp.id === selectedId}
              onSelect={() => selectComponent(comp.id)}
              onToggleSwitch={() => toggleSwitch(comp.id)}
              onPointerDown={(event) => { dragRef.current = { id: comp.id, startX: event.clientX, startY: event.clientY, origX: comp.x, origY: comp.y } }}
            />
          ))}
        </svg>

        <div className="absolute bottom-4 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 rounded-full border border-hairline bg-surface px-3 py-2 shadow-float">
          <button type="button" onClick={() => setPlaying(!isPlaying)} aria-label={isPlaying ? 'Pause' : 'Play'} className="flex h-8 w-8 items-center justify-center rounded-full bg-slate text-surface">
            {isPlaying ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
          </button>
          <span className="px-2 tabular-mono text-xs text-ink-secondary">t = {(simTime * 1000).toFixed(0)} ms</span>
          <button type="button" onClick={resetSim} aria-label={t('common.reset')} className="flex h-8 w-8 items-center justify-center rounded-full text-ink-secondary hover:bg-surface-2 hover:text-ink">
            <RotateCcw size={16} aria-hidden="true" />
          </button>
          <span className="h-5 w-px bg-hairline" aria-hidden="true" />
          <button type="button" onClick={() => setShowScope(!showScope)} aria-label={t('circuit.scope')} className={cn('inline-flex h-8 items-center gap-1 rounded-full px-3 text-xs font-medium', showScope ? 'bg-slate-soft text-slate' : 'text-ink-secondary hover:bg-surface-2')}>
            <Activity size={14} aria-hidden="true" /><span>{t('circuit.scope')}</span>
          </button>
        </div>
      </div>
      {showScope && <CircuitOscilloscope label={selectedComp ? `${selectedComp.label} — ${t('circuit.scope')}` : t('circuit.scope')} points={waveHistory} />}
    </div>
  )
}
