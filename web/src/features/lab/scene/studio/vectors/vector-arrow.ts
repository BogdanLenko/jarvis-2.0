import * as THREE from 'three'
import { createVectorLabelSprite } from '@/features/lab/scene/studio/vectors/vector-label'

export interface IVectorLabelOptions {
  text: string
  color: string
  isDark: boolean
  show: boolean
  nowMs: number
}

export interface IStudioVector {
  group: THREE.Group
  update: (origin: [number, number, number], dir: [number, number, number], length: number, labelOpts?: IVectorLabelOptions) => void
  setColor: (hex: string) => void
  setVisible: (visible: boolean) => void
  dispose: () => void
}

const UP_AXIS = new THREE.Vector3(0, 1, 0)
const SHARED_DIR = new THREE.Vector3()
const SHARED_QUAT = new THREE.Quaternion()
const SHARED_LABEL_POS: [number, number, number] = [0, 0, 0]

export function createStudioVector(color: string): IStudioVector {
  const group = new THREE.Group()
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.88 })
  const shaftGeo = new THREE.CylinderGeometry(1, 1, 1, 10)
  const headGeo = new THREE.ConeGeometry(1, 1, 16)
  const shaft = new THREE.Mesh(shaftGeo, mat)
  const head = new THREE.Mesh(headGeo, mat)

  const labelSprite = createVectorLabelSprite()
  group.add(shaft, head, labelSprite.sprite)

  return {
    group,
    update: (origin, dir, length, labelOpts) => {
      const mag = Math.hypot(dir[0], dir[1], dir[2])
      if (mag < 1e-4 || length < 0.04) {
        shaft.visible = false
        head.visible = false
        labelSprite.sprite.visible = false
        return
      }
      shaft.visible = true
      head.visible = true
      const ux = dir[0] / mag
      const uy = dir[1] / mag
      const uz = dir[2] / mag
      SHARED_DIR.set(ux, uy, uz)
      SHARED_QUAT.setFromUnitVectors(UP_AXIS, SHARED_DIR)

      const headLen = Math.min(0.095, Math.max(0.05, length * 0.24))
      const shaftLen = Math.max(0.01, length - headLen)
      const shaftR = Math.max(0.0045, Math.min(0.009, length * 0.012))
      const headR = headLen * 0.22

      shaft.quaternion.copy(SHARED_QUAT)
      shaft.position.set(origin[0] + ux * shaftLen * 0.5, origin[1] + uy * shaftLen * 0.5, origin[2] + uz * shaftLen * 0.5)
      shaft.scale.set(shaftR, shaftLen, shaftR)

      const headMid = shaftLen + headLen * 0.5
      head.quaternion.copy(SHARED_QUAT)
      head.position.set(origin[0] + ux * headMid, origin[1] + uy * headMid, origin[2] + uz * headMid)
      head.scale.set(headR, headLen, headR)

      if (labelOpts && labelOpts.show) {
        const tipOffset = length + 0.075
        SHARED_LABEL_POS[0] = origin[0] + ux * tipOffset
        SHARED_LABEL_POS[1] = origin[1] + uy * tipOffset + 0.045
        SHARED_LABEL_POS[2] = origin[2] + uz * tipOffset
        labelSprite.update(SHARED_LABEL_POS, labelOpts.text, labelOpts.color, labelOpts.isDark, true, labelOpts.nowMs)
      } else {
        labelSprite.sprite.visible = false
      }
    },
    setColor: (hex) => { mat.color.set(hex) },
    setVisible: (visible) => { group.visible = visible },
    dispose: () => { shaftGeo.dispose(); headGeo.dispose(); mat.dispose(); labelSprite.dispose() },
  }
}
