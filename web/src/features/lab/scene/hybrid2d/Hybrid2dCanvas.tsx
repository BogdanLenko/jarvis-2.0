import { useEffect, useLayoutEffect, useRef, useState, type FC } from 'react'
import { extractFiniteMetrics } from '@/features/lab/inspector/scene'
import type { IVerificationReport } from '@/features/lab/scene/custom'
import { Hybrid2dHud } from '@/features/lab/scene/hybrid2d/Hybrid2dHud'
import { Hybrid2dMiniCharts } from '@/features/lab/scene/hybrid2d/Hybrid2dMiniCharts'
import {
  computeAutoView2d, createHybrid2dGestureHandlers, createHybrid2dWorker, drawHybrid2dFrame,
  type IHybrid2dGestureHandlers, type IHybrid2dHistoryPoint, type IHybrid2dObservation,
  type IHybrid2dWorkerMeta, type IView2d, type TForceKind, type THybrid2dWorkerOutput,
} from '@/features/lab/scene/hybrid2d/renderer'
import { ScenePlayerBar } from '@/features/lab/scene/ScenePlayerBar'
import { classifyParamChange, createDvrBuffer, createDvrCursor, paramsEqual, resolveResetParamIds, syncDvrPlayback } from '@/features/lab/scene/timeline'
import { useT } from '@/lib'
import { useSceneVectorsStore, useWorkspaceStore, type ILabTab, type ISceneManifest, type ISceneTelemetry } from '@/store'

export interface IHybrid2dCanvasProps {
  tab: ILabTab; isActive: boolean; manifest: ISceneManifest; compiledJs: string
  verification: IVerificationReport | null; canvasRef: React.RefObject<HTMLCanvasElement | null>
  onExportPng: () => void; isExporting: boolean
}

const MAX_HIST = 220; const MAX_TRAIL = 160
const readParams = (): Record<string, number> => ({ ...useWorkspaceStore.getState().sceneParams })

export const Hybrid2dCanvas: FC<IHybrid2dCanvasProps> = ({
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
  const [history, setHistory] = useState<IHybrid2dHistoryPoint[]>([])
  const [phases, setPhases] = useState<Record<string, string>>({})
  const [visibleForces, setVisibleForces] = useState<Record<TForceKind, boolean>>({ gravity: true, normal: true, tension: true, friction: true, spring: true, external: true })

  const isActiveRef = useRef(isActive); const manifestRef = useRef(manifest); manifestRef.current = manifest; const metaRef = useRef<IHybrid2dWorkerMeta>({}); const themeRef = useRef(theme); themeRef.current = theme
  const forcesRef = useRef(visibleForces); forcesRef.current = visibleForces
  const workerRef = useRef<Worker | null>(null); const trailsRef = useRef(new Map<string, Array<[number, number]>>())
  const viewOverrideRef = useRef<IView2d | null>(null); const lastViewRef = useRef<IView2d>({ cx: 0, cy: 1.5, scale: 80 })
  const gesturesRef = useRef<IHybrid2dGestureHandlers | null>(null)
  if (!gesturesRef.current) {
    gesturesRef.current = createHybrid2dGestureHandlers(
      () => containerRef.current?.getBoundingClientRect(),
      () => viewOverrideRef.current ?? lastViewRef.current,
      (view) => { viewOverrideRef.current = view },
      () => { viewOverrideRef.current = null },
    )
  }
  const prevResetRef = useRef(resetTick); const prevClearRef = useRef(clearTrailTick); const syncSizeRef = useRef<(() => void) | null>(null)
  const dvrRef = useRef(createDvrBuffer<{ obs: IHybrid2dObservation; telemetry: ISceneTelemetry; trails: Map<string, Array<[number, number]>> }>(500, 0.05))
  const histRef = useRef<IHybrid2dHistoryPoint[]>([])

  useLayoutEffect(() => { isActiveRef.current = isActive }, [isActive])
  useEffect(() => { if (isActive) { syncSizeRef.current?.(); useSceneVectorsStore.getState().setResetParamIds(resolveResetParamIds(manifestRef.current, metaRef.current)) } }, [isActive, manifest])
  useEffect(() => {
    if (!isActive) return
    useWorkspaceStore.getState().setSceneRuntimeError(runtimeError)
    return () => { useWorkspaceStore.getState().setSceneRuntimeError(null) }
  }, [isActive, runtimeError])
  useEffect(() => { const bumped = clearTrailTick !== prevClearRef.current; prevClearRef.current = clearTrailTick; if (bumped && isActiveRef.current) trailsRef.current.clear() }, [clearTrailTick])
  useEffect(() => { const bumped = resetTick !== prevResetRef.current; prevResetRef.current = resetTick; if (!bumped || !isActiveRef.current) return; trailsRef.current.clear(); dvrRef.current.clear(); histRef.current = []; setHistory([]); workerRef.current?.postMessage({ type: 'reset', params: readParams() }) }, [resetTick])

  useEffect(() => {
    const container = containerRef.current; const canvas = canvasRef.current
    if (!container || !canvas || !compiledJs) return
    const ctx = canvas.getContext('2d'); if (!ctx) return
    let width = 1; let height = 1; let lastObs: IHybrid2dObservation | null = null; let lastTrails = trailsRef.current
    const drawObs = (obs: IHybrid2dObservation, trails: Map<string, Array<[number, number]>>): void => {
      const st = useWorkspaceStore.getState(); const view = viewOverrideRef.current ?? computeAutoView2d(obs, width, height)
      lastViewRef.current = view
      drawHybrid2dFrame(ctx, width, height, view, obs, { showGrid: st.sceneElements.grid, showTrail: st.sceneToggles.showTrajectory ?? true, showVectors: st.sceneToggles.showVectors ?? true, visibleForces: forcesRef.current, trails })
    }
    const syncSize = (): void => {
      const w = container.clientWidth; const h = container.clientHeight; if (w < 2 || h < 2) return
      const dpr = Math.min(window.devicePixelRatio || 1, 2); width = w; height = h; canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); if (lastObs) drawObs(lastObs, lastTrails)
    }
    syncSizeRef.current = syncSize; syncSize()
    const resizeObserver = new ResizeObserver(syncSize); resizeObserver.observe(container)

    const { worker, dispose } = createHybrid2dWorker(compiledJs)
    workerRef.current = worker; setRuntimeError(null)
    const dvr = dvrRef.current; dvr.clear(); const cursor = createDvrCursor(useWorkspaceStore.getState().sceneTimeline.jumpLiveTick)
    let isReady = false; let isStepping = false; let meta: IHybrid2dWorkerMeta = {}
    let lastParams: Record<string, number> = {}; let simT = 0; let lastPush = 0; let lastTime = performance.now(); let rafId = 0; let lastRewoundT = -1
    const cloneTrails = (): Map<string, Array<[number, number]>> => { const map = new Map<string, Array<[number, number]>>(); for (const [key, val] of trailsRef.current) map.set(key, val.slice()); return map }

    worker.onmessage = (event: MessageEvent<THybrid2dWorkerOutput>) => {
      const msg = event.data
      if (msg.type === 'ready') { meta = msg.meta; metaRef.current = msg.meta; isReady = true; const nextParams = readParams(); lastParams = nextParams; if (isActiveRef.current) useSceneVectorsStore.getState().setResetParamIds(resolveResetParamIds(manifestRef.current, msg.meta)); worker.postMessage({ type: 'init', params: nextParams }) }
      else if (msg.type === 'frame') {
        isStepping = false; lastObs = msg.obs; lastTrails = trailsRef.current; simT = msg.simT
        for (const b of msg.obs.bodies) { if (!b.trail) continue; const arr = trailsRef.current.get(b.id) ?? []; arr.push([b.x, b.y]); if (arr.length > MAX_TRAIL) arr.shift(); trailsRef.current.set(b.id, arr) }
        const tel: ISceneTelemetry = { t: simT, metrics: extractFiniteMetrics(msg.obs.metrics) }
        dvr.record(simT, { obs: msg.obs, telemetry: tel, trails: cloneTrails() })
        const now = performance.now()
        if (isActiveRef.current && cursor.isLive && !useWorkspaceStore.getState().sceneTimeline.isScrubbing && now - lastPush > 120) {
          lastPush = now; if (msg.obs.regime) setRegime(msg.obs.regime); if (msg.obs.phases) setPhases(msg.obs.phases)
          const b0 = msg.obs.bodies.find((b) => !b.fixed) ?? msg.obs.bodies[0]
          const speed = Math.hypot(b0?.vx ?? 0, b0?.vy ?? 0); const tension = Math.max(0, ...(msg.obs.constraints ?? []).map((c) => c.tension ?? 0))
          const ek = tel.metrics.ek ?? tel.metrics.E_k ?? 0; const ep = tel.metrics.ep ?? tel.metrics.E_p ?? 0
          histRef.current = [...histRef.current.slice(-(MAX_HIST - 1)), { t: simT, speed, tension, ek, ep }]; setHistory(histRef.current)
          const st = useWorkspaceStore.getState(); const r = dvr.range()
          st.setSceneTelemetry(tel); st.setSceneTimeline({ minT: r.minT, maxT: r.maxT, currentT: r.maxT, isLive: true })
        }
      } else if (msg.type === 'error') { isStepping = false; setRuntimeError(msg.message) }
    }
    worker.onerror = (err) => { isStepping = false; setRuntimeError(err.message || 'Worker crashed') }

    const loop = (now: number): void => {
      rafId = requestAnimationFrame(loop)
      if (!isActiveRef.current) { lastTime = now; return }
      const dt = Math.min(0.04, (now - lastTime) / 1000); lastTime = now
      const store = useWorkspaceStore.getState(); const params = readParams()
      if (isReady && !isStepping && !paramsEqual(lastParams, params)) {
        const action = classifyParamChange(lastParams, params, manifestRef.current, meta)
        const prevParams = lastParams; lastParams = params; cursor.isLive = true
        if (action === 'reset') { trailsRef.current.clear(); dvr.clear(); histRef.current = []; setHistory([]); isStepping = true; worker.postMessage({ type: 'reset', params }) }
        else if (action === 'adapt') { isStepping = true; worker.postMessage({ type: 'adapt', prevParams, params }) }
      }
      const rewound = syncDvrPlayback(dvr, cursor, dt, params.speed ?? 1, store.scenePlaying, now)
      if (rewound) { lastObs = rewound.data.obs; lastTrails = rewound.data.trails; drawObs(rewound.data.obs, rewound.data.trails); if (rewound.t !== lastRewoundT && (now - lastPush > 35 || !store.sceneTimeline.isScrubbing)) { lastRewoundT = rewound.t; lastPush = now; store.setSceneTelemetry(rewound.data.telemetry) } }
      else { if (isReady && !isStepping) { isStepping = true; worker.postMessage({ type: 'step', params, dt: dt * Math.max(0.1, params.speed ?? 1), playing: store.scenePlaying }) }; if (lastObs) { lastTrails = trailsRef.current; drawObs(lastObs, trailsRef.current) } }
    }
    rafId = requestAnimationFrame(loop)
    return () => { cancelAnimationFrame(rafId); resizeObserver.disconnect(); syncSizeRef.current = null; dispose(); useSceneVectorsStore.getState().setResetParamIds(null); workerRef.current = null }
  }, [compiledJs, canvasRef])

  const status = runtimeError ? 'fail' : verification?.status ?? 'warn'
  const failedCount = verification?.checks.filter((c) => c.severity === 'fail').length ?? 0
  const openLogicTab = (): void => openLabTab({ id: `logic:${tab.project ?? 'global'}:${tab.path}`, title: `${t('lab.modelLogic')}: ${manifest.title}`, kind: 'logic', ext: 'logic', scope: tab.scope, ...(tab.project ? { project: tab.project } : {}), path: tab.path, sourceKind: 'scene' })

  return (
    <div className="flex h-full w-full flex-col overflow-hidden">
      <div ref={containerRef} className="relative min-h-0 flex-1 overflow-hidden touch-none" {...gesturesRef.current}>
        <canvas ref={canvasRef} className="block h-full w-full" />
        <Hybrid2dHud status={status} failedCount={failedCount} runtimeError={runtimeError} regime={regime} phases={phases} visibleForces={visibleForces} onToggleForce={(kind) => setVisibleForces((prev) => ({ ...prev, [kind]: !prev[kind] }))} onOpenLogic={openLogicTab} />
        <ScenePlayerBar onExportPng={onExportPng} isExporting={isExporting} />
      </div>
      <Hybrid2dMiniCharts history={history} />
    </div>
  )
}
