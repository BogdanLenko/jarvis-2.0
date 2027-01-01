import * as THREE from 'three'
import { parseQuaternion, type ICustomShape } from '@/features/lab/scene/custom/custom-scene-runtime'
import { createBeveledBox, createBeveledCylinder, isDarkTheme, resolveStudioColor, resolveStudioMaterial } from '@/features/lab/scene/studio'

export function resolveAccentColor(token?: string, isDark = isDarkTheme()): string {
  return resolveStudioColor(token, isDark)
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
    return createBeveledBox(w, h, d)
  }
  if (shape.kind === 'cylinder') {
    const rTop = shape.radiusTop ?? shape.radius ?? 0.2
    const rBot = shape.radiusBottom ?? shape.radius ?? 0.2
    return createBeveledCylinder(rTop, rBot, shape.height ?? 1)
  }
  if (shape.kind === 'cone') {
    return new THREE.ConeGeometry(shape.radius ?? 0.25, shape.height ?? 0.8, 28)
  }
  if (shape.kind === 'torus') {
    return new THREE.TorusGeometry(shape.radius ?? 0.5, shape.tube ?? 0.08, 18, 48)
  }
  const [w, h] = shape.size ?? [4, 4]
  return new THREE.PlaneGeometry(w, h)
}

interface IShapeEntry {
  mesh: THREE.Mesh
  material: THREE.MeshStandardMaterial
  geoKey: string
  spec: ICustomShape
}

export interface IShapesLayer {
  group: THREE.Group
  update: (shapes: ICustomShape[]) => void
  applyTheme: (isDark: boolean) => void
  dispose: () => void
}

function applyEmissive(mat: THREE.MeshStandardMaterial, shape: ICustomShape, isDark: boolean): void {
  if (!shape.emissive) {
    mat.emissive.set('#000000')
    mat.emissiveIntensity = 0
    return
  }
  const hex = typeof shape.emissive === 'string' ? resolveStudioColor(shape.emissive, isDark) : resolveStudioColor(shape.color, isDark)
  mat.emissive.set(hex)
  mat.emissiveIntensity = shape.emissiveIntensity ?? (isDark ? 1.15 : 0.14)
}

export function createShapesLayer(): IShapesLayer {
  const group = new THREE.Group()
  const entries = new Map<string, IShapeEntry>()
  let dark = isDarkTheme()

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
          const preset = resolveStudioMaterial(shape.color, shape.material, dark)
          const opacity = shape.opacity ?? preset.opacity ?? 1
          const material = new THREE.MeshStandardMaterial({
            color: preset.color,
            roughness: shape.roughness ?? preset.roughness,
            metalness: shape.metalness ?? preset.metalness,
            envMapIntensity: 0.9,
            transparent: opacity < 0.99,
            opacity,
            wireframe: Boolean(shape.wireframe),
            side: shape.kind === 'plane' ? THREE.DoubleSide : THREE.FrontSide,
          })
          const mesh = new THREE.Mesh(buildGeometry(shape), material)
          entry = { mesh, material, geoKey, spec: shape }
          entries.set(shape.id, entry)
          group.add(mesh)
        } else if (entry.geoKey !== geoKey) {
          entry.mesh.geometry.dispose()
          entry.mesh.geometry = buildGeometry(shape)
          entry.geoKey = geoKey
        }
        entry.spec = shape
        entry.mesh.visible = true
        const [px, py, pz] = shape.pos ?? [0, 0, 0]
        const [rx, ry, rz] = shape.rot ?? [0, 0, 0]
        entry.mesh.position.set(px, py, pz)
        const q = parseQuaternion(shape.quat ?? shape.quaternion)
        if (q) entry.mesh.quaternion.set(q[0], q[1], q[2], q[3])
        else entry.mesh.rotation.set(rx, ry, rz, shape.rotOrder ?? 'XYZ')
        const preset = resolveStudioMaterial(shape.color, shape.material, dark)
        const opacity = shape.opacity ?? preset.opacity ?? 1
        entry.material.color.set(preset.color)
        entry.material.roughness = shape.roughness ?? preset.roughness
        entry.material.metalness = shape.metalness ?? preset.metalness
        entry.material.transparent = opacity < 0.99
        entry.material.opacity = opacity
        entry.material.wireframe = Boolean(shape.wireframe)
        applyEmissive(entry.material, shape, dark)
      }
      for (const [id, entry] of entries) {
        if (!seen.has(id)) entry.mesh.visible = false
      }
    },
    applyTheme: (isDark) => {
      dark = isDark
      for (const entry of entries.values()) {
        const preset = resolveStudioMaterial(entry.spec.color, entry.spec.material, dark)
        entry.material.color.set(preset.color)
        entry.material.roughness = entry.spec.roughness ?? preset.roughness
        entry.material.metalness = entry.spec.metalness ?? preset.metalness
        applyEmissive(entry.material, entry.spec, dark)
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
