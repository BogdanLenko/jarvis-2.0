import { useEffect, useMemo, useState, type FC } from 'react'
import { RotateCcw, Trophy } from 'lucide-react'
import { Badge, Button, EmptyState } from '@/components/ui'
import { buildMatchTiles, type IMatchTile } from '@/features/study/match/match-engine'
import type { IStudyCardItem, IStudyMatchRecord } from '@/features/study/types'
import { cn, renderLatexHtml, useT } from '@/lib'

export interface IStudyMatchModeProps {
  deckKey: string
  deckCards: IStudyCardItem[]
  records: IStudyMatchRecord[]
  onSaveRecord: (deck: string, elapsedMs: number) => Promise<void>
}

const PENALTY_MS = 2000

const MatchTileView: FC<{
  tile: IMatchTile
  isSelected: boolean
  isMatched: boolean
  isWrong: boolean
  onClick: () => void
}> = ({ tile, isSelected, isMatched, isWrong, onClick }) => {
  const latexHtml = useMemo(() => (tile.isFormula ? renderLatexHtml(tile.text, false) : ''), [tile.isFormula, tile.text])
  return (
    <button
      type="button"
      disabled={isMatched}
      onClick={onClick}
      className={cn(
        'flex min-h-24 items-center justify-center rounded-2xl border p-4 text-center text-sm shadow-soft transition-all duration-150',
        isMatched && 'border-sage bg-sage-soft text-sage opacity-40 scale-95 pointer-events-none',
        !isMatched && isWrong && 'border-coral bg-coral-soft text-coral',
        !isMatched && !isWrong && isSelected && 'border-slate bg-slate-soft text-ink scale-95',
        !isMatched && !isWrong && !isSelected && 'border-hairline bg-surface text-ink hover:border-hairline-strong',
      )}
    >
      {latexHtml ? (
        <span className="overflow-x-auto" dangerouslySetInnerHTML={{ __html: latexHtml }} />
      ) : (
        <span className="leading-snug">{tile.text}</span>
      )}
    </button>
  )
}

export const StudyMatchMode: FC<IStudyMatchModeProps> = ({ deckKey, deckCards, records, onSaveRecord }) => {
  const { t } = useT()
  const [seed, setSeed] = useState(0)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [matchedPairs, setMatchedPairs] = useState<string[]>([])
  const [wrongIds, setWrongIds] = useState<string[]>([])
  const [startedAt, setStartedAt] = useState<number>(() => Date.now())
  const [elapsedMs, setElapsedMs] = useState(0)
  const [penaltyMs, setPenaltyMs] = useState(0)

  const tiles = useMemo(() => buildMatchTiles(deckCards, 6), [deckCards, seed])
  const totalPairs = Math.floor(tiles.length / 2)
  const isComplete = totalPairs > 0 && matchedPairs.length === totalPairs
  const bestRecord = records.find((item) => item.deck === deckKey) ?? null

  useEffect(() => {
    setSelectedId(null); setMatchedPairs([]); setWrongIds([])
    setStartedAt(Date.now()); setElapsedMs(0); setPenaltyMs(0)
  }, [deckKey, seed])

  useEffect(() => {
    if (isComplete || totalPairs === 0) return
    const timer = window.setInterval(() => setElapsedMs(Date.now() - startedAt + penaltyMs), 100)
    return () => window.clearInterval(timer)
  }, [isComplete, startedAt, penaltyMs, totalPairs])

  const handleTileClick = (tile: IMatchTile): void => {
    if (wrongIds.length > 0 || matchedPairs.includes(tile.pairId)) return
    if (!selectedId) { setSelectedId(tile.id); return }
    if (selectedId === tile.id) { setSelectedId(null); return }

    const first = tiles.find((item) => item.id === selectedId)
    if (!first) return
    if (first.pairId === tile.pairId && first.kind !== tile.kind) {
      const nextMatched = [...matchedPairs, tile.pairId]
      setMatchedPairs(nextMatched)
      setSelectedId(null)
      if (nextMatched.length === totalPairs) {
        const finalMs = Date.now() - startedAt + penaltyMs
        setElapsedMs(finalMs)
        void onSaveRecord(deckKey, finalMs)
      }
      return
    }

    setWrongIds([first.id, tile.id])
    setPenaltyMs((prev) => prev + PENALTY_MS)
    setSelectedId(null)
    window.setTimeout(() => setWrongIds([]), 450)
  }

  if (totalPairs === 0) {
    return <EmptyState title={t('study.notEnough')} />
  }

  return (
    <div className="flex w-full max-w-3xl flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Badge tone="slate" className="tabular-mono text-sm px-3 py-1">{(elapsedMs / 1000).toFixed(1)} s</Badge>
          {bestRecord && (
            <Badge tone="sage" className="tabular-mono">
              <Trophy size={12} aria-hidden="true" />
              <span>{t('study.best')}: {(bestRecord.bestMs / 1000).toFixed(1)} s</span>
            </Badge>
          )}
        </div>
        <Button size="sm" variant="ghost" onClick={() => setSeed((prev) => prev + 1)}>
          <RotateCcw size={16} aria-hidden="true" />
          <span>{t('common.reset')}</span>
        </Button>
      </div>

      {isComplete ? (
        <div className="flex flex-col items-center gap-4 rounded-3xl border border-sage bg-surface p-8 text-center shadow-float">
          <Trophy size={32} className="text-sage" aria-hidden="true" />
          <h3 className="text-xl font-semibold text-ink">{t('study.matchDone')}</h3>
          <p className="tabular-mono text-2xl font-semibold text-sage">{(elapsedMs / 1000).toFixed(1)} s</p>
          <Button variant="primary" onClick={() => setSeed((prev) => prev + 1)}>
            <RotateCcw size={16} aria-hidden="true" />
            <span>{t('study.playAgain')}</span>
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
          {tiles.map((tile) => (
            <MatchTileView
              key={tile.id}
              tile={tile}
              isSelected={selectedId === tile.id}
              isMatched={matchedPairs.includes(tile.pairId)}
              isWrong={wrongIds.includes(tile.id)}
              onClick={() => handleTileClick(tile)}
            />
          ))}
        </div>
      )}
    </div>
  )
}
