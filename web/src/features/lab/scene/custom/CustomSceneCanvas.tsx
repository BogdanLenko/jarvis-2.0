import { useEffect, useLayoutEffect, useRef, useState, type FC } from 'react'
import { AlertTriangle, ShieldAlert } from 'lucide-react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { ModelVerifyButton } from '@/features/lab/bars/ModelVerifyButton'
import { extractFiniteMetrics } from '@/features/lab/inspector/scene'
import { buildCustomSceneRig } from '@/features/lab/scene/custom/custom-scene-builder'
import { createCustomPhysicsWorker, type ICustomObservation, type ICustomWorkerMeta, type IVerificationReport, type TCustomWorkerOutput } from '@/features/lab/scene/custom/custom-scene-runtime'
import { ScenePlayerBar } from '@/features/lab/scene/ScenePlayerBar'
import { createStudioStage, type IStudioStage } from '@/features/lab/scene/studio'
import { classifyParamChange, createDvrBuffer, createDvrCursor, paramsEqual, resolveResetParamIds, syncDvrPlayback } from '@/features/lab/scene/timeline'
import { cn, isDarkThemeMode, useT } from '@/lib'
import { useSceneVectorsStore, useWorkspaceStore, type ILabTab, type ISceneManifest, type ISceneTelemetry } from '@/store'

export interface ICustomSceneCanvasProps {
  tab: ILabTab; isActive: boolean; manifest: ISceneManifest; compiledJs: string; verification: IVerificationReport | null
  canvasRef: React.RefObject<HTMLCanvasElement | null>; onExportPng: () => void; isExporting: boolean
}

const readParams = (): Record<string, number> => ({ ...useWorkspaceStore.getState().sceneParams })

export const CustomSceneCanvas: FC<ICustomSceneCanvasProps> = ({
  tab, isActive, manifest, compiledJs, verification, canvasRef, onExportPng, isExporting,
}) => {
  const { t } = useT()
  const containerRef = useRef<HTMLDivElement>(null)
  const theme = useWorkspaceStore((state) => state.theme); const lowPowerMode = useWorkspaceStore((state) => state.lowPowerMode)
  const resetTick = useWorkspaceStore((state) => state.sceneResetTick)
  const clearTrailTick = useWorkspaceStore((state) => state.clearTrailTick)
  const openLabTab = useWorkspaceStore((state) => state.openLabTab)
  const [runtimeError, setRuntimeError] = useState<string | null>(null)
  const [regime, setRegime] = useState<{ level: 'ok' | 'warn' | 'danger'; note: string } | null>(verification?.regime ?? null)
  const dvrRef = useRef(createDvrBuffer<{ obs: ICustomObservation; telemetry: ISceneTelemetry }>())
  const rigRef = useRef<ReturnType<typeof buildCustomSceneRig> | null>(null)
  const stageRef = useRef<IStudioStage | null>(null); const workerRef = useRef<Worker | null>(null)
  const isActiveRef = useRef(isActive); const manifestRef = useRef(manifest); manifestRef.current = manifest; const metaRef = useRef<ICustomWorkerMeta>({})
  const prevResetRef = useRef(resetTick); const prevClearRef = useRef(clearTrailTick); const syncSizeRef = useRef<(() => void) | null>(null)
  const camKey = `${manifest.camera.position.join(',')}|${manifest.camera.target.join(',')}`

  useLayoutEffect(() => { isActiveRef.current = isActive }, [isActive])
  useEffect(() => { if (isActive) { syncSizeRef.current?.(); useSceneVectorsStore.getState().setResetParamIds(resolveResetParamIds(manifestRef.current, metaRef.current)) } }, [isActive, manifest])
  useEffect(() => {
    const isClearBump = clearTrailTick !== prevClearRef.current; prevClearRef.current = clearTrailTick
    if (isClearBump && isActiveRef.current) rigRef.current?.clearTrails()
  }, [clearTrailTick])
  useEffect(() => { const isDark = isDarkThemeMode(theme); stageRef.current?.applyTheme(theme); rigRef.current?.applyTheme(isDark) }, [theme])
  useEffect(() => { stageRef.current?.applyLowPower(lowPowerMode) }, [lowPowerMode])
  useEffect(() => {
    if (!isActive) return
    useWorkspaceStore.getState().setSceneRuntimeError(runtimeError)
    return () => { useWorkspaceStore.getState().setSceneRuntimeError(null) }
  }, [isActive, runtimeError])
  useEffect(() => {
    const isResetBump = resetTick !== prevResetRef.current; prevResetRef.current = resetTick
    if (!isResetBump || !isActiveRef.current) return
    rigRef.current?.clearTrails(); dvrRef.current.clear(); workerRef.current?.postMessage({ type: 'reset', params: readParams() })
  }, [resetTick])

  useEffect(() => {
    const container = containerRef.current; const canvas = canvasRef.current
    if (!container || !canvas || !compiledJs) return
    const initialTheme = useWorkspaceStore.getState().theme; const m = manifestRef.current
    const camera = new THREE.PerspectiveCamera(42, container.clientWidth / Math.max(1, container.clientHeight), 0.1, 100); camera.position.set(...m.camera.position)
    const stage = createStudioStage(canvas, camera, container.clientWidth, container.clientHeight, initialTheme); stageRef.current = stage
    const controls = new OrbitControls(camera, canvas); controls.enableDamping = true; controls.target.set(...m.camera.target); controls.update()
    const rig = buildCustomSceneRig(); rigRef.current = rig; stage.scene.add(rig.group)
    const syncSize = (): void => { stage.resize(container.clientWidth, container.clientHeight) }
    syncSizeRef.current = syncSize; const resizeObserver = new ResizeObserver(syncSize); resizeObserver.observe(container)

    const { worker, dispose } = createCustomPhysicsWorker(compiledJs)
    workerRef.current = worker; setRuntimeError(null)
    const dvr = dvrRef.current; dvr.clear(); const cursor = createDvrCursor(useWorkspaceStore.getState().sceneTimeline.jumpLiveTick)
    let isReady = false; let isStepping = false; let meta: ICustomWorkerMeta = {}
    let lastParams: Record<string, number> = {}; let lastObs: ICustomObservation | null = null; let simT = 0
    let lastPush = 0; let lastTime = performance.now(); let rafId = 0; let lastRewoundT = -1

    worker.onmessage = (event: MessageEvent<TCustomWorkerOutput>) => {
      const msg = event.data
      if (msg.type === 'ready') { meta = msg.meta; metaRef.current = msg.meta; isReady = true; const nextParams = readParams(); lastParams = nextParams; if (isActiveRef.current) useSceneVectorsStore.getState().setResetParamIds(resolveResetParamIds(manifestRef.current, msg.meta)); worker.postMessage({ type: 'init', params: nextParams }) }
      else if (msg.type === 'frame') {
        isStepping = false; lastObs = msg.obs; simT = msg.simT; const tel: ISceneTelemetry = { t: simT, metrics: extractFiniteMetrics(msg.obs.metrics) }; dvr.record(simT, { obs: msg.obs, telemetry: tel }); const now = performance.now()
        if (isActiveRef.current && cursor.isLive && !useWorkspaceStore.getState().sceneTimeline.isScrubbing && now - lastPush > 120) {
          lastPush = now; if (msg.obs.regime) setRegime(msg.obs.regime); const st = useWorkspaceStore.getState(); const r = dvr.range(); st.setSceneTelemetry(tel); st.setSceneTimeline({ minT: r.minT, maxT: r.maxT, currentT: r.maxT, isLive: true })
        }
      } else if (msg.type === 'error') { isStepping = false; setRuntimeError(msg.message) }
    }
    worker.onerror = (err) => { isStepping = false; setRuntimeError(err.message || 'Worker crashed') }

    const loop = (now: number): void => {
      rafId = requestAnimationFrame(loop)
      if (!isActiveRef.current) { lastTime = now; return }
      const dt = Math.min(0.04, (now - lastTime) / 1000); lastTime = now
      const store = useWorkspaceStore.getState(); const params = readParams(); stage.setGridVisible(store.sceneElements.grid)
      if (isReady && !isStepping && !paramsEqual(lastParams, params)) {
        const action = classifyParamChange(lastParams, params, manifestRef.current, meta)
        const prevParams = lastParams; lastParams = params; cursor.isLive = true
        if (action === 'reset') { rig.clearTrails(); dvr.clear(); isStepping = true; worker.postMessage({ type: 'reset', params }) }
        else if (action === 'adapt') { isStepping = true; worker.postMessage({ type: 'adapt', prevParams, params }) }
      }
      const rewound = syncDvrPlayback(dvr, cursor, dt, params.speed ?? 1, store.scenePlaying, now)
      if (rewound) {
        rig.applyVisibility(store.sceneElements, store.sceneToggles.showTrajectory ?? true, store.sceneToggles.showVectors ?? true)
        rig.update(rewound.data.obs, rewound.t, store.keepFullTrail, store.trailSeconds, false)
        if (rewound.t !== lastRewoundT && (now - lastPush > 35 || !store.sceneTimeline.isScrubbing)) { lastRewoundT = rewound.t; lastPush = now; store.setSceneTelemetry(rewound.data.telemetry) }
      } else {
        if (isReady && !isStepping) { isStepping = true; worker.postMessage({ type: 'step', params, dt: dt * Math.max(0.1, params.speed ?? 1), playing: store.scenePlaying }) }
        if (lastObs) { rig.applyVisibility(store.sceneElements, store.sceneToggles.showTrajectory ?? true, store.sceneToggles.showVectors ?? true); rig.update(lastObs, simT, store.keepFullTrail, store.trailSeconds, true) }
      }
      controls.update(); stage.render()
    }
    rafId = requestAnimationFrame(loop)
    return () => { cancelAnimationFrame(rafId); resizeObserver.disconnect(); syncSizeRef.current = null; dispose(); controls.dispose(); rig.dispose(); stage.dispose(); useSceneVectorsStore.getState().resetSceneVectors(); workerRef.current = null; rigRef.current = null; stageRef.current = null }
  }, [compiledJs, camKey, canvasRef])

  const status = runtimeError ? 'fail' : verification?.status ?? 'warn'
  const failedCount = verification?.checks.filter((check) => check.severity === 'fail').length ?? 0
  const openLogicTab = (): void => openLabTab({ id: `logic:${tab.project ?? 'global'}:${tab.path}`, title: `${t('lab.modelLogic')}: ${manifest.title}`, kind: 'logic', ext: 'logic', scope: tab.scope, ...(tab.project ? { project: tab.project } : {}), path: tab.path, sourceKind: 'scene' })

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-hidden">
      <canvas ref={canvasRef} className="block h-full w-full" />
      <div className="absolute left-3 top-3 flex flex-wrap items-center gap-2">
        <ModelVerifyButton status={status} onClick={openLogicTab} />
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
