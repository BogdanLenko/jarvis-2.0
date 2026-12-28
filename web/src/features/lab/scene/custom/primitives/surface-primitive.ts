import * as THREE from 'three'
import type { ICustomSurface } from '@/features/lab/scene/custom/custom-scene-runtime'
import { resolveAccentColor } from '@/features/lab/scene/custom/primitives/shape-primitives'

const MAX_SURFACE_GRID = 80

export interface ISurfacesLayer { group: THREE.Group; update: (surfaces: ICustomSurface[]) => void; dispose: () => void }

interface ISurfaceEntry {
  mesh: THREE.Mesh; geo: THREE.BufferGeometry; material: THREE.MeshStandardMaterial
  gx: number; gz: number; key: string; pos: Float32Array; col: Float32Array
}

function buildSurfaceGeo(gx: number, gz: number, xr: [number, number], zr: [number, number]): {
  geo: THREE.BufferGeometry; pos: Float32Array; col: Float32Array
} {
  const count = gx * gz
  const pos = new Float32Array(count * 3); const col = new Float32Array(count * 3)
  const indices: number[] = []
  for (let iz = 0; iz < gz; iz++) {
    const z = zr[0] + ((zr[1] - zr[0]) * iz) / Math.max(1, gz - 1)
    for (let ix = 0; ix < gx; ix++) {
      const idx = iz * gx + ix
      pos[idx * 3] = xr[0] + ((xr[1] - xr[0]) * ix) / Math.max(1, gx - 1)
      pos[idx * 3 + 1] = 0; pos[idx * 3 + 2] = z
      col[idx * 3] = 0.3; col[idx * 3 + 1] = 0.5; col[idx * 3 + 2] = 0.65
      if (ix < gx - 1 && iz < gz - 1) {
        const a = idx; const b = idx + 1; const c = idx + gx; const d = idx + gx + 1
        indices.push(a, c, b, b, c, d)
      }
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
  geo.setIndex(indices)
  return { geo, pos, col }
}

export function createSurfacesLayer(): ISurfacesLayer {
  const group = new THREE.Group()
  const entries = new Map<string, ISurfaceEntry>()
  const low = new THREE.Color(); const mid = new THREE.Color(); const high = new THREE.Color(); const tmp = new THREE.Color()

  return {
    group,
    update: (surfaces) => {
      low.set(resolveAccentColor('slate')); mid.set(resolveAccentColor('teal')); high.set(resolveAccentColor('coral'))
      const seen = new Set<string>()
      for (const sf of surfaces) {
        seen.add(sf.id)
        const gx = Math.max(2, Math.min(MAX_SURFACE_GRID, Math.round(sf.gridX)))
        const gz = Math.max(2, Math.min(MAX_SURFACE_GRID, Math.round(sf.gridZ)))
        const key = `${gx}:${gz}:${sf.xRange[0]}:${sf.xRange[1]}:${sf.zRange[0]}:${sf.zRange[1]}`
        let entry = entries.get(sf.id)
        if (!entry || entry.key !== key) {
          if (entry) { entry.geo.dispose(); entry.material.dispose(); group.remove(entry.mesh) }
          const built = buildSurfaceGeo(gx, gz, sf.xRange, sf.zRange)
          const opacity = sf.opacity ?? 0.9
          const material = new THREE.MeshStandardMaterial({
            vertexColors: sf.colorMode !== 'solid', color: sf.colorMode === 'solid' ? resolveAccentColor(sf.color) : '#FFFFFF',
            roughness: 0.45, metalness: 0.1, side: THREE.DoubleSide,
            transparent: opacity < 0.99, opacity, wireframe: Boolean(sf.wireframe),
          })
          const mesh = new THREE.Mesh(built.geo, material)
          entry = { mesh, geo: built.geo, material, gx, gz, key, pos: built.pos, col: built.col }
          entries.set(sf.id, entry); group.add(mesh)
        }
        entry.mesh.visible = true
        const count = gx * gz
        let hMin = Infinity; let hMax = -Infinity
        for (let i = 0; i < count; i++) {
          const raw = sf.heights[i] ?? 0
          const h = Number.isFinite(raw) ? raw : 0
          entry.pos[i * 3 + 1] = h
          if (h < hMin) hMin = h; if (h > hMax) hMax = h
        }
        const span = Math.max(1e-5, hMax - hMin)
        if (sf.colorMode !== 'solid') {
          for (let i = 0; i < count; i++) {
            const u = (entry.pos[i * 3 + 1]! - hMin) / span
            if (u < 0.5) tmp.copy(low).lerp(mid, u * 2)
            else tmp.copy(mid).lerp(high, (u - 0.5) * 2)
            entry.col[i * 3] = tmp.r; entry.col[i * 3 + 1] = tmp.g; entry.col[i * 3 + 2] = tmp.b
          }
          ;(entry.geo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true
        }
        ;(entry.geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true
        entry.geo.computeVertexNormals()
        const opacity = sf.opacity ?? 0.9
        entry.material.opacity = opacity; entry.material.transparent = opacity < 0.99
        entry.material.wireframe = Boolean(sf.wireframe)
      }
      for (const [id, entry] of entries) { if (!seen.has(id)) entry.mesh.visible = false }
    },
    dispose: () => {
      for (const entry of entries.values()) { entry.geo.dispose(); entry.material.dispose() }
      entries.clear()
    },
  }
}
