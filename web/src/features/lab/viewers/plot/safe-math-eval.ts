type TTokenKind = 'num' | 'id' | 'op' | 'lp' | 'rp' | 'comma'
interface IToken { kind: TTokenKind; value: string }

const MATH_FNS: Record<string, (...args: number[]) => number> = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan,
  asin: Math.asin, acos: Math.acos, atan: Math.atan,
  exp: Math.exp, log: Math.log, ln: Math.log,
  sqrt: Math.sqrt, abs: Math.abs, pow: Math.pow,
  min: Math.min, max: Math.max, floor: Math.floor, ceil: Math.ceil, round: Math.round,
}

const MAX_EXPR_LENGTH = 256
const MAX_TOKENS = 160

function tokenize(expr: string): IToken[] | null {
  if (expr.length > MAX_EXPR_LENGTH) return null
  const tokens: IToken[] = []
  let pos = 0
  while (pos < expr.length) {
    if (tokens.length >= MAX_TOKENS) return null
    const ch = expr[pos]!
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') { pos += 1; continue }
    if (/[0-9.]/.test(ch)) {
      let end = pos
      while (end < expr.length && /[0-9.]/.test(expr[end]!)) end += 1
      if (end < expr.length && (expr[end] === 'e' || expr[end] === 'E')) {
        let expEnd = end + 1
        if (expr[expEnd] === '+' || expr[expEnd] === '-') expEnd += 1
        let digits = 0
        while (expEnd < expr.length && /[0-9]/.test(expr[expEnd]!)) { expEnd += 1; digits += 1 }
        if (digits > 0) end = expEnd
      }
      tokens.push({ kind: 'num', value: expr.slice(pos, end) })
      pos = end
      continue
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let end = pos + 1
      while (end < expr.length && /[a-zA-Z0-9_]/.test(expr[end]!)) end += 1
      tokens.push({ kind: 'id', value: expr.slice(pos, end) })
      pos = end
      continue
    }
    if (ch === '*' && expr[pos + 1] === '*') { tokens.push({ kind: 'op', value: '^' }); pos += 2; continue }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '^') {
      tokens.push({ kind: 'op', value: ch }); pos += 1; continue
    }
    if (ch === '(') { tokens.push({ kind: 'lp', value: ch }); pos += 1; continue }
    if (ch === ')') { tokens.push({ kind: 'rp', value: ch }); pos += 1; continue }
    if (ch === ',') { tokens.push({ kind: 'comma', value: ch }); pos += 1; continue }
    return null
  }
  return tokens
}

export function evaluateSafeMath(expr: string, t: number, params: Record<string, number>): number {
  const tokens = tokenize(expr)
  if (!tokens || tokens.length === 0) return 0
  let cursor = 0
  const peek = (): IToken | undefined => tokens[cursor]
  const take = (): IToken | undefined => tokens[cursor++]
  const lookupVar = (name: string): number => {
    if (name === 't' || name === 'x') return t
    if (name === 'pi' || name === 'PI') return Math.PI
    if (name === 'e' || name === 'E') return Math.E
    if (Object.prototype.hasOwnProperty.call(params, name)) {
      const value = params[name]
      return typeof value === 'number' && Number.isFinite(value) ? value : 0
    }
    throw new Error('Unknown identifier')
  }

  const parseExpr = (): number => {
    let left = parseTerm()
    while (peek()?.kind === 'op' && (peek()!.value === '+' || peek()!.value === '-')) {
      const op = take()!.value
      left = op === '+' ? left + parseTerm() : left - parseTerm()
    }
    return left
  }

  const parseTerm = (): number => {
    let left = parseUnary()
    while (peek()?.kind === 'op' && (peek()!.value === '*' || peek()!.value === '/')) {
      const op = take()!.value
      const right = parseUnary()
      left = op === '*' ? left * right : left / right
    }
    return left
  }

  const parseUnary = (): number => {
    if (peek()?.kind === 'op' && (peek()!.value === '+' || peek()!.value === '-')) {
      const op = take()!.value
      return op === '-' ? -parseUnary() : parseUnary()
    }
    return parsePower()
  }

  const parsePower = (): number => {
    const base = parsePrimary()
    if (peek()?.kind === 'op' && peek()!.value === '^') {
      take()
      return Math.pow(base, parseUnary())
    }
    return base
  }

  const parsePrimary = (): number => {
    const tok = take()
    if (!tok) throw new Error('Unexpected end')
    if (tok.kind === 'num') {
      const num = Number(tok.value)
      if (!Number.isFinite(num)) throw new Error('Invalid number')
      return num
    }
    if (tok.kind === 'lp') {
      const val = parseExpr()
      if (take()?.kind !== 'rp') throw new Error('Missing )')
      return val
    }
    if (tok.kind === 'id') {
      if (peek()?.kind === 'lp') {
        const fn = Object.prototype.hasOwnProperty.call(MATH_FNS, tok.value) ? MATH_FNS[tok.value] : undefined
        if (!fn) throw new Error('Disallowed function')
        take()
        const args: number[] = []
        if (peek()?.kind !== 'rp') {
          args.push(parseExpr())
          while (peek()?.kind === 'comma') { take(); args.push(parseExpr()) }
        }
        if (take()?.kind !== 'rp') throw new Error('Missing )')
        return fn(...args)
      }
      return lookupVar(tok.value)
    }
    throw new Error('Unexpected token')
  }

  try {
    const value = parseExpr()
    return cursor === tokens.length && Number.isFinite(value) ? value : 0
  } catch {
    return 0
  }
}
