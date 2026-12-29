import type { IVerifiedCheck } from '../verify-types'

// SI base dimensions: [M(kg), L(m), T(s), I(A), K(K)]
export type TDimVec = readonly [number, number, number, number, number]

const DIM_ZERO: TDimVec = [0, 0, 0, 0, 0]
const addDim = (a: TDimVec, b: TDimVec, sign = 1): TDimVec => [a[0] + sign * b[0], a[1] + sign * b[1], a[2] + sign * b[2], a[3] + sign * b[3], a[4] + sign * b[4]]
const scaleDim = (a: TDimVec, k: number): TDimVec => [a[0] * k, a[1] * k, a[2] * k, a[3] * k, a[4] * k]
const sameDim = (a: TDimVec, b: TDimVec): boolean => a.every((v, i) => Math.abs(v - b[i]!) < 1e-6)
const fmtDim = (d: TDimVec): string => {
  const names = ['M', 'L', 'T', 'I', 'K']
  const parts = d.map((p, i) => (Math.abs(p) < 1e-6 ? '' : Math.abs(p - 1) < 1e-6 ? names[i]! : `${names[i]!}^${Number(p.toFixed(2))}`)).filter(Boolean)
  return parts.length > 0 ? parts.join('·') : '1'
}

const BASE_UNITS: Record<string, TDimVec> = {
  '1': DIM_ZERO, '': DIM_ZERO, '×': DIM_ZERO, x: DIM_ZERO, rad: DIM_ZERO, deg: DIM_ZERO, '°': DIM_ZERO, '%': DIM_ZERO,
  m: [0, 1, 0, 0, 0], cm: [0, 1, 0, 0, 0], mm: [0, 1, 0, 0, 0], km: [0, 1, 0, 0, 0], au: [0, 1, 0, 0, 0],
  kg: [1, 0, 0, 0, 0], g: [1, 0, 0, 0, 0], s: [0, 0, 1, 0, 0], ms: [0, 0, 1, 0, 0], min: [0, 0, 1, 0, 0], h: [0, 0, 1, 0, 0],
  hz: [0, 0, -1, 0, 0], n: [1, 1, -2, 0, 0], j: [1, 2, -2, 0, 0], w: [1, 2, -3, 0, 0], pa: [1, -1, -2, 0, 0],
  a: [0, 0, 0, 1, 0], c: [0, 0, 1, 1, 0], v: [1, 2, -3, -1, 0], f: [-1, -2, 4, 2, 0],
  ohm: [1, 2, -3, -2, 0], 'ω': [1, 2, -3, -2, 0], t: [1, 0, -2, -1, 0], k: [0, 0, 0, 0, 1],
}

const SUPER_MAP: Record<string, string> = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-' }
function normalizeUnit(raw: string): string {
  let s = raw.trim().replace(/[²³⁴⁵⁶⁷⁸⁹⁰¹⁻]+/g, (m) => `^${[...m].map((ch) => SUPER_MAP[ch] ?? ch).join('')}`)
  return s.replace(/Ω/g, 'ohm').replace(/[·⋅]/g, '*').replace(/\s+/g, '')
}

export function parseUnitDim(raw: string): TDimVec | null {
  const s = normalizeUnit(raw)
  if (!s) return DIM_ZERO
  const tokens = s.match(/[A-Za-z°%×]+|[0-9]+|[-^*/()]/g)
  if (!tokens || tokens.join('') !== s) return null
  let pos = 0
  const parseFactor = (): TDimVec | null => {
    const tok = tokens[pos]; if (!tok) return null
    let base: TDimVec | null
    if (tok === '(') {
      pos += 1; base = parseExpr()
      if (!base || tokens[pos] !== ')') return null
      pos += 1
    } else if (/^[0-9]+$/.test(tok)) { pos += 1; base = DIM_ZERO }
    else { base = BASE_UNITS[tok.toLowerCase()] ?? BASE_UNITS[tok] ?? null; if (!base) return null; pos += 1 }
    if (tokens[pos] === '^') {
      pos += 1; let sign = 1
      if (tokens[pos] === '-') { sign = -1; pos += 1 }
      const expTok = tokens[pos]; if (!expTok || !/^[0-9]+$/.test(expTok)) return null
      pos += 1; base = scaleDim(base, sign * Number(expTok))
    }
    return base
  }
  const parseExpr = (): TDimVec | null => {
    let acc = parseFactor(); if (!acc) return null
    while (tokens[pos] === '*' || tokens[pos] === '/') {
      const op = tokens[pos++]!; const rhs = parseFactor(); if (!rhs) return null
      acc = addDim(acc, rhs, op === '*' ? 1 : -1)
    }
    return acc
  }
  const out = parseExpr()
  return pos === tokens.length ? out : null
}

function evalDimExpr(expr: string, env: Record<string, TDimVec>): TDimVec | null {
  const tokens = expr.replace(/\s+/g, '').match(/[A-Za-z_][A-Za-z0-9_]*|[0-9]+(?:\.[0-9]+)?|[-+*/^(),]/g)
  if (!tokens) return null
  let pos = 0
  const parseAtom = (): TDimVec | null => {
    const tok = tokens[pos]; if (!tok) return null
    if (tok === '(') { pos += 1; const v = parseSum(); if (!v || tokens[pos] !== ')') return null; pos += 1; return v }
    if (tok === 'sqrt' && tokens[pos + 1] === '(') { pos += 2; const v = parseSum(); if (!v || tokens[pos] !== ')') return null; pos += 1; return scaleDim(v, 0.5) }
    if (/^[0-9]/.test(tok)) { pos += 1; return DIM_ZERO }
    const dim = env[tok]; if (!dim) return null; pos += 1; return dim
  }
  const parsePow = (): TDimVec | null => {
    const base = parseAtom(); if (!base) return null
    if (tokens[pos] !== '^') return base
    pos += 1; let sign = 1
    if (tokens[pos] === '-') { sign = -1; pos += 1 }
    const nTok = tokens[pos]; if (!nTok || !/^[0-9]+(?:\.[0-9]+)?$/.test(nTok)) return null
    pos += 1; return scaleDim(base, sign * Number(nTok))
  }
  const parseMul = (): TDimVec | null => {
    let acc = parsePow(); if (!acc) return null
    while (tokens[pos] === '*' || tokens[pos] === '/') {
      const op = tokens[pos++]!; const rhs = parsePow(); if (!rhs) return null
      acc = addDim(acc, rhs, op === '*' ? 1 : -1)
    }
    return acc
  }
  const parseSum = (): TDimVec | null => {
    let acc = parseMul(); if (!acc) return null
    while (tokens[pos] === '+' || tokens[pos] === '-') { pos += 1; const rhs = parseMul(); if (!rhs || !sameDim(acc, rhs)) return null }
    return acc
  }
  const out = parseSum()
  return pos === tokens.length ? out : null
}

const CANONICAL_DIMS: Array<{ ids: RegExp; expected: TDimVec; desc: string }> = [
  { ids: /^(g|gravity)$/i, expected: [0, 1, -2, 0, 0], desc: 'm/s²' },
  { ids: /^(mass|m|m1|m2)$/i, expected: [1, 0, 0, 0, 0], desc: 'kg' },
  { ids: /^(k|stiffness)$/i, expected: [1, 0, -2, 0, 0], desc: 'N/m' },
  { ids: /^(l|l1|l2|length|radius)$/i, expected: [0, 1, 0, 0, 0], desc: 'm' },
  { ids: /^omega$/i, expected: [0, 0, -1, 0, 0], desc: 'rad/s' },
  { ids: /^(v0|speed_phys)$/i, expected: [0, 1, -1, 0, 0], desc: 'm/s' },
  { ids: /^(b|bfield)$/i, expected: [1, 0, -2, -1, 0], desc: 'T' },
  { ids: /^(q|charge)$/i, expected: [0, 0, 1, 1, 0], desc: 'C' },
]

export function checkDimensionalConsistency(
  paramSpecs: Array<{ id: string; unit?: string }>,
  metaUnits?: Record<string, string>,
  metaRelations?: string[],
): IVerifiedCheck | null {
  const unitMap: Record<string, string> = { ...(metaUnits ?? {}) }
  for (const spec of paramSpecs) if (spec.unit) unitMap[spec.id] = spec.unit
  const keys = Object.keys(unitMap)
  const relations = metaRelations ?? []
  if (keys.length === 0 && relations.length === 0) return null

  const env: Record<string, TDimVec> = {}
  const errors: string[] = []
  for (const key of keys) {
    const dim = parseUnitDim(unitMap[key]!)
    if (!dim) { errors.push(`${key}: unknown unit "${unitMap[key]}"`); continue }
    env[key] = dim
    const canon = CANONICAL_DIMS.find((c) => c.ids.test(key))
    if (canon && !sameDim(dim, canon.expected)) errors.push(`${key}: "${unitMap[key]}" ≠ ${canon.desc}`)
  }
  for (const rel of relations) {
    const parts = rel.split('=')
    if (parts.length !== 2) { errors.push(`invalid relation "${rel}"`); continue }
    const lhs = evalDimExpr(parts[0]!, env); const rhs = evalDimExpr(parts[1]!, env)
    if (!lhs || !rhs) errors.push(`unparsed relation "${rel}"`)
    else if (!sameDim(lhs, rhs)) errors.push(`mismatch "${rel}" (${fmtDim(lhs)} ≠ ${fmtDim(rhs)})`)
  }
  return {
    id: 'dimensional-analysis', group: 'auto', label: 'SI dimensional analysis',
    expected: '0 unit mismatches',
    actual: errors.length === 0 ? `${keys.length} units, ${relations.length} rels OK` : errors.join('; '),
    severity: errors.length === 0 ? 'pass' : 'fail',
  }
}
