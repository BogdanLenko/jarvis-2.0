import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { readStudioPalette } from '@/features/lab/scene/studio/studio-palette'

export interface IStudioStage {
  scene: THREE.Scene
  renderer: THREE.WebGLRenderer
  setGridVisible: (visible: boolean) => void
  applyTheme: (isDark: boolean) => void
  resize: (width: number, height: number) => void
  render: () => void
  dispose: () => void
}

function buildStudioGrid(major: string, minor: string): THREE.GridHelper {
  const grid = new THREE.GridHelper(16, 32, major, minor)
  const mats = Array.isArray(grid.material) ? grid.material : [grid.material]
  for (const mat of mats) {
    mat.transparent = true
    mat.opacity = 0.42
    mat.depthWrite = false
  }
  return grid
}

export interface IStudioStageOptions { headlessCapture?: boolean }
export function createStudioStage(canvas: HTMLCanvasElement, camera: THREE.PerspectiveCamera, width: number, height: number, initialIsDark: boolean, options?: IStudioStageOptions): IStudioStage {
  const safeW = Math.max(2, width)
  const safeH = Math.max(2, height)
  const isHeadless = Boolean(options?.headlessCapture)
  let dark = initialIsDark
  const palette = readStudioPalette(dark)

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(palette.bg)
  scene.fog = new THREE.Fog(palette.bg, 14, 34)

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    preserveDrawingBuffer: true,
  })
  renderer.setPixelRatio(isHeadless ? 1 : Math.min(window.devicePixelRatio || 1, 2))
  renderer.setSize(safeW, safeH, false)
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = dark ? 1.12 : 1.04

  const pmrem = new THREE.PMREMGenerator(renderer)
  const roomEnv = new RoomEnvironment()
  const envTarget = pmrem.fromScene(roomEnv, 0.04)
  roomEnv.dispose()
  pmrem.dispose()
  scene.environment = envTarget.texture
  scene.environmentIntensity = dark ? 0.65 : 0.72

  const hemiLight = new THREE.HemisphereLight('#F7FAFF', dark ? '#1A1F29' : '#E6E3DC', dark ? 0.58 : 0.85)
  const keyLight = new THREE.DirectionalLight('#FFF7EB', dark ? 1.25 : 1.15)
  keyLight.position.set(5, 9, 6)
  const rimLight = new THREE.DirectionalLight('#C8DDFF', dark ? 0.85 : 0.55)
  rimLight.position.set(-6, 5, -7)
  scene.add(hemiLight, keyLight, rimLight)

  let grid = buildStudioGrid(palette.gridMajor, palette.gridMinor)
  scene.add(grid)

  const rt = isHeadless ? null : new THREE.WebGLRenderTarget(safeW, safeH, {
    type: THREE.HalfFloatType,
    samples: 4,
  })
  const composer = rt ? new EffectComposer(renderer, rt) : null
  const bloomPass = composer ? new UnrealBloomPass(new THREE.Vector2(safeW, safeH), 0.32, 0.42, 0.92) : null
  if (composer && bloomPass) {
    composer.addPass(new RenderPass(scene, camera))
    composer.addPass(bloomPass)
    composer.addPass(new OutputPass())
  }

  const rebuildGrid = (isDark: boolean): void => {
    const isVisible = grid.visible
    scene.remove(grid)
    grid.geometry.dispose()
    const mats = Array.isArray(grid.material) ? grid.material : [grid.material]
    for (const mat of mats) mat.dispose()
    const next = readStudioPalette(isDark)
    grid = buildStudioGrid(next.gridMajor, next.gridMinor)
    grid.visible = isVisible
    scene.add(grid)
  }

  return {
    scene,
    renderer,
    setGridVisible: (visible) => {
      grid.visible = visible
    },
    applyTheme: (isDark) => {
      dark = isDark
      const next = readStudioPalette(dark)
      scene.background = new THREE.Color(next.bg)
      scene.fog = new THREE.Fog(next.bg, 14, 34)
      renderer.toneMappingExposure = dark ? 1.12 : 1.04
      scene.environmentIntensity = dark ? 0.65 : 0.72
      hemiLight.groundColor.set(dark ? '#1A1F29' : '#E6E3DC')
      hemiLight.intensity = dark ? 0.58 : 0.85
      keyLight.intensity = dark ? 1.25 : 1.15
      rimLight.intensity = dark ? 0.85 : 0.55
      rebuildGrid(dark)
    },
    resize: (nextW, nextH) => {
      if (nextW < 2 || nextH < 2) return
      camera.aspect = nextW / nextH
      camera.updateProjectionMatrix()
      renderer.setSize(nextW, nextH, false)
      composer?.setSize(nextW, nextH)
      bloomPass?.resolution.set(nextW, nextH)
    },
    render: () => {
      if (dark && composer) composer.render()
      else renderer.render(scene, camera)
    },
    dispose: () => {
      grid.geometry.dispose()
      const mats = Array.isArray(grid.material) ? grid.material : [grid.material]
      for (const mat of mats) mat.dispose()
      composer?.dispose()
      rt?.dispose()
      envTarget.dispose()
      renderer.dispose()
    },
  }
}
