import { readFile, writeFile } from 'node:fs/promises'
import { createCircuitMemory, solveCircuitStep } from '../../web/src/features/lab/viewers/circuit/engine/circuit-solver'
import type { ICircuitComponent, ICircuitDocument, ICircuitReading } from '../../web/src/features/lab/viewers/circuit/engine/circuit-types'

const PALETTE = {
  bg: '#F7F6F3', surface: '#FFFFFF', ink: '#1A1A19', secondary: '#575652',
  muted: '#8C8B85', slate: '#4D7CA8', sage: '#5C8D6B', coral: '#C86D56',
  amber: '#C79A4A', plum: '#846B9C', teal: '#4A8D8B', hairline: '#E5E4DF',
} as const

function esc(raw: string): string {
  return raw.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function getPinCoords(pinRef: string, components: ICircuitComponent[]): { x: number; y: number } | null {
  const [id, pin] = pinRef.split(':')
  const comp = components.find((item) => item.id === id)
  if (!comp) return null
  if (comp.kind === 'ground') return { x: comp.x, y: comp.y - 20 }
  const rad = ((comp.rotation ?? 0) * Math.PI) / 180
  const offset = pin === 'b' ? 40 : -40
  return { x: comp.x + Math.cos(rad) * offset, y: comp.y + Math.sin(rad) * offset }
}

function wirePath(a: { x: number; y: number }, b: { x: number; y: number }): string {
  if (Math.abs(a.x - b.x) < 2 || Math.abs(a.y - b.y) < 2) return `M ${a.x} ${a.y} L ${b.x} ${b.y}`
  const midX = (a.x + b.x) / 2
  return `M ${a.x} ${a.y} L ${midX} ${a.y} L ${midX} ${b.y} L ${b.x} ${b.y}`
}

function fmtValue(c: ICircuitComponent): string {
  if (c.kind === 'voltage_source') return c.freqHz ? `${c.voltage ?? 5}V ${c.freqHz}Hz` : `${c.voltage ?? 5} V`
  if (c.kind === 'resistor') return `${c.resistance ?? 100} Ω`
  if (c.kind === 'capacitor') { const v = c.capacitance ?? 1e-4; return v >= 1e-3 ? `${(v * 1e3).toFixed(1)} mF` : `${(v * 1e6).toFixed(0)} µF` }
  if (c.kind === 'inductor') return `${((c.inductance ?? 0.1) * 1e3).toFixed(0)} mH`
  return ''
}

function renderSymbol(c: ICircuitComponent, r?: ICircuitReading): string {
  const rot = c.rotation ?? 0
  const glow = r?.glow ?? 0
  const s = PALETTE.ink
  const leads = c.kind === 'ground' ? '' : `<line x1="-40" y1="0" x2="-18" y2="0" stroke="${s}" stroke-width="2"/><line x1="18" y1="0" x2="40" y2="0" stroke="${s}" stroke-width="2"/><circle cx="-40" cy="0" r="3" fill="${PALETTE.surface}" stroke="${s}" stroke-width="1.5"/><circle cx="40" cy="0" r="3" fill="${PALETTE.surface}" stroke="${s}" stroke-width="1.5"/>`
  let body = ''
  if (c.kind === 'voltage_source') {
    body = `<circle cx="0" cy="0" r="18" fill="${PALETTE.surface}" stroke="${s}" stroke-width="2"/>` +
      ((c.freqHz ?? 0) > 0
        ? `<path d="M -9 0 Q -4.5 -8 0 0 T 9 0" fill="none" stroke="${PALETTE.slate}" stroke-width="2"/>`
        : `<line x1="-5" y1="-9" x2="-5" y2="9" stroke="${PALETTE.coral}" stroke-width="2.5"/><line x1="5" y1="-5" x2="5" y2="5" stroke="${s}" stroke-width="2"/>`)
  } else if (c.kind === 'resistor') {
    body = `<rect x="-18" y="-8" width="36" height="16" rx="3" fill="${PALETTE.surface}" stroke="${s}" stroke-width="2"/>`
  } else if (c.kind === 'capacitor') {
    body = `<line x1="-18" y1="0" x2="-4" y2="0" stroke="${s}" stroke-width="2"/><line x1="4" y1="0" x2="18" y2="0" stroke="${s}" stroke-width="2"/><line x1="-4" y1="-12" x2="-4" y2="12" stroke="${PALETTE.teal}" stroke-width="2.5"/><line x1="4" y1="-12" x2="4" y2="12" stroke="${PALETTE.teal}" stroke-width="2.5"/>`
  } else if (c.kind === 'inductor') {
    body = `<path d="M -18 0 A 4.5 6 0 0 1 -9 0 A 4.5 6 0 0 1 0 0 A 4.5 6 0 0 1 9 0 A 4.5 6 0 0 1 18 0" fill="none" stroke="${PALETTE.plum}" stroke-width="2"/>`
  } else if (c.kind === 'lamp') {
    const halo = glow > 0.02 ? `<circle cx="0" cy="0" r="${(22 + glow * 8).toFixed(1)}" fill="${PALETTE.amber}" opacity="${Math.min(0.35, glow * 0.3).toFixed(2)}"/>` : ''
    body = `${halo}<circle cx="0" cy="0" r="16" fill="${glow > 0.05 ? '#F7EFDF' : PALETTE.surface}" stroke="${glow > 0.1 ? PALETTE.amber : s}" stroke-width="2"/><line x1="-10" y1="-10" x2="10" y2="10" stroke="${s}" stroke-width="1.6"/><line x1="10" y1="-10" x2="-10" y2="10" stroke="${s}" stroke-width="1.6"/>`
  } else if (c.kind === 'diode' || c.kind === 'led') {
    const col = c.color === 'sage' ? PALETTE.sage : c.color === 'amber' ? PALETTE.amber : PALETTE.coral
    const arrows = c.kind === 'led' ? `<path d="M -2 -14 L 5 -21 M 5 -13 L 12 -20" stroke="${col}" stroke-width="1.5"/>` : ''
    body = `<polygon points="-10,-10 -10,10 9,0" fill="${glow > 0.05 ? col : PALETTE.surface}" stroke="${s}" stroke-width="2"/><line x1="9" y1="-10" x2="9" y2="10" stroke="${s}" stroke-width="2.5"/>${arrows}`
  } else if (c.kind === 'switch') {
    const on = c.isClosed !== false
    body = `<circle cx="-16" cy="0" r="3" fill="${s}"/><circle cx="16" cy="0" r="3" fill="${s}"/><line x1="-15" y1="0" x2="${on ? 15 : 12}" y2="${on ? 0 : -14}" stroke="${on ? PALETTE.sage : PALETTE.coral}" stroke-width="2.5"/>`
  } else if (c.kind === 'ammeter' || c.kind === 'voltmeter') {
    const col = c.kind === 'ammeter' ? PALETTE.coral : PALETTE.slate
    body = `<circle cx="0" cy="0" r="18" fill="${PALETTE.surface}" stroke="${col}" stroke-width="2"/><text x="0" y="4" font-size="12" font-weight="700" text-anchor="middle" fill="${col}">${c.kind === 'ammeter' ? 'A' : 'V'}</text>`
  } else if (c.kind === 'buzzer') {
    body = `<rect x="-12" y="-10" width="16" height="20" rx="3" fill="${PALETTE.surface}" stroke="${s}" stroke-width="2"/><polygon points="4,-8 14,-14 14,14 4,8" fill="${PALETTE.surface}" stroke="${s}" stroke-width="2"/>`
  } else if (c.kind === 'ground') {
    body = `<line x1="0" y1="-20" x2="0" y2="-4" stroke="${s}" stroke-width="2"/><circle cx="0" cy="-20" r="3" fill="${PALETTE.surface}" stroke="${s}" stroke-width="1.5"/><line x1="-14" y1="-4" x2="14" y2="-4" stroke="${s}" stroke-width="2"/><line x1="-9" y1="3" x2="9" y2="3" stroke="${s}" stroke-width="2"/><line x1="-4" y1="10" x2="4" y2="10" stroke="${s}" stroke-width="2"/>`
  }
  const meter = c.kind === 'ammeter' && r ? `<text x="0" y="34" font-size="11" text-anchor="middle" fill="${PALETTE.coral}">${(r.current * 1000).toFixed(1)} mA</text>`
    : c.kind === 'voltmeter' && r ? `<text x="0" y="-24" font-size="11" text-anchor="middle" fill="${PALETTE.slate}">${r.voltage.toFixed(2)} V</text>`
    : fmtValue(c) ? `<text x="0" y="${rot === 90 ? 44 : 28}" font-size="10" text-anchor="middle" fill="${PALETTE.muted}">${esc(fmtValue(c))}</text>` : ''
  return `<g transform="translate(${c.x},${c.y})"><g transform="rotate(${rot})">${leads}${body}</g><text x="0" y="${rot === 90 ? 30 : -22}" font-size="11" font-weight="600" text-anchor="middle" fill="${PALETTE.ink}">${esc(c.label)}</text>${meter}</g>`
}

export function renderCircuitToSvg(doc: ICircuitDocument, settleSteps = 200): string {
  const mem = createCircuitMemory()
  const dt = Math.max(0.0005, (doc.dtMs ?? 2) / 1000)
  let sol = solveCircuitStep(doc, mem, dt, dt)
  for (let i = 2; i <= settleSteps; i++) sol = solveCircuitStep(doc, mem, i * dt, dt)
  const wires = doc.wires.map((w) => {
    const a = getPinCoords(w.from, doc.components); const b = getPinCoords(w.to, doc.components)
    return a && b ? `<path d="${wirePath(a, b)}" fill="none" stroke="${PALETTE.secondary}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>` : ''
  }).join('')
  const parts = doc.components.map((c) => renderSymbol(c, sol.readings[c.id])).join('')
  const kclLabel = sol.isValid ? `KCL ${sol.kclResidualA.toExponential(1)} A · P ${sol.powerSourceW.toFixed(3)} W` : 'Circuit error'
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 880 440" width="880" height="440" font-family="DejaVu Sans, Liberation Sans, sans-serif"><rect width="880" height="440" rx="16" fill="${PALETTE.bg}" stroke="${PALETTE.hairline}" stroke-width="1"/><text x="28" y="34" font-size="15" font-weight="600" fill="${PALETTE.ink}">${esc(doc.title)}</text><text x="852" y="34" font-size="11" text-anchor="end" fill="${PALETTE.muted}">${esc(kclLabel)}</text>${wires}${parts}</svg>`
}

if (import.meta.main) {
  const [inputPath, outputPath] = process.argv.slice(2)
  if (!inputPath || !outputPath) { console.error('Usage: bun run src/tools/render-circuit-svg.ts <input.circuit> <output.svg>'); process.exit(1) }
  const doc = JSON.parse(await readFile(inputPath, 'utf8')) as ICircuitDocument
  await writeFile(outputPath, renderCircuitToSvg(doc), 'utf8')
  console.log(`Rendered ${outputPath}`)
}
