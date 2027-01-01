import * as THREE from 'three'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js'

const MAX_TRAIL_POINTS = 16_000

export interface ITrailBuffer {
  mesh: THREE.Object3D
  push: (x: number, y: number, z: number, t: number) => void
  applyWindow: (currentT: number, keepFull: boolean, windowSeconds: number) => void
  getLastPoint: () => [number, number, number] | null
  setColor: (hex: string) => void
  clear: () => void
  dispose: () => void
}

export function createTrailBuffer(color = '#4A7EB5'): ITrailBuffer {
  const points = new Float32Array(MAX_TRAIL_POINTS * 3)
  const timestamps = new Float64Array(MAX_TRAIL_POINTS)
  const segBuf = new Float32Array((MAX_TRAIL_POINTS - 1) * 6)

  const geometry = new LineSegmentsGeometry()
  geometry.setPositions(segBuf)
  const instBuf = (geometry.getAttribute('instanceStart') as THREE.InterleavedBufferAttribute).data
  geometry.instanceCount = 0

  const material = new LineMaterial({
    color: new THREE.Color(color).getHex(),
    linewidth: 1.75,
    transparent: true,
    opacity: 0.86,
    depthWrite: false,
    toneMapped: false,
  })
  const mesh = new LineSegments2(geometry, material)
  mesh.frustumCulled = false

  let count = 0
  let lastStart = 0
  let isDirty = false

  const findStartIndex = (cutoffT: number): number => {
    let low = 0; let high = count - 1
    while (low < high) {
      const mid = (low + high) >> 1
      if ((timestamps[mid] ?? 0) < cutoffT) low = mid + 1
      else high = mid
    }
    return low
  }

  const findEndCount = (maxT: number): number => {
    let low = 0; let high = count
    while (low < high) {
      const mid = (low + high) >> 1
      if ((timestamps[mid] ?? 0) <= maxT + 1e-6) low = mid + 1
      else high = mid
    }
    return low
  }

  const writeSegment = (segIdx: number, pA: number, pB: number): void => {
    const out = segIdx * 6
    segBuf[out] = points[pA] ?? 0
    segBuf[out + 1] = points[pA + 1] ?? 0
    segBuf[out + 2] = points[pA + 2] ?? 0
    segBuf[out + 3] = points[pB] ?? 0
    segBuf[out + 4] = points[pB + 1] ?? 0
    segBuf[out + 5] = points[pB + 2] ?? 0
  }

  return {
    mesh,
    push: (x, y, z, t) => {
      if (count < MAX_TRAIL_POINTS) {
        const idx = count * 3
        points[idx] = x; points[idx + 1] = y; points[idx + 2] = z
        timestamps[count] = t
        count += 1
        if (count >= 2 && lastStart === 0 && !isDirty) {
          writeSegment(count - 2, (count - 2) * 3, idx)
          instBuf.needsUpdate = true
        } else {
          isDirty = true
        }
      } else {
        points.copyWithin(0, 3)
        timestamps.copyWithin(0, 1)
        const idx = (MAX_TRAIL_POINTS - 1) * 3
        points[idx] = x; points[idx + 1] = y; points[idx + 2] = z
        timestamps[MAX_TRAIL_POINTS - 1] = t
        isDirty = true
      }
    },
    applyWindow: (currentT, keepFull, windowSeconds) => {
      if (count < 2) { geometry.instanceCount = 0; return }
      const end = findEndCount(currentT)
      if (end < 2) { geometry.instanceCount = 0; return }
      const start = keepFull ? 0 : Math.min(end, findStartIndex(currentT - Math.max(0.5, windowSeconds)))
      const segCount = Math.max(0, end - start - 1)
      if (start !== lastStart || isDirty) {
        for (let seg = 0; seg < segCount; seg++) {
          const pA = (start + seg) * 3
          writeSegment(seg, pA, pA + 3)
        }
        instBuf.needsUpdate = true
        lastStart = start
        isDirty = false
      }
      geometry.instanceCount = segCount
    },
    getLastPoint: () => {
      if (count === 0) return null
      const idx = (count - 1) * 3
      return [points[idx] ?? 0, points[idx + 1] ?? 0, points[idx + 2] ?? 0]
    },
    setColor: (hex) => { material.color.set(hex) },
    clear: () => { count = 0; lastStart = 0; isDirty = false; geometry.instanceCount = 0 },
    dispose: () => { geometry.dispose(); material.dispose() },
  }
}
