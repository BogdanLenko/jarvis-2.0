import * as THREE from 'three'
import { parseQuaternion, type ICustomBody, type ICustomObservation } from '@/features/lab/scene/custom/custom-scene-runtime'
import { createShapesLayer, createSpringsLayer, createSurfacesLayer, type ISpringSpec } from '@/features/lab/scene/custom/primitives'
import { createTrailBuffer, type ITrailBuffer } from '@/features/lab/scene/engine/trail-buffer'
import { createStudioVector, isDarkTheme, resolveStudioColor, resolveStudioMaterial, resolveVectorColor, type IStudioVector } from '@/features/lab/scene/studio'
import type { TSceneElementId } from '@/store'

export interface ICustomSceneRig {
  group: THREE.Group
  update: (obs: ICustomObservation, t: number, keepFullTrail: boolean, trailSeconds: number, recordTrail?: boolean) => void
  applyVisibility: (elements: Record<TSceneElementId, boolean>, showTrail: boolean, showVectors: boolean) => void
  applyTheme: (isDark: boolean) => void
  clearTrails: () => void
  dispose: () => void
}

const UP_AXIS = new THREE.Vector3(0, 1, 0)
const SHARED_DIR = new THREE.Vector3()

function applyBodyMaterial(mat: THREE.MeshStandardMaterial, body: ICustomBody, isDark: boolean): void {
  const preset = resolveStudioMaterial(body.color, body.material, isDark)
  mat.color.set(preset.color)
  if (body.id === 'star' || body.id === 'sun' || Boolean(body.emissive)) {
    mat.emissive.set(typeof body.emissive === 'string' ? resolveStudioColor(body.emissive, isDark) : preset.color)
    mat.emissiveIntensity = body.emissiveIntensity ?? (isDark ? 1.35 : 0.14)
    mat.roughness = 0.38; mat.metalness = 0.12
  } else {
    mat.emissive.set('#000000'); mat.emissiveIntensity = 0
    mat.roughness = preset.roughness; mat.metalness = preset.metalness
  }
  const hasOpacity = typeof preset.opacity === 'number' && preset.opacity < 0.99
  mat.transparent = hasOpacity; mat.opacity = preset.opacity ?? 1
}

export function buildCustomSceneRig(): ICustomSceneRig {
  const group = new THREE.Group()
  const bodiesGroup = new THREE.Group(); const linksGroup = new THREE.Group()
  const vectorsGroup = new THREE.Group(); const trailsGroup = new THREE.Group()
  const shapesLayer = createShapesLayer(); const springsLayer = createSpringsLayer(); const surfacesLayer = createSurfacesLayer()
  group.add(surfacesLayer.group, shapesLayer.group, linksGroup, springsLayer.group, trailsGroup, bodiesGroup, vectorsGroup)

  const bodyEntries = new Map<string, { mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial; spec: ICustomBody }>()
  const trails = new Map<string, { buf: ITrailBuffer; color?: string }>()
  const linkLines = new Map<string, { line: THREE.Line; mat: THREE.LineBasicMaterial; color?: string }>()
  const rodMeshes = new Map<string, { mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial; color?: string }>()
  const vectors = new Map<string, { vec: IStudioVector; color?: string }>()
  let dark = isDarkTheme()

  return {
    group,
    update: (obs, t, keepFullTrail, trailSeconds, recordTrail = true) => {
      const shapes = obs.shapes ?? []
      shapesLayer.update(shapes); surfacesLayer.update(obs.surfaces ?? [])
      const springSpecs: ISpringSpec[] = []
      for (const s of shapes) {
        if (s.kind === 'spring' && s.from && s.to) springSpecs.push({ id: `shape:${s.id}`, from: s.from, to: s.to, ...(s.coils ? { coils: s.coils } : {}), ...(s.radius ? { radius: s.radius } : {}), ...(s.color ? { color: s.color } : {}), ...(s.material ? { material: s.material } : {}) })
      }
      const seenBodies = new Set<string>()
      for (const body of obs.bodies) {
        seenBodies.add(body.id)
        let entry = bodyEntries.get(body.id)
        if (!entry) {
          const mat = new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0.35, envMapIntensity: 0.9 })
          const mesh = new THREE.Mesh(new THREE.SphereGeometry(body.radius ?? 0.14, 64, 48), mat)
          entry = { mesh, mat, spec: body }; bodyEntries.set(body.id, entry); bodiesGroup.add(mesh)
        }
        entry.spec = body; applyBodyMaterial(entry.mat, body, dark)
        entry.mesh.visible = true; entry.mesh.position.set(body.x, body.y, body.z)
        const q = parseQuaternion(body.quat ?? body.quaternion)
        if (q) entry.mesh.quaternion.set(q[0], q[1], q[2], q[3])
        else if (body.rot) entry.mesh.rotation.set(body.rot[0], body.rot[1], body.rot[2], body.rotOrder ?? 'XYZ')
        else entry.mesh.quaternion.identity()
        if (body.trail) {
          let tr = trails.get(body.id)
          if (!tr) { tr = { buf: createTrailBuffer(resolveStudioColor(body.color, dark)), color: body.color }; trails.set(body.id, tr); trailsGroup.add(tr.buf.mesh) }
          tr.buf.setColor(resolveStudioColor(body.color, dark)); if (recordTrail) tr.buf.push(body.x, body.y, body.z, t); tr.buf.applyWindow(t, keepFullTrail, trailSeconds)
        }
      }
      for (const [id, entry] of bodyEntries) { if (!seenBodies.has(id)) entry.mesh.visible = false }

      const seenLines = new Set<string>(); const seenRods = new Set<string>()
      ;(obs.links ?? []).forEach((link, idx) => {
        const key = link.id ?? `link-${idx}`
        if (link.style === 'spring') { springSpecs.push({ id: `link:${key}`, from: link.from, to: link.to, ...(link.coils ? { coils: link.coils } : {}), ...(link.radius ? { radius: link.radius } : {}), ...(link.color ? { color: link.color } : {}) }); return }
        if (link.style === 'rod') {
          seenRods.add(key)
          let rod = rodMeshes.get(key)
          if (!rod) {
            const mat = new THREE.MeshStandardMaterial({ color: resolveStudioColor(link.color ?? 'steel', dark), roughness: 0.38, metalness: 0.58 })
            const mesh = new THREE.Mesh(new THREE.CylinderGeometry(link.radius ?? 0.025, link.radius ?? 0.025, 1, 32), mat)
            rod = { mesh, mat, color: link.color ?? 'steel' }; rodMeshes.set(key, rod); linksGroup.add(mesh)
          }
          const dx = link.to[0] - link.from[0]; const dy = link.to[1] - link.from[1]; const dz = link.to[2] - link.from[2]; const len = Math.hypot(dx, dy, dz)
          rod.mesh.visible = len > 1e-4
          if (len > 1e-4) {
            rod.mat.color.set(resolveStudioColor(rod.color, dark))
            rod.mesh.position.set((link.from[0] + link.to[0]) * 0.5, (link.from[1] + link.to[1]) * 0.5, (link.from[2] + link.to[2]) * 0.5)
            SHARED_DIR.set(dx / len, dy / len, dz / len); rod.mesh.quaternion.setFromUnitVectors(UP_AXIS, SHARED_DIR); rod.mesh.scale.set(1, len, 1)
          }
          return
        }
        seenLines.add(key)
        let lineEntry = linkLines.get(key)
        if (!lineEntry) {
          const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()])
          const mat = new THREE.LineBasicMaterial({ color: resolveStudioColor(link.color, dark), transparent: true, opacity: 0.55 })
          lineEntry = { line: new THREE.Line(geo, mat), mat, color: link.color }; linkLines.set(key, lineEntry); linksGroup.add(lineEntry.line)
        }
        lineEntry.mat.color.set(resolveStudioColor(link.color, dark)); lineEntry.line.visible = true
        const attr = lineEntry.line.geometry.getAttribute('position') as THREE.BufferAttribute
        attr.setXYZ(0, link.from[0], link.from[1], link.from[2]); attr.setXYZ(1, link.to[0], link.to[1], link.to[2]); attr.needsUpdate = true
      })
      for (const [id, entry] of linkLines) { if (!seenLines.has(id)) entry.line.visible = false }
      for (const [id, entry] of rodMeshes) { if (!seenRods.has(id)) entry.mesh.visible = false }
      springsLayer.update(springSpecs)

      ;(obs.vectors ?? []).forEach((vecSpec, idx) => {
        const key = vecSpec.id ?? `vec-${idx}`
        let item = vectors.get(key)
        if (!item) { item = { vec: createStudioVector(resolveVectorColor(vecSpec.id, vecSpec.color, dark)), color: vecSpec.color }; vectors.set(key, item); vectorsGroup.add(item.vec.group) }
        item.vec.setColor(resolveVectorColor(vecSpec.id, vecSpec.color, dark))
        const len = Math.hypot(vecSpec.dir[0], vecSpec.dir[1], vecSpec.dir[2])
        item.vec.update(vecSpec.origin, vecSpec.dir, len > 0.02 ? Math.min(1.4, 0.18 + len * (vecSpec.scale ?? 0.3)) : 0)
      })
    },
    applyVisibility: (elements, showTrail, showVectors) => {
      bodiesGroup.visible = elements.bob; shapesLayer.group.visible = elements.frame; surfacesLayer.group.visible = elements.frame
      linksGroup.visible = elements.strings; springsLayer.group.visible = elements.strings
      trailsGroup.visible = elements.trail && showTrail; vectorsGroup.visible = elements.vectors && showVectors
    },
    applyTheme: (isDark) => {
      dark = isDark; shapesLayer.applyTheme(dark); springsLayer.applyTheme(dark)
      for (const e of bodyEntries.values()) applyBodyMaterial(e.mat, e.spec, dark)
      for (const tr of trails.values()) tr.buf.setColor(resolveStudioColor(tr.color, dark))
      for (const l of linkLines.values()) l.mat.color.set(resolveStudioColor(l.color, dark))
      for (const r of rodMeshes.values()) r.mat.color.set(resolveStudioColor(r.color, dark))
      for (const [id, v] of vectors) v.vec.setColor(resolveVectorColor(id, v.color, dark))
    },
    clearTrails: () => { for (const tr of trails.values()) tr.buf.clear() },
    dispose: () => {
      shapesLayer.dispose(); springsLayer.dispose(); surfacesLayer.dispose()
      for (const e of bodyEntries.values()) { e.mesh.geometry.dispose(); e.mat.dispose() }
      for (const tr of trails.values()) tr.buf.dispose()
      for (const l of linkLines.values()) { l.line.geometry.dispose(); l.mat.dispose() }
      for (const r of rodMeshes.values()) { r.mesh.geometry.dispose(); r.mat.dispose() }
      for (const v of vectors.values()) v.vec.dispose()
    },
  }
}
