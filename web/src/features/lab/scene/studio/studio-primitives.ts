import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

export function createBeveledBox(w: number, h: number, d: number): THREE.BufferGeometry {
  const minDim = Math.max(0.01, Math.min(w, h, d))
  const radius = Math.min(0.06, Math.max(0.012, minDim * 0.14))
  const safeRadius = Math.min(radius, minDim * 0.44)
  return new RoundedBoxGeometry(w, h, d, 5, safeRadius)
}

export function createBeveledCylinder(rTop: number, rBot: number, height: number): THREE.BufferGeometry {
  const isThinRod = Math.abs(rTop - rBot) < 1e-4 && rTop < 0.045 && height > rTop * 4
  if (isThinRod) {
    const innerLen = Math.max(0.005, height - rTop * 2)
    return new THREE.CapsuleGeometry(rTop, innerLen, 12, 32)
  }

  const hh = height * 0.5
  const minR = Math.min(rTop, rBot)
  const bevel = Math.min(0.032, hh * 0.22, minR * 0.22)
  const pts: THREE.Vector2[] = [new THREE.Vector2(0, -hh)]
  if (bevel > 0.002) {
    pts.push(new THREE.Vector2(Math.max(0, rBot - bevel), -hh))
    for (let i = 1; i <= 3; i++) {
      const a = -Math.PI / 2 + (i / 3) * (Math.PI / 2)
      pts.push(new THREE.Vector2(rBot - bevel + Math.cos(a) * bevel, -hh + bevel + Math.sin(a) * bevel))
    }
    for (let i = 0; i <= 3; i++) {
      const a = (i / 3) * (Math.PI / 2)
      pts.push(new THREE.Vector2(rTop - bevel + Math.cos(a) * bevel, hh - bevel + Math.sin(a) * bevel))
    }
  } else {
    pts.push(new THREE.Vector2(rBot, -hh), new THREE.Vector2(rTop, hh))
  }
  pts.push(new THREE.Vector2(0, hh))

  const geo = new THREE.LatheGeometry(pts, 48)
  geo.computeVertexNormals()
  return geo
}
