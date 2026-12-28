import { useCallback, useEffect, useRef, useState, type FC, type PointerEvent, type WheelEvent } from 'react'
import { BoardNodeCard, type IBoardNodeItem } from '@/features/board/BoardNodeCard'
import { BoardToolbar } from '@/features/board/BoardToolbar'
import { BoardFormulaModal, BoardSwitcherPill, exportFormulaSvg } from '@/features/board/controls'
import {
  BoardResourcePicker, buildEdgePath, findSnapTarget, getClosestSide, getPortCoords, MAX_ZOOM, MIN_ZOOM,
  screenToWorld, startPinchFromPointers, stepPinchFromPointers, type IPinchBaseline, type IPoint2D, type TPortSide,
} from '@/features/board/picker'
import { apiClient, useT } from '@/lib'
import { useWorkspaceStore, type IBoardMetaItem } from '@/store'

interface IBoardEdgeItem { id: string; from: string; to: string }
interface IBoardsRes { activeBoardId: string; boards: IBoardMetaItem[]; board: { id: string; name: string; nodes: IBoardNodeItem[]; edges: IBoardEdgeItem[] } }
interface IConnectState { fromId: string; fromSide: TPortSide; worldX: number; worldY: number; snapTargetId: string | null }

export const BoardView: FC = () => {
  const { t } = useT()
  const containerRef = useRef<HTMLDivElement>(null)
  const [nodes, setNodes] = useState<IBoardNodeItem[]>([]); const [edges, setEdges] = useState<IBoardEdgeItem[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null); const [activePicker, setActivePicker] = useState<'file' | 'project' | null>(null)
  const [formulaModal, setFormulaModal] = useState<{ open: boolean; editId: string | null; title: string; latex: string }>({ open: false, editId: null, title: '', latex: '' })
  const [pan, setPan] = useState({ x: 0, y: 0 }); const [zoom, setZoom] = useState(1); const [connecting, setConnecting] = useState<IConnectState | null>(null)
  const saveTimerRef = useRef<number | null>(null); const boardIdRef = useRef<string | null>(null); const lastLoadedBoardIdRef = useRef<string | null>(null)
  const pointersRef = useRef(new Map<number, IPoint2D>()); const pinchRef = useRef<IPinchBaseline | null>(null)
  const dragRef = useRef<{ mode: 'pan' | 'node'; id?: string; startX: number; startY: number; origX: number; origY: number } | null>(null)

  const openLabTab = useWorkspaceStore((state) => state.openLabTab); const setActiveProject = useWorkspaceStore((state) => state.setActiveProject)
  const setActiveTab = useWorkspaceStore((state) => state.setActiveTab); const activeBoardId = useWorkspaceStore((state) => state.activeBoardId)
  const setBoardsState = useWorkspaceStore((state) => state.setBoardsState); const pushToast = useWorkspaceStore((state) => state.pushToast)
  const boardRev = useWorkspaceStore((state) => state.syncRev.board)

  const scheduleSave = useCallback((nextNodes: IBoardNodeItem[], nextEdges: IBoardEdgeItem[]) => {
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current)
    const id = boardIdRef.current
    saveTimerRef.current = window.setTimeout(() => {
      if (!id) return
      void apiClient.put<IBoardsRes>('/api/boards', { id, nodes: nextNodes, edges: nextEdges }).then((res) => setBoardsState(res.boards, res.activeBoardId))
    }, 350)
  }, [setBoardsState])

  useEffect(() => {
    if (dragRef.current) return
    const query = activeBoardId ? `?id=${encodeURIComponent(activeBoardId)}` : ''
    apiClient.get<IBoardsRes>(`/api/boards${query}`).then((res) => {
      const switchedBoard = lastLoadedBoardIdRef.current !== res.board.id
      lastLoadedBoardIdRef.current = res.board.id; boardIdRef.current = res.board.id
      setNodes(res.board.nodes); setEdges(res.board.edges); setBoardsState(res.boards, res.activeBoardId)
      if (switchedBoard) { setSelectedId(null); setPan({ x: 0, y: 0 }); setZoom(1) }
    }).catch((err: unknown) => pushToast({ tone: 'error', message: err instanceof Error ? err.message : 'Board load failed' }))
    return () => { if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current) }
  }, [activeBoardId, boardRev, pushToast, setBoardsState])

  const commit = (nextNodes: IBoardNodeItem[], nextEdges = edges): void => { setNodes(nextNodes); setEdges(nextEdges); scheduleSave(nextNodes, nextEdges) }
  const capture = (id: number): void => { try { containerRef.current?.setPointerCapture(id) } catch { /* ignore */ } }
  const addNode = (type: IBoardNodeItem['type'], title: string, content: string, extra?: Partial<IBoardNodeItem>): void => {
    const rect = containerRef.current?.getBoundingClientRect()
    const center = rect ? screenToWorld(rect.left + rect.width / 2, rect.top + rect.height / 2, rect, pan, zoom) : { x: 240, y: 180 }
    const node: IBoardNodeItem = { id: `n-${Date.now()}`, type, title, content, x: Math.round(center.x - 128 + (Math.random() - 0.5) * 40), y: Math.round(center.y - 56 + (Math.random() - 0.5) * 40), ...extra }
    commit([...nodes, node]); setSelectedId(node.id); setActivePicker(null)
  }
  const handleFormulaSubmit = (title: string, latex: string): void => {
    if (formulaModal.editId) commit(nodes.map((item) => (item.id === formulaModal.editId ? { ...item, title, content: latex } : item)))
    else addNode('formula', title, latex)
  }
  const handleExportSvg = async (node: IBoardNodeItem): Promise<void> => {
    try { const res = await exportFormulaSvg(node.content, node.title); pushToast({ tone: 'success', message: res.sent ? `${t('board.svgSentTg')}: ${res.fileName}` : `${t('board.svgDownloaded')}: ${res.fileName}` }) }
    catch (err: unknown) { pushToast({ tone: 'error', message: err instanceof Error ? err.message : 'SVG export failed' }) }
  }
  const handleWheel = (event: WheelEvent<HTMLDivElement>): void => {
    const rect = containerRef.current?.getBoundingClientRect(); if (!rect) return; event.preventDefault()
    const nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom * (event.deltaY < 0 ? 1.12 : 0.89)))
    const mx = event.clientX - rect.left; const my = event.clientY - rect.top
    setPan({ x: mx - ((mx - pan.x) / zoom) * nextZoom, y: my - ((my - pan.y) / zoom) * nextZoom }); setZoom(nextZoom)
  }
  const handleZoomStep = (delta: number): void => {
    const rect = containerRef.current?.getBoundingClientRect(); const nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom + delta))
    if (rect) { const cx = rect.width / 2; const cy = rect.height / 2; setPan({ x: cx - ((cx - pan.x) / zoom) * nextZoom, y: cy - ((cy - pan.y) / zoom) * nextZoom }) }
    setZoom(nextZoom)
  }
  const registerDown = (event: PointerEvent<HTMLElement>): boolean => {
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY }); capture(event.pointerId)
    const nextPinch = startPinchFromPointers(pointersRef.current, pan, zoom, containerRef.current?.getBoundingClientRect())
    if (nextPinch) { pinchRef.current = nextPinch; dragRef.current = null; setConnecting(null); return true }
    return false
  }
  const handleCanvasDown = (event: PointerEvent<HTMLDivElement>): void => {
    if (registerDown(event)) return
    setSelectedId(null); setActivePicker(null); dragRef.current = { mode: 'pan', startX: event.clientX, startY: event.clientY, origX: pan.x, origY: pan.y }
  }
  const handleMove = (event: PointerEvent<HTMLDivElement>): void => {
    if (pointersRef.current.has(event.pointerId)) pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    const pinched = stepPinchFromPointers(pinchRef.current, pointersRef.current, containerRef.current?.getBoundingClientRect(), MIN_ZOOM, MAX_ZOOM)
    if (pinched) { setPan(pinched.pan); setZoom(pinched.zoom); return }
    if (connecting) {
      const rect = containerRef.current?.getBoundingClientRect(); if (!rect) return
      const pt = screenToWorld(event.clientX, event.clientY, rect, pan, zoom); const snap = findSnapTarget(pt.x, pt.y, nodes, connecting.fromId)
      setConnecting({ ...connecting, worldX: snap ? snap.point.x : pt.x, worldY: snap ? snap.point.y : pt.y, snapTargetId: snap?.node.id ?? null }); return
    }
    const drag = dragRef.current; if (!drag) return
    const dx = event.clientX - drag.startX; const dy = event.clientY - drag.startY
    if (drag.mode === 'pan') { setPan({ x: drag.origX + dx, y: drag.origY + dy }); return }
    setNodes((prev) => prev.map((item) => item.id === drag.id ? { ...item, x: Math.round(drag.origX + dx / zoom), y: Math.round(drag.origY + dy / zoom) } : item))
  }
  const handleUp = (event: PointerEvent<HTMLDivElement>): void => {
    pointersRef.current.delete(event.pointerId); if (pointersRef.current.size < 2) pinchRef.current = null
    if (connecting) {
      if (connecting.snapTargetId && connecting.snapTargetId !== connecting.fromId && !edges.some((e) => (e.from === connecting.fromId && e.to === connecting.snapTargetId) || (e.from === connecting.snapTargetId && e.to === connecting.fromId))) commit(nodes, [...edges, { id: `e-${Date.now()}`, from: connecting.fromId, to: connecting.snapTargetId }])
      setConnecting(null); return
    }
    if (dragRef.current?.mode === 'node') scheduleSave(nodes, edges); dragRef.current = null
  }
  const handleOpenNode = (node: IBoardNodeItem): void => {
    if (node.type === 'formula') setFormulaModal({ open: true, editId: node.id, title: node.title, latex: node.content })
    else if (node.type === 'project' && node.projectSlug) { setActiveProject(node.projectSlug); setActiveTab('lab') }
    else if (node.type === 'file' && node.refPath && node.projectSlug) openLabTab({ id: `${node.projectSlug}:${node.refPath}`, title: node.title, kind: node.refPath.endsWith('.plot') ? 'plot' : node.refPath.endsWith('.scene') ? 'scene' : node.refPath.endsWith('.circuit') ? 'circuit' : 'file', ext: node.refPath.split('.').pop() ?? '', scope: 'project', project: node.projectSlug, path: node.refPath })
  }
  const tempSource = connecting ? nodes.find((n) => n.id === connecting.fromId) : null
  const tempPath = connecting && tempSource ? buildEdgePath(getPortCoords(tempSource, connecting.fromSide), { x: connecting.worldX, y: connecting.worldY }) : ''

  return (
    <div ref={containerRef} className="board-dots relative min-h-0 flex-1 touch-none overflow-hidden cursor-grab active:cursor-grabbing" style={{ backgroundSize: `${24 * zoom}px ${24 * zoom}px`, backgroundPosition: `${pan.x}px ${pan.y}px` }} onWheel={handleWheel} onPointerMove={handleMove} onPointerUp={handleUp} onPointerCancel={handleUp} onPointerDown={handleCanvasDown}>
      <div style={{ transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`, transformOrigin: '0 0' }} className="absolute inset-0">
        <svg className="h-full w-full overflow-visible pointer-events-none">
          {edges.map((edge) => {
            const from = nodes.find((n) => n.id === edge.from); const to = nodes.find((n) => n.id === edge.to); if (!from || !to) return null
            const start = getPortCoords(from, getClosestSide(getPortCoords(to, 'left'), from)); const end = getPortCoords(to, getClosestSide(start, to))
            return <path key={edge.id} d={buildEdgePath(start, end)} fill="none" stroke="var(--ink-muted)" strokeWidth="2" strokeOpacity="0.55" className="pointer-events-auto cursor-pointer hover:stroke-coral" onClick={(event) => { event.stopPropagation(); commit(nodes, edges.filter((item) => item.id !== edge.id)) }} />
          })}
          {tempPath && <path d={tempPath} fill="none" stroke={connecting?.snapTargetId ? 'var(--sage)' : 'var(--slate)'} strokeWidth="2.5" strokeDasharray="6 4" />}
        </svg>
        {nodes.map((node) => (
          <BoardNodeCard
            key={node.id} node={node} isSelected={node.id === selectedId} isSnapTarget={connecting?.snapTargetId === node.id}
            onPointerDown={(e, target) => { e.stopPropagation(); if (registerDown(e)) return; setSelectedId(target.id); dragRef.current = { mode: 'node', id: target.id, startX: e.clientX, startY: e.clientY, origX: target.x, origY: target.y } }}
            onStartConnect={(e, target, side) => { const rect = containerRef.current?.getBoundingClientRect(); if (!rect) return; capture(e.pointerId); const pt = screenToWorld(e.clientX, e.clientY, rect, pan, zoom); setConnecting({ fromId: target.id, fromSide: side, worldX: pt.x, worldY: pt.y, snapTargetId: null }) }}
            onChangeContent={(id, content) => commit(nodes.map((item) => item.id === id ? { ...item, content } : item))}
            onDoubleClick={handleOpenNode} onEditFormula={(target) => setFormulaModal({ open: true, editId: target.id, title: target.title, latex: target.content })} onExportSvg={(target) => void handleExportSvg(target)}
          />
        ))}
      </div>
      {activePicker && <BoardResourcePicker mode={activePicker} onClose={() => setActivePicker(null)} onPickFile={(file) => addNode('file', file.name, file.path, { projectSlug: file.project, refPath: file.path })} onPickProject={(project) => addNode('project', project.name, project.description || 'Project', { projectSlug: project.slug })} />}
      <div className="absolute left-1/2 top-3 z-20 -translate-x-1/2 md:hidden" onPointerDown={(event) => event.stopPropagation()}><BoardSwitcherPill /></div>
      <BoardFormulaModal isOpen={formulaModal.open} initialTitle={formulaModal.title} initialLatex={formulaModal.latex} onClose={() => setFormulaModal((prev) => ({ ...prev, open: false }))} onSubmit={handleFormulaSubmit} />
      <BoardToolbar activePicker={activePicker} zoom={zoom} hasSelection={Boolean(selectedId)} onAddNote={() => addNode('note', t('board.note'), t('board.defaultNote'))} onAddFormula={() => setFormulaModal({ open: true, editId: null, title: '', latex: '' })} onTogglePicker={(mode) => setActivePicker((prev) => (prev === mode ? null : mode))} onZoomStep={handleZoomStep} onResetZoom={() => { setZoom(1); setPan({ x: 0, y: 0 }) }} onDeleteSelected={() => { if (selectedId) { commit(nodes.filter((i) => i.id !== selectedId), edges.filter((e) => e.from !== selectedId && e.to !== selectedId)); setSelectedId(null) } }} />
    </div>
  )
}
