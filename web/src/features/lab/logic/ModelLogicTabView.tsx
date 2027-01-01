import { useEffect, useMemo, useState, type FC } from 'react'
import { AlertTriangle, RefreshCw, Send, ShieldCheck } from 'lucide-react'
import { Badge, Button } from '@/components/ui'
import { buildBlackburnLogicDoc, runBlackburnSelfCheck } from '@/features/lab/logic/blackburn'
import { LogicCommentBox, LogicStepCard } from '@/features/lab/logic/blocks'
import { LogicChecksPanel } from '@/features/lab/logic/LogicChecksPanel'
import { buildPlotLogicDoc, type IModelLogicCheck, type IModelLogicDoc } from '@/features/lab/logic/model-logic-types'
import type { IVerificationReport } from '@/features/lab/scene/custom'
import { apiClient, cn, useT } from '@/lib'
import { useWorkspaceStore, type ILabTab, type ISceneManifest, type ISceneParamSpec } from '@/store'

interface ISceneRes { manifest: ISceneManifest; state: Record<string, number | boolean | string>; verification?: IVerificationReport }
interface IPlotSpec { title?: string; type?: string; formula?: string; xRange?: [number, number]; params?: ISceneParamSpec[]; logic?: IModelLogicDoc }
interface IReviewComment { blockId: string; blockTitle: string; codeRef?: string; text: string }

function readBlackburnParams(manifest: ISceneManifest | null, stored: Record<string, number>, fallback: Record<string, number | boolean | string>) {
  const get = (id: string, def: number): number =>
    typeof stored[id] === 'number' ? stored[id]! : typeof fallback[id] === 'number' ? Number(fallback[id]) : (manifest?.params.find((p) => p.id === id)?.value ?? def)
  return { ratio: get('ratio', 1.5), speed: get('speed', 1.0), damping: get('damping', 0.005), gravity: get('gravity', 9.81), noise: get('noise', 0.0), mass: get('mass', 1.2), phase: get('phase', 45) }
}
function mapReportToDoc(report: IVerificationReport, fallbackTitle: string): IModelLogicDoc {
  return {
    title: fallbackTitle,
    summary: report.error ?? `Verified directly against physics.ts (${report.sha256.slice(0, 12)}…) in isolated sandbox.`,
    assumptions: report.assumptions,
    runtimeMeta: { integrator: report.integrator, source: report.sourcePath, constants: report.constants, sha256: report.sha256, warnings: report.warnings, ...(report.regime ? { regime: { level: report.regime.level, label: report.regime.note } } : {}) },
    checks: report.checks.map((c) => ({ label: c.label, expected: c.expected, actual: c.actual, passed: c.severity !== 'fail', severity: c.severity, group: c.group, ...(c.testCode ? { testCode: c.testCode } : {}) })),
    steps: report.steps.map((s) => ({ id: s.id, title: s.title, description: s.description, formula: s.formula, codeRef: s.codeRef, ...(s.sourceCode ? { sourceCode: s.sourceCode } : {}), ...(s.live ? { live: s.live } : {}) })),
  }
}

export const ModelLogicTabView: FC<{ tab: ILabTab }> = ({ tab }) => {
  const { t } = useT()
  const pushToast = useWorkspaceStore((state) => state.pushToast)
  const sceneParams = useWorkspaceStore((state) => state.sceneParams)
  const plotParams = useWorkspaceStore((state) => state.plotParams)
  const maxAngleDeg = useWorkspaceStore((state) => state.sceneTelemetry.metrics.maxAngleDeg ?? 0)
  const targetKind = tab.sourceKind === 'plot' ? 'plot' : 'scene'
  const [isLoading, setIsLoading] = useState(true); const [error, setError] = useState<string | null>(null)
  const [sceneData, setSceneData] = useState<ISceneRes | null>(null); const [plotSpec, setPlotSpec] = useState<IPlotSpec | null>(null)
  const [checks, setChecks] = useState<IModelLogicCheck[]>([]); const [comments, setComments] = useState<Record<string, string>>({})
  const [isSending, setIsSending] = useState(false)

  useEffect(() => {
    let cancelled = false; setIsLoading(true); setError(null)
    const reviewReq = tab.project ? apiClient.get<{ review: { comments: IReviewComment[] } | null }>(`/api/lab/review?project=${encodeURIComponent(tab.project)}&path=${encodeURIComponent(tab.path)}&kind=${targetKind}`).catch(() => ({ review: null })) : Promise.resolve({ review: null })
    const modelReq = targetKind === 'scene' && tab.project ? apiClient.get<ISceneRes>(`/api/lab/scene?project=${encodeURIComponent(tab.project)}&path=${encodeURIComponent(tab.path)}`) : apiClient.get<{ content: string }>(`/api/files/content?${new URLSearchParams({ scope: tab.scope, path: tab.path, ...(tab.project ? { project: tab.project } : {}) }).toString()}`)
    Promise.all([modelReq, reviewReq]).then(([modelRes, reviewRes]) => {
      if (cancelled) return
      if (targetKind === 'scene') {
        const bundle = modelRes as ISceneRes; setSceneData(bundle)
        if (bundle.manifest.engine !== 'custom' && bundle.manifest.engine !== 'hybrid2d') setChecks(runBlackburnSelfCheck(readBlackburnParams(bundle.manifest, useWorkspaceStore.getState().sceneParams, bundle.state)))
      } else { try { setPlotSpec(JSON.parse((modelRes as { content: string }).content) as IPlotSpec) } catch { setPlotSpec({ title: tab.title }) } }
      const hydrated: Record<string, string> = {}; for (const item of reviewRes.review?.comments ?? []) hydrated[item.blockId] = item.text
      setComments(hydrated)
    }).catch((err: unknown) => { if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load verification report') })
      .finally(() => { if (!cancelled) setIsLoading(false) })
    return () => { cancelled = true }
  }, [tab.path, tab.project, tab.scope, tab.title, targetKind])

  const doc = useMemo<IModelLogicDoc | null>(() => {
    if (targetKind === 'scene' && sceneData) {
      if ((sceneData.manifest.engine === 'custom' || sceneData.manifest.engine === 'hybrid2d') && sceneData.verification) return mapReportToDoc(sceneData.verification, sceneData.manifest.title)
      return buildBlackburnLogicDoc(readBlackburnParams(sceneData.manifest, sceneParams, sceneData.state), checks, (maxAngleDeg * Math.PI) / 180)
    }
    if (targetKind === 'plot' && plotSpec) {
      const defaults: Record<string, number> = {}; for (const p of plotSpec.params ?? []) defaults[p.id] = plotParams[p.id] ?? p.value
      return buildPlotLogicDoc(plotSpec, defaults)
    }
    return null
  }, [targetKind, sceneData, sceneParams, checks, maxAngleDeg, plotSpec, plotParams])

  const commentList = useMemo<IReviewComment[]>(() => {
    if (!doc) return []; const entries: IReviewComment[] = []
    const add = (blockId: string, blockTitle: string, codeRef?: string) => { const text = (comments[blockId] ?? '').trim(); if (text) entries.push(codeRef ? { blockId, blockTitle, codeRef, text } : { blockId, blockTitle, text }) }
    add('summary', t('logic.summaryBlock')); if (doc.checks.length > 0) add('checks', t('logic.checks'))
    for (const s of doc.steps) add(`step-${s.id}`, `${t('logic.step')} ${s.id}: ${s.title}`, s.codeRef)
    return entries
  }, [doc, comments, t])

  const onCommentChange = (blockId: string, nextValue: string): void => { setComments((prev) => ({ ...prev, [blockId]: nextValue })) }
  const onRunCheck = async (): Promise<void> => {
    if (!sceneData) return
    if ((sceneData.manifest.engine === 'custom' || sceneData.manifest.engine === 'hybrid2d') && tab.project) {
      const res = await apiClient.post<{ verification: IVerificationReport }>('/api/lab/verify', { project: tab.project, path: tab.path })
      setSceneData((prev) => (prev ? { ...prev, verification: res.verification } : prev)); return
    }
    setChecks(runBlackburnSelfCheck(readBlackburnParams(sceneData.manifest, sceneParams, sceneData.state)))
  }
  const onSendReview = async (): Promise<void> => {
    if (!doc || !tab.project || commentList.length === 0) return
    setIsSending(true)
    try {
      const res = await apiClient.post<{ dispatched: boolean }>('/api/lab/review', { project: tab.project, path: tab.path, targetKind, modelTitle: doc.title, comments: commentList })
      pushToast({ tone: 'success', message: res.dispatched ? t('logic.sentToAgent') : t('logic.savedLocal') })
    } catch (err: unknown) { pushToast({ tone: 'error', message: err instanceof Error ? err.message : 'Failed to send review' }) }
    finally { setIsSending(false) }
  }

  if (isLoading) return <div className="flex h-full items-center justify-center text-sm text-ink-muted">{t('common.loading')}</div>
  if (error || !doc) return <div className="flex h-full items-center justify-center p-6 text-sm text-coral">{error ?? t('common.empty')}</div>
  const meta = doc.runtimeMeta
  const hasFail = doc.checks.some((c) => (c.severity ?? (c.passed ? 'pass' : 'fail')) === 'fail')
  const hasWarn = doc.checks.some((c) => (c.severity ?? (c.passed ? 'pass' : 'fail')) === 'warn') || (meta?.warnings?.length ?? 0) > 0

  return (
    <div className="flex h-full flex-col overflow-hidden bg-bg">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-hairline bg-surface px-3 py-2 sm:gap-3 sm:px-6 sm:py-3">
        <div className="min-w-0 flex items-center gap-3">
          <ShieldCheck size={20} className={cn(hasFail ? 'text-coral' : hasWarn ? 'text-amber' : 'text-sage')} aria-hidden="true" />
          <div className="min-w-0"><h2 className="truncate text-base font-semibold text-ink">{doc.title}</h2><div className="truncate tabular-mono text-xs text-ink-muted">{meta ? meta.source : tab.path}</div></div>
        </div>
        <div className="flex items-center gap-2">
          {targetKind === 'scene' && <Button size="sm" variant="ghost" onClick={onRunCheck}><RefreshCw size={14} aria-hidden="true" /><span>{t('logic.recheck')}</span></Button>}
          <Button size="sm" variant="primary" disabled={commentList.length === 0 || isSending || !tab.project} onClick={onSendReview}><Send size={14} aria-hidden="true" /><span>{isSending ? t('logic.sending') : t('logic.sendReview')}{commentList.length > 0 && !isSending ? ` (${commentList.length})` : ''}</span></Button>
        </div>
      </header>
      <div className="smooth-scroll flex-1 overflow-x-hidden overflow-y-auto p-3 sm:p-6">
        <div className="mx-auto flex w-full max-w-4xl min-w-0 flex-col gap-3 sm:gap-4">
          <section className={cn('flex min-w-0 flex-col gap-3 overflow-hidden rounded-2xl border bg-surface p-4 shadow-soft sm:p-5', (comments.summary ?? '').trim() ? 'border-plum/40' : 'border-hairline')}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2"><span className="text-sm font-semibold text-ink">{t('logic.runtimePassport')}</span><Badge tone={hasFail ? 'coral' : hasWarn ? 'amber' : 'sage'}>{hasFail ? t('logic.statusFail') : hasWarn ? t('logic.statusWarn') : t('logic.statusPass')}</Badge>{sceneData?.verification?.domain && <Badge tone="slate">{sceneData.verification.domain}</Badge>}</div>
              {meta?.sha256 && <span className="max-w-full break-all rounded-lg bg-surface-2 px-2 py-1 tabular-mono text-xs text-ink-muted">{t('logic.verifiedHash')}: {meta.sha256.slice(0, 12)}</span>}
            </div>
            <p className="break-words text-sm leading-relaxed text-ink-secondary">{doc.summary}</p>
            {meta && <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2 rounded-xl bg-surface-2 px-3 py-2 text-xs"><span className="break-words tabular-mono font-medium text-slate">{meta.integrator}</span>{meta.constants.map((item) => <span key={item} className="break-words tabular-mono text-ink-secondary">{item}</span>)}</div>}
            {(meta?.warnings?.length ?? 0) > 0 && (
              <div className="flex flex-col gap-1 rounded-xl border border-amber/40 bg-amber-soft px-3 py-2 text-xs text-amber">
                {meta!.warnings!.map((w) => <div key={w} className="flex items-start gap-2"><AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" /><span className="min-w-0 break-words">{w}</span></div>)}
              </div>
            )}
            {doc.assumptions.length > 0 && <div className="flex flex-wrap gap-2">{doc.assumptions.map((item) => <span key={item} className="max-w-full break-words rounded-xl bg-surface-2 px-3 py-1.5 text-xs leading-relaxed text-ink-secondary">{item}</span>)}</div>}
            <LogicCommentBox blockId="summary" value={comments.summary ?? ''} onChange={onCommentChange} />
          </section>
          <LogicChecksPanel checks={doc.checks} comment={comments.checks ?? ''} onCommentChange={onCommentChange} />
          <div className="pt-1 text-sm font-semibold text-ink">{t('logic.steps')}</div>
          {doc.steps.map((step) => <LogicStepCard key={step.id} step={step} comment={comments[`step-${step.id}`] ?? ''} onCommentChange={onCommentChange} />)}
        </div>
      </div>
    </div>
  )
}
