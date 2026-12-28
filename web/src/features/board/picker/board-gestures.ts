export interface IPoint2D {
  x: number
  y: number
}

export interface IPinchBaseline {
  startDist: number
  startZoom: number
  worldMidX: number
  worldMidY: number
}

function dist(first: IPoint2D, second: IPoint2D): number {
  return Math.hypot(second.x - first.x, second.y - first.y)
}

function midpoint(first: IPoint2D, second: IPoint2D, rect: DOMRect): IPoint2D {
  return {
    x: (first.x + second.x) / 2 - rect.left,
    y: (first.y + second.y) / 2 - rect.top,
  }
}

export function createPinchBaseline(
  first: IPoint2D,
  second: IPoint2D,
  pan: IPoint2D,
  zoom: number,
  rect: DOMRect,
): IPinchBaseline {
  const mid = midpoint(first, second, rect)
  return {
    startDist: Math.max(10, dist(first, second)),
    startZoom: zoom,
    worldMidX: (mid.x - pan.x) / zoom,
    worldMidY: (mid.y - pan.y) / zoom,
  }
}

export function computePinchTransform(
  baseline: IPinchBaseline,
  first: IPoint2D,
  second: IPoint2D,
  rect: DOMRect,
  minZoom: number,
  maxZoom: number,
): { pan: IPoint2D; zoom: number } {
  const nextDist = Math.max(10, dist(first, second))
  const zoom = Math.min(maxZoom, Math.max(minZoom, baseline.startZoom * (nextDist / baseline.startDist)))
  const mid = midpoint(first, second, rect)
  return {
    zoom,
    pan: {
      x: mid.x - baseline.worldMidX * zoom,
      y: mid.y - baseline.worldMidY * zoom,
    },
  }
}

export function startPinchFromPointers(
  pointers: Map<number, IPoint2D>,
  pan: IPoint2D,
  zoom: number,
  rect: DOMRect | undefined,
): IPinchBaseline | null {
  if (!rect || pointers.size < 2) return null
  const [first, second] = [...pointers.values()]
  return first && second ? createPinchBaseline(first, second, pan, zoom, rect) : null
}

export function stepPinchFromPointers(
  baseline: IPinchBaseline | null,
  pointers: Map<number, IPoint2D>,
  rect: DOMRect | undefined,
  minZoom: number,
  maxZoom: number,
): { pan: IPoint2D; zoom: number } | null {
  if (!baseline || !rect || pointers.size < 2) return null
  const [first, second] = [...pointers.values()]
  return first && second ? computePinchTransform(baseline, first, second, rect, minZoom, maxZoom) : null
}
