import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { readStudioPalette } from '@/features/lab/scene/studio/studio-palette'

export interface IStudioStage {
  scene: THREE.Scene; renderer: THREE.WebGLRenderer
  setGridVisible: (visible: boolean) => void; applyTheme: (isDark: boolean) => void; applyLowPower: (enabled: boolean) => void
  resize: (width: number, height: number) => void; render: () => void; dispose: () => void
}

const GRID_VERT = 'varying vec3 vPos; void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vPos = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }'
const GRID_FRAG = `
uniform vec3 uMajor; uniform vec3 uMinor; uniform float uOpacity; varying vec3 vPos;
float gridLine(vec2 p, float step) {
  vec2 c = p / step; vec2 g = abs(fract(c - 0.5) - 0.5) / max(fwidth(c), vec2(1e-4));
  return 1.0 - clamp(min(g.x, g.y), 0.0, 1.0);
}
void main() {
  float minor = gridLine(vPos.xz, 0.5); float major = gridLine(vPos.xz, 2.0);
  float fade = 1.0 - smoothstep(3.5, 11.5, length(vPos.xz));
  float line = max(minor * 0.62, major);
  float alpha = line * fade * uOpacity;
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(mix(uMinor, uMajor, major), alpha);
}`

function buildStudioGrid(major: string, minor: string, isDark: boolean): { mesh: THREE.Mesh; mat: THREE.ShaderMaterial } {
  const geo = new THREE.PlaneGeometry(24, 24)
  const mat = new THREE.ShaderMaterial({
    vertexShader: GRID_VERT,
    fragmentShader: GRID_FRAG,
    uniforms: {
      uMajor: { value: new THREE.Color(major) },
      uMinor: { value: new THREE.Color(minor) },
      uOpacity: { value: isDark ? 0.42 : 0.52 },
    },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
  })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.rotation.x = -Math.PI / 2; mesh.position.y = -0.001
  return { mesh, mat }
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
  let dark = initialIsDark; let lowPower = typeof document !== 'undefined' && document.documentElement.dataset.lowPower === 'true'
  const palette = readStudioPalette(dark)

  let bgTexture = buildStudioBackdropTexture(palette.bgCenter, palette.bgEdge)
  const scene = new THREE.Scene()
  scene.background = bgTexture
  scene.fog = new THREE.Fog(palette.bgEdge, 12, 30)

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true })
  const getRenderScale = (w: number, h: number): number => (isHeadless || lowPower ? 1 : (window.devicePixelRatio || 1) >= 1.5 ? Math.min(window.devicePixelRatio || 1, 2) : w * h <= 2_200_000 ? 2 : 1.5)
  let curDpr = getRenderScale(safeW, safeH); let curW = safeW; let curH = safeH
  renderer.setPixelRatio(curDpr); renderer.setSize(safeW, safeH, false); renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = dark ? 1.02 : 1.04

  const pmrem = new THREE.PMREMGenerator(renderer)
  const roomEnv = new RoomEnvironment()
  const envTarget = pmrem.fromScene(roomEnv, 0.055)
  roomEnv.dispose(); pmrem.dispose()
  scene.environment = envTarget.texture
  scene.environmentIntensity = dark ? 0.56 : 0.72

  const hemiLight = new THREE.HemisphereLight('#F7FAFF', dark ? '#14161C' : '#E6E3DC', dark ? 0.58 : 0.85)
  const keyLight = new THREE.DirectionalLight('#FFF7EB', dark ? 1.04 : 1.15)
  keyLight.position.set(5, 9, 6)
  const rimLight = new THREE.DirectionalLight('#C8DDFF', dark ? 0.72 : 0.55)
  rimLight.position.set(-6, 5, -7)
  scene.add(hemiLight, keyLight, rimLight)

  const grid = buildStudioGrid(palette.gridMajor, palette.gridMinor, dark)
  scene.add(grid.mesh)

  const rt = isHeadless ? null : new THREE.WebGLRenderTarget(Math.round(safeW * curDpr), Math.round(safeH * curDpr), { type: THREE.HalfFloatType, samples: 4 })
  const composer = rt ? new EffectComposer(renderer, rt) : null
  const bloomPass = composer ? new UnrealBloomPass(new THREE.Vector2(Math.round(safeW * curDpr), Math.round(safeH * curDpr)), 0.11, 0.32, 1.24) : null
  const smaaPass = composer ? new SMAAPass() : null
  if (composer && bloomPass && smaaPass) {
    bloomPass.enabled = dark; composer.setPixelRatio(curDpr); composer.setSize(safeW, safeH)
    composer.addPass(new RenderPass(scene, camera)); composer.addPass(bloomPass); composer.addPass(new OutputPass()); composer.addPass(smaaPass)
  }
  const renderNow = (): void => { if (composer && !lowPower) composer.render(); else renderer.render(scene, camera) }
  const applySize = (nextW: number, nextH: number, force = false): void => {
    if (nextW < 2 || nextH < 2) return
    const nextDpr = getRenderScale(nextW, nextH); if (!force && nextW === curW && nextH === curH && nextDpr === curDpr) return
    curW = nextW; curH = nextH; curDpr = nextDpr; camera.aspect = nextW / nextH; camera.updateProjectionMatrix()
    renderer.setPixelRatio(nextDpr); renderer.setSize(nextW, nextH, false); composer?.setPixelRatio(nextDpr); composer?.setSize(nextW, nextH)
    bloomPass?.resolution.set(Math.round(nextW * nextDpr), Math.round(nextH * nextDpr)); renderNow()
  }

  const updateGridTheme = (isDark: boolean, next: ReturnType<typeof readStudioPalette>): void => {
    grid.mat.uniforms.uMajor!.value.set(next.gridMajor); grid.mat.uniforms.uMinor!.value.set(next.gridMinor)
    grid.mat.uniforms.uOpacity!.value = isDark ? 0.42 : 0.52
  }
  return {
    scene, renderer,
    setGridVisible: (visible) => { grid.mesh.visible = visible },
    applyTheme: (isDark) => {
      dark = isDark
      const next = readStudioPalette(dark)
      bgTexture.dispose()
      bgTexture = buildStudioBackdropTexture(next.bgCenter, next.bgEdge)
      scene.background = bgTexture
      scene.fog = new THREE.Fog(next.bgEdge, 12, 30)
      renderer.toneMappingExposure = dark ? 1.02 : 1.04
      scene.environmentIntensity = dark ? 0.56 : 0.72
      hemiLight.groundColor.set(dark ? '#14161C' : '#E6E3DC')
      hemiLight.intensity = dark ? 0.58 : 0.85
      keyLight.intensity = dark ? 1.04 : 1.15
      rimLight.intensity = dark ? 0.72 : 0.55
      if (bloomPass) bloomPass.enabled = dark
      updateGridTheme(dark, next)
    },
    applyLowPower: (enabled) => { lowPower = enabled; applySize(curW, curH, true) },
    resize: (nextW, nextH) => applySize(nextW, nextH),
    render: renderNow,
    dispose: () => {
      grid.mesh.geometry.dispose(); grid.mat.dispose()
      bgTexture.dispose()
      composer?.dispose(); rt?.dispose(); envTarget.dispose(); renderer.dispose()
    },
  }
}
