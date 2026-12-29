import { useEffect, useLayoutEffect, useRef, useState, type FC } from 'react'
import type { IVerificationReport } from '@/features/lab/scene/custom'
import { Hybrid2dHud } from '@/features/lab/scene/hybrid2d/Hybrid2dHud'
import { Hybrid2dMiniCharts } from '@/features/lab/scene/hybrid2d/Hybrid2dMiniCharts'
import {
  computeAutoView2d, createHybrid2dWorker, drawHybrid2dFrame,
  type IHybrid2dHistoryPoint, type IHybrid2dObservation, type IHybrid2dWorkerMeta,
  type IView2d, type TForceKind, type THybrid2dWorkerOutput,
} from '@/features/lab/scene/hybrid2d/renderer'
import { ScenePlayerBar } from '@/features/lab/scene/ScenePlayerBar'
import { useT } from '@/lib'
import { useWorkspaceStore, type ILabTab, type ISceneManifest } from '@/store'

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

  const isActiveRef = useRef(isActive); const themeRef = useRef(theme); themeRef.current = theme
  const forcesRef = useRef(visibleForces); forcesRef.current = visibleForces
  const workerRef = useRef<Worker | null>(null); const trailsRef = useRef(new Map<string, Array<[number, number]>>())
  const viewOverrideRef = useRef<IView2d | null>(null); const dragRef = useRef<{ x: number; y: number; cx: number; cy: number } | null>(null)
  const prevResetRef = useRef(resetTick); const prevClearRef = useRef(clearTrailTick); const syncSizeRef = useRef<(() => void) | null>(null)
  const histRef = useRef<IHybrid2dHistoryPoint[]>([])

  useLayoutEffect(() => { isActiveRef.current = isActive }, [isActive])
  useEffect(() => { if (isActive) syncSizeRef.current?.() }, [isActive])
  useEffect(() => {
    if (!isActive) return
    useWorkspaceStore.getState().setSceneRuntimeError(runtimeError)
    return () => { useWorkspaceStore.getState().setSceneRuntimeError(null) }
  }, [isActive, runtimeError])
  useEffect(() => {
    const bumped = clearTrailTick !== prevClearRef.current; prevClearRef.current = clearTrailTick
    if (bumped && isActiveRef.current) trailsRef.current.clear()
  }, [clearTrailTick])
  useEffect(() => {
    const bumped = resetTick !== prevResetRef.current; prevResetRef.current = resetTick
    if (!bumped || !isActiveRef.current) return
    trailsRef.current.clear(); histRef.current = []; setHistory([])
    workerRef.current?.postMessage({ type: 'reset', params: readParams() })
  }, [resetTick])

  useEffect(() => {
    const container = containerRef.current; const canvas = canvasRef.current
    if (!container || !canvas || !compiledJs) return
    const ctx = canvas.getContext('2d'); if (!ctx) return
    let width = 1; let height = 1
    const syncSize = (): void => {
      const w = container.clientWidth; const h = container.clientHeight; if (w < 2 || h < 2) return
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      width = w; height = h; canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    syncSizeRef.current = syncSize; syncSize()
    const resizeObserver = new ResizeObserver(syncSize); resizeObserver.observe(container)

    const { worker, dispose } = createHybrid2dWorker(compiledJs)
    workerRef.current = worker; setRuntimeError(null)
    let isReady = false; let isStepping = false; let meta: IHybrid2dWorkerMeta = {}
    let lastObs: IHybrid2dObservation | null = null; let lastSig = ''; let simT = 0; let lastPush = 0; let lastTime = performance.now(); let rafId = 0
    const paramSig = (p: Record<string, number>) => (meta.structuralParams ?? Object.keys(p).filter((k) => k !== 'speed').sort()).map((k) => `${k}:${(p[k] ?? 0).toFixed(4)}`).join('|')

    worker.onmessage = (event: MessageEvent<THybrid2dWorkerOutput>) => {
      const msg = event.data
      if (msg.type === 'ready') { meta = msg.meta; isReady = true; const p = readParams(); lastSig = paramSig(p); worker.postMessage({ type: 'init', params: p }) }
      else if (msg.type === 'frame') {
        isStepping = false; lastObs = msg.obs; simT = msg.simT
        for (const b of msg.obs.bodies) { if (!b.trail) continue; const arr = trailsRef.current.get(b.id) ?? []; arr.push([b.x, b.y]); if (arr.length > MAX_TRAIL) arr.shift(); trailsRef.current.set(b.id, arr) }
        const now = performance.now()
        if (isActiveRef.current && now - lastPush > 120) {
          lastPush = now; if (msg.obs.regime) setRegime(msg.obs.regime); if (msg.obs.phases) setPhases(msg.obs.phases)
          const b0 = msg.obs.bodies.find((b) => !b.fixed) ?? msg.obs.bodies[0]
          const speed = Math.hypot(b0?.vx ?? 0, b0?.vy ?? 0); const tension = Math.max(0, ...(msg.obs.constraints ?? []).map((c) => c.tension ?? 0))
          const ek = msg.obs.metrics.ek ?? msg.obs.metrics.E_k ?? 0; const ep = msg.obs.metrics.ep ?? msg.obs.metrics.E_p ?? 0
          histRef.current = [...histRef.current.slice(-(MAX_HIST - 1)), { t: simT, speed, tension, ek, ep }]; setHistory(histRef.current)
          useWorkspaceStore.getState().setSceneTelemetry({ t: simT, x: b0?.x ?? 0, z: b0?.y ?? 0, vx: b0?.vx ?? 0, vy: b0?.vy ?? 0, vz: 0, ek, ep, lx: 0, lz: 0, maxAngleDeg: 0 })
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
        const sig = paramSig(params)
        if (sig !== lastSig) { lastSig = sig; trailsRef.current.clear(); histRef.current = []; setHistory([]); isStepping = true; worker.postMessage({ type: 'reset', params }) }
        else { isStepping = true; worker.postMessage({ type: 'step', params, dt: dt * Math.max(0.1, params.speed ?? 1), playing: store.scenePlaying }) }
      }
      if (lastObs) {
        const view = viewOverrideRef.current ?? computeAutoView2d(lastObs, width, height)
        drawHybrid2dFrame(ctx, width, height, view, lastObs, { showGrid: store.sceneElements.grid, showTrail: store.sceneToggles.showTrajectory ?? true, showVectors: store.sceneToggles.showVectors ?? true, visibleForces: forcesRef.current, trails: trailsRef.current })
      }
    }
    rafId = requestAnimationFrame(loop)
    return () => { cancelAnimationFrame(rafId); resizeObserver.disconnect(); syncSizeRef.current = null; dispose(); workerRef.current = null }
  }, [compiledJs, canvasRef])

  const status = runtimeError ? 'fail' : verification?.status ?? 'warn'
  const failedCount = verification?.checks.filter((c) => c.severity === 'fail').length ?? 0
  const openLogicTab = (): void => openLabTab({ id: `logic:${tab.project ?? 'global'}:${tab.path}`, title: `${t('lab.modelLogic')}: ${manifest.title}`, kind: 'logic', ext: 'logic', scope: tab.scope, ...(tab.project ? { project: tab.project } : {}), path: tab.path, sourceKind: 'scene' })

  return (
    <div className="flex h-full w-full flex-col overflow-hidden">
      <div
        ref={containerRef}
        className="relative min-h-0 flex-1 overflow-hidden touch-none"
        onDoubleClick={() => { viewOverrideRef.current = null }}
        onPointerDown={(e) => { const v = viewOverrideRef.current ?? { cx: 0, cy: 1.5, scale: 80 }; dragRef.current = { x: e.clientX, y: e.clientY, cx: v.cx, cy: v.cy }; viewOverrideRef.current = v }}
        onPointerMove={(e) => { if (!dragRef.current || !viewOverrideRef.current) return; const sc = viewOverrideRef.current.scale; viewOverrideRef.current = { cx: dragRef.current.cx - (e.clientX - dragRef.current.x) / sc, cy: dragRef.current.cy + (e.clientY - dragRef.current.y) / sc, scale: sc } }}
        onPointerUp={() => { dragRef.current = null }}
        onWheel={(e) => { const v = viewOverrideRef.current ?? { cx: 0, cy: 1.5, scale: 80 }; viewOverrideRef.current = { ...v, scale: Math.max(20, Math.min(360, v.scale * (e.deltaY < 0 ? 1.12 : 0.89))) } }}
      >
        <canvas ref={canvasRef} className="block h-full w-full" />
        <Hybrid2dHud status={status} failedCount={failedCount} runtimeError={runtimeError} regime={regime} phases={phases} visibleForces={visibleForces} onToggleForce={(kind) => setVisibleForces((prev) => ({ ...prev, [kind]: !prev[kind] }))} onOpenLogic={openLogicTab} />
        <ScenePlayerBar onExportPng={onExportPng} isExporting={isExporting} />
      </div>
      <Hybrid2dMiniCharts history={history} />
    </div>
  )
}
