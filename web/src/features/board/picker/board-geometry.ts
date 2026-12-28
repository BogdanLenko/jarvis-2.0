import type { IBoardNodeItem } from '@/features/board/BoardNodeCard'

export const CARD_WIDTH = 256
export const CARD_HEIGHT = 112
export const SNAP_RADIUS = 56
export const MIN_ZOOM = 0.35
export const MAX_ZOOM = 2.0

export type TPortSide = 'left' | 'right'

export interface IPoint {
  x: number
  y: number
}

export function screenToWorld(
  clientX: number,
  clientY: number,
  rect: DOMRect,
  pan: IPoint,
  zoom: number,
): IPoint {
  return {
    x: (clientX - rect.left - pan.x) / zoom,
    y: (clientY - rect.top - pan.y) / zoom,
  }
}

export function getPortCoords(node: IBoardNodeItem, side: TPortSide): IPoint {
  return {
    x: side === 'left' ? node.x : node.x + CARD_WIDTH,
    y: node.y + CARD_HEIGHT / 2,
  }
}

export function buildEdgePath(from: IPoint, to: IPoint): string {
  const dx = Math.max(48, Math.abs(to.x - from.x) * 0.5)
  const c1x = from.x + (to.x >= from.x ? dx : -dx)
  const c2x = to.x + (to.x >= from.x ? -dx : dx)
  return `M ${from.x} ${from.y} C ${c1x} ${from.y}, ${c2x} ${to.y}, ${to.x} ${to.y}`
}

export function getClosestSide(source: IPoint, target: IBoardNodeItem): TPortSide {
  const left = getPortCoords(target, 'left')
  const right = getPortCoords(target, 'right')
  const dl = Math.hypot(source.x - left.x, source.y - left.y)
  const dr = Math.hypot(source.x - right.x, source.y - right.y)
  return dl <= dr ? 'left' : 'right'
}

export function findSnapTarget(
  worldX: number,
  worldY: number,
  nodes: IBoardNodeItem[],
  excludeId: string,
): { node: IBoardNodeItem; side: TPortSide; point: IPoint } | null {
  let best: { node: IBoardNodeItem; side: TPortSide; point: IPoint; dist: number } | null = null
  for (const node of nodes) {
    if (node.id === excludeId) continue
    const inBox =
      worldX >= node.x - 16 &&
      worldX <= node.x + CARD_WIDTH + 16 &&
      worldY >= node.y - 16 &&
      worldY <= node.y + CARD_HEIGHT + 16

    for (const side of ['left', 'right'] as const) {
      const point = getPortCoords(node, side)
      const dist = Math.hypot(worldX - point.x, worldY - point.y)
      if ((dist <= SNAP_RADIUS || inBox) && (!best || dist < best.dist)) {
        best = { node, side, point, dist }
      }
    }
  }
  return best ? { node: best.node, side: best.side, point: best.point } : null
}
