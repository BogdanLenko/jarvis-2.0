import type { IStudyCardItem } from '@/features/study/types'

export interface IMatchTile {
  id: string
  pairId: string
  kind: 'prompt' | 'answer'
  text: string
  isFormula: boolean
}

function shuffle<T>(items: T[]): T[] {
  const copy = [...items]
  for (let index = copy.length - 1; index > 0; index--) {
    const swap = Math.floor(Math.random() * (index + 1))
    const temp = copy[index]!
    copy[index] = copy[swap]!
    copy[swap] = temp
  }
  return copy
}

export function buildMatchTiles(deckCards: IStudyCardItem[], maxPairs = 6): IMatchTile[] {
  if (deckCards.length < 3) return []
  const picked = shuffle(deckCards).slice(0, maxPairs)
  const tiles: IMatchTile[] = []
  for (const card of picked) {
    tiles.push({ id: `${card.id}-p`, pairId: card.id, kind: 'prompt', text: card.front, isFormula: false })
    tiles.push({
      id: `${card.id}-a`,
      pairId: card.id,
      kind: 'answer',
      text: card.formula || card.back,
      isFormula: Boolean(card.formula),
    })
  }
  return shuffle(tiles)
}
