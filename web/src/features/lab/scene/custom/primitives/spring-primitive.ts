import * as THREE from 'three'
import { isDarkTheme, resolveStudioMaterial } from '@/features/lab/scene/studio'

export interface ISpringSpec {
  id: string; from: [number, number, number]; to: [number, number, number]
  coils?: number; radius?: number; color?: string; material?: string
}

const SEGMENTS_PER_COIL = 32
const RADIAL_SIDES = 12
const WIRE_RADIUS = 0.014
const HOOK_FRAC = 0.08

export interface ISpringsLayer {
  group: THREE.Group; update: (springs: ISpringSpec[]) => void
  applyTheme: (isDark: boolean) => void; dispose: () => void
}

interface ISpringEntry {
  mesh: THREE.Mesh; geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial
  positions: Float32Array; centerX: Float32Array; centerY: Float32Array; centerZ: Float32Array
  rings: number; colorToken?: string; materialToken?: string
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-6, edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

function buildSpringEntry(rings: number, colorToken: string | undefined, materialToken: string | undefined, isDark: boolean): ISpringEntry {
  const positions = new Float32Array(rings * RADIAL_SIDES * 3)
  const indices: number[] = []
  for (let i = 0; i < rings - 1; i++) {
    for (let j = 0; j < RADIAL_SIDES; j++) {
      const nextJ = (j + 1) % RADIAL_SIDES
      const a = i * RADIAL_SIDES + j; const b = i * RADIAL_SIDES + nextJ
      const c = (i + 1) * RADIAL_SIDES + j; const d = (i + 1) * RADIAL_SIDES + nextJ
      indices.push(a, c, b, b, c, d)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  const preset = resolveStudioMaterial(colorToken ?? 'steel', materialToken, isDark)
  const material = new THREE.MeshStandardMaterial({ color: preset.color, roughness: preset.roughness, metalness: preset.metalness, envMapIntensity: 1.0 })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.frustumCulled = false
  return { mesh, geometry, material, positions, rings, colorToken, materialToken, centerX: new Float32Array(rings), centerY: new Float32Array(rings), centerZ: new Float32Array(rings) }
}

export function createSpringsLayer(): ISpringsLayer {
  const group = new THREE.Group()
  const entries = new Map<string, ISpringEntry>()
  const dir = new THREE.Vector3(); const u = new THREE.Vector3(); const v = new THREE.Vector3()
  const tan = new THREE.Vector3(); const nrm = new THREE.Vector3(); const bin = new THREE.Vector3()
  const upA = new THREE.Vector3(0, 1, 0); const upB = new THREE.Vector3(1, 0, 0)
  const cosTable = new Float32Array(RADIAL_SIDES); const sinTable = new Float32Array(RADIAL_SIDES)
  for (let j = 0; j < RADIAL_SIDES; j++) {
    const a = (j / RADIAL_SIDES) * Math.PI * 2
    cosTable[j] = Math.cos(a) * WIRE_RADIUS; sinTable[j] = Math.sin(a) * WIRE_RADIUS
  }
  let dark = isDarkTheme()

  const applyPreset = (entry: ISpringEntry): void => {
    const preset = resolveStudioMaterial(entry.colorToken ?? 'steel', entry.materialToken, dark)
    entry.material.color.set(preset.color)
    entry.material.roughness = preset.roughness
    entry.material.metalness = preset.metalness
  }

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
          entry = buildSpringEntry(rings, sp.color, sp.material, dark)
          entries.set(sp.id, entry); group.add(entry.mesh)
        }
        entry.mesh.visible = true
        entry.colorToken = sp.color ?? 'steel'; entry.materialToken = sp.material
        applyPreset(entry)

        const [x0, y0, z0] = sp.from; const [x1, y1, z1] = sp.to
        dir.set(x1 - x0, y1 - y0, z1 - z0)
        const len = Math.max(1e-4, dir.length())
        dir.multiplyScalar(1 / len)
        u.crossVectors(dir, Math.abs(dir.y) < 0.9 ? upA : upB).normalize()
        v.crossVectors(dir, u).normalize()

        entry.centerX[0] = x0; entry.centerY[0] = y0; entry.centerZ[0] = z0
        for (let i = 0; i < innerCount; i++) {
          const frac = i / (innerCount - 1)
          const axial = (HOOK_FRAC + frac * (1 - 2 * HOOK_FRAC)) * len
          const taper = smoothstep(0, 0.08, frac) * smoothstep(0, 0.08, 1 - frac)
          const rCur = radius * taper
          const angle = frac * coils * Math.PI * 2
          const c = Math.cos(angle) * rCur; const s = Math.sin(angle) * rCur
          entry.centerX[i + 1] = x0 + dir.x * axial + u.x * c + v.x * s
          entry.centerY[i + 1] = y0 + dir.y * axial + u.y * c + v.y * s
          entry.centerZ[i + 1] = z0 + dir.z * axial + u.z * c + v.z * s
        }
        entry.centerX[rings - 1] = x1; entry.centerY[rings - 1] = y1; entry.centerZ[rings - 1] = z1

        for (let i = 0; i < rings; i++) {
          const prev = Math.max(0, i - 1); const next = Math.min(rings - 1, i + 1)
          tan.set(entry.centerX[next]! - entry.centerX[prev]!, entry.centerY[next]! - entry.centerY[prev]!, entry.centerZ[next]! - entry.centerZ[prev]!)
          if (tan.lengthSq() < 1e-10) tan.copy(dir); else tan.normalize()
          if (i === 0) {
            nrm.crossVectors(tan, Math.abs(tan.y) < 0.9 ? upA : upB).normalize()
          } else {
            // Bishop parallel transport keeps the wire tube continuous without flipping/pinching
            nrm.addScaledVector(tan, -nrm.dot(tan))
            if (nrm.lengthSq() < 1e-8) nrm.crossVectors(tan, Math.abs(tan.y) < 0.9 ? upA : upB)
            nrm.normalize()
          }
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
    applyTheme: (isDark) => { dark = isDark; for (const entry of entries.values()) applyPreset(entry) },
    dispose: () => { for (const entry of entries.values()) { entry.geometry.dispose(); entry.material.dispose() }; entries.clear() },
  }
}
