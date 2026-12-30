import * as THREE from 'three'
import { isDarkTheme, resolveStudioColor } from '@/features/lab/scene/studio'

export interface ISpringSpec {
  id: string; from: [number, number, number]; to: [number, number, number]
  coils?: number; radius?: number; color?: string
}

const SEGMENTS_PER_COIL = 12
const RADIAL_SIDES = 6
const WIRE_RADIUS = 0.015

export interface ISpringsLayer {
  group: THREE.Group
  update: (springs: ISpringSpec[]) => void
  applyTheme: (isDark: boolean) => void
  dispose: () => void
}

interface ISpringEntry {
  mesh: THREE.Mesh
  geometry: THREE.BufferGeometry
  material: THREE.MeshStandardMaterial
  positions: Float32Array
  centerX: Float32Array
  centerY: Float32Array
  centerZ: Float32Array
  rings: number
  colorToken?: string
}

function buildSpringEntry(rings: number, colorHex: string, colorToken?: string): ISpringEntry {
  const positions = new Float32Array(rings * RADIAL_SIDES * 3)
  const indices: number[] = []
  for (let i = 0; i < rings - 1; i++) {
    for (let j = 0; j < RADIAL_SIDES; j++) {
      const nextJ = (j + 1) % RADIAL_SIDES
      const a = i * RADIAL_SIDES + j
      const b = i * RADIAL_SIDES + nextJ
      const c = (i + 1) * RADIAL_SIDES + j
      const d = (i + 1) * RADIAL_SIDES + nextJ
      indices.push(a, c, b, b, c, d)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  const material = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.34,
    metalness: 0.72,
    envMapIntensity: 1.0,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.frustumCulled = false
  return {
    mesh, geometry, material, positions, rings, colorToken,
    centerX: new Float32Array(rings), centerY: new Float32Array(rings), centerZ: new Float32Array(rings),
  }
}

export function createSpringsLayer(): ISpringsLayer {
  const group = new THREE.Group()
  const entries = new Map<string, ISpringEntry>()
  const dir = new THREE.Vector3(); const u = new THREE.Vector3(); const v = new THREE.Vector3()
  const tan = new THREE.Vector3(); const nrm = new THREE.Vector3(); const bin = new THREE.Vector3()
  const upA = new THREE.Vector3(0, 1, 0); const upB = new THREE.Vector3(1, 0, 0)
  const cosTable = new Float32Array(RADIAL_SIDES)
  const sinTable = new Float32Array(RADIAL_SIDES)
  for (let j = 0; j < RADIAL_SIDES; j++) {
    const a = (j / RADIAL_SIDES) * Math.PI * 2
    cosTable[j] = Math.cos(a) * WIRE_RADIUS
    sinTable[j] = Math.sin(a) * WIRE_RADIUS
  }
  let dark = isDarkTheme()

  return {
    group,
    update: (springs) => {
      const seen = new Set<string>()
      for (const sp of springs) {
        seen.add(sp.id)
        const coils = Math.max(2, Math.min(28, Math.round(sp.coils ?? 9)))
        const radius = Math.max(0.02, sp.radius ?? 0.12)
        const innerCount = coils * SEGMENTS_PER_COIL + 1
        const rings = innerCount + 2
        let entry = entries.get(sp.id)
        if (!entry || entry.rings !== rings) {
          if (entry) { entry.geometry.dispose(); entry.material.dispose(); group.remove(entry.mesh) }
          entry = buildSpringEntry(rings, resolveStudioColor(sp.color ?? 'steel', dark), sp.color ?? 'steel')
          entries.set(sp.id, entry); group.add(entry.mesh)
        }
        entry.mesh.visible = true
        entry.colorToken = sp.color ?? 'steel'
        entry.material.color.set(resolveStudioColor(entry.colorToken, dark))

        const [x0, y0, z0] = sp.from; const [x1, y1, z1] = sp.to
        dir.set(x1 - x0, y1 - y0, z1 - z0)
        const len = Math.max(1e-4, dir.length())
        dir.multiplyScalar(1 / len)
        u.crossVectors(dir, Math.abs(dir.y) < 0.9 ? upA : upB).normalize()
        v.crossVectors(dir, u).normalize()

        entry.centerX[0] = x0; entry.centerY[0] = y0; entry.centerZ[0] = z0
        const hook = 0.08
        for (let i = 0; i < innerCount; i++) {
          const frac = i / (innerCount - 1)
          const axial = (hook + frac * (1 - 2 * hook)) * len
          const angle = frac * coils * Math.PI * 2
          const c = Math.cos(angle) * radius; const s = Math.sin(angle) * radius
          entry.centerX[i + 1] = x0 + dir.x * axial + u.x * c + v.x * s
          entry.centerY[i + 1] = y0 + dir.y * axial + u.y * c + v.y * s
          entry.centerZ[i + 1] = z0 + dir.z * axial + u.z * c + v.z * s
        }
        entry.centerX[rings - 1] = x1; entry.centerY[rings - 1] = y1; entry.centerZ[rings - 1] = z1

        for (let i = 0; i < rings; i++) {
          const prev = Math.max(0, i - 1); const next = Math.min(rings - 1, i + 1)
          tan.set(entry.centerX[next]! - entry.centerX[prev]!, entry.centerY[next]! - entry.centerY[prev]!, entry.centerZ[next]! - entry.centerZ[prev]!).normalize()
          nrm.crossVectors(tan, Math.abs(tan.y) < 0.9 ? upA : upB).normalize()
          bin.crossVectors(tan, nrm).normalize()
          const cx = entry.centerX[i]!; const cy = entry.centerY[i]!; const cz = entry.centerZ[i]!
          for (let j = 0; j < RADIAL_SIDES; j++) {
            const off = (i * RADIAL_SIDES + j) * 3
            const ca = cosTable[j]!; const sa = sinTable[j]!
            entry.positions[off] = cx + nrm.x * ca + bin.x * sa
            entry.positions[off + 1] = cy + nrm.y * ca + bin.y * sa
            entry.positions[off + 2] = cz + nrm.z * ca + bin.z * sa
          }
        }
        ;(entry.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true
        entry.geometry.computeVertexNormals()
      }
      for (const [id, entry] of entries) { if (!seen.has(id)) entry.mesh.visible = false }
    },
    applyTheme: (isDark) => {
      dark = isDark
      for (const entry of entries.values()) entry.material.color.set(resolveStudioColor(entry.colorToken, dark))
    },
    dispose: () => {
      for (const entry of entries.values()) { entry.geometry.dispose(); entry.material.dispose() }
      entries.clear()
    },
  }
}
