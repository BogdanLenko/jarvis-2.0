import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

const UP_AXIS = new THREE.Vector3(0, 1, 0)
const SHARED_DIR = new THREE.Vector3()

export function createBeveledBox(w: number, h: number, d: number): THREE.BufferGeometry {
  const minDim = Math.max(0.01, Math.min(w, h, d))
  const radius = Math.min(0.06, Math.max(0.012, minDim * 0.14))
  const safeRadius = Math.min(radius, minDim * 0.44)
  return new RoundedBoxGeometry(w, h, d, 3, safeRadius)
}

export function createBeveledCylinder(rTop: number, rBot: number, height: number): THREE.BufferGeometry {
  const isThinRod = Math.abs(rTop - rBot) < 1e-4 && rTop < 0.045 && height > rTop * 4
  if (isThinRod) {
    const innerLen = Math.max(0.005, height - rTop * 2)
    return new THREE.CapsuleGeometry(rTop, innerLen, 8, 20)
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

  const geo = new THREE.LatheGeometry(pts, 28)
  geo.computeVertexNormals()
  return geo
}

function buildHeadGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.042, 0),
    new THREE.Vector2(0.048, 0.05),
    new THREE.Vector2(0.044, 0.14),
    new THREE.Vector2(0.012, 0.88),
    new THREE.Vector2(0, 1),
  ]
  const geo = new THREE.LatheGeometry(pts, 18)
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
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.4,
    metalness: 0.18,
    envMapIntensity: 0.85,
  })

  const shaftGeo = new THREE.CylinderGeometry(0.017, 0.017, 1, 14)
  shaftGeo.translate(0, 0.5, 0)
  const shaft = new THREE.Mesh(shaftGeo, mat)

  const capGeo = new THREE.SphereGeometry(0.017, 12, 8)
  const cap = new THREE.Mesh(capGeo, mat)

  const headGeo = buildHeadGeometry()
  const head = new THREE.Mesh(headGeo, mat)

  group.add(shaft, cap, head)

  return {
    group,
    update: (origin, dir, length) => {
      const mag = Math.hypot(dir[0], dir[1], dir[2])
      if (mag < 1e-4 || length < 0.04) {
        group.visible = false
        return
      }
      group.visible = true
      group.position.set(origin[0], origin[1], origin[2])
      SHARED_DIR.set(dir[0] / mag, dir[1] / mag, dir[2] / mag)
      group.quaternion.setFromUnitVectors(UP_AXIS, SHARED_DIR)
      const headLen = Math.min(0.16, Math.max(0.09, length * 0.28))
      const shaftLen = Math.max(0.02, length - headLen)
      shaft.scale.set(1, shaftLen, 1)
      head.position.set(0, shaftLen, 0)
      head.scale.set(1, headLen, 1)
    },
    setColor: (hex) => {
      mat.color.set(hex)
    },
    setVisible: (visible) => {
      group.visible = visible
    },
    dispose: () => {
      shaftGeo.dispose()
      capGeo.dispose()
      headGeo.dispose()
      mat.dispose()
    },
  }
}
