import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js'

const SHARED_COLOR = new THREE.Color()

export function createBeveledBox(w: number, h: number, d: number): THREE.BufferGeometry {
  const minDim = Math.max(0.01, Math.min(w, h, d))
  const radius = Math.min(0.06, Math.max(0.012, minDim * 0.14))
  return new RoundedBoxGeometry(w, h, d, 5, Math.min(radius, minDim * 0.44))
}

export function createBeveledCylinder(rTop: number, rBot: number, height: number): THREE.BufferGeometry {
  const isThinRod = Math.abs(rTop - rBot) < 1e-4 && rTop < 0.045 && height > rTop * 4
  if (isThinRod) return new THREE.CapsuleGeometry(rTop, Math.max(0.005, height - rTop * 2), 12, 32)
  const hh = height * 0.5; const minR = Math.min(rTop, rBot)
  const bevel = Math.min(0.032, hh * 0.22, minR * 0.22)
  const pts: THREE.Vector2[] = [new THREE.Vector2(0, -hh)]
  if (bevel > 0.002) {
    pts.push(new THREE.Vector2(Math.max(0, rBot - bevel), -hh))
    for (let i = 1; i <= 3; i++) { const a = -Math.PI / 2 + (i / 3) * (Math.PI / 2); pts.push(new THREE.Vector2(rBot - bevel + Math.cos(a) * bevel, -hh + bevel + Math.sin(a) * bevel)) }
    for (let i = 0; i <= 3; i++) { const a = (i / 3) * (Math.PI / 2); pts.push(new THREE.Vector2(rTop - bevel + Math.cos(a) * bevel, hh - bevel + Math.sin(a) * bevel)) }
  } else pts.push(new THREE.Vector2(rBot, -hh), new THREE.Vector2(rTop, hh))
  pts.push(new THREE.Vector2(0, hh))
  const geo = new THREE.LatheGeometry(pts, 48); geo.computeVertexNormals()
  return geo
}

export interface IStudioLineSegments {
  mesh: LineSegments2
  begin: () => void
  push: (ax: number, ay: number, az: number, bx: number, by: number, bz: number, hexColor?: string) => void
  commit: () => void
  setColor: (hex: string) => void
  dispose: () => void
}

export function createStudioLineSegments(
  maxSegments: number, linewidth: number, opacity: number, useVertexColors = false, initialColor = '#9AA3B2',
): IStudioLineSegments {
  let capacity = Math.max(1, maxSegments)
  let posBuf = new Float32Array(capacity * 6)
  let colBuf = useVertexColors ? new Float32Array(capacity * 6) : null
  const geometry = new LineSegmentsGeometry()
  geometry.setPositions(posBuf)
  if (colBuf) geometry.setColors(colBuf)
  let posInterleaved = (geometry.getAttribute('instanceStart') as THREE.InterleavedBufferAttribute).data
  let colInterleaved = colBuf ? (geometry.getAttribute('instanceColorStart') as THREE.InterleavedBufferAttribute).data : null
  geometry.instanceCount = 0

  const material = new LineMaterial({
    color: useVertexColors ? 0xffffff : new THREE.Color(initialColor).getHex(),
    linewidth, transparent: true, opacity, vertexColors: useVertexColors, toneMapped: false, depthWrite: false,
  })
  const mesh = new LineSegments2(geometry, material)
  mesh.frustumCulled = false
  let count = 0

  const grow = (): void => {
    const nextCap = capacity * 2
    const nextPos = new Float32Array(nextCap * 6); nextPos.set(posBuf); posBuf = nextPos
    geometry.setPositions(posBuf)
    posInterleaved = (geometry.getAttribute('instanceStart') as THREE.InterleavedBufferAttribute).data
    if (colBuf) {
      const nextCol = new Float32Array(nextCap * 6); nextCol.set(colBuf); colBuf = nextCol
      geometry.setColors(colBuf)
      colInterleaved = (geometry.getAttribute('instanceColorStart') as THREE.InterleavedBufferAttribute).data
    }
    capacity = nextCap
  }

  return {
    mesh,
    begin: () => { count = 0 },
    push: (ax, ay, az, bx, by, bz, hexColor) => {
      if (count >= capacity) grow()
      const idx = count * 6
      posBuf[idx] = ax; posBuf[idx + 1] = ay; posBuf[idx + 2] = az
      posBuf[idx + 3] = bx; posBuf[idx + 4] = by; posBuf[idx + 5] = bz
      if (colBuf) {
        SHARED_COLOR.set(hexColor ?? initialColor)
        colBuf[idx] = SHARED_COLOR.r; colBuf[idx + 1] = SHARED_COLOR.g; colBuf[idx + 2] = SHARED_COLOR.b
        colBuf[idx + 3] = SHARED_COLOR.r; colBuf[idx + 4] = SHARED_COLOR.g; colBuf[idx + 5] = SHARED_COLOR.b
      }
      count += 1
    },
    commit: () => {
      geometry.instanceCount = count
      posInterleaved.needsUpdate = true
      if (colInterleaved) colInterleaved.needsUpdate = true
    },
    setColor: (hex) => { material.color.set(hex) },
    dispose: () => { geometry.dispose(); material.dispose() },
  }
}
