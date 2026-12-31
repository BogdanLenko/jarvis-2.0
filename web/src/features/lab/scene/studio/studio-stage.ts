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
  for (const mat of mats) { mat.transparent = true; mat.opacity = 0.42; mat.depthWrite = false }
  return grid
}

function buildStudioBackdropTexture(centerHex: string, edgeHex: string): THREE.CanvasTexture {
  const size = 512; const canvas = document.createElement('canvas')
  canvas.width = size; canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const grad = ctx.createRadialGradient(size * 0.5, size * 0.46, size * 0.04, size * 0.5, size * 0.5, size * 0.68)
    grad.addColorStop(0, centerHex); grad.addColorStop(1, edgeHex)
    ctx.fillStyle = grad; ctx.fillRect(0, 0, size, size)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

export interface IStudioStageOptions { headlessCapture?: boolean }
export function createStudioStage(canvas: HTMLCanvasElement, camera: THREE.PerspectiveCamera, width: number, height: number, initialIsDark: boolean, options?: IStudioStageOptions): IStudioStage {
  const safeW = Math.max(2, width)
  const safeH = Math.max(2, height)
  const isHeadless = Boolean(options?.headlessCapture)
  let dark = initialIsDark
  const palette = readStudioPalette(dark)

  let bgTexture = buildStudioBackdropTexture(palette.bgCenter, palette.bgEdge)
  const scene = new THREE.Scene()
  scene.background = bgTexture
  scene.fog = new THREE.Fog(palette.bgEdge, 14, 34)

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(isHeadless ? 1 : Math.min(window.devicePixelRatio || 1, 2))
  renderer.setSize(safeW, safeH, false)
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = dark ? 1.02 : 1.04

  const pmrem = new THREE.PMREMGenerator(renderer)
  const roomEnv = new RoomEnvironment()
  const envTarget = pmrem.fromScene(roomEnv, 0.04)
  roomEnv.dispose(); pmrem.dispose()
  scene.environment = envTarget.texture
  scene.environmentIntensity = dark ? 0.56 : 0.72

  const hemiLight = new THREE.HemisphereLight('#F7FAFF', dark ? '#1A1F29' : '#E6E3DC', dark ? 0.58 : 0.85)
  const keyLight = new THREE.DirectionalLight('#FFF7EB', dark ? 1.04 : 1.15)
  keyLight.position.set(5, 9, 6)
  const rimLight = new THREE.DirectionalLight('#C8DDFF', dark ? 0.72 : 0.55)
  rimLight.position.set(-6, 5, -7)
  scene.add(hemiLight, keyLight, rimLight)

  let grid = buildStudioGrid(palette.gridMajor, palette.gridMinor)
  scene.add(grid)

  const rt = isHeadless ? null : new THREE.WebGLRenderTarget(safeW, safeH, { type: THREE.HalfFloatType, samples: 4 })
  const composer = rt ? new EffectComposer(renderer, rt) : null
  const bloomPass = composer ? new UnrealBloomPass(new THREE.Vector2(safeW, safeH), 0.14, 0.30, 1.08) : null
  if (composer && bloomPass) { composer.addPass(new RenderPass(scene, camera)); composer.addPass(bloomPass); composer.addPass(new OutputPass()) }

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
      bgTexture.dispose()
      bgTexture = buildStudioBackdropTexture(next.bgCenter, next.bgEdge)
      scene.background = bgTexture
      scene.fog = new THREE.Fog(next.bgEdge, 14, 34)
      renderer.toneMappingExposure = dark ? 1.02 : 1.04
      scene.environmentIntensity = dark ? 0.56 : 0.72
      hemiLight.groundColor.set(dark ? '#1A1F29' : '#E6E3DC')
      hemiLight.intensity = dark ? 0.58 : 0.85
      keyLight.intensity = dark ? 1.04 : 1.15
      rimLight.intensity = dark ? 0.72 : 0.55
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
      bgTexture.dispose()
      composer?.dispose()
      rt?.dispose()
      envTarget.dispose()
      renderer.dispose()
    },
  }
}
