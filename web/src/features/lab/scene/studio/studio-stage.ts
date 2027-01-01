import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { computeStageBgRgb, readStudioPalette } from '@/features/lab/scene/studio/studio-palette'
import type { TThemeMode } from '@/store/workspace-types'

export interface IStudioStage {
  scene: THREE.Scene; renderer: THREE.WebGLRenderer
  setGridVisible: (visible: boolean) => void; applyTheme: (theme: TThemeMode) => void; applyLowPower: (enabled: boolean) => void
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
      uOpacity: { value: isDark ? 0.42 : 0.76 },
    },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
  })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.rotation.x = -Math.PI / 2; mesh.position.y = -0.001
  return { mesh, mat }
}

const BG_TRANSITION_MS = 280

export interface IStudioStageOptions { headlessCapture?: boolean }
export function createStudioStage(canvas: HTMLCanvasElement, camera: THREE.PerspectiveCamera, width: number, height: number, initialTheme: TThemeMode, options?: IStudioStageOptions): IStudioStage {
  const safeW = Math.max(2, width)
  const safeH = Math.max(2, height)
  const isHeadless = Boolean(options?.headlessCapture)
  let activeTheme: TThemeMode = initialTheme; let dark = initialTheme !== 'light'
  let lowPower = typeof document !== 'undefined' && document.documentElement.dataset.lowPower === 'true'
  const palette = readStudioPalette(dark); const initialExposure = dark ? 1.02 : 1.04
  const readBgRgb = (theme: TThemeMode, exposure: number): [number, number, number] => computeStageBgRgb(theme, exposure, !isHeadless && !lowPower)
  const currentBg = new THREE.Color().setRGB(...readBgRgb(initialTheme, initialExposure))
  const startBg = currentBg.clone(); const targetBg = currentBg.clone(); let bgTransitionStart = 0
  const scene = new THREE.Scene(); scene.background = currentBg; scene.fog = new THREE.Fog(currentBg.clone(), 12, 30)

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
  const renderNow = (): void => {
    if (bgTransitionStart > 0) {
      const raw = Math.min(1, (performance.now() - bgTransitionStart) / BG_TRANSITION_MS)
      const eased = 1 - Math.pow(1 - raw, 3)
      currentBg.copy(startBg).lerp(targetBg, eased)
      if (scene.fog instanceof THREE.Fog) scene.fog.color.copy(currentBg)
      if (raw >= 1) bgTransitionStart = 0
    }
    if (composer && !lowPower) composer.render(); else renderer.render(scene, camera)
  }
  const applySize = (nextW: number, nextH: number, force = false): void => {
    if (nextW < 2 || nextH < 2) return
    const nextDpr = getRenderScale(nextW, nextH); if (!force && nextW === curW && nextH === curH && nextDpr === curDpr) return
    curW = nextW; curH = nextH; curDpr = nextDpr; camera.aspect = nextW / nextH; camera.updateProjectionMatrix()
    renderer.setPixelRatio(nextDpr); renderer.setSize(nextW, nextH, false); composer?.setPixelRatio(nextDpr); composer?.setSize(nextW, nextH)
    bloomPass?.resolution.set(Math.round(nextW * nextDpr), Math.round(nextH * nextDpr)); renderNow()
  }

  const updateGridTheme = (isDark: boolean, next: ReturnType<typeof readStudioPalette>): void => {
    grid.mat.uniforms.uMajor!.value.set(next.gridMajor); grid.mat.uniforms.uMinor!.value.set(next.gridMinor)
    grid.mat.uniforms.uOpacity!.value = isDark ? 0.42 : 0.76
  }
  return {
    scene, renderer,
    setGridVisible: (visible) => { grid.mesh.visible = visible },
    applyTheme: (theme) => {
      activeTheme = theme; dark = theme !== 'light'
      const next = readStudioPalette(dark); const exposure = dark ? 1.02 : 1.04
      renderer.toneMappingExposure = exposure
      const [r, g, b] = readBgRgb(theme, exposure)
      const isInstant = isHeadless || lowPower || (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
      if (isInstant) { currentBg.setRGB(r, g, b); targetBg.setRGB(r, g, b); bgTransitionStart = 0; if (scene.fog instanceof THREE.Fog) scene.fog.color.copy(currentBg) }
      else { startBg.copy(currentBg); targetBg.setRGB(r, g, b); bgTransitionStart = performance.now() }
      scene.environmentIntensity = dark ? 0.56 : 0.72
      hemiLight.groundColor.set(dark ? '#14161C' : '#E6E3DC')
      hemiLight.intensity = dark ? 0.58 : 0.85
      keyLight.intensity = dark ? 1.04 : 1.15
      rimLight.intensity = dark ? 0.72 : 0.55
      if (bloomPass) bloomPass.enabled = dark
      updateGridTheme(dark, next)
    },
    applyLowPower: (enabled) => {
      lowPower = enabled
      currentBg.setRGB(...readBgRgb(activeTheme, renderer.toneMappingExposure)); targetBg.copy(currentBg); bgTransitionStart = 0
      if (scene.fog instanceof THREE.Fog) scene.fog.color.copy(currentBg)
      applySize(curW, curH, true)
    },
    resize: (nextW, nextH) => applySize(nextW, nextH),
    render: renderNow,
    dispose: () => {
      grid.mesh.geometry.dispose(); grid.mat.dispose()
      composer?.dispose(); rt?.dispose(); envTarget.dispose(); renderer.dispose()
    },
  }
}
