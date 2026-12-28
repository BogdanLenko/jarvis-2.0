import { useState, type FC } from 'react'
import { Layers, Plus } from 'lucide-react'
import { Badge, Button, EmptyState } from '@/components/ui'
import { CreateDeckForm } from '@/features/study/decks/CreateDeckForm'
import { StudyDeckCard } from '@/features/study/decks/StudyDeckCard'
import type { IStudyPayload } from '@/features/study/types'
import { useT } from '@/lib'

export interface IStudyDecksGridProps {
  data: IStudyPayload
  onOpenDeck: (deckName: string) => void
  onCreateDeck: (payload: { name: string; description: string; accent: string }) => Promise<void>
  onDeleteDeck: (deckId: string, deckName: string) => Promise<void>
}

export const StudyDecksGrid: FC<IStudyDecksGridProps> = ({ data, onOpenDeck, onCreateDeck, onDeleteDeck }) => {
  const { t } = useT()
  const [isCreating, setIsCreating] = useState(false)
  const nowMs = Date.now()
  const totalCards = data.cards.length
  const totalDue = data.cards.filter((c) => new Date(c.dueAt).getTime() <= nowMs).length

  return (
    <div className="flex w-full max-w-5xl flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-ink">{t('study.decksTitle')}</h1>
          <div className="mt-1 flex items-center gap-2">
            <Badge tone="neutral">{data.decks.length} {t('study.decksTitle').toLowerCase()}</Badge>
            <Badge tone="slate">{totalCards} {t('study.statCards').toLowerCase()}</Badge>
            {totalDue > 0 && <Badge tone="amber">{totalDue} {t('study.dueNow')}</Badge>}
          </div>
        </div>
        <Button size="sm" variant="primary" onClick={() => setIsCreating((prev) => !prev)}>
          <Plus size={16} aria-hidden="true" />
          <span>{t('study.newDeck')}</span>
        </Button>
      </div>

      {isCreating && (
        <CreateDeckForm
          onCancel={() => setIsCreating(false)}
          onCreate={async (payload) => { await onCreateDeck(payload); setIsCreating(false) }}
        />
      )}

      {data.decks.length === 0 ? (
        <EmptyState icon={<Layers size={24} aria-hidden="true" />} title={t('common.empty')} description={t('study.newDeck')} />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.decks.map((deck) => {
            const cards = data.cards.filter((c) => c.deck === deck.name)
            const dueCount = cards.filter((c) => new Date(c.dueAt).getTime() <= nowMs).length
            const masteredCount = cards.filter((c) => c.reps >= 2 && c.intervalDays >= 2).length
            const quizzesCount = data.quizzes.filter((q) => q.deck === deck.name).length
            const bestMatch = data.matchRecords.find((r) => r.deck === deck.name)?.bestMs ?? null
            return (
              <StudyDeckCard
                key={deck.id}
                deck={deck}
                cardsCount={cards.length}
                dueCount={dueCount}
                masteredCount={masteredCount}
                quizzesCount={quizzesCount}
                bestMatchMs={bestMatch}
                onOpen={() => onOpenDeck(deck.name)}
                onDelete={() => void onDeleteDeck(deck.id, deck.name)}
              />
            )
          })}
        </div>
      )}
    </div>
  )
}
