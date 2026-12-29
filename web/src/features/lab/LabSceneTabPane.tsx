import { useEffect, useLayoutEffect, useRef, useState, type FC } from 'react'
import type { IModelLogicDoc } from '@/features/lab/logic'
import { SceneCanvas } from '@/features/lab/scene'
import { CustomSceneCanvas, type IVerificationReport } from '@/features/lab/scene/custom'
import { Hybrid2dCanvas } from '@/features/lab/scene/hybrid2d'
import { apiClient } from '@/lib'
import { useWorkspaceStore, type ILabTab, type ISceneManifest, type ISceneTelemetry } from '@/store'

export interface ILabSceneTabPaneProps {
  tab: ILabTab; isActive: boolean
  onRegisterCanvas: (tabId: string, ref: React.RefObject<HTMLCanvasElement | null> | null) => void
  onExportPng: () => void; isExporting: boolean
}

interface ISceneResponse {
  manifest: ISceneManifest; state: Record<string, number | boolean | string>
  logic?: IModelLogicDoc; compiledJs?: string; sha256?: string; verification?: IVerificationReport
}

interface ISavedSceneSession {
  params: Record<string, number>; toggles: Record<string, boolean>
  telemetry: ISceneTelemetry; playing: boolean
}

const DEFAULT_TELEMETRY: ISceneTelemetry = {
  t: 0, x: 0, z: 0, vx: 0, vy: 0, vz: 0, ek: 0, ep: 0, lx: 1.07, lz: 2.4, maxAngleDeg: 0,
}

function buildInitialSession(
  manifest: ISceneManifest,
  saved: Record<string, number | boolean | string>,
): ISavedSceneSession {
  const params: Record<string, number> = {}
  for (const param of manifest.params) {
    params[param.id] = typeof saved[param.id] === 'number' ? Number(saved[param.id]) : param.value
  }
  const toggles: Record<string, boolean> = {}
  for (const toggle of manifest.toggles) {
    toggles[toggle.id] = typeof saved[toggle.id] === 'boolean' ? Boolean(saved[toggle.id]) : toggle.value
  }
  return { params, toggles, telemetry: { ...DEFAULT_TELEMETRY }, playing: true }
}

export const LabSceneTabPane: FC<ILabSceneTabPaneProps> = ({
  tab,
  isActive,
  onRegisterCanvas,
  onExportPng,
  isExporting,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const loadedSigRef = useRef<string | null>(null)
  const savedSessionRef = useRef<ISavedSceneSession | null>(null)
  const [manifest, setManifest] = useState<ISceneManifest | null>(null)
  const [compiledJs, setCompiledJs] = useState('')
  const [verification, setVerification] = useState<IVerificationReport | null>(null)
  const [logic, setLogic] = useState<IModelLogicDoc | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const filesRev = useWorkspaceStore((state) => state.syncRev.files)

  useEffect(() => {
    onRegisterCanvas(tab.id, canvasRef)
    return () => { onRegisterCanvas(tab.id, null) }
  }, [tab.id, onRegisterCanvas])

  useEffect(() => {
    if (!tab.project) return
    let cancelled = false
    const isInitialLoad = loadedSigRef.current === null
    if (isInitialLoad) setIsLoading(true)
    setError(null)
    apiClient.get<ISceneResponse>(`/api/lab/scene?project=${encodeURIComponent(tab.project)}&path=${encodeURIComponent(tab.path)}`)
      .then((res) => {
        if (cancelled) return
        const nextSig = `${res.sha256 ?? ''}|${JSON.stringify(res.manifest)}`
        if (loadedSigRef.current !== null && nextSig === loadedSigRef.current) {
          setVerification((prev) => (prev?.verifiedAt !== res.verification?.verifiedAt ? (res.verification ?? null) : prev))
          return
        }
        loadedSigRef.current = nextSig
        savedSessionRef.current = buildInitialSession(res.manifest, res.state)
        setManifest(res.manifest)
        setCompiledJs(res.compiledJs ?? '')
        setVerification(res.verification ?? null)
        setLogic(res.logic ?? null)
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Не удалось загрузить сцену')
      })
      .finally(() => { if (!cancelled) setIsLoading(false) })
    return () => { cancelled = true }
  }, [tab.project, tab.path, filesRev])

  useLayoutEffect(() => {
    if (!isActive || !manifest) return
    const capturedSig = loadedSigRef.current
    const store = useWorkspaceStore.getState()
    const saved = savedSessionRef.current
    if (saved) {
      store.setSceneContext(manifest, { ...saved.params, ...saved.toggles })
      store.setSceneTelemetry(saved.telemetry)
      store.setScenePlaying(saved.playing)
    } else {
      store.setSceneContext(manifest)
    }
    store.setSceneLogic(logic)
    return () => {
      if (loadedSigRef.current !== capturedSig) return
      const current = useWorkspaceStore.getState()
      savedSessionRef.current = {
        params: { ...current.sceneParams },
        toggles: { ...current.sceneToggles },
        telemetry: { ...current.sceneTelemetry },
        playing: current.scenePlaying,
      }
    }
  }, [isActive, manifest, logic])

  if (isLoading) return <div className="flex h-full items-center justify-center text-sm text-ink-muted">Загрузка…</div>
  if (error) return <div className="flex h-full items-center justify-center p-6 text-sm text-coral">{error}</div>
  if (!manifest) return null

  if (manifest.engine === 'hybrid2d') {
    return <Hybrid2dCanvas tab={tab} isActive={isActive} manifest={manifest} compiledJs={compiledJs} verification={verification} canvasRef={canvasRef} onExportPng={onExportPng} isExporting={isExporting} />
  }
  if (manifest.engine === 'custom') {
    return <CustomSceneCanvas tab={tab} isActive={isActive} manifest={manifest} compiledJs={compiledJs} verification={verification} canvasRef={canvasRef} onExportPng={onExportPng} isExporting={isExporting} />
  }
  return <SceneCanvas tab={tab} isActive={isActive} manifest={manifest} canvasRef={canvasRef} onExportPng={onExportPng} isExporting={isExporting} />
}
