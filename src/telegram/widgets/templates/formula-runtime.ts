const MATH_CONSTANTS: Record<string, number> = { pi: Math.PI, e: Math.E }
const SAFE_JS_FN_NAMES = new Set(['sin', 'cos', 'tan', 'exp', 'log', 'ln', 'sqrt', 'abs', 'pow', 'min', 'max'])
const IDENT_RE = /^[a-zA-Z_]\w*$/

const MATH_FUNCS: Record<string, (...args: number[]) => number> = {
  sin: (val) => Math.sin(val),
  cos: (val) => Math.cos(val),
  tan: (val) => Math.tan(val),
  exp: (val) => Math.exp(val),
  log: (val) => Math.log(val),
  ln: (val) => Math.log(val),
  sqrt: (val) => Math.sqrt(Math.max(0, val)),
  abs: (val) => Math.abs(val),
  pow: (base, exp) => Math.pow(base, exp),
  min: (first, second) => Math.min(first, second),
  max: (first, second) => Math.max(first, second),
}

export function tokenizeFormula(expr: string): string[] {
  const cleaned = expr.replace(/·/g, '*').replace(/×/g, '*').replace(/−/g, '-')
  return cleaned.match(/\d+(?:\.\d+)?(?:e[+-]?\d+)?|[a-zA-Z_]\w*|[+\-*/^(),]/g) ?? []
}

export function evaluateFormula(expr: string, vars: Record<string, number>): number {
  const tokens = tokenizeFormula(expr)
  if (tokens.length === 0) return 0
  let cursor = 0
  const peek = (): string => tokens[cursor] ?? ''
  const next = (): string => tokens[cursor++] ?? ''
  const parseExpr = (): number => {
    let val = parseTerm()
    while (peek() === '+' || peek() === '-') {
      const op = next()
      val = op === '+' ? val + parseTerm() : val - parseTerm()
    }
    return val
  }
  const parseTerm = (): number => {
    let val = parseUnary()
    while (peek() === '*' || peek() === '/') {
      const op = next()
      const right = parseUnary()
      val = op === '*' ? val * right : (right === 0 ? 0 : val / right)
    }
    return val
  }
  const parseUnary = (): number => {
    if (peek() === '-') { next(); return -parseUnary() }
    if (peek() === '+') { next(); return parseUnary() }
    return parsePower()
  }
  const parsePower = (): number => {
    const base = parsePrimary()
    if (peek() === '^') { next(); return Math.pow(base, parseUnary()) }
    return base
  }
  const parsePrimary = (): number => {
    const tok = next()
    if (!tok) return 0
    if (tok === '(') { const inner = parseExpr(); if (peek() === ')') next(); return inner }
    if (/^\d/.test(tok)) return Number(tok)
    if (peek() === '(') {
      next()
      const args: number[] = []
      if (peek() !== ')') {
        args.push(parseExpr())
        while (peek() === ',') { next(); args.push(parseExpr()) }
      }
      if (peek() === ')') next()
      const fn = MATH_FUNCS[tok.toLowerCase()]
      return fn ? fn(...args) : 0
    }
    if (tok in vars) return vars[tok] ?? 0
    const lower = tok.toLowerCase()
    return lower in vars ? (vars[lower] ?? 0) : (MATH_CONSTANTS[lower] ?? 0)
  }
  const result = parseExpr()
  return Number.isFinite(result) ? result : 0
}

export function compileFormulaToJs(expr: string, allowedVars: ReadonlySet<string>): string {
  const tokens = tokenizeFormula(expr)
  if (tokens.length === 0) return 'function(){return 0}'
  const lowerMap = new Map<string, string>()
  for (const name of allowedVars) if (IDENT_RE.test(name)) lowerMap.set(name.toLowerCase(), name)
  let cursor = 0
  const peek = (): string => tokens[cursor] ?? ''
  const next = (): string => tokens[cursor++] ?? ''
  const parseExpr = (): string => {
    let out = parseTerm()
    while (peek() === '+' || peek() === '-') { out = `(${out}${next()}${parseTerm()})` }
    return out
  }
  const parseTerm = (): string => {
    let out = parseUnary()
    while (peek() === '*' || peek() === '/') { out = `(${out}${next()}${parseUnary()})` }
    return out
  }
  const parseUnary = (): string => {
    if (peek() === '-') { next(); return `(-${parseUnary()})` }
    if (peek() === '+') { next(); return parseUnary() }
    return parsePower()
  }
  const parsePower = (): string => {
    const base = parsePrimary()
    if (peek() === '^') { next(); return `M.pow(${base},${parseUnary()})` }
    return base
  }
  const parsePrimary = (): string => {
    const tok = next()
    if (!tok) return '0'
    if (tok === '(') { const inner = parseExpr(); if (peek() === ')') next(); return `(${inner})` }
    if (/^\d/.test(tok)) {
      const num = Number(tok)
      return Number.isFinite(num) ? String(num) : '0'
    }
    if (peek() === '(') {
      next()
      const args: string[] = []
      if (peek() !== ')') {
        args.push(parseExpr())
        while (peek() === ',') { next(); args.push(parseExpr()) }
      }
      if (peek() === ')') next()
      const fnName = tok.toLowerCase()
      if (!SAFE_JS_FN_NAMES.has(fnName)) return '0'
      if (fnName === 'ln') return `M.log(${args[0] ?? '0'})`
      if (fnName === 'sqrt') return `M.sqrt(M.max(0,${args[0] ?? '0'}))`
      return `M.${fnName}(${args.join(',')})`
    }
    if (!IDENT_RE.test(tok)) return '0'
    if (allowedVars.has(tok)) return `(v.${tok}||0)`
    const lower = tok.toLowerCase()
    const mapped = lowerMap.get(lower)
    if (mapped) return `(v.${mapped}||0)`
    if (lower === 'pi') return 'M.PI'
    if (lower === 'e') return 'M.E'
    return '0'
  }
  const body = parseExpr()
  if (cursor < tokens.length) return 'function(){return 0}'
  return `function(v){var r=${body};return isFinite(r)?r:0}`
}

export function seededRandom(seed: number): () => number {
  let state = (seed >>> 0) || 1
  return () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 4294967296 }
}
