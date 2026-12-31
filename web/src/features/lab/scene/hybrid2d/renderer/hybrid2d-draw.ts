import type { IHybrid2dBody, IHybrid2dConstraint, IHybrid2dForceVec, IHybrid2dObservation, TForceKind } from './hybrid2d-types'

export interface IView2d { cx: number; cy: number; scale: number }
export interface IDraw2dOptions {
  showGrid: boolean; showTrail: boolean; showVectors: boolean
  visibleForces: Record<TForceKind, boolean>; trails: Map<string, Array<[number, number]>>
}

interface IPalette {
  bg: string; viewportCenter: string; surface: string; surface2: string; ink: string; inkSec: string; inkMuted: string
  hairline: string; hairlineStrong: string; slate: string; sage: string; coral: string; amber: string; plum: string; teal: string
}

function readPalette(): IPalette {
  const s = getComputedStyle(document.documentElement); const g = (v: string) => s.getPropertyValue(v).trim()
  const bg = g('--bg')
  return { bg, viewportCenter: g('--viewport-center') || bg, surface: g('--surface'), surface2: g('--surface-2'), ink: g('--ink'), inkSec: g('--ink-secondary'), inkMuted: g('--ink-muted'), hairline: g('--hairline'), hairlineStrong: g('--hairline-strong'), slate: g('--slate'), sage: g('--sage'), coral: g('--coral'), amber: g('--amber'), plum: g('--plum'), teal: g('--teal') }
}
const accentColor = (p: IPalette, name?: string): string => name === 'sage' ? p.sage : name === 'coral' ? p.coral : name === 'amber' ? p.amber : name === 'plum' ? p.plum : name === 'teal' ? p.teal : p.slate
const forceColor = (p: IPalette, kind: TForceKind): string => kind === 'gravity' ? p.coral : kind === 'normal' ? p.sage : kind === 'tension' ? p.amber : kind === 'friction' ? p.plum : kind === 'spring' ? p.teal : p.slate

export function computeAutoView2d(obs: IHybrid2dObservation, width: number, height: number): IView2d {
  if (obs.view) {
    const [x0, x1] = obs.view.xRange; const [y0, y1] = obs.view.yRange
    const scale = Math.min((width * 0.84) / Math.max(0.5, x1 - x0), (height * 0.78) / Math.max(0.5, y1 - y0))
    return { cx: (x0 + x1) * 0.5, cy: (y0 + y1) * 0.5, scale }
  }
  let xMin = Infinity; let xMax = -Infinity; let yMin = Infinity; let yMax = -Infinity
  const add = (x: number, y: number) => { if (!Number.isFinite(x) || !Number.isFinite(y)) return; xMin = Math.min(xMin, x); xMax = Math.max(xMax, x); yMin = Math.min(yMin, y); yMax = Math.max(yMax, y) }
  for (const b of obs.bodies) { add(b.x - (b.w ?? b.r ?? 0.4), b.y - (b.h ?? b.r ?? 0.4)); add(b.x + (b.w ?? b.r ?? 0.4), b.y + (b.h ?? b.r ?? 0.4)); for (const pt of b.points ?? []) add(pt[0], pt[1]) }
  for (const c of obs.constraints ?? []) { if (c.center) add(c.center[0], c.center[1]); for (const pt of c.points ?? []) add(pt[0], pt[1]) }
  if (!Number.isFinite(xMin)) { xMin = -3; xMax = 3; yMin = -2; yMax = 4 }
  const dx = Math.max(3, (xMax - xMin) * 1.4); const dy = Math.max(3, (yMax - yMin) * 1.5)
  return { cx: (xMin + xMax) * 0.5, cy: (yMin + yMax) * 0.5, scale: Math.min(width / dx, height / dy) }
}

function drawGrid(ctx: CanvasRenderingContext2D, w: number, h: number, view: IView2d, toSx: (x: number) => number, toSy: (y: number) => number, p: IPalette): void {
  const step = view.scale > 120 ? 0.5 : view.scale > 45 ? 1 : 2
  const x0 = Math.floor((view.cx - w / (2 * view.scale)) / step) * step; const x1 = Math.ceil((view.cx + w / (2 * view.scale)) / step) * step
  const y0 = Math.floor((view.cy - h / (2 * view.scale)) / step) * step; const y1 = Math.ceil((view.cy + h / (2 * view.scale)) / step) * step
  ctx.lineWidth = 1; ctx.strokeStyle = p.hairline
  for (let x = x0; x <= x1; x += step) { const sx = toSx(x); ctx.beginPath(); ctx.moveTo(sx, 0); ctx.lineTo(sx, h); ctx.stroke() }
  for (let y = y0; y <= y1; y += step) { const sy = toSy(y); ctx.beginPath(); ctx.moveTo(0, sy); ctx.lineTo(w, sy); ctx.stroke() }
  ctx.strokeStyle = p.hairlineStrong; ctx.lineWidth = 1.5; const ax = toSx(0); const ay = toSy(0)
  ctx.beginPath(); ctx.moveTo(ax, 0); ctx.lineTo(ax, h); ctx.moveTo(0, ay); ctx.lineTo(w, ay); ctx.stroke()
}

function drawBody(ctx: CanvasRenderingContext2D, b: IHybrid2dBody, toSx: (x: number) => number, toSy: (y: number) => number, scale: number, p: IPalette): void {
  const sx = toSx(b.x); const sy = toSy(b.y); const col = accentColor(p, b.color)
  if (b.shape === 'plane' || b.shape === 'wedge') {
    const pts = b.points
    if (pts && pts.length >= 2) {
      ctx.beginPath(); ctx.moveTo(toSx(pts[0]![0]), toSy(pts[0]![1]))
      for (let i = 1; i < pts.length; i++) ctx.lineTo(toSx(pts[i]![0]), toSy(pts[i]![1]))
      if (b.shape === 'wedge') { ctx.closePath(); ctx.fillStyle = p.surface2; ctx.fill() }
      ctx.strokeStyle = p.inkSec; ctx.lineWidth = 2; ctx.stroke()
      return
    }
    const pw = (b.w ?? 6) * scale; ctx.strokeStyle = p.inkSec; ctx.lineWidth = 2
    ctx.beginPath(); ctx.moveTo(sx - pw * 0.5, sy); ctx.lineTo(sx + pw * 0.5, sy); ctx.stroke()
    ctx.strokeStyle = p.hairlineStrong; ctx.lineWidth = 1
    for (let x = -pw * 0.5; x < pw * 0.5; x += 12) { ctx.beginPath(); ctx.moveTo(sx + x, sy); ctx.lineTo(sx + x - 8, sy + 8); ctx.stroke() }
    return
  }
  ctx.save(); ctx.translate(sx, sy); if (b.angle) ctx.rotate(-b.angle)
  if (b.shape === 'box') {
    const bw = Math.max(18, (b.w ?? 0.6) * scale); const bh = Math.max(18, (b.h ?? 0.6) * scale)
    ctx.fillStyle = b.fixed ? p.surface2 : p.surface; ctx.strokeStyle = col; ctx.lineWidth = 2
    ctx.beginPath(); ctx.roundRect(-bw * 0.5, -bh * 0.5, bw, bh, 6); ctx.fill(); ctx.stroke()
  } else {
    const rad = Math.max(6, (b.r ?? (b.shape === 'point' ? 0.14 : 0.28)) * scale)
    ctx.fillStyle = b.fixed ? p.surface2 : p.surface; ctx.strokeStyle = col; ctx.lineWidth = 2
    ctx.beginPath(); ctx.arc(0, 0, rad, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
  }
  ctx.restore()
  if (b.label) { ctx.font = '500 12px Inter, sans-serif'; ctx.fillStyle = p.ink; ctx.textAlign = 'center'; ctx.fillText(b.label, sx, sy + 4) }
}

function drawConstraint(ctx: CanvasRenderingContext2D, c: IHybrid2dConstraint, toSx: (x: number) => number, toSy: (y: number) => number, scale: number, p: IPalette): void {
  if (c.type === 'pulley' && c.center) {
    const cx = toSx(c.center[0]); const cy = toSy(c.center[1]); const r = Math.max(10, (c.radius ?? 0.28) * scale)
    ctx.fillStyle = p.surface2; ctx.strokeStyle = p.inkSec; ctx.lineWidth = 2
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
    ctx.fillStyle = p.ink; ctx.beginPath(); ctx.arc(cx, cy, 3, 0, Math.PI * 2); ctx.fill()
    return
  }
  const pts = c.points; if (!pts || pts.length < 2) return
  ctx.save()
  if (c.type === 'rope' && c.phase === 'slack') {
    ctx.setLineDash([5, 5]); ctx.strokeStyle = p.inkMuted; ctx.lineWidth = 1.5
    const a = pts[0]!; const b = pts[pts.length - 1]!
    ctx.beginPath(); ctx.moveTo(toSx(a[0]), toSy(a[1]))
    ctx.quadraticCurveTo(toSx((a[0] + b[0]) * 0.5), toSy((a[1] + b[1]) * 0.5 - 0.35), toSx(b[0]), toSy(b[1])); ctx.stroke()
  } else if (c.type === 'spring') {
    ctx.strokeStyle = p.teal; ctx.lineWidth = 1.75
    const a = pts[0]!; const b = pts[pts.length - 1]!; const ax = toSx(a[0]); const ay = toSy(a[1]); const bx = toSx(b[0]); const by = toSy(b[1])
    const dx = bx - ax; const dy = by - ay; const len = Math.max(1, Math.hypot(dx, dy)); const nx = -dy / len; const ny = dx / len
    ctx.beginPath(); ctx.moveTo(ax, ay)
    for (let i = 1; i < 10; i++) { const t = i / 10; const off = (i % 2 === 0 ? 1 : -1) * 7; ctx.lineTo(ax + dx * t + nx * off, ay + dy * t + ny * off) }
    ctx.lineTo(bx, by); ctx.stroke()
  } else {
    ctx.strokeStyle = c.type === 'rod' ? p.inkSec : p.amber; ctx.lineWidth = c.type === 'rod' ? 3 : 2
    ctx.beginPath(); ctx.moveTo(toSx(pts[0]![0]), toSy(pts[0]![1]))
    for (let i = 1; i < pts.length; i++) ctx.lineTo(toSx(pts[i]![0]), toSy(pts[i]![1]))
    ctx.stroke()
  }
  ctx.restore()
  if (c.type === 'rope' && (typeof c.tension === 'number' || c.phase === 'slack')) {
    const mid = pts[Math.floor(pts.length / 2)]!; const prev = pts[Math.max(0, Math.floor(pts.length / 2) - 1)]!
    const lx = toSx((mid[0] + prev[0]) * 0.5); const ly = toSy((mid[1] + prev[1]) * 0.5)
    const text = c.phase === 'slack' ? 'slack' : `T=${c.tension!.toFixed(1)}N`
    ctx.font = '500 11px JetBrains Mono, monospace'; const tw = ctx.measureText(text).width + 10
    ctx.fillStyle = p.surface; ctx.strokeStyle = p.hairlineStrong; ctx.lineWidth = 1
    ctx.beginPath(); ctx.roundRect(lx - tw * 0.5, ly - 10, tw, 18, 9); ctx.fill(); ctx.stroke()
    ctx.fillStyle = c.phase === 'slack' ? p.inkMuted : p.amber; ctx.textAlign = 'center'; ctx.fillText(text, lx, ly + 3)
  }
}

function drawForce(ctx: CanvasRenderingContext2D, f: IHybrid2dForceVec, toSx: (x: number) => number, toSy: (y: number) => number, p: IPalette): void {
  const mag = Math.hypot(f.vec[0], f.vec[1]); if (mag < 1e-4) return
  const pxLen = Math.min(76, Math.max(18, mag * 6.5))
  const ux = f.vec[0] / mag; const uy = -f.vec[1] / mag
  const ox = toSx(f.origin[0]); const oy = toSy(f.origin[1]); const ex = ox + ux * pxLen; const ey = oy + uy * pxLen
  const col = forceColor(p, f.kind); const ang = Math.atan2(ey - oy, ex - ox)
  ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 2
  ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(ex, ey); ctx.stroke()
  ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(ex - 7 * Math.cos(ang - 0.45), ey - 7 * Math.sin(ang - 0.45)); ctx.lineTo(ex - 7 * Math.cos(ang + 0.45), ey - 7 * Math.sin(ang + 0.45)); ctx.closePath(); ctx.fill()
  const label = f.label ?? (f.kind === 'gravity' ? 'mg' : f.kind === 'normal' ? 'N' : f.kind === 'tension' ? 'T' : f.kind === 'friction' ? 'Ffr' : 'F')
  ctx.font = '600 11px Inter, sans-serif'; ctx.textAlign = 'left'; ctx.fillText(label, ex + 5, ey + 4)
}

export function drawHybrid2dFrame(ctx: CanvasRenderingContext2D, w: number, h: number, view: IView2d, obs: IHybrid2dObservation, opts: IDraw2dOptions): void {
  const p = readPalette(); const toSx = (x: number) => w * 0.5 + (x - view.cx) * view.scale; const toSy = (y: number) => h * 0.5 - (y - view.cy) * view.scale
  const grad = ctx.createRadialGradient(w * 0.5, h * 0.46, Math.min(w, h) * 0.04, w * 0.5, h * 0.5, Math.max(w, h) * 0.68)
  grad.addColorStop(0, p.viewportCenter); grad.addColorStop(1, p.bg)
  ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h); if (opts.showGrid) drawGrid(ctx, w, h, view, toSx, toSy, p)
  if (opts.showTrail) for (const [id, tr] of opts.trails) { if (tr.length < 2) continue; ctx.strokeStyle = accentColor(p, obs.bodies.find((b) => b.id === id)?.color); ctx.globalAlpha = 0.55; ctx.lineWidth = 1.75; ctx.beginPath(); ctx.moveTo(toSx(tr[0]![0]), toSy(tr[0]![1])); for (let i = 1; i < tr.length; i++) ctx.lineTo(toSx(tr[i]![0]), toSy(tr[i]![1])); ctx.stroke(); ctx.globalAlpha = 1 }
  for (const b of obs.bodies) if (b.shape === 'plane' || b.shape === 'wedge') drawBody(ctx, b, toSx, toSy, view.scale, p)
  for (const c of obs.constraints ?? []) drawConstraint(ctx, c, toSx, toSy, view.scale, p)
  for (const b of obs.bodies) if (b.shape !== 'plane' && b.shape !== 'wedge') drawBody(ctx, b, toSx, toSy, view.scale, p)
  if (opts.showVectors) for (const f of obs.forces ?? []) if (opts.visibleForces[f.kind]) drawForce(ctx, f, toSx, toSy, p)
}
