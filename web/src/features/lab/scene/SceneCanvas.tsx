import { useEffect, useLayoutEffect, useRef, useState, type FC } from 'react'
import { AlertTriangle, ShieldAlert } from 'lucide-react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { MathSymbol } from '@/components/ui'
import { ModelVerifyButton } from '@/features/lab/bars/ModelVerifyButton'
import { runBlackburnSelfCheck, type IModelLogicCheck } from '@/features/lab/logic'
import { buildBlackburnRig, createInitialBlackburnState, evaluateBlackburnRegime, readScenePalette, sampleBlackburn, stepBlackburnRk4, type IBlackburnParams, type IBlackburnRegime, type IBlackburnSample } from '@/features/lab/scene/engine'
import { ScenePlayerBar } from '@/features/lab/scene/ScenePlayerBar'
import { createStudioStage, type IStudioStage } from '@/features/lab/scene/studio'
import { createDvrBuffer, createDvrCursor, syncDvrPlayback } from '@/features/lab/scene/timeline'
import { cn, useT } from '@/lib'
import { useSceneVectorsStore, useWorkspaceStore, type ILabTab, type ISceneManifest, type ISceneTelemetry } from '@/store'

export interface ISceneCanvasProps {
  tab: ILabTab; isActive: boolean; manifest: ISceneManifest; canvasRef: React.RefObject<HTMLCanvasElement | null>
  onExportPng: () => void; isExporting: boolean
}

function readParams(): IBlackburnParams {
  const s = useWorkspaceStore.getState().sceneParams
  return { ratio: s.ratio ?? 1.5, speed: s.speed ?? 1.0, damping: s.damping ?? 0.005, gravity: s.gravity ?? 9.81, noise: s.noise ?? 0.0, mass: s.mass ?? 1.2, phase: s.phase ?? 45 }
}
const DEFAULT_RESET_KEYS = ['ratio', 'phase', 'gravity']
function makeStructuralSig(p: IBlackburnParams, manifest: ISceneManifest): string {
  const hasFlag = manifest.params.some((item) => typeof item.resetsTrajectory === 'boolean')
  const keys = hasFlag ? manifest.params.filter((item) => item.resetsTrajectory).map((item) => item.id) : DEFAULT_RESET_KEYS
  const map: Record<string, number> = { ratio: p.ratio, phase: p.phase ?? 45, gravity: p.gravity, damping: p.damping, speed: p.speed, noise: p.noise, mass: p.mass }
  return keys.map((key) => `${key}:${(map[key] ?? 0).toFixed(4)}`).join('|')
}

export const SceneCanvas: FC<ISceneCanvasProps> = ({ tab, isActive, manifest, canvasRef, onExportPng, isExporting }) => {
  const { t } = useT()
  const containerRef = useRef<HTMLDivElement>(null)
  const theme = useWorkspaceStore((state) => state.theme); const lowPowerMode = useWorkspaceStore((state) => state.lowPowerMode)
  const resetTick = useWorkspaceStore((state) => state.sceneResetTick)
  const clearTrailTick = useWorkspaceStore((state) => state.clearTrailTick)
  const openLabTab = useWorkspaceStore((state) => state.openLabTab)
  const [checks, setChecks] = useState<IModelLogicCheck[]>([])
  const [regime, setRegime] = useState<IBlackburnRegime>({ level: 'ok', maxAngleDeg: 0, periodShiftPct: 0, messageKey: 'regime.linear' })
  const stateRef = useRef(createInitialBlackburnState()); const lastSigRef = useRef<string | null>(null); const peakAngleRef = useRef(0)
  const dvrRef = useRef(createDvrBuffer<{ sample: IBlackburnSample; telemetry: ISceneTelemetry }>())
  const rigRef = useRef<ReturnType<typeof buildBlackburnRig> | null>(null); const stageRef = useRef<IStudioStage | null>(null)
  const isActiveRef = useRef(isActive); const manifestRef = useRef(manifest); manifestRef.current = manifest
  const prevResetRef = useRef(resetTick); const prevClearRef = useRef(clearTrailTick); const prevManifestIdRef = useRef<string | null>(null)
  const syncSizeRef = useRef<(() => void) | null>(null)
  const camKey = `${manifest.camera.position.join(',')}|${manifest.camera.target.join(',')}`
  const runCheckNow = (trailDiffM?: number): void => { setChecks(runBlackburnSelfCheck(readParams(), trailDiffM)) }

  useLayoutEffect(() => { isActiveRef.current = isActive }, [isActive])
  useEffect(() => { if (isActive) syncSizeRef.current?.() }, [isActive])

  useEffect(() => {
    const isManifestChange = prevManifestIdRef.current !== manifest.id
    const isResetBump = resetTick !== prevResetRef.current
    prevManifestIdRef.current = manifest.id; prevResetRef.current = resetTick
    if (!isManifestChange && (!isResetBump || !isActiveRef.current)) return
    const p = readParams(); stateRef.current = createInitialBlackburnState(p)
    lastSigRef.current = makeStructuralSig(p, manifest); peakAngleRef.current = Math.max(Math.abs(stateRef.current.theta), Math.abs(stateRef.current.phi))
    rigRef.current?.clearTrail(); dvrRef.current.clear(); setChecks(runBlackburnSelfCheck(p))
  }, [resetTick, manifest.id])

  useEffect(() => {
    const isClearBump = clearTrailTick !== prevClearRef.current
    prevClearRef.current = clearTrailTick
    if (isClearBump && isActiveRef.current) rigRef.current?.clearTrail()
  }, [clearTrailTick])

  useEffect(() => { const isDark = theme === 'dark'; stageRef.current?.applyTheme(isDark); rigRef.current?.applyPalette(readScenePalette(isDark)) }, [theme])
  useEffect(() => { stageRef.current?.applyLowPower(lowPowerMode) }, [lowPowerMode])

  useEffect(() => {
    const container = containerRef.current; const canvas = canvasRef.current
    if (!container || !canvas) return
    const isDark = useWorkspaceStore.getState().theme === 'dark'; const palette = readScenePalette(isDark); const m = manifestRef.current
    const camera = new THREE.PerspectiveCamera(42, container.clientWidth / Math.max(1, container.clientHeight), 0.1, 100); camera.position.set(...m.camera.position)
    const stage = createStudioStage(canvas, camera, container.clientWidth, container.clientHeight, isDark); stageRef.current = stage
    const controls = new OrbitControls(camera, canvas); controls.enableDamping = true; controls.target.set(...m.camera.target); controls.update()
    const rig = buildBlackburnRig(palette); rigRef.current = rig; stage.scene.add(rig.group)
    const syncSize = (): void => { stage.resize(container.clientWidth, container.clientHeight) }
    syncSizeRef.current = syncSize; const resizeObserver = new ResizeObserver(syncSize); resizeObserver.observe(container)

    const dvr = dvrRef.current; const cursor = createDvrCursor(useWorkspaceStore.getState().sceneTimeline.jumpLiveTick)
    let rafId = 0; let lastTime = performance.now(); let lastTelemetryPush = 0; let lastRewoundT = -1
    const renderLoop = (now: number): void => {
      rafId = requestAnimationFrame(renderLoop)
      if (!isActiveRef.current) { lastTime = now; return }
      const dt = Math.min(0.04, (now - lastTime) / 1000); lastTime = now
      const store = useWorkspaceStore.getState(); const params = readParams(); const sig = makeStructuralSig(params, manifestRef.current)
      if (lastSigRef.current !== null && lastSigRef.current !== sig) {
        stateRef.current = createInitialBlackburnState(params); rig.clearTrail(); dvr.clear(); cursor.isLive = true; lastSigRef.current = sig
        peakAngleRef.current = Math.max(Math.abs(stateRef.current.theta), Math.abs(stateRef.current.phi)); setChecks(runBlackburnSelfCheck(params))
      }
      lastSigRef.current ??= sig; stage.setGridVisible(store.sceneElements.grid)
      rig.applyVisibility(store.sceneElements, store.sceneToggles.showTrajectory ?? true, store.sceneToggles.showVectors ?? true)
      const rewound = syncDvrPlayback(dvr, cursor, dt, params.speed, store.scenePlaying, now)
      if (rewound) { rig.update(rewound.data.sample, rewound.t, store.keepFullTrail, store.trailSeconds, params.ratio < 1, false); if (rewound.t !== lastRewoundT && (now - lastTelemetryPush > 35 || !store.sceneTimeline.isScrubbing)) { lastRewoundT = rewound.t; lastTelemetryPush = now; store.setSceneTelemetry(rewound.data.telemetry) } }
      else {
        if (store.scenePlaying) { for (let step = 0; step < 3; step++) stateRef.current = stepBlackburnRk4(stateRef.current, params, dt / 3) }
        peakAngleRef.current = Math.max(peakAngleRef.current * 0.9995, Math.abs(stateRef.current.theta), Math.abs(stateRef.current.phi))
        const sample = sampleBlackburn(stateRef.current, params); const nextRegime = evaluateBlackburnRegime(peakAngleRef.current, 0)
        const tel: ISceneTelemetry = { t: stateRef.current.t, metrics: { E: sample.ek + sample.ep, x: sample.x, z: sample.z, vx: sample.vx, vy: sample.vy, vz: sample.vz, maxAngleDeg: nextRegime.maxAngleDeg, ek: sample.ek, ep: sample.ep, lx: sample.lx, lz: sample.lz } }
        dvr.record(stateRef.current.t, { sample, telemetry: tel })
        rig.update(sample, stateRef.current.t, store.keepFullTrail, store.trailSeconds, params.ratio < 1, true)
        if (now - lastTelemetryPush > 100) {
          lastTelemetryPush = now
          setRegime((prev) => (prev.level !== nextRegime.level || Math.abs(prev.maxAngleDeg - nextRegime.maxAngleDeg) > 0.2 ? nextRegime : prev))
          store.setSceneTelemetry(tel); const r = dvr.range(); store.setSceneTimeline({ minT: r.minT, maxT: r.maxT, currentT: r.maxT, isLive: true })
        }
      }
      controls.update(); stage.render()
    }
    rafId = requestAnimationFrame(renderLoop)
    return () => { cancelAnimationFrame(rafId); resizeObserver.disconnect(); syncSizeRef.current = null; controls.dispose(); rig.dispose(); stage.dispose(); useSceneVectorsStore.getState().resetSceneVectors(); rigRef.current = null; stageRef.current = null }
  }, [manifest.id, canvasRef, camKey])

  const failedCount = checks.filter((check) => !check.passed).length
  const allPassed = checks.length > 0 && failedCount === 0
  const openLogicTab = (): void => {
    const lastPt = rigRef.current?.getLastTrailPoint(); const current = sampleBlackburn(stateRef.current, readParams())
    const diff = lastPt ? Math.hypot(lastPt[0] - current.x, lastPt[1] - current.y, lastPt[2] - current.z) : undefined
    runCheckNow(diff)
    openLabTab({ id: `logic:${tab.project ?? 'global'}:${tab.path}`, title: `${t('lab.modelLogic')}: ${manifest.title}`, kind: 'logic', ext: 'logic', scope: tab.scope, ...(tab.project ? { project: tab.project } : {}), path: tab.path, sourceKind: 'scene' })
  }

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-hidden">
      <canvas ref={canvasRef} className="block h-full w-full" />
      <div className="absolute left-3 top-3 flex flex-wrap items-center gap-2">
        <ModelVerifyButton status={allPassed ? 'pass' : 'fail'} onClick={openLogicTab} />
        {regime.level !== 'ok' && (
          <div className={cn('inline-flex h-9 items-center gap-2 rounded-full border px-3 text-xs font-medium shadow-soft backdrop-blur', regime.level === 'danger' ? 'border-coral/40 bg-coral-soft text-coral' : 'border-amber/40 bg-amber-soft text-amber')}>
            <AlertTriangle size={14} aria-hidden="true" /><span className="tabular-mono"><MathSymbol text="θ_max" /> {regime.maxAngleDeg.toFixed(1)}°</span><span>· {t(regime.messageKey)}</span>
          </div>
        )}
      </div>
      {failedCount > 0 && (
        <div role="alert" className="absolute left-1/2 top-16 flex -translate-x-1/2 items-center gap-3 rounded-2xl border border-coral/40 bg-coral-soft px-4 py-2 text-xs font-medium text-coral shadow-soft backdrop-blur">
          <ShieldAlert size={16} className="shrink-0" aria-hidden="true" /><span>{t('logic.failedBanner')} ({failedCount})</span>
          <button type="button" onClick={openLogicTab} className="underline underline-offset-2 hover:opacity-80">{t('logic.openReport')}</button>
        </div>
      )}
      <ScenePlayerBar onExportPng={onExportPng} isExporting={isExporting} />
    </div>
  )
}
