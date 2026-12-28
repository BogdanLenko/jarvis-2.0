import * as THREE from 'three'
import { resolveAccentColor } from '@/features/lab/scene/custom/primitives/shape-primitives'

export interface ISpringSpec {
  id: string; from: [number, number, number]; to: [number, number, number]
  coils?: number; radius?: number; color?: string
}

const SEGMENTS_PER_COIL = 12

export interface ISpringsLayer { group: THREE.Group; update: (springs: ISpringSpec[]) => void; dispose: () => void }

interface ISpringEntry { line: THREE.Line; material: THREE.LineBasicMaterial; buffer: Float32Array; pointCount: number }

export function createSpringsLayer(): ISpringsLayer {
  const group = new THREE.Group()
  const entries = new Map<string, ISpringEntry>()
  const dir = new THREE.Vector3(); const u = new THREE.Vector3(); const v = new THREE.Vector3()
  const upA = new THREE.Vector3(0, 1, 0); const upB = new THREE.Vector3(1, 0, 0)

  return {
    group,
    update: (springs) => {
      const seen = new Set<string>()
      for (const sp of springs) {
        seen.add(sp.id)
        const coils = Math.max(2, Math.min(28, Math.round(sp.coils ?? 9)))
        const radius = Math.max(0.02, sp.radius ?? 0.12)
        const innerCount = coils * SEGMENTS_PER_COIL + 1
        const pointCount = innerCount + 2
        let entry = entries.get(sp.id)
        if (!entry || entry.pointCount !== pointCount) {
          if (entry) { entry.line.geometry.dispose(); entry.material.dispose(); group.remove(entry.line) }
          const buffer = new Float32Array(pointCount * 3)
          const geo = new THREE.BufferGeometry()
          geo.setAttribute('position', new THREE.BufferAttribute(buffer, 3))
          const material = new THREE.LineBasicMaterial({ color: resolveAccentColor(sp.color), transparent: true, opacity: 0.92 })
          const line = new THREE.Line(geo, material)
          entry = { line, material, buffer, pointCount }
          entries.set(sp.id, entry); group.add(line)
        }
        entry.line.visible = true
        entry.material.color.set(resolveAccentColor(sp.color))
        const [x0, y0, z0] = sp.from; const [x1, y1, z1] = sp.to
        dir.set(x1 - x0, y1 - y0, z1 - z0)
        const len = Math.max(1e-4, dir.length())
        dir.multiplyScalar(1 / len)
        u.crossVectors(dir, Math.abs(dir.y) < 0.9 ? upA : upB).normalize()
        v.crossVectors(dir, u).normalize()
        const buf = entry.buffer
        buf[0] = x0; buf[1] = y0; buf[2] = z0
        const hook = 0.08
        for (let i = 0; i < innerCount; i++) {
          const frac = i / (innerCount - 1)
          const axial = (hook + frac * (1 - 2 * hook)) * len
          const angle = frac * coils * Math.PI * 2
          const c = Math.cos(angle) * radius; const s = Math.sin(angle) * radius
          const off = (i + 1) * 3
          buf[off] = x0 + dir.x * axial + u.x * c + v.x * s
          buf[off + 1] = y0 + dir.y * axial + u.y * c + v.y * s
          buf[off + 2] = z0 + dir.z * axial + u.z * c + v.z * s
        }
        const lastOff = (pointCount - 1) * 3
        buf[lastOff] = x1; buf[lastOff + 1] = y1; buf[lastOff + 2] = z1
        ;(entry.line.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true
      }
      for (const [id, entry] of entries) { if (!seen.has(id)) entry.line.visible = false }
    },
    dispose: () => {
      for (const entry of entries.values()) { entry.line.geometry.dispose(); entry.material.dispose() }
      entries.clear()
    },
  }
}
