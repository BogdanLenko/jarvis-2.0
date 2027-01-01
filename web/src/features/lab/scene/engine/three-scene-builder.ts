import * as THREE from 'three'
import type { IBlackburnSample } from '@/features/lab/scene/engine/blackburn-physics'
import { createTrailBuffer } from '@/features/lab/scene/engine/trail-buffer'
import {
  createBeveledBox,
  createStudioVector,
  formatVectorReadout,
  isDarkTheme,
  readStudioPalette,
  type IStudioPalette,
} from '@/features/lab/scene/studio'
import { useSceneVectorsStore, type TSceneElementId } from '@/store'

export type IScenePalette = IStudioPalette
const UP_AXIS = new THREE.Vector3(0, 1, 0)
const SHARED_DIR = new THREE.Vector3()
const THREAD_RADIUS = 0.0045
function placeThread(mesh: THREE.Mesh, ax: number, ay: number, az: number, bx: number, by: number, bz: number): void {
  const dx = bx - ax; const dy = by - ay; const dz = bz - az; const len = Math.hypot(dx, dy, dz)
  mesh.visible = len > 1e-4; if (len <= 1e-4) return
  mesh.position.set((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5)
  SHARED_DIR.set(dx / len, dy / len, dz / len); mesh.quaternion.setFromUnitVectors(UP_AXIS, SHARED_DIR); mesh.scale.set(THREAD_RADIUS, len, THREAD_RADIUS)
}

export function readScenePalette(isDark?: boolean): IScenePalette {
  return readStudioPalette(isDark)
}

export interface IBlackburnRig {
  group: THREE.Group
  update: (sample: IBlackburnSample, t: number, keepFullTrail: boolean, trailSeconds: number, isSwapped: boolean, recordTrail?: boolean) => void
  applyVisibility: (elements: Record<TSceneElementId, boolean>, showTrailToggle: boolean, showVectorsToggle: boolean) => void
  getLastTrailPoint: () => [number, number, number] | null
  clearTrail: () => void
  applyPalette: (palette: IScenePalette) => void
  dispose: () => void
}

export function buildBlackburnRig(palette: IScenePalette): IBlackburnRig {
  const group = new THREE.Group()

  const frameGroup = new THREE.Group()
  const frameMat = new THREE.MeshStandardMaterial({ color: palette.frame, roughness: 0.38, metalness: 0.65, envMapIntensity: 0.95 })
  const pillarGeo = createBeveledBox(0.12, 3.2, 0.12)
  const leftPillar = new THREE.Mesh(pillarGeo, frameMat); leftPillar.position.set(-1.75, 1.6, 0)
  const rightPillar = new THREE.Mesh(pillarGeo, frameMat); rightPillar.position.set(1.75, 1.6, 0)
  const crossbarGeo = createBeveledBox(3.75, 0.12, 0.14)
  const crossbar = new THREE.Mesh(crossbarGeo, frameMat); crossbar.position.set(0, 3.16, 0)
  frameGroup.add(leftPillar, rightPillar, crossbar)

  const stringsGroup = new THREE.Group()
  const stringGeo = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true)
  const stringMat = new THREE.MeshStandardMaterial({ color: palette.stringColor, roughness: 0.48, metalness: 0.32, transparent: true, opacity: 0.80 })
  const leftString = new THREE.Mesh(stringGeo, stringMat)
  const rightString = new THREE.Mesh(stringGeo, stringMat)
  const dropString = new THREE.Mesh(stringGeo, stringMat)
  stringsGroup.add(leftString, rightString, dropString)

  const knotMat = new THREE.MeshStandardMaterial({ color: palette.frame, roughness: 0.38, metalness: 0.6 })
  const knotGeo = new THREE.SphereGeometry(0.052, 28, 20)
  const knot = new THREE.Mesh(knotGeo, knotMat)
  const bobMat = new THREE.MeshStandardMaterial({ color: palette.bob, roughness: 0.38, metalness: 0.45, envMapIntensity: 0.95 })
  const bobGeo = new THREE.SphereGeometry(0.17, 64, 48)
  const bob = new THREE.Mesh(bobGeo, bobMat)

  const shadowGeo = new THREE.CircleGeometry(0.17, 28)
  const shadowMat = new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.12, depthWrite: false })
  const shadowDot = new THREE.Mesh(shadowGeo, shadowMat)
  shadowDot.rotation.x = -Math.PI / 2; shadowDot.position.y = 0.01

  const trailBuffer = createTrailBuffer(palette.trail)

  const vectorsGroup = new THREE.Group()
  const velVec = createStudioVector(palette.velocity)
  const accVec = createStudioVector(palette.accel)
  vectorsGroup.add(velVec.group, accVec.group)
  let curVelColor = palette.velocity; let curAccColor = palette.accel
  const syncMeta = (vCol: string, aCol: string): void => {
    useSceneVectorsStore.getState().setVectors([
      { id: 'velocity', label: 'v', unit: 'm/s', color: vCol },
      { id: 'acceleration', label: 'a', unit: 'm/s²', color: aCol },
    ])
  }
  syncMeta(curVelColor, curAccColor)

  group.add(frameGroup, stringsGroup, knot, bob, shadowDot, trailBuffer.mesh, vectorsGroup)

  return {
    group,
    update: (sample, t, keepFullTrail, trailSeconds, isSwapped, recordTrail = true) => {
      frameGroup.rotation.y = isSwapped ? Math.PI / 2 : 0
      knot.position.set(sample.knotX, sample.knotY, sample.knotZ)
      bob.position.set(sample.x, sample.y, sample.z)
      shadowDot.position.set(sample.x, 0.01, sample.z)

      placeThread(leftString, isSwapped ? 0 : -1.55, 3.10, isSwapped ? -1.55 : 0, sample.knotX, sample.knotY, sample.knotZ)
      placeThread(rightString, isSwapped ? 0 : 1.55, 3.10, isSwapped ? 1.55 : 0, sample.knotX, sample.knotY, sample.knotZ)
      placeThread(dropString, sample.knotX, sample.knotY, sample.knotZ, sample.x, sample.y, sample.z)

      if (recordTrail) trailBuffer.push(sample.x, sample.y, sample.z, t)
      trailBuffer.applyWindow(t, keepFullTrail, trailSeconds)

      const vecState = useSceneVectorsStore.getState(); const dark = isDarkTheme(); const nowMs = performance.now()
      const vLen = Math.hypot(sample.vx, sample.vy, sample.vz)
      velVec.setVisible(!vecState.hiddenIds.velocity)
      velVec.update([sample.x, sample.y, sample.z], [sample.vx, sample.vy, sample.vz], vLen > 0.02 ? Math.min(1.2, 0.2 + vLen * 0.36) : 0, { text: formatVectorReadout('v', vLen, 'm/s', vecState.showValues), color: curVelColor, isDark: dark, show: vecState.showLabels, nowMs })
      const aLen = Math.hypot(sample.ax, sample.ay, sample.az)
      accVec.setVisible(!vecState.hiddenIds.acceleration)
      accVec.update([sample.x, sample.y, sample.z], [sample.ax, sample.ay, sample.az], aLen > 0.02 ? Math.min(0.9, 0.16 + aLen * 0.12) : 0, { text: formatVectorReadout('a', aLen, 'm/s²', vecState.showValues), color: curAccColor, isDark: dark, show: vecState.showLabels, nowMs })
    },
    applyVisibility: (elements, showTrailToggle, showVectorsToggle) => {
      frameGroup.visible = elements.frame
      stringsGroup.visible = elements.strings
      knot.visible = elements.knot
      bob.visible = elements.bob
      shadowDot.visible = elements.shadow
      trailBuffer.mesh.visible = elements.trail && showTrailToggle
      vectorsGroup.visible = elements.vectors && showVectorsToggle
    },
    getLastTrailPoint: () => trailBuffer.getLastPoint(),
    clearTrail: () => { trailBuffer.clear() },
    applyPalette: (next) => {
      frameMat.color.set(next.frame); stringMat.color.set(next.stringColor); bobMat.color.set(next.bob)
      knotMat.color.set(next.frame); trailBuffer.setColor(next.trail)
      curVelColor = next.velocity; curAccColor = next.accel
      velVec.setColor(curVelColor); accVec.setColor(curAccColor); syncMeta(curVelColor, curAccColor)
    },
    dispose: () => {
      pillarGeo.dispose(); crossbarGeo.dispose(); frameMat.dispose()
      stringGeo.dispose(); stringMat.dispose()
      knotGeo.dispose(); knotMat.dispose(); bobGeo.dispose(); bobMat.dispose()
      shadowGeo.dispose(); shadowMat.dispose(); trailBuffer.dispose(); velVec.dispose(); accVec.dispose()
    },
  }
}
