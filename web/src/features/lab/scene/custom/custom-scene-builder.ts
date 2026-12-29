import * as THREE from 'three'
import { parseQuaternion, type ICustomObservation } from '@/features/lab/scene/custom/custom-scene-runtime'
import { createShapesLayer, createSpringsLayer, createSurfacesLayer, resolveAccentColor, type ISpringSpec } from '@/features/lab/scene/custom/primitives'
import { createTrailBuffer, type ITrailBuffer } from '@/features/lab/scene/engine/trail-buffer'
import type { TSceneElementId } from '@/store'

export interface ICustomSceneRig {
  group: THREE.Group
  update: (obs: ICustomObservation, t: number, keepFullTrail: boolean, trailSeconds: number) => void
  applyVisibility: (elements: Record<TSceneElementId, boolean>, showTrail: boolean, showVectors: boolean) => void
  clearTrails: () => void
  dispose: () => void
}

export function buildCustomSceneRig(): ICustomSceneRig {
  const group = new THREE.Group()
  const bodiesGroup = new THREE.Group()
  const linksGroup = new THREE.Group()
  const vectorsGroup = new THREE.Group()
  const trailsGroup = new THREE.Group()
  const shapesLayer = createShapesLayer()
  const springsLayer = createSpringsLayer()
  const surfacesLayer = createSurfacesLayer()
  group.add(surfacesLayer.group, shapesLayer.group, linksGroup, springsLayer.group, trailsGroup, bodiesGroup, vectorsGroup)

  const bodyMeshes = new Map<string, THREE.Mesh>()
  const trails = new Map<string, { buf: ITrailBuffer; line: THREE.Line }>()
  const linkLines = new Map<string, THREE.Line>()
  const vectorArrows = new Map<string, THREE.ArrowHelper>()

  return {
    group,
    update: (obs, t, keepFullTrail, trailSeconds) => {
      const shapes = obs.shapes ?? []
      shapesLayer.update(shapes)
      surfacesLayer.update(obs.surfaces ?? [])

      const springSpecs: ISpringSpec[] = []
      for (const shape of shapes) {
        if (shape.kind === 'spring' && shape.from && shape.to) {
          springSpecs.push({ id: `shape:${shape.id}`, from: shape.from, to: shape.to, ...(shape.coils ? { coils: shape.coils } : {}), ...(shape.radius ? { radius: shape.radius } : {}), ...(shape.color ? { color: shape.color } : {}) })
        }
      }

      const seenBodies = new Set<string>()
      for (const body of obs.bodies) {
        seenBodies.add(body.id)
        let mesh = bodyMeshes.get(body.id)
        if (!mesh) {
          const mat = new THREE.MeshStandardMaterial({ color: resolveAccentColor(body.color), roughness: 0.3, metalness: 0.5 })
          mesh = new THREE.Mesh(new THREE.SphereGeometry(body.radius ?? 0.14, 24, 24), mat)
          bodyMeshes.set(body.id, mesh)
          bodiesGroup.add(mesh)
        }
        mesh.visible = true
        mesh.position.set(body.x, body.y, body.z)
        const q = parseQuaternion(body.quat ?? body.quaternion)
        if (q) mesh.quaternion.set(q[0], q[1], q[2], q[3])
        else if (body.rot) mesh.rotation.set(body.rot[0], body.rot[1], body.rot[2], body.rotOrder ?? 'XYZ')
        else mesh.quaternion.identity()
        if (body.trail) {
          let entry = trails.get(body.id)
          if (!entry) {
            const buf = createTrailBuffer()
            const line = new THREE.Line(buf.geometry, new THREE.LineBasicMaterial({ color: resolveAccentColor(body.color), transparent: true, opacity: 0.9 }))
            entry = { buf, line }
            trails.set(body.id, entry)
            trailsGroup.add(line)
          }
          entry.buf.push(body.x, body.y, body.z, t)
          entry.buf.applyWindow(t, keepFullTrail, trailSeconds)
        }
      }
      for (const [id, mesh] of bodyMeshes) { if (!seenBodies.has(id)) mesh.visible = false }

      const seenLinks = new Set<string>()
      ;(obs.links ?? []).forEach((link, idx) => {
        const key = link.id ?? `link-${idx}`
        if (link.style === 'spring') {
          springSpecs.push({ id: `link:${key}`, from: link.from, to: link.to, ...(link.coils ? { coils: link.coils } : {}), ...(link.radius ? { radius: link.radius } : {}), ...(link.color ? { color: link.color } : {}) })
          return
        }
        seenLinks.add(key)
        let line = linkLines.get(key)
        if (!line) {
          const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()])
          line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: resolveAccentColor(link.color), transparent: true, opacity: 0.85 }))
          linkLines.set(key, line)
          linksGroup.add(line)
        }
        line.visible = true
        const attr = line.geometry.getAttribute('position') as THREE.BufferAttribute
        attr.setXYZ(0, link.from[0], link.from[1], link.from[2])
        attr.setXYZ(1, link.to[0], link.to[1], link.to[2])
        attr.needsUpdate = true
      })
      for (const [id, line] of linkLines) { if (!seenLinks.has(id)) line.visible = false }
      springsLayer.update(springSpecs)

      ;(obs.vectors ?? []).forEach((vec, idx) => {
        const key = vec.id ?? `vec-${idx}`
        const len = Math.hypot(vec.dir[0], vec.dir[1], vec.dir[2])
        let arrow = vectorArrows.get(key)
        if (!arrow) {
          arrow = new THREE.ArrowHelper(new THREE.Vector3(0, 1, 0), new THREE.Vector3(), 0.4, resolveAccentColor(vec.color), 0.12, 0.07)
          vectorArrows.set(key, arrow)
          vectorsGroup.add(arrow)
        }
        arrow.visible = len > 0.02
        if (len > 0.02) {
          arrow.position.set(vec.origin[0], vec.origin[1], vec.origin[2])
          arrow.setDirection(new THREE.Vector3(vec.dir[0] / len, vec.dir[1] / len, vec.dir[2] / len))
          arrow.setLength(Math.min(1.4, 0.16 + len * (vec.scale ?? 0.3)), 0.12, 0.07)
        }
      })
    },
    applyVisibility: (elements, showTrail, showVectors) => {
      bodiesGroup.visible = elements.bob
      shapesLayer.group.visible = elements.frame
      surfacesLayer.group.visible = elements.frame
      linksGroup.visible = elements.strings
      springsLayer.group.visible = elements.strings
      trailsGroup.visible = elements.trail && showTrail
      vectorsGroup.visible = elements.vectors && showVectors
    },
    clearTrails: () => {
      for (const entry of trails.values()) entry.buf.clear()
    },
    dispose: () => {
      shapesLayer.dispose(); springsLayer.dispose(); surfacesLayer.dispose()
      for (const mesh of bodyMeshes.values()) { mesh.geometry.dispose(); (mesh.material as THREE.Material).dispose() }
      for (const entry of trails.values()) { entry.buf.geometry.dispose(); (entry.line.material as THREE.Material).dispose() }
      for (const line of linkLines.values()) { line.geometry.dispose(); (line.material as THREE.Material).dispose() }
    },
  }
}
