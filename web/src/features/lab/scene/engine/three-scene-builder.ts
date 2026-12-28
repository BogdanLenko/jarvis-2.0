import * as THREE from 'three'
import type { IBlackburnSample } from '@/features/lab/scene/engine/blackburn-physics'
import { createTrailBuffer } from '@/features/lab/scene/engine/trail-buffer'
import type { TSceneElementId } from '@/store'

export interface IScenePalette {
  bg: string; gridMajor: string; gridMinor: string; frame: string
  stringColor: string; bob: string; trail: string; velocity: string; accel: string
}

export function readScenePalette(): IScenePalette {
  const styles = getComputedStyle(document.documentElement)
  const get = (name: string, fallback: string): string => styles.getPropertyValue(name).trim() || fallback
  const isDark = document.documentElement.dataset.theme === 'dark'
  return {
    bg: get('--bg', isDark ? '#0F0F11' : '#F7F6F3'),
    gridMajor: isDark ? 'rgba(239,239,238,0.16)' : 'rgba(26,26,25,0.16)',
    gridMinor: isDark ? 'rgba(239,239,238,0.06)' : 'rgba(26,26,25,0.06)',
    frame: isDark ? '#5A5956' : '#8C8B85',
    stringColor: isDark ? '#A8A7A1' : '#575652',
    bob: isDark ? '#D6D5CE' : '#2C2C2A',
    trail: get('--slate', '#4D7CA8'),
    velocity: get('--coral', '#C86D56'),
    accel: get('--amber', '#C79A4A'),
  }
}

export interface IBlackburnRig {
  group: THREE.Group
  update: (sample: IBlackburnSample, t: number, keepFullTrail: boolean, trailSeconds: number, isSwapped: boolean) => void
  applyVisibility: (elements: Record<TSceneElementId, boolean>, showTrailToggle: boolean, showVectorsToggle: boolean) => void
  getLastTrailPoint: () => [number, number, number] | null
  clearTrail: () => void
  applyPalette: (palette: IScenePalette) => void
}

export function buildBlackburnRig(palette: IScenePalette): IBlackburnRig {
  const group = new THREE.Group()

  const frameGroup = new THREE.Group()
  const frameMat = new THREE.MeshStandardMaterial({ color: palette.frame, roughness: 0.55, metalness: 0.2 })
  const pillarGeo = new THREE.BoxGeometry(0.12, 3.2, 0.12)
  const leftPillar = new THREE.Mesh(pillarGeo, frameMat); leftPillar.position.set(-1.75, 1.6, 0)
  const rightPillar = new THREE.Mesh(pillarGeo, frameMat); rightPillar.position.set(1.75, 1.6, 0)
  const crossbar = new THREE.Mesh(new THREE.BoxGeometry(3.75, 0.12, 0.14), frameMat); crossbar.position.set(0, 3.16, 0)
  frameGroup.add(leftPillar, rightPillar, crossbar)

  const stringsGroup = new THREE.Group()
  const lineMat = new THREE.LineBasicMaterial({ color: palette.stringColor, transparent: true, opacity: 0.85 })
  const leftStringGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-1.55, 3.10, 0), new THREE.Vector3(0, 1.75, 0)])
  const rightStringGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(1.55, 3.10, 0), new THREE.Vector3(0, 1.75, 0)])
  const dropStringGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 1.75, 0), new THREE.Vector3(0, 0.70, 0)])
  stringsGroup.add(new THREE.Line(leftStringGeo, lineMat), new THREE.Line(rightStringGeo, lineMat), new THREE.Line(dropStringGeo, lineMat))

  const knotMat = new THREE.MeshStandardMaterial({ color: palette.bob, roughness: 0.4, metalness: 0.5 })
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 16), knotMat)
  const bobMat = new THREE.MeshStandardMaterial({ color: palette.bob, roughness: 0.25, metalness: 0.72 })
  const bob = new THREE.Mesh(new THREE.SphereGeometry(0.17, 32, 32), bobMat)

  const shadowDot = new THREE.Mesh(new THREE.CircleGeometry(0.16, 24), new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.14 }))
  shadowDot.rotation.x = -Math.PI / 2; shadowDot.position.y = 0.01

  const trailBuffer = createTrailBuffer()
  const trailMat = new THREE.LineBasicMaterial({ color: palette.trail, transparent: true, opacity: 0.9 })
  const trailLine = new THREE.Line(trailBuffer.geometry, trailMat)

  const vectorsGroup = new THREE.Group()
  const velArrow = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 0.5, palette.velocity, 0.14, 0.08)
  const accArrow = new THREE.ArrowHelper(new THREE.Vector3(0, 0, 1), new THREE.Vector3(), 0.4, palette.accel, 0.12, 0.07)
  vectorsGroup.add(velArrow, accArrow)

  group.add(frameGroup, stringsGroup, knot, bob, shadowDot, trailLine, vectorsGroup)

  const setPt = (geo: THREE.BufferGeometry, idx: number, x: number, y: number, z: number): void => {
    const attr = geo.getAttribute('position') as THREE.BufferAttribute
    attr.setXYZ(idx, x, y, z)
    attr.needsUpdate = true
  }

  return {
    group,
    update: (sample, t, keepFullTrail, trailSeconds, isSwapped) => {
      frameGroup.rotation.y = isSwapped ? Math.PI / 2 : 0
      knot.position.set(sample.knotX, sample.knotY, sample.knotZ)
      bob.position.set(sample.x, sample.y, sample.z)
      shadowDot.position.set(sample.x, 0.01, sample.z)

      setPt(leftStringGeo, 0, isSwapped ? 0 : -1.55, 3.10, isSwapped ? -1.55 : 0)
      setPt(rightStringGeo, 0, isSwapped ? 0 : 1.55, 3.10, isSwapped ? 1.55 : 0)
      setPt(leftStringGeo, 1, sample.knotX, sample.knotY, sample.knotZ)
      setPt(rightStringGeo, 1, sample.knotX, sample.knotY, sample.knotZ)
      setPt(dropStringGeo, 0, sample.knotX, sample.knotY, sample.knotZ)
      setPt(dropStringGeo, 1, sample.x, sample.y, sample.z)

      trailBuffer.push(sample.x, sample.y, sample.z, t)
      trailBuffer.applyWindow(t, keepFullTrail, trailSeconds)

      const vLen = Math.hypot(sample.vx, sample.vy, sample.vz)
      velArrow.position.set(sample.x, sample.y, sample.z)
      if (vLen > 0.02) { velArrow.setDirection(new THREE.Vector3(sample.vx / vLen, sample.vy / vLen, sample.vz / vLen)); velArrow.setLength(Math.min(1.2, 0.2 + vLen * 0.36), 0.14, 0.08) }
      const aLen = Math.hypot(sample.ax, sample.ay, sample.az)
      accArrow.position.set(sample.x, sample.y, sample.z)
      if (aLen > 0.02) { accArrow.setDirection(new THREE.Vector3(sample.ax / aLen, sample.ay / aLen, sample.az / aLen)); accArrow.setLength(Math.min(0.9, 0.16 + aLen * 0.12), 0.12, 0.07) }
    },
    applyVisibility: (elements, showTrailToggle, showVectorsToggle) => {
      frameGroup.visible = elements.frame
      stringsGroup.visible = elements.strings
      knot.visible = elements.knot
      bob.visible = elements.bob
      shadowDot.visible = elements.shadow
      trailLine.visible = elements.trail && showTrailToggle
      vectorsGroup.visible = elements.vectors && showVectorsToggle
    },
    getLastTrailPoint: () => trailBuffer.getLastPoint(),
    clearTrail: () => { trailBuffer.clear() },
    applyPalette: (next) => {
      frameMat.color.set(next.frame); lineMat.color.set(next.stringColor); bobMat.color.set(next.bob)
      knotMat.color.set(next.bob); trailMat.color.set(next.trail)
      velArrow.setColor(next.velocity); accArrow.setColor(next.accel)
    },
  }
}
