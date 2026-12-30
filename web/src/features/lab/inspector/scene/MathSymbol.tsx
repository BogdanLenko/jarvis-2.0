import { Fragment, type FC, type ReactNode } from 'react'

export interface IMathSymbolProps {
  text: string
  className?: string
}

const SCRIPT_TOKEN_RE = /([_^])(?:\{([^}]+)\}|([A-Za-z0-9α-ωΑ-ΩθΔ+-]+))/g

function parseMathSegments(text: string): ReactNode[] {
  const parts: ReactNode[] = []
  let lastIdx = 0
  let partKey = 0

  for (const match of text.matchAll(SCRIPT_TOKEN_RE)) {
    const start = match.index ?? 0
    if (start > lastIdx) {
      parts.push(<Fragment key={partKey++}>{text.slice(lastIdx, start)}</Fragment>)
    }
    const kind = match[1]
    const content = match[2] ?? match[3] ?? ''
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
