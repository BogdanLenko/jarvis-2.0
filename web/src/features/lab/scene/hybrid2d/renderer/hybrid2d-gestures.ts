import type { PointerEvent as ReactPointerEvent, WheelEvent as ReactWheelEvent } from 'react'
import type { IView2d } from './hybrid2d-draw'

interface IPoint2d { x: number; y: number }
interface IPanBaseline { startX: number; startY: number; cx: number; cy: number }
interface IPinchBaseline { startDist: number; startScale: number; worldMidX: number; worldMidY: number }

export interface IHybrid2dGestureHandlers {
  onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void
  onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => void
  onPointerUp: (event: ReactPointerEvent<HTMLDivElement>) => void
  onPointerCancel: (event: ReactPointerEvent<HTMLDivElement>) => void
  onWheel: (event: ReactWheelEvent<HTMLDivElement>) => void
  onDoubleClick: () => void
}

const MIN_SCALE_2D = 12
const MAX_SCALE_2D = 600
const MIN_PINCH_DIST = 10
const DOUBLE_TAP_MS = 280
const DOUBLE_TAP_PX = 24
const WHEEL_ZOOM_IN = 1.12
const WHEEL_ZOOM_OUT = 0.89

const clampScale = (value: number): number => Math.max(MIN_SCALE_2D, Math.min(MAX_SCALE_2D, value))
const dist = (a: IPoint2d, b: IPoint2d): number => Math.hypot(b.x - a.x, b.y - a.y)
const midpoint = (a: IPoint2d, b: IPoint2d, rect: DOMRect): IPoint2d => ({
  x: (a.x + b.x) / 2 - rect.left,
  y: (a.y + b.y) / 2 - rect.top,
})

function worldAt(screen: IPoint2d, rect: DOMRect, view: IView2d): IPoint2d {
  return {
    x: view.cx + (screen.x - rect.width / 2) / view.scale,
    y: view.cy - (screen.y - rect.height / 2) / view.scale,
  }
}

export function createHybrid2dGestureHandlers(
  getRect: () => DOMRect | undefined,
  getView: () => IView2d,
  setView: (view: IView2d) => void,
  resetView: () => void,
): IHybrid2dGestureHandlers {
  const pointers = new Map<number, IPoint2d>()
  let pan: IPanBaseline | null = null
  let pinch: IPinchBaseline | null = null
  let lastTap: { time: number; x: number; y: number } | null = null

  const startPinch = (rect: DOMRect): void => {
    const [first, second] = [...pointers.values()]
    if (!first || !second) return
    const view = getView()
    const mid = worldAt(midpoint(first, second, rect), rect, view)
    pinch = { startDist: Math.max(MIN_PINCH_DIST, dist(first, second)), startScale: view.scale, worldMidX: mid.x, worldMidY: mid.y }
    pan = null
  }

  const startPanFromRemaining = (): void => {
    const [remaining] = [...pointers.values()]
    if (!remaining) { pan = null; return }
    const view = getView()
    pan = { startX: remaining.x, startY: remaining.y, cx: view.cx, cy: view.cy }
  }

  const releasePointer = (event: ReactPointerEvent<HTMLDivElement>, checkTap: boolean): void => {
    const wasSingle = pointers.size === 1 && pointers.has(event.pointerId)
    pointers.delete(event.pointerId)
    const rect = getRect()
    if (pointers.size >= 2 && rect) { startPinch(rect); return }
    pinch = null
    if (pointers.size === 1) { startPanFromRemaining(); return }
    pan = null
    if (!checkTap || !wasSingle || event.pointerType === 'mouse') return
    const now = performance.now()
    if (lastTap && now - lastTap.time < DOUBLE_TAP_MS && Math.hypot(event.clientX - lastTap.x, event.clientY - lastTap.y) < DOUBLE_TAP_PX) {
      lastTap = null
      resetView()
    } else {
      lastTap = { time: now, x: event.clientX, y: event.clientY }
    }
  }

  return {
    onPointerDown: (event) => {
      if ((event.target as HTMLElement | null)?.closest('button')) return
      const rect = getRect()
      if (!rect) return
      try { event.currentTarget.setPointerCapture(event.pointerId) } catch { /* ignore */ }
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
      if (pointers.size >= 2) { lastTap = null; startPinch(rect) }
      else { const view = getView(); pan = { startX: event.clientX, startY: event.clientY, cx: view.cx, cy: view.cy }; setView(view) }
    },
    onPointerMove: (event) => {
      if (!pointers.has(event.pointerId)) return
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
      const rect = getRect()
      if (!rect) return
      if (pointers.size >= 2 && pinch) {
        const [first, second] = [...pointers.values()]
        if (!first || !second) return
        const nextScale = clampScale(pinch.startScale * (Math.max(MIN_PINCH_DIST, dist(first, second)) / pinch.startDist))
        const mid = midpoint(first, second, rect)
        setView({ cx: pinch.worldMidX - (mid.x - rect.width / 2) / nextScale, cy: pinch.worldMidY + (mid.y - rect.height / 2) / nextScale, scale: nextScale })
        return
      }
      if (!pan) return
      const scale = getView().scale
      setView({ cx: pan.cx - (event.clientX - pan.startX) / scale, cy: pan.cy + (event.clientY - pan.startY) / scale, scale })
    },
    onPointerUp: (event) => releasePointer(event, true),
    onPointerCancel: (event) => releasePointer(event, false),
    onWheel: (event) => {
      const rect = getRect()
      if (!rect) return
      const view = getView()
      const screen = { x: event.clientX - rect.left, y: event.clientY - rect.top }
      const anchor = worldAt(screen, rect, view)
      const nextScale = clampScale(view.scale * (event.deltaY < 0 ? WHEEL_ZOOM_IN : WHEEL_ZOOM_OUT))
      setView({ cx: anchor.x - (screen.x - rect.width / 2) / nextScale, cy: anchor.y + (screen.y - rect.height / 2) / nextScale, scale: nextScale })
    },
    onDoubleClick: resetView,
  }
}
