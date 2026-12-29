import * as THREE from 'three'
import type { ICaptureBundle, ICaptureDriver } from '@/features/lab/capture/capture-types'
import { buildCustomSceneRig } from '@/features/lab/scene/custom/custom-scene-builder'
import type { ICustomObservation } from '@/features/lab/scene/custom/custom-scene-runtime'
import {
  buildBlackburnRig, createInitialBlackburnState, readScenePalette, sampleBlackburn, stepBlackburnRk4,
  type IBlackburnParams,
} from '@/features/lab/scene/engine'
import { computeAutoView2d, drawHybrid2dFrame, type IHybrid2dObservation } from '@/features/lab/scene/hybrid2d/renderer'
import type { TSceneElementId } from '@/store'

const ALL_ELEMENTS: Record<TSceneElementId, boolean> = {
  grid: true, frame: true, strings: true, knot: true, bob: true, shadow: true, trail: true, vectors: true,
}
const ALL_FORCES = { gravity: true, normal: true, tension: true, friction: true, spring: true, external: true }
const MAX_TRAIL_2D = 160
const WARMUP_DT = 1 / 60

interface IPhysicsModule<TObs> {
  meta?: { substeps?: number }
  init?: (params: Record<string, number>) => unknown
  step?: (state: unknown, params: Record<string, number>, dt: number) => unknown
  observe?: (state: unknown, params: Record<string, number>) => TObs
}

function mergeParams(bundle: ICaptureBundle): Record<string, number> {
  const out: Record<string, number> = {}
  for (const spec of bundle.manifest.params) out[spec.id] = spec.value
  for (const [k, v] of Object.entries(bundle.state ?? {})) if (typeof v === 'number' && Number.isFinite(v)) out[k] = v
  for (const [k, v] of Object.entries(bundle.params ?? {})) if (Number.isFinite(v)) out[k] = v
  return out
}

async function importPhysicsModule<TObs>(compiledJs: string): Promise<{ mod: IPhysicsModule<TObs>; revoke: () => void }> {
  const url = URL.createObjectURL(new Blob([compiledJs], { type: 'text/javascript' }))
  try {
    const mod = (await import(/* @vite-ignore */ url)) as IPhysicsModule<TObs>
    if (typeof mod.init !== 'function' || typeof mod.step !== 'function' || typeof mod.observe !== 'function') {
      throw new Error('physics module must export init, step, observe')
    }
    return { mod, revoke: () => URL.revokeObjectURL(url) }
  } catch (err) {
    URL.revokeObjectURL(url)
    throw err
  }
}

function setupThree(canvas: HTMLCanvasElement, bundle: ICaptureBundle) {
  const palette = readScenePalette(); const scene = new THREE.Scene(); scene.background = new THREE.Color(palette.bg)
  const camera = new THREE.PerspectiveCamera(42, bundle.width / Math.max(1, bundle.height), 0.1, 100)
  camera.position.set(...(bundle.camera?.position ?? bundle.manifest.camera.position)); camera.lookAt(...(bundle.camera?.target ?? bundle.manifest.camera.target))
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true }); renderer.setPixelRatio(1); renderer.setSize(bundle.width, bundle.height, false)
  scene.add(new THREE.AmbientLight('#FFFFFF', 0.72)); const keyLight = new THREE.DirectionalLight('#FFFFFF', 0.9); keyLight.position.set(5, 8, 6); scene.add(keyLight)
  scene.add(new THREE.GridHelper(10, 20, palette.gridMajor, palette.gridMinor))
  return { palette, scene, camera, renderer }
}

function warmupSteps(atSec: number, stepFn: (dt: number) => void): number {
  const total = Math.max(0, Math.round(atSec / WARMUP_DT))
  for (let i = 0; i < total; i++) stepFn(WARMUP_DT)
  return total * WARMUP_DT
}

export async function bootCaptureDriver(canvas: HTMLCanvasElement, bundle: ICaptureBundle): Promise<{ driver: ICaptureDriver; dispose: () => void }> {
  canvas.width = bundle.width; canvas.height = bundle.height
  const params = mergeParams(bundle); const engine = bundle.manifest.engine

  if (engine === 'hybrid2d') {
    const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('2D canvas context unavailable')
    if (!bundle.compiledJs) throw new Error('Missing compiled physics2d.ts')
    const { mod, revoke } = await importPhysicsModule<IHybrid2dObservation>(bundle.compiledJs)
    const substeps = Math.max(1, Math.min(8, mod.meta?.substeps ?? 4))
    const trails = new Map<string, Array<[number, number]>>(); let state = mod.init!(params)
    const recordTrails = (obs: IHybrid2dObservation): void => {
      for (const b of obs.bodies) { if (!b.trail) continue; const arr = trails.get(b.id) ?? []; arr.push([b.x, b.y]); if (arr.length > MAX_TRAIL_2D) arr.shift(); trails.set(b.id, arr) }
    }
    const stepOnce = (dt: number): void => { const h = dt / substeps; for (let i = 0; i < substeps; i++) state = mod.step!(state, params, h); recordTrails(mod.observe!(state, params)) }
    let simT = warmupSteps(bundle.atSec, stepOnce)
    return {
      driver: {
        advance: (dt: number) => {
          if (dt > 0) { stepOnce(dt); simT += dt }
          const obs = mod.observe!(state, params); if (dt <= 0) recordTrails(obs)
          ctx.setTransform(1, 0, 0, 1, 0, 0)
          drawHybrid2dFrame(ctx, bundle.width, bundle.height, computeAutoView2d(obs, bundle.width, bundle.height), obs, { showGrid: true, showTrail: true, showVectors: true, visibleForces: ALL_FORCES, trails })
          return canvas.toDataURL('image/png')
        },
        info: () => ({ width: bundle.width, height: bundle.height, simT }),
      },
      dispose: revoke,
    }
  }

  if (engine === 'custom') {
    if (!bundle.compiledJs) throw new Error('Missing compiled physics.ts')
    const { mod, revoke } = await importPhysicsModule<ICustomObservation>(bundle.compiledJs)
    const substeps = Math.max(1, Math.min(8, mod.meta?.substeps ?? 3))
    const { scene, camera, renderer } = setupThree(canvas, bundle)
    const rig = buildCustomSceneRig(); rig.applyVisibility(ALL_ELEMENTS, true, true); scene.add(rig.group)
    let state = mod.init!(params)
    const stepOnce = (dt: number): void => { const h = dt / substeps; for (let i = 0; i < substeps; i++) state = mod.step!(state, params, h) }
    let simT = warmupSteps(bundle.atSec, stepOnce)
    if (bundle.atSec > 0) rig.update(mod.observe!(state, params), simT, true, 60)
    return {
      driver: {
        advance: (dt: number) => {
          if (dt > 0) { stepOnce(dt); simT += dt }
          rig.update(mod.observe!(state, params), simT, true, 60); renderer.render(scene, camera)
          return canvas.toDataURL('image/png')
        },
        info: () => ({ width: bundle.width, height: bundle.height, simT }),
      },
      dispose: () => { rig.dispose(); renderer.dispose(); revoke() },
    }
  }

  const bp: IBlackburnParams = { ratio: params.ratio ?? 1.5, speed: params.speed ?? 1, damping: params.damping ?? 0.005, gravity: params.gravity ?? 9.81, noise: params.noise ?? 0, mass: params.mass ?? 1.2, phase: params.phase ?? 45 }
  const { palette, scene, camera, renderer } = setupThree(canvas, bundle)
  const rig = buildBlackburnRig(palette); rig.applyVisibility(ALL_ELEMENTS, true, true); scene.add(rig.group)
  let state = createInitialBlackburnState(bp)
  const stepOnce = (dt: number): void => { for (let i = 0; i < 3; i++) state = stepBlackburnRk4(state, bp, dt / 3) }
  warmupSteps(bundle.atSec, stepOnce)
  return {
    driver: {
      advance: (dt: number) => { if (dt > 0) stepOnce(dt); rig.update(sampleBlackburn(state, bp), state.t, true, 60, bp.ratio < 1); renderer.render(scene, camera); return canvas.toDataURL('image/png') },
      info: () => ({ width: bundle.width, height: bundle.height, simT: state.t }),
    },
    dispose: () => { renderer.dispose() },
  }
}
