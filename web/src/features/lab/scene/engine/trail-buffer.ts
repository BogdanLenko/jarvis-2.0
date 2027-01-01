import * as THREE from 'three'

const MAX_TRAIL_POINTS = 24_000

export interface ITrailBuffer {
  mesh: THREE.Line
  push: (x: number, y: number, z: number, t: number) => void
  applyWindow: (currentT: number, keepFull: boolean, windowSeconds: number) => void
  getLastPoint: () => [number, number, number] | null
  setColor: (hex: string) => void
  clear: () => void
  dispose: () => void
}

export function createTrailBuffer(color = '#4A7EB5'): ITrailBuffer {
  const positions = new Float32Array(MAX_TRAIL_POINTS * 3)
  const timestamps = new Float64Array(MAX_TRAIL_POINTS)
  const geometry = new THREE.BufferGeometry()
  const posAttr = new THREE.BufferAttribute(positions, 3)
  geometry.setAttribute('position', posAttr)
  geometry.setDrawRange(0, 0)

  const material = new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity: 0.88,
  })
  const mesh = new THREE.Line(geometry, material)
  mesh.frustumCulled = false

  let count = 0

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

  return {
    mesh,
    push: (x, y, z, t) => {
      if (count < MAX_TRAIL_POINTS) {
        const idx = count * 3
        positions[idx] = x
        positions[idx + 1] = y
        positions[idx + 2] = z
        timestamps[count] = t
        count += 1
      } else {
        positions.copyWithin(0, 3)
        timestamps.copyWithin(0, 1)
        const idx = (MAX_TRAIL_POINTS - 1) * 3
        positions[idx] = x
        positions[idx + 1] = y
        positions[idx + 2] = z
        timestamps[MAX_TRAIL_POINTS - 1] = t
      }
      posAttr.needsUpdate = true
    },
    applyWindow: (currentT, keepFull, windowSeconds) => {
      if (count === 0) {
        geometry.setDrawRange(0, 0)
        return
      }
      const end = findEndCount(currentT)
      if (end <= 0) { geometry.setDrawRange(0, 0); return }
      if (keepFull) {
        geometry.setDrawRange(0, end)
        return
      }
      const start = Math.min(end, findStartIndex(currentT - Math.max(0.5, windowSeconds)))
      geometry.setDrawRange(start, Math.max(0, end - start))
    },
    getLastPoint: () => {
      if (count === 0) return null
      const idx = (count - 1) * 3
      return [positions[idx] ?? 0, positions[idx + 1] ?? 0, positions[idx + 2] ?? 0]
    },
    setColor: (hex) => {
      material.color.set(hex)
    },
    clear: () => {
      count = 0
      geometry.setDrawRange(0, 0)
    },
    dispose: () => {
      geometry.dispose()
      material.dispose()
    },
  }
}
