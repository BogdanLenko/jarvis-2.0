import * as THREE from 'three'
import { parseQuaternion, type ICustomShape } from '@/features/lab/scene/custom/custom-scene-runtime'

const TOKEN_MAP: Record<string, string> = {
  slate: '--slate', sage: '--sage', coral: '--coral',
  amber: '--amber', plum: '--plum', teal: '--teal',
  ink: '--ink', muted: '--ink-muted', surface: '--surface',
}

export function resolveAccentColor(token?: string): string {
  const styles = getComputedStyle(document.documentElement)
  if (token && TOKEN_MAP[token]) {
    const val = styles.getPropertyValue(TOKEN_MAP[token]!).trim()
    if (val) return val
  }
  if (token && token.startsWith('#')) return token
  return styles.getPropertyValue('--slate').trim() || '#4D7CA8'
}

function buildGeometryKey(shape: ICustomShape): string {
  const s = shape.size ?? [1, 1, 1]
  return [
    shape.kind, s[0], s[1], s[2],
    shape.radius ?? '', shape.radiusTop ?? '', shape.radiusBottom ?? '',
    shape.height ?? '', shape.tube ?? '',
  ].join(':')
}

function buildGeometry(shape: ICustomShape): THREE.BufferGeometry {
  if (shape.kind === 'box') {
    const [w, h, d] = shape.size ?? [0.5, 0.5, 0.5]
    return new THREE.BoxGeometry(w, h, d)
  }
  if (shape.kind === 'cylinder') {
    const rTop = shape.radiusTop ?? shape.radius ?? 0.2
    const rBot = shape.radiusBottom ?? shape.radius ?? 0.2
    return new THREE.CylinderGeometry(rTop, rBot, shape.height ?? 1, 24)
  }
  if (shape.kind === 'cone') {
    return new THREE.ConeGeometry(shape.radius ?? 0.25, shape.height ?? 0.8, 24)
  }
  if (shape.kind === 'torus') {
    return new THREE.TorusGeometry(shape.radius ?? 0.5, shape.tube ?? 0.08, 16, 40)
  }
  const [w, h] = shape.size ?? [4, 4]
  return new THREE.PlaneGeometry(w, h)
}

interface IShapeEntry {
  mesh: THREE.Mesh
  material: THREE.MeshStandardMaterial
  geoKey: string
}

export interface IShapesLayer {
  group: THREE.Group
  update: (shapes: ICustomShape[]) => void
  dispose: () => void
}

export function createShapesLayer(): IShapesLayer {
  const group = new THREE.Group()
  const entries = new Map<string, IShapeEntry>()

  return {
    group,
    update: (shapes) => {
      const seen = new Set<string>()
      for (const shape of shapes) {
        if (shape.kind === 'spring') continue
        seen.add(shape.id)
        const geoKey = buildGeometryKey(shape)
        let entry = entries.get(shape.id)
        if (!entry) {
          const opacity = shape.opacity ?? 1
          const material = new THREE.MeshStandardMaterial({
            color: resolveAccentColor(shape.color),
            roughness: shape.roughness ?? 0.45,
            metalness: shape.metalness ?? 0.25,
            transparent: opacity < 0.99,
            opacity,
            wireframe: Boolean(shape.wireframe),
            side: shape.kind === 'plane' ? THREE.DoubleSide : THREE.FrontSide,
          })
          const mesh = new THREE.Mesh(buildGeometry(shape), material)
          entry = { mesh, material, geoKey }
          entries.set(shape.id, entry)
          group.add(mesh)
        } else if (entry.geoKey !== geoKey) {
          entry.mesh.geometry.dispose()
          entry.mesh.geometry = buildGeometry(shape)
          entry.geoKey = geoKey
        }
        entry.mesh.visible = true
        const [px, py, pz] = shape.pos ?? [0, 0, 0]
        const [rx, ry, rz] = shape.rot ?? [0, 0, 0]
        entry.mesh.position.set(px, py, pz)
        const q = parseQuaternion(shape.quat ?? shape.quaternion)
        if (q) entry.mesh.quaternion.set(q[0], q[1], q[2], q[3])
        else entry.mesh.rotation.set(rx, ry, rz, shape.rotOrder ?? 'XYZ')
        const opacity = shape.opacity ?? 1
        entry.material.color.set(resolveAccentColor(shape.color))
        entry.material.transparent = opacity < 0.99
        entry.material.opacity = opacity
        entry.material.wireframe = Boolean(shape.wireframe)
      }
      for (const [id, entry] of entries) {
        if (!seen.has(id)) entry.mesh.visible = false
      }
    },
    dispose: () => {
      for (const entry of entries.values()) {
        entry.mesh.geometry.dispose()
        entry.material.dispose()
      }
      entries.clear()
    },
  }
}
