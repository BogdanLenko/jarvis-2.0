import { useWorkspaceStore } from '@/store'

export interface IDvrFrame<TSnap> {
  t: number
  data: TSnap
}

export interface IDvrRange {
  minT: number
  maxT: number
  count: number
}

export interface IDvrBuffer<TSnap> {
  record: (t: number, data: TSnap) => void
  sampleAt: (targetT: number) => IDvrFrame<TSnap> | null
  latest: () => IDvrFrame<TSnap> | null
  range: () => IDvrRange
  clear: () => void
}

export function createDvrBuffer<TSnap>(maxFrames = 750, minIntervalSec = 0.04): IDvrBuffer<TSnap> {
  const frames: IDvrFrame<TSnap>[] = []

  return {
    record: (t, data) => {
      if (!Number.isFinite(t)) return
      const last = frames[frames.length - 1]
      if (last && t - last.t < minIntervalSec) return
      frames.push({ t, data })
      if (frames.length > maxFrames) frames.shift()
    },
    sampleAt: (targetT) => {
      if (frames.length === 0) return null
      if (targetT <= frames[0]!.t) return frames[0]!
      const last = frames[frames.length - 1]!
      if (targetT >= last.t) return last
      let low = 0
      let high = frames.length - 1
      while (low < high) {
        const mid = (low + high + 1) >> 1
        if (frames[mid]!.t <= targetT) low = mid
        else high = mid - 1
      }
      return frames[low]!
    },
    latest: () => (frames.length > 0 ? frames[frames.length - 1]! : null),
    range: () => {
      if (frames.length === 0) return { minT: 0, maxT: 0, count: 0 }
      return { minT: frames[0]!.t, maxT: frames[frames.length - 1]!.t, count: frames.length }
    },
    clear: () => { frames.length = 0 },
  }
}

export interface IDvrCursor {
  isLive: boolean
  playbackT: number
  lastJumpTick: number
}

export function createDvrCursor(initialJumpTick = 0): IDvrCursor {
  return { isLive: true, playbackT: 0, lastJumpTick: initialJumpTick }
}

export function syncDvrPlayback<TSnap>(
  dvr: IDvrBuffer<TSnap>,
  cursor: IDvrCursor,
  dt: number,
  speed: number,
  playing: boolean,
): IDvrFrame<TSnap> | null {
  const tl = useWorkspaceStore.getState().sceneTimeline
  if (tl.jumpLiveTick !== cursor.lastJumpTick) {
    cursor.lastJumpTick = tl.jumpLiveTick
    cursor.isLive = true
    return null
  }
  const range = dvr.range()
  if (range.count === 0) return null
  if (tl.scrubTargetT !== null) {
    cursor.isLive = false
    cursor.playbackT = Math.max(range.minT, Math.min(range.maxT, tl.scrubTargetT))
    useWorkspaceStore.getState().setSceneTimeline({ scrubTargetT: null, currentT: cursor.playbackT, isLive: false })
  }
  if (cursor.isLive) return null
  if (playing && tl.scrubTargetT === null) {
    cursor.playbackT += dt * Math.max(0.1, speed)
    if (cursor.playbackT >= range.maxT) {
      cursor.isLive = true
      useWorkspaceStore.getState().setSceneTimeline({ minT: range.minT, maxT: range.maxT, currentT: range.maxT, isLive: true })
      return null
    }
  }
  const snap = dvr.sampleAt(cursor.playbackT)
  if (!snap) return null
  useWorkspaceStore.getState().setSceneTimeline({ minT: range.minT, maxT: range.maxT, currentT: snap.t, isLive: false })
  return snap
}
