import { Fragment, type FC, type ReactNode } from 'react'

export interface IMathSymbolProps {
  text: string
  className?: string
}

const GREEK_MAP: Record<string, string> = {
  mu: 'μ', theta: 'θ', omega: 'ω', gamma: 'γ', alpha: 'α', beta: 'β',
  phi: 'φ', delta: 'δ', lambda: 'λ', sigma: 'σ', tau: 'τ', pi: 'π',
  Delta: 'Δ', Omega: 'Ω', Theta: 'Θ', Phi: 'Φ', Sigma: 'Σ',
}

const DIMENSIONLESS_UNITS = new Set([
  '', '1', '-', '—', 'none', 'dimensionless', 'unitless', 'б/р',
])

const GREEK_RE = /(?<![A-Za-z])(mu|theta|omega|gamma|alpha|beta|phi|delta|lambda|sigma|tau|pi|Delta|Omega|Theta|Phi|Sigma)(?![A-Za-z])/g
const UNIT_MUL_RE = /([A-Za-z0-9])\s*\*\s*([A-Za-z0-9])/g
const SCRIPT_TOKEN_RE = /([_^])(?:\{([^}]+)\}|([+-]?[A-Za-z0-9α-ωΑ-ΩθΔ]+))/g

export function formatDisplayUnit(unit?: string): string | null {
  if (!unit) return null
  const trimmed = unit.trim()
  return DIMENSIONLESS_UNITS.has(trimmed.toLowerCase()) ? null : trimmed
}

function prettifyMathText(text: string): string {
  return text
    .replace(UNIT_MUL_RE, '$1·$2')
    .replace(GREEK_RE, (word) => GREEK_MAP[word] ?? word)
}

function parseMathSegments(raw: string): ReactNode[] {
  const text = prettifyMathText(raw)
  const parts: ReactNode[] = []
  let lastIdx = 0
  let partKey = 0

  for (const match of text.matchAll(SCRIPT_TOKEN_RE)) {
    const start = match.index ?? 0
    if (start > lastIdx) {
      parts.push(<Fragment key={partKey++}>{text.slice(lastIdx, start)}</Fragment>)
    }
    const kind = match[1]
    const rawContent = match[2] ?? match[3] ?? ''
    const content = rawContent.replace(/^-/, '−')
    if (kind === '_') {
      parts.push(<sub key={partKey++} className="math-sub">{content}</sub>)
    } else {
      parts.push(<sup key={partKey++} className="math-sup">{content}</sup>)
    }
    lastIdx = start + match[0].length
  }

  if (lastIdx < text.length) {
    parts.push(<Fragment key={partKey++}>{text.slice(lastIdx)}</Fragment>)
  }
  return parts
}

export const MathSymbol: FC<IMathSymbolProps> = ({ text, className }) => {
  return <span className={className}>{parseMathSegments(text)}</span>
}
