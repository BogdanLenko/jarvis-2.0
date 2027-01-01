import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

const SHARED_DIR = new THREE.Vector3()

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

export interface IStudioVector {
  group: THREE.Group
  update: (origin: [number, number, number], dir: [number, number, number], length: number) => void
  setColor: (hex: string) => void
  setVisible: (visible: boolean) => void
  dispose: () => void
}

export function createStudioVector(color: string): IStudioVector {
  const group = new THREE.Group()
  const arrow = new THREE.ArrowHelper(
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(),
    0.4,
    color,
    0.09,
    0.044,
  )
  const lineMat = arrow.line.material as THREE.LineBasicMaterial
  const coneMat = arrow.cone.material as THREE.MeshBasicMaterial
  lineMat.transparent = true
  lineMat.opacity = 0.82
  coneMat.transparent = true
  coneMat.opacity = 0.82
  group.add(arrow)

  return {
    group,
    update: (origin, dir, length) => {
      const mag = Math.hypot(dir[0], dir[1], dir[2])
      if (mag < 1e-4 || length < 0.04) {
        group.visible = false
        return
      }
      group.visible = true
      arrow.position.set(origin[0], origin[1], origin[2])
      SHARED_DIR.set(dir[0] / mag, dir[1] / mag, dir[2] / mag)
      arrow.setDirection(SHARED_DIR)
      const headLen = Math.min(0.11, Math.max(0.06, length * 0.26))
      arrow.setLength(length, headLen, headLen * 0.48)
    },
    setColor: (hex) => {
      arrow.setColor(hex)
    },
    setVisible: (visible) => {
      group.visible = visible
    },
    dispose: () => {
      arrow.dispose()
    },
  }
}
