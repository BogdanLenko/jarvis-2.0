import { useCallback, useEffect, useMemo, useState, type FC } from 'react'
import { Plus } from 'lucide-react'
import { Button, EmptyState } from '@/components/ui'
import { StudyDecksGrid } from '@/features/study/decks'
import { FlashcardStage } from '@/features/study/FlashcardStage'
import { StudyMatchMode } from '@/features/study/match'
import { StudyQuizMode } from '@/features/study/quiz'
import { StudyRatings, type TStudyRating } from '@/features/study/StudyRatings'
import { StudyHeader, type IStudyPayload, type TStudyMode } from '@/features/study/types'
import { apiClient, useT } from '@/lib'
import { useWorkspaceStore } from '@/store'

export const StudyView: FC = () => {
  const { t } = useT()
  const [data, setData] = useState<IStudyPayload>({ decks: [], cards: [], quizzes: [], quizResults: [], matchRecords: [], updatedAt: '' })
  const [activeDeckName, setActiveDeckName] = useState<string | null>(null)
  const [mode, setMode] = useState<TStudyMode>('cards')
  const [index, setIndex] = useState(0)
  const [isFlipped, setIsFlipped] = useState(false)
  const [isAdding, setIsAdding] = useState(false)
  const [front, setFront] = useState('')
  const [back, setBack] = useState('')
  const [formula, setFormula] = useState('')
  const pushToast = useWorkspaceStore((state) => state.pushToast)
  const pendingStudyDeck = useWorkspaceStore((state) => state.pendingStudyDeck)
  const openStudyDeck = useWorkspaceStore((state) => state.openStudyDeck)
  const setActiveStudyDeck = useWorkspaceStore((state) => state.setActiveStudyDeck)
  const studyRev = useWorkspaceStore((state) => state.syncRev.study)

  const loadStudy = useCallback(async () => {
    try { setData(await apiClient.get<IStudyPayload>('/api/study')) }
    catch (err: unknown) { pushToast({ tone: 'error', message: err instanceof Error ? err.message : 'Study load failed' }) }
  }, [pushToast])

  useEffect(() => { void loadStudy() }, [loadStudy, studyRev])
  useEffect(() => { setActiveStudyDeck(activeDeckName); return () => setActiveStudyDeck(null) }, [activeDeckName, setActiveStudyDeck])
  useEffect(() => {
    if (pendingStudyDeck) { setActiveDeckName(pendingStudyDeck); setMode('cards'); setIndex(0); setIsFlipped(false); openStudyDeck(null) }
  }, [pendingStudyDeck, openStudyDeck])

  const deckCards = useMemo(() => (activeDeckName ? data.cards.filter((c) => c.deck === activeDeckName) : []), [data.cards, activeDeckName])
  const deckQuizzes = useMemo(() => (activeDeckName ? data.quizzes.filter((q) => q.deck === activeDeckName) : []), [data.quizzes, activeDeckName])
  const deckResults = useMemo(() => (activeDeckName ? data.quizResults.filter((r) => r.deck === activeDeckName) : []), [data.quizResults, activeDeckName])
  const currentCard = deckCards[index % Math.max(1, deckCards.length)]
  const progress = deckCards.length > 0 ? Math.round((((index % deckCards.length) + 1) / deckCards.length) * 100) : 0

  const accuracyPct = useMemo(() => {
    if (deckResults.length === 0) return null
    const totals = deckResults.reduce((acc, item) => ({ score: acc.score + item.score, total: acc.total + item.total }), { score: 0, total: 0 })
    return totals.total > 0 ? Math.round((totals.score / totals.total) * 100) : null
  }, [deckResults])

  const handleRate = async (rating: TStudyRating): Promise<void> => {
    if (!currentCard) return
    setData(await apiClient.put<IStudyPayload>('/api/study', { id: currentCard.id, rating }))
    setIsFlipped(false); setIndex((prev) => (prev + 1) % Math.max(1, deckCards.length))
  }

  const handleCreateCard = async (): Promise<void> => {
    if (!activeDeckName || !front.trim() || !back.trim()) return
    setData(await apiClient.post<IStudyPayload>('/api/study', { deck: activeDeckName, front, back, formula }))
    setFront(''); setBack(''); setFormula(''); setIsAdding(false); setIndex(0); setIsFlipped(false)
    pushToast({ tone: 'success', message: t('study.saveCard') })
  }

  if (!activeDeckName) {
    return (
      <div className="smooth-scroll flex min-h-0 flex-1 flex-col items-center overflow-y-auto px-4 pb-8 pt-2">
        <StudyDecksGrid
          data={data}
          onOpenDeck={(name) => { setActiveDeckName(name); setMode('cards'); setIndex(0); setIsFlipped(false); setIsAdding(false) }}
          onCreateDeck={async (payload) => { setData(await apiClient.post<IStudyPayload>('/api/study/decks', payload)); pushToast({ tone: 'success', message: payload.name }) }}
          onDeleteDeck={async (id, name) => { setData(await apiClient.delete<IStudyPayload>('/api/study/decks', { id, name })) }}
        />
      </div>
    )
  }

  return (
    <div className="smooth-scroll flex min-h-0 flex-1 flex-col items-center gap-6 overflow-y-auto px-4 pb-8 pt-2">
      <StudyHeader
        deckName={activeDeckName}
        mode={mode}
        onBackToDecks={() => { setActiveDeckName(null); setIsAdding(false) }}
        onChangeMode={setMode}
        cardsCount={deckCards.length}
        testsTaken={deckResults.length}
        accuracyPct={accuracyPct}
      />

      {mode === 'cards' && (
        <div key="cards" className="anim-view-in flex w-full max-w-xl flex-col items-center gap-5">
          <div className="flex w-full flex-col gap-2">
            <div className="flex items-center justify-between text-sm text-ink-secondary">
              <span>{deckCards.length > 0 ? (index % deckCards.length) + 1 : 0} / {deckCards.length}</span>
              <Button size="sm" variant="ghost" onClick={() => setIsAdding((prev) => !prev)}>
                <Plus size={16} aria-hidden="true" />
                <span>{t('common.add')}</span>
              </Button>
            </div>
            <div className="h-1 w-full overflow-hidden rounded-full bg-hairline-strong">
              <div className="h-full rounded-full bg-slate transition-all duration-200" style={{ width: `${progress}%` }} />
            </div>
          </div>

          {isAdding && (
            <form onSubmit={(event) => { event.preventDefault(); void handleCreateCard() }} className="anim-fade-in flex w-full flex-col gap-3 rounded-2xl border border-hairline bg-surface p-4 shadow-soft">
              <input value={front} onChange={(event) => setFront(event.target.value)} placeholder={t('study.question')} className="h-9 rounded-xl border border-hairline bg-surface-2 px-3 text-sm" />
              <input value={formula} onChange={(event) => setFormula(event.target.value)} placeholder={t('study.formulaOpt')} className="h-9 rounded-xl border border-hairline bg-surface-2 px-3 tabular-mono text-sm" />
              <input value={back} onChange={(event) => setBack(event.target.value)} placeholder={t('study.answer')} className="h-9 rounded-xl border border-hairline bg-surface-2 px-3 text-sm" />
              <Button type="submit" size="sm" variant="primary">{t('study.saveCard')}</Button>
            </form>
          )}

          {!currentCard ? (
            <EmptyState title={t('common.empty')} description={t('study.saveCard')} />
          ) : (
            <>
              <FlashcardStage card={currentCard} isFlipped={isFlipped} onToggleFlip={() => setIsFlipped((prev) => !prev)} />
              <StudyRatings onRate={(rating) => void handleRate(rating)} />
            </>
          )}
        </div>
      )}

      {mode === 'quiz' && (
        <div key="quiz" className="anim-view-in flex w-full justify-center">
          <StudyQuizMode
            quizzes={deckQuizzes}
            results={deckResults}
            onSaveResult={async (payload) => { setData(await apiClient.post<IStudyPayload>('/api/study/quiz-result', payload)); pushToast({ tone: 'success', message: `${payload.score}/${payload.total}` }) }}
          />
        </div>
      )}

      {mode === 'match' && (
        <div key="match" className="anim-view-in flex w-full justify-center">
          <StudyMatchMode
            deckKey={activeDeckName}
            deckCards={deckCards}
            records={data.matchRecords}
            onSaveRecord={async (deckKey, elapsedMs) => { setData(await apiClient.post<IStudyPayload>('/api/study/match-record', { deck: deckKey, elapsedMs })) }}
          />
        </div>
      )}
    </div>
  )
}
