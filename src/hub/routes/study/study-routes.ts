import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { IStudyCard, IStudyData, IStudyDeck, IStudyQuiz, IStudyQuizResult } from '@/hub/hub-types'
import { normalizeStudyData } from '@/hub/routes/study/study-seed'
import { ProjectsService } from '@/hub/workspace'

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8' } })
}

async function readStudy(studyPath: string): Promise<Required<IStudyData>> {
  const raw = await readFile(studyPath, 'utf8').then((txt) => JSON.parse(txt) as Partial<IStudyData>).catch(() => ({}))
  return normalizeStudyData(raw)
}

export async function handleStudyRoute(
  request: Request,
  url: URL,
  projects: ProjectsService,
): Promise<Response | null> {
  const { pathname } = url
  if (!pathname.startsWith('/api/study')) return null
  const method = request.method
  const studyPath = join(projects.hubDir, 'study.json')
  await projects.init()

  if (pathname === '/api/study' && method === 'GET') {
    return json(await readStudy(studyPath))
  }

  if (pathname === '/api/study/decks' && method === 'POST') {
    const body = (await request.json().catch(() => null)) as { name?: string; description?: string; accent?: string } | null
    const name = body?.name?.trim()
    if (!name) return json({ error: 'Deck name required' }, 400)
    const current = await readStudy(studyPath)
    if (current.decks.some((d) => d.name.toLowerCase() === name.toLowerCase())) return json({ error: 'Deck already exists' }, 409)
    const deck: IStudyDeck = { id: `deck-${Date.now()}`, name, description: body?.description?.trim() ?? '', accent: body?.accent?.trim() || 'slate', createdAt: new Date().toISOString() }
    const next = { ...current, decks: [deck, ...current.decks], updatedAt: new Date().toISOString() }
    await writeFile(studyPath, JSON.stringify(next, null, 2), 'utf8')
    return json(next, 201)
  }

  if (pathname === '/api/study/decks' && method === 'DELETE') {
    const body = (await request.json().catch(() => null)) as { id?: string; name?: string } | null
    const current = await readStudy(studyPath)
    const target = current.decks.find((d) => (body?.id && d.id === body.id) || (body?.name && d.name === body.name))
    if (!target) return json({ error: 'Deck not found' }, 404)
    const next = {
      ...current,
      decks: current.decks.filter((d) => d.id !== target.id),
      cards: current.cards.filter((c) => c.deck !== target.name),
      quizzes: current.quizzes.filter((q) => q.deck !== target.name),
      updatedAt: new Date().toISOString(),
    }
    await writeFile(studyPath, JSON.stringify(next, null, 2), 'utf8')
    return json(next)
  }

  if (pathname === '/api/study' && method === 'POST') {
    const body = (await request.json()) as Partial<IStudyCard>
    if (!body.front?.trim() || !body.back?.trim()) return json({ error: 'Front and back required' }, 400)
    const current = await readStudy(studyPath)
    const card: IStudyCard = {
      id: `c-${Date.now()}`, deck: body.deck?.trim() || 'Общее', front: body.front.trim(), back: body.back.trim(),
      ...(body.formula?.trim() ? { formula: body.formula.trim() } : {}),
      intervalDays: 1, ease: 2.5, dueAt: new Date().toISOString(), reps: 0,
    }
    const next = { ...current, cards: [card, ...current.cards], updatedAt: new Date().toISOString() }
    await writeFile(studyPath, JSON.stringify(next, null, 2), 'utf8')
    return json(next, 201)
  }

  if (pathname === '/api/study' && method === 'PUT') {
    const body = (await request.json()) as { id?: string; rating?: 'again' | 'hard' | 'good' | 'easy' }
    const current = await readStudy(studyPath)
    const cards = current.cards.map((card) => {
      if (card.id !== body.id) return card
      const factor = body.rating === 'again' ? 0.5 : body.rating === 'hard' ? 1.2 : body.rating === 'easy' ? 2.8 : 2.0
      const intervalDays = body.rating === 'again' ? 0.01 : Math.max(1, Math.round(card.intervalDays * factor))
      const ease = Math.max(1.3, Math.min(3.5, card.ease + (body.rating === 'easy' ? 0.15 : body.rating === 'again' ? -0.2 : 0)))
      return { ...card, intervalDays, ease, reps: card.reps + 1, dueAt: new Date(Date.now() + intervalDays * 86_400_000).toISOString() }
    })
    const next = { ...current, cards, updatedAt: new Date().toISOString() }
    await writeFile(studyPath, JSON.stringify(next, null, 2), 'utf8')
    return json(next)
  }

  if (pathname === '/api/study/quiz' && method === 'POST') {
    const body = (await request.json()) as Partial<IStudyQuiz>
    if (!body.title?.trim() || !Array.isArray(body.questions) || body.questions.length === 0) {
      return json({ error: 'Quiz title and questions required' }, 400)
    }
    const current = await readStudy(studyPath)
    const quiz: IStudyQuiz = {
      id: body.id?.trim() || `q-${Date.now()}`,
      deck: body.deck?.trim() || 'Общее',
      title: body.title.trim(),
      questions: body.questions,
    }
    const filtered = current.quizzes.filter((item) => item.id !== quiz.id)
    const next = { ...current, quizzes: [quiz, ...filtered], updatedAt: new Date().toISOString() }
    await writeFile(studyPath, JSON.stringify(next, null, 2), 'utf8')
    return json(next, 201)
  }

  if (pathname === '/api/study/quiz-result' && method === 'POST') {
    const body = (await request.json()) as { quizId?: string; deck?: string; score?: number; total?: number; wrongQuestionIds?: string[] }
    if (!body.quizId || typeof body.score !== 'number' || typeof body.total !== 'number') {
      return json({ error: 'Invalid quiz result' }, 400)
    }
    const current = await readStudy(studyPath)
    const result: IStudyQuizResult = {
      id: `qr-${Date.now()}`,
      quizId: body.quizId,
      deck: body.deck || 'Общее',
      score: Math.max(0, body.score),
      total: Math.max(1, body.total),
      completedAt: new Date().toISOString(),
      wrongQuestionIds: Array.isArray(body.wrongQuestionIds) ? body.wrongQuestionIds : [],
    }
    const next = { ...current, quizResults: [result, ...current.quizResults].slice(0, 100), updatedAt: new Date().toISOString() }
    await writeFile(studyPath, JSON.stringify(next, null, 2), 'utf8')
    return json(next, 201)
  }

  if (pathname === '/api/study/match-record' && method === 'POST') {
    const body = (await request.json()) as { deck?: string; elapsedMs?: number }
    if (typeof body.elapsedMs !== 'number' || body.elapsedMs <= 0) {
      return json({ error: 'Invalid elapsedMs' }, 400)
    }
    const deck = body.deck?.trim() || 'all'
    const current = await readStudy(studyPath)
    const existing = current.matchRecords.find((record) => record.deck === deck)
    const bestMs = existing ? Math.min(existing.bestMs, Math.round(body.elapsedMs)) : Math.round(body.elapsedMs)
    const records = [
      { deck, bestMs, updatedAt: new Date().toISOString() },
      ...current.matchRecords.filter((record) => record.deck !== deck),
    ]
    const next = { ...current, matchRecords: records, updatedAt: new Date().toISOString() }
    await writeFile(studyPath, JSON.stringify(next, null, 2), 'utf8')
    return json(next, 201)
  }

  return null
}
