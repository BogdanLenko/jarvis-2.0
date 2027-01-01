export interface IResolvedVectorMeta {
  label: string
  unit: string
}

const SUB_DIGIT_MAP: Record<string, string> = {
  '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄',
  '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉',
  x: 'ₓ', i: 'ᵢ', j: 'ⱼ', k: 'ₖ', n: 'ₙ', m: 'ₘ',
  a: 'ₐ', e: 'ₑ', o: 'ₒ', p: 'ₚ', r: 'ᵣ', s: 'ₛ', t: 'ₜ', u: 'ᵤ', v: 'ᵥ',
}

const GREEK_MAP: Record<string, string> = {
  theta: 'θ', omega: 'ω', alpha: 'α', beta: 'β', gamma: 'γ',
  delta: 'δ', phi: 'φ', psi: 'ψ', tau: 'τ', mu: 'μ',
  lambda: 'λ', sigma: 'σ', rho: 'ρ',
}

function toSubscriptToken(raw: string): string {
  let out = ''
  for (const ch of raw) {
    out += SUB_DIGIT_MAP[ch.toLowerCase()] ?? ch
  }
  return out
}

export function formatVectorSymbol(raw: string): string {
  let text = raw.trim()
  for (const [word, glyph] of Object.entries(GREEK_MAP)) {
    text = text.replace(new RegExp(`\\\\?\\b${word}\\b`, 'gi'), glyph)
  }
  text = text.replace(/_\{([^}]+)\}/g, (_match, group: string) => toSubscriptToken(group))
  text = text.replace(/_([0-9a-zA-Z]+)/g, (_match, group: string) => toSubscriptToken(group))
  return text
}

export function resolveVectorMeta(id: string, label?: string, unit?: string): IResolvedVectorMeta {
  if (label && label.trim().length > 0) {
    return { label: label.trim(), unit: (unit ?? '').trim() }
  }
  const key = id.toLowerCase()
  const indexMatch = key.match(/(?:^|[_-])(\d+)$/)
  const suffix = indexMatch ? `_${indexMatch[1]}` : ''

  if (key.includes('vel') || key === 'v' || key.startsWith('v_') || key.endsWith('_v') || /^v\d+$/.test(key)) {
    return { label: `v${suffix}`, unit: unit ?? 'm/s' }
  }
  if (key.includes('acc') || key === 'a' || key.startsWith('a_') || key.endsWith('_a') || /^a\d+$/.test(key)) {
    return { label: `a${suffix}`, unit: unit ?? 'm/s²' }
  }
  if (key.includes('grav') || key === 'mg' || key.startsWith('fg')) {
    return { label: `F_g${suffix}`, unit: unit ?? 'N' }
  }
  if (key.includes('tens') || key === 't' || key.startsWith('t_')) {
    return { label: `T${suffix}`, unit: unit ?? 'N' }
  }
  if (key.includes('fric') || key.includes('drag')) {
    return { label: `F_fr${suffix}`, unit: unit ?? 'N' }
  }
  if (key.includes('norm')) {
    return { label: `N${suffix}`, unit: unit ?? 'N' }
  }
  if (key.includes('force') || key === 'f' || key.startsWith('f_')) {
    return { label: `F${suffix}`, unit: unit ?? 'N' }
  }
  if (key.includes('omega')) {
    return { label: `ω${suffix}`, unit: unit ?? 'rad/s' }
  }
  if (key === 'b' || key.includes('mag')) {
    return { label: `B${suffix}`, unit: unit ?? 'T' }
  }
  if (key === 'e' || key.includes('elec')) {
    return { label: `E${suffix}`, unit: unit ?? 'V/m' }
  }
  return { label: id, unit: unit ?? '' }
}

export function formatVectorReadout(label: string, magnitude: number, unit: string, showValue: boolean): string {
  const symbol = formatVectorSymbol(label)
  if (!showValue || !Number.isFinite(magnitude)) return symbol
  const formatted = Math.abs(magnitude) >= 100 ? magnitude.toFixed(1) : magnitude.toFixed(2)
  return unit ? `${symbol} = ${formatted} ${unit}` : `${symbol} = ${formatted}`
}
