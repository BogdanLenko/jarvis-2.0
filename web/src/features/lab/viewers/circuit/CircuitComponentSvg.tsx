import type { FC } from 'react'
import type { ICircuitComponent, ICircuitReading } from '@/features/lab/viewers/circuit/engine'

export interface ICircuitComponentSvgProps {
  component: ICircuitComponent
  reading?: ICircuitReading
  isSelected: boolean
  onSelect: () => void
  onToggleSwitch: () => void
  onPointerDown: (event: React.PointerEvent<SVGGElement>) => void
}

function fmtCurrent(amps: number): string {
  const abs = Math.abs(amps)
  return abs < 1 ? `${(amps * 1000).toFixed(1)} mA` : `${amps.toFixed(2)} A`
}

function fmtVal(component: ICircuitComponent): string {
  if (component.kind === 'voltage_source') return component.freqHz ? `${component.voltage ?? 5}V ${component.freqHz}Hz` : `${component.voltage ?? 5} V`
  if (component.kind === 'resistor') return `${component.resistance ?? 100} Ω`
  if (component.kind === 'capacitor') {
    const c = component.capacitance ?? 1e-4
    return c >= 1e-3 ? `${(c * 1e3).toFixed(1)} mF` : `${(c * 1e6).toFixed(0)} µF`
  }
  if (component.kind === 'inductor') return `${((component.inductance ?? 0.1) * 1e3).toFixed(0)} mH`
  return ''
}

export const CircuitComponentSvg: FC<ICircuitComponentSvgProps> = ({
  component, reading, isSelected, onSelect, onToggleSwitch, onPointerDown,
}) => {
  const rot = component.rotation ?? 0
  const isGround = component.kind === 'ground'
  const glow = reading?.glow ?? 0
  const stroke = isSelected ? 'var(--slate)' : 'var(--ink)'
  const activeColor = component.color === 'sage' ? 'var(--sage)' : component.color === 'amber' ? 'var(--amber)' : component.color === 'teal' ? 'var(--teal)' : 'var(--coral)'

  return (
    <g
      transform={`translate(${component.x}, ${component.y})`}
      className="cursor-pointer select-none"
      onPointerDown={(event) => { event.stopPropagation(); onSelect(); onPointerDown(event) }}
      onClick={(event) => {
        event.stopPropagation()
        if (component.kind === 'switch') onToggleSwitch()
        else onSelect()
      }}
    >
      <g transform={`rotate(${rot})`}>
        {isSelected && <rect x={-42} y={-24} width={84} height={48} rx={12} fill="var(--slate-soft)" stroke="var(--slate)" strokeWidth={1.5} strokeDasharray="4 3" />}
        {!isGround && (
          <>
            <line x1={-40} y1={0} x2={-18} y2={0} stroke={stroke} strokeWidth={2} />
            <line x1={18} y1={0} x2={40} y2={0} stroke={stroke} strokeWidth={2} />
            <circle cx={-40} cy={0} r={3.5} fill="var(--surface)" stroke={stroke} strokeWidth={1.5} />
            <circle cx={40} cy={0} r={3.5} fill="var(--surface)" stroke={stroke} strokeWidth={1.5} />
          </>
        )}
        {component.kind === 'voltage_source' && (
          <>
            <circle cx={0} cy={0} r={18} fill="var(--surface)" stroke={stroke} strokeWidth={2} />
            {(component.freqHz ?? 0) > 0 ? <path d="M -9 0 Q -4.5 -8 0 0 T 9 0" fill="none" stroke="var(--slate)" strokeWidth={2} /> : (
              <><line x1={-5} y1={-9} x2={-5} y2={9} stroke="var(--coral)" strokeWidth={2.5} /><line x1={5} y1={-5} x2={5} y2={5} stroke={stroke} strokeWidth={2} /><text x={-12} y={-10} fontSize={10} fill="var(--coral)" textAnchor="middle">+</text></>
            )}
          </>
        )}
        {component.kind === 'resistor' && <rect x={-18} y={-8} width={36} height={16} rx={3} fill="var(--surface)" stroke={stroke} strokeWidth={2} />}
        {component.kind === 'capacitor' && (
          <><line x1={-18} y1={0} x2={-4} y2={0} stroke={stroke} strokeWidth={2} /><line x1={4} y1={0} x2={18} y2={0} stroke={stroke} strokeWidth={2} /><line x1={-4} y1={-12} x2={-4} y2={12} stroke="var(--teal)" strokeWidth={2.5} /><line x1={4} y1={-12} x2={4} y2={12} stroke="var(--teal)" strokeWidth={2.5} /></>
        )}
        {component.kind === 'inductor' && <path d="M -18 0 A 4.5 6 0 0 1 -9 0 A 4.5 6 0 0 1 0 0 A 4.5 6 0 0 1 9 0 A 4.5 6 0 0 1 18 0" fill="none" stroke="var(--plum)" strokeWidth={2} />}

        {component.kind === 'lamp' && (
          <>
            {glow > 0.02 && <circle cx={0} cy={0} r={22 + glow * 10} fill="var(--amber)" opacity={Math.min(0.45, glow * 0.4)} />}
            <circle cx={0} cy={0} r={16} fill={glow > 0.05 ? 'var(--amber-soft)' : 'var(--surface)'} stroke={glow > 0.1 ? 'var(--amber)' : stroke} strokeWidth={2} />
            <line x1={-10} y1={-10} x2={10} y2={10} stroke={glow > 0.1 ? 'var(--amber)' : stroke} strokeWidth={1.8} />
            <line x1={10} y1={-10} x2={-10} y2={10} stroke={glow > 0.1 ? 'var(--amber)' : stroke} strokeWidth={1.8} />
          </>
        )}

        {(component.kind === 'diode' || component.kind === 'led') && (
          <>
            {component.kind === 'led' && glow > 0.04 && <circle cx={0} cy={0} r={20 + glow * 8} fill={activeColor} opacity={glow * 0.35} />}
            <polygon points="-10,-10 -10,10 9,0" fill={glow > 0.05 ? activeColor : 'var(--surface)'} stroke={stroke} strokeWidth={2} />
            <line x1={9} y1={-10} x2={9} y2={10} stroke={stroke} strokeWidth={2.5} />
            {component.kind === 'led' && (
              <path d="M -2 -14 L 5 -21 M 5 -13 L 12 -20" stroke={activeColor} strokeWidth={1.5} strokeLinecap="round" />
            )}
          </>
        )}

        {component.kind === 'switch' && (
          <>
            <circle cx={-16} cy={0} r={3} fill={stroke} />
            <circle cx={16} cy={0} r={3} fill={stroke} />
            <line x1={-15} y1={0} x2={component.isClosed !== false ? 15 : 12} y2={component.isClosed !== false ? 0 : -14} stroke={component.isClosed !== false ? 'var(--sage)' : 'var(--coral)'} strokeWidth={2.5} strokeLinecap="round" />
          </>
        )}

        {(component.kind === 'ammeter' || component.kind === 'voltmeter') && (
          <>
            <circle cx={0} cy={0} r={18} fill="var(--surface)" stroke={component.kind === 'ammeter' ? 'var(--coral)' : 'var(--slate)'} strokeWidth={2} />
            <text x={0} y={4} fontSize={12} fontWeight={700} textAnchor="middle" fill={component.kind === 'ammeter' ? 'var(--coral)' : 'var(--slate)'}>
              {component.kind === 'ammeter' ? 'A' : 'V'}
            </text>
          </>
        )}

        {component.kind === 'buzzer' && (
          <>
            <rect x={-12} y={-10} width={16} height={20} rx={3} fill="var(--surface)" stroke={stroke} strokeWidth={2} />
            <polygon points="4,-8 14,-14 14,14 4,8" fill={glow > 0.05 ? 'var(--plum-soft)' : 'var(--surface)'} stroke={stroke} strokeWidth={2} />
            {glow > 0.05 && <path d="M 19 -6 Q 23 0 19 6 M 24 -10 Q 30 0 24 10" fill="none" stroke="var(--plum)" strokeWidth={1.5} opacity={Math.min(1, glow + 0.2)} />}
          </>
        )}

        {isGround && (
          <>
            <line x1={0} y1={-20} x2={0} y2={-4} stroke={stroke} strokeWidth={2} />
            <circle cx={0} cy={-20} r={3.5} fill="var(--surface)" stroke={stroke} strokeWidth={1.5} />
            <line x1={-14} y1={-4} x2={14} y2={-4} stroke={stroke} strokeWidth={2} />
            <line x1={-9} y1={3} x2={9} y2={3} stroke={stroke} strokeWidth={2} />
            <line x1={-4} y1={10} x2={4} y2={10} stroke={stroke} strokeWidth={2} />
          </>
        )}
      </g>

      <text x={0} y={rot === 90 ? 30 : -22} fontSize={11} fontWeight={600} textAnchor="middle" fill="var(--ink)">
        {component.label}
      </text>
      {(component.kind === 'ammeter' && reading) && (
        <text x={0} y={32} fontSize={10} textAnchor="middle" fill="var(--coral)">{fmtCurrent(reading.current)}</text>
      )}
      {(component.kind === 'voltmeter' && reading) && (
        <text x={0} y={-24} fontSize={10} textAnchor="middle" fill="var(--slate)">{reading.voltage.toFixed(2)} V</text>
      )}
      {fmtVal(component) && component.kind !== 'ammeter' && component.kind !== 'voltmeter' && (
        <text x={0} y={rot === 90 ? 44 : 26} fontSize={10} textAnchor="middle" fill="var(--ink-muted)">{fmtVal(component)}</text>
      )}
    </g>
  )
}
