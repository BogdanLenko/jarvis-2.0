import { useEffect, useRef, useState, type FC } from 'react'
import { Check, ChevronDown, Plus, Trash2 } from 'lucide-react'
import { apiClient, cn, useT } from '@/lib'
import { useWorkspaceStore, type IBoardMetaItem } from '@/store'

interface IBoardsResponse { activeBoardId: string; boards: IBoardMetaItem[] }

export const BoardSwitcherPill: FC = () => {
  const { t } = useT()
  const activeTab = useWorkspaceStore((state) => state.activeTab)
  const boards = useWorkspaceStore((state) => state.boards)
  const activeBoardId = useWorkspaceStore((state) => state.activeBoardId)
  const setBoardsState = useWorkspaceStore((state) => state.setBoardsState)
  const setActiveBoardId = useWorkspaceStore((state) => state.setActiveBoardId)
  const pushToast = useWorkspaceStore((state) => state.pushToast)

  const [isOpen, setIsOpen] = useState(false)
  const [newName, setNewName] = useState('')
  const [isCreating, setIsCreating] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!isOpen) return
    const onDown = (event: MouseEvent): void => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) setIsOpen(false)
    }
    const onKey = (event: KeyboardEvent): void => { if (event.key === 'Escape') setIsOpen(false) }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('mousedown', onDown); window.removeEventListener('keydown', onKey) }
  }, [isOpen])

  if (activeTab !== 'board') return null
  const current = boards.find((b) => b.id === activeBoardId) ?? boards[0]

  const createBoard = async (): Promise<void> => {
    const trimmed = newName.trim()
    if (!trimmed) return
    setIsCreating(true)
    try {
      const res = await apiClient.post<IBoardsResponse>('/api/boards', { name: trimmed })
      setBoardsState(res.boards, res.activeBoardId)
      setNewName(''); setIsOpen(false)
      pushToast({ tone: 'success', message: trimmed })
    } catch (err: unknown) {
      pushToast({ tone: 'error', message: err instanceof Error ? err.message : 'Create failed' })
    } finally { setIsCreating(false) }
  }

  const deleteBoard = async (id: string): Promise<void> => {
    try {
      const res = await apiClient.delete<IBoardsResponse>('/api/boards', { id })
      setBoardsState(res.boards, res.activeBoardId)
    } catch (err: unknown) {
      pushToast({ tone: 'error', message: err instanceof Error ? err.message : 'Delete failed' })
    }
  }

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="inline-flex h-10 items-center gap-2 rounded-full border border-hairline bg-surface px-4 text-sm font-medium text-ink shadow-soft transition-colors hover:border-hairline-strong"
      >
        <span className="max-w-44 truncate">{current?.name ?? t('board.boards')}</span>
        <ChevronDown size={14} className={cn('text-ink-muted transition-transform', isOpen && 'rotate-180')} aria-hidden="true" />
      </button>

      {isOpen && (
        <div className="anim-pop-in absolute left-1/2 top-12 z-50 flex w-72 -translate-x-1/2 flex-col gap-2 rounded-2xl border border-hairline bg-surface p-2 shadow-float">
          <div className="smooth-scroll max-h-56 overflow-y-auto flex flex-col gap-1">
            {boards.map((board) => {
              const isSelected = board.id === activeBoardId
              return (
                <div key={board.id} className={cn('group flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm transition-colors', isSelected ? 'bg-surface-2 text-ink font-medium' : 'text-ink-secondary hover:bg-surface-2/60 hover:text-ink')}>
                  <button
                    type="button"
                    onClick={() => { setActiveBoardId(board.id); setIsOpen(false) }}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    <Check size={14} className={cn('shrink-0', isSelected ? 'text-slate opacity-100' : 'opacity-0')} aria-hidden="true" />
                    <span className="truncate">{board.name}</span>
                    <span className="ml-auto tabular-mono text-xs text-ink-muted">{board.nodeCount}</span>
                  </button>
                  {boards.length > 1 && (
                    <button
                      type="button"
                      onClick={() => void deleteBoard(board.id)}
                      aria-label={t('common.delete')}
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-ink-muted opacity-0 transition-opacity hover:bg-coral-soft hover:text-coral group-hover:opacity-100"
                    >
                      <Trash2 size={12} aria-hidden="true" />
                    </button>
                  )}
                </div>
              )
            })}
          </div>

          <form
            onSubmit={(event) => { event.preventDefault(); void createBoard() }}
            className="flex items-center gap-2 border-t border-hairline pt-2"
          >
            <input
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
              placeholder={t('board.boardName')}
              className="h-9 min-w-0 flex-1 rounded-xl border border-hairline bg-surface-2 px-3 text-xs text-ink placeholder:text-ink-muted focus:border-slate focus:outline-none"
            />
            <button
              type="submit"
              disabled={!newName.trim() || isCreating}
              aria-label={t('board.newBoard')}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate text-white transition-opacity disabled:opacity-40"
            >
              <Plus size={16} aria-hidden="true" />
            </button>
          </form>
        </div>
      )}
    </div>
  )
}
