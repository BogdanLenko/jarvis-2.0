import { useEffect, useLayoutEffect, useRef, useState, type FC } from 'react'
import { AlertTriangle, BookOpen, ShieldAlert } from 'lucide-react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { buildCustomSceneRig } from '@/features/lab/scene/custom/custom-scene-builder'
import { createCustomPhysicsWorker, type ICustomObservation, type ICustomWorkerMeta, type IVerificationReport, type TCustomWorkerOutput } from '@/features/lab/scene/custom/custom-scene-runtime'
import { readScenePalette } from '@/features/lab/scene/engine'
import { ScenePlayerBar } from '@/features/lab/scene/ScenePlayerBar'
import { cn, useT } from '@/lib'
import { useWorkspaceStore, type ILabTab, type ISceneManifest } from '@/store'

export interface ICustomSceneCanvasProps {
  tab: ILabTab; isActive: boolean; manifest: ISceneManifest; compiledJs: string; verification: IVerificationReport | null
  canvasRef: React.RefObject<HTMLCanvasElement | null>; onExportPng: () => void; isExporting: boolean
}

const DEFAULT_LIVE_PARAMS = new Set(['speed', 'damping', 'gamma'])
const readParams = (): Record<string, number> => ({ ...useWorkspaceStore.getState().sceneParams })
function makeParamSig(params: Record<string, number>, manifest: ISceneManifest, structural?: string[]): string {
  const hasFlag = manifest.params.some((item) => typeof item.resetsTrajectory === 'boolean')
  const keys = hasFlag
    ? manifest.params.filter((item) => item.resetsTrajectory).map((item) => item.id)
    : structural ?? Object.keys(params).filter((key) => !DEFAULT_LIVE_PARAMS.has(key)).sort()
  return keys.map((key) => `${key}:${(params[key] ?? 0).toFixed(4)}`).join('|')
}

export const CustomSceneCanvas: FC<ICustomSceneCanvasProps> = ({
  tab, isActive, manifest, compiledJs, verification, canvasRef, onExportPng, isExporting,
}) => {
  const { t } = useT()
  const containerRef = useRef<HTMLDivElement>(null)
  const theme = useWorkspaceStore((state) => state.theme)
  const resetTick = useWorkspaceStore((state) => state.sceneResetTick)
  const clearTrailTick = useWorkspaceStore((state) => state.clearTrailTick)
  const openLabTab = useWorkspaceStore((state) => state.openLabTab)
  const [runtimeError, setRuntimeError] = useState<string | null>(null)
  const [regime, setRegime] = useState<{ level: 'ok' | 'warn' | 'danger'; note: string } | null>(verification?.regime ?? null)
  const rigRef = useRef<ReturnType<typeof buildCustomSceneRig> | null>(null)
  const sceneRef = useRef<THREE.Scene | null>(null); const workerRef = useRef<Worker | null>(null)
  const isActiveRef = useRef(isActive); const manifestRef = useRef(manifest); manifestRef.current = manifest
  const prevResetRef = useRef(resetTick); const prevClearRef = useRef(clearTrailTick); const syncSizeRef = useRef<(() => void) | null>(null)
  const camKey = `${manifest.camera.position.join(',')}|${manifest.camera.target.join(',')}`

  useLayoutEffect(() => { isActiveRef.current = isActive }, [isActive])
  useEffect(() => { if (isActive) syncSizeRef.current?.() }, [isActive])
  useEffect(() => {
    const isClearBump = clearTrailTick !== prevClearRef.current; prevClearRef.current = clearTrailTick
    if (isClearBump && isActiveRef.current) rigRef.current?.clearTrails()
  }, [clearTrailTick])
  useEffect(() => { if (sceneRef.current) sceneRef.current.background = new THREE.Color(readScenePalette().bg) }, [theme])
  useEffect(() => {
    if (!isActive) return
    useWorkspaceStore.getState().setSceneRuntimeError(runtimeError)
    return () => { useWorkspaceStore.getState().setSceneRuntimeError(null) }
  }, [isActive, runtimeError])
  useEffect(() => {
    const isResetBump = resetTick !== prevResetRef.current; prevResetRef.current = resetTick
    if (!isResetBump || !isActiveRef.current) return
    rigRef.current?.clearTrails(); workerRef.current?.postMessage({ type: 'reset', params: readParams() })
  }, [resetTick])

  useEffect(() => {
    const container = containerRef.current; const canvas = canvasRef.current
    if (!container || !canvas || !compiledJs) return
    const palette = readScenePalette(); const scene = new THREE.Scene(); scene.background = new THREE.Color(palette.bg); sceneRef.current = scene
    const m = manifestRef.current
    const camera = new THREE.PerspectiveCamera(42, container.clientWidth / Math.max(1, container.clientHeight), 0.1, 100); camera.position.set(...m.camera.position)
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true }); renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); renderer.setSize(container.clientWidth, container.clientHeight, false)
    const controls = new OrbitControls(camera, canvas); controls.enableDamping = true; controls.target.set(...m.camera.target); controls.update()
    scene.add(new THREE.AmbientLight('#FFFFFF', 0.72)); const keyLight = new THREE.DirectionalLight('#FFFFFF', 0.9); keyLight.position.set(5, 8, 6); scene.add(keyLight)
    const grid = new THREE.GridHelper(10, 20, palette.gridMajor, palette.gridMinor); scene.add(grid)
    const rig = buildCustomSceneRig(); rigRef.current = rig; scene.add(rig.group)
    const syncSize = (): void => {
      const w = container.clientWidth; const h = container.clientHeight
      if (w < 2 || h < 2) return
      camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.setSize(w, h, false)
    }
    syncSizeRef.current = syncSize; const resizeObserver = new ResizeObserver(syncSize); resizeObserver.observe(container)

    const { worker, dispose } = createCustomPhysicsWorker(compiledJs)
    workerRef.current = worker; setRuntimeError(null)
    let isReady = false; let isStepping = false; let meta: ICustomWorkerMeta = {}
    let lastSig = ''; let lastObs: ICustomObservation | null = null; let simT = 0
    let lastPush = 0; let lastTime = performance.now(); let rafId = 0

    worker.onmessage = (event: MessageEvent<TCustomWorkerOutput>) => {
      const msg = event.data
      if (msg.type === 'ready') {
        meta = msg.meta; isReady = true
        const p = readParams(); lastSig = makeParamSig(p, manifestRef.current, meta.structuralParams)
        worker.postMessage({ type: 'init', params: p })
      } else if (msg.type === 'frame') {
        isStepping = false; lastObs = msg.obs; simT = msg.simT
        const now = performance.now()
        if (isActiveRef.current && now - lastPush > 120) {
          lastPush = now; if (msg.obs.regime) setRegime(msg.obs.regime)
          const b0 = msg.obs.bodies[0]
          useWorkspaceStore.getState().setSceneTelemetry({ t: simT, x: b0?.x ?? 0, z: b0?.z ?? 0, vx: b0?.vx ?? 0, vy: b0?.vy ?? 0, vz: b0?.vz ?? 0, ek: msg.obs.metrics.ek ?? msg.obs.metrics.E_k ?? 0, ep: msg.obs.metrics.ep ?? msg.obs.metrics.E_p ?? 0, lx: msg.obs.metrics.lx ?? 0, lz: msg.obs.metrics.lz ?? 0, maxAngleDeg: msg.obs.metrics.maxAngleDeg ?? 0 })
        }
      } else if (msg.type === 'error') { isStepping = false; setRuntimeError(msg.message) }
    }
    worker.onerror = (err) => { isStepping = false; setRuntimeError(err.message || 'Worker crashed') }

    const loop = (now: number): void => {
      rafId = requestAnimationFrame(loop)
      if (!isActiveRef.current) { lastTime = now; return }
      const dt = Math.min(0.04, (now - lastTime) / 1000); lastTime = now
      const store = useWorkspaceStore.getState(); const params = readParams()
      if (isReady && !isStepping) {
        const sig = makeParamSig(params, manifestRef.current, meta.structuralParams)
        if (sig !== lastSig) { lastSig = sig; rig.clearTrails(); isStepping = true; worker.postMessage({ type: 'reset', params }) }
        else { isStepping = true; worker.postMessage({ type: 'step', params, dt: dt * Math.max(0.1, params.speed ?? 1), playing: store.scenePlaying }) }
      }
      grid.visible = store.sceneElements.grid
      if (lastObs) { rig.applyVisibility(store.sceneElements, store.sceneToggles.showTrajectory ?? true, store.sceneToggles.showVectors ?? true); rig.update(lastObs, simT, store.keepFullTrail, store.trailSeconds) }
      controls.update(); renderer.render(scene, camera)
    }
    rafId = requestAnimationFrame(loop)
    return () => { cancelAnimationFrame(rafId); resizeObserver.disconnect(); syncSizeRef.current = null; dispose(); controls.dispose(); rig.dispose(); renderer.dispose(); workerRef.current = null; rigRef.current = null; sceneRef.current = null }
  }, [compiledJs, camKey, canvasRef])

  const status = runtimeError ? 'fail' : verification?.status ?? 'warn'
  const failedCount = verification?.checks.filter((check) => check.severity === 'fail').length ?? 0
  const openLogicTab = (): void => openLabTab({ id: `logic:${tab.project ?? 'global'}:${tab.path}`, title: `${t('lab.modelLogic')}: ${manifest.title}`, kind: 'logic', ext: 'logic', scope: tab.scope, ...(tab.project ? { project: tab.project } : {}), path: tab.path, sourceKind: 'scene' })

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-hidden">
      <canvas ref={canvasRef} className="block h-full w-full" />
      <div className="absolute left-4 top-4 flex flex-wrap items-center gap-2">
        <button type="button" onClick={openLogicTab} className="inline-flex h-9 items-center gap-2 rounded-full border border-hairline bg-surface/90 px-4 text-xs font-medium text-ink shadow-soft backdrop-blur transition-colors hover:border-hairline-strong hover:bg-surface">
          <span className={cn('h-2 w-2 rounded-full', status === 'pass' ? 'bg-sage' : status === 'warn' ? 'bg-amber' : 'bg-coral')} aria-hidden="true" />
          <BookOpen size={14} className="text-slate" aria-hidden="true" /><span>{t('lab.modelLogic')}</span>
        </button>
        {regime && regime.level !== 'ok' && (
          <div className={cn('inline-flex h-9 items-center gap-2 rounded-full border px-3 text-xs font-medium shadow-soft backdrop-blur', regime.level === 'danger' ? 'border-coral/40 bg-coral-soft text-coral' : 'border-amber/40 bg-amber-soft text-amber')}>
            <AlertTriangle size={14} aria-hidden="true" /><span>{regime.note}</span>
          </div>
        )}
      </div>
      {(runtimeError || failedCount > 0) && (
        <div role="alert" className="absolute left-1/2 top-16 flex max-w-xl -translate-x-1/2 items-center gap-3 rounded-2xl border border-coral/40 bg-coral-soft px-4 py-2 text-xs font-medium text-coral shadow-soft backdrop-blur">
          <ShieldAlert size={16} className="shrink-0" aria-hidden="true" /><span className="truncate">{runtimeError ?? `${t('logic.failedBanner')} (${failedCount})`}</span>
          <button type="button" onClick={openLogicTab} className="shrink-0 underline underline-offset-2">{t('logic.openReport')}</button>
        </div>
      )}
      <ScenePlayerBar onExportPng={onExportPng} isExporting={isExporting} />
    </div>
  )
}
