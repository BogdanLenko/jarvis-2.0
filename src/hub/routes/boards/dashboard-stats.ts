import type { IBoardDocument, IHubTask, IStudyData } from '@/hub/hub-types'
import { normalizeStudyData } from '@/hub/routes/study/study-seed'
import type { ProjectsService } from '@/hub/workspace'

export interface IDashboardActivityPoint {
  date: string; label: string; files: number; quizzes: number; tasks: number; total: number
}
export interface IDashboardBreakdownItem {
  key: 'scene' | 'plot' | 'csv' | 'md' | 'pdf' | 'other'; count: number; accent: string
}
export interface IDashboardAnalytics {
  activity: IDashboardActivityPoint[]
  fileBreakdown: IDashboardBreakdownItem[]
  totalFiles: number; totalBytes: number; boardsCount: number
  decksCount: number; dueCardsCount: number; masteredCardsCount: number; streakDays: number
  projects: Array<{ slug: string; name: string; accent: string; fileCount: number }>
  deckStats: Array<{ name: string; accent: string; cards: number; mastered: number; quizzes: number }>
}

const ACCENT_BY_CAT = { scene: 'slate', plot: 'teal', csv: 'sage', md: 'amber', pdf: 'coral', other: 'plum' } as const

function dayKey(iso: string): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10)
}

export async function buildDashboardAnalytics(
  projects: ProjectsService,
  tasks: IHubTask[],
  rawStudy: Partial<IStudyData>,
  boards: IBoardDocument[],
): Promise<IDashboardAnalytics> {
  const [projectList, allFiles] = await Promise.all([projects.listProjects(), projects.listAllFiles()])
  const study = normalizeStudyData(rawStudy)

  const counts: Record<IDashboardBreakdownItem['key'], number> = { scene: 0, plot: 0, csv: 0, md: 0, pdf: 0, other: 0 }
  let totalBytes = 0
  for (const file of allFiles) {
    totalBytes += file.size
    if (file.kind === 'scene') counts.scene += 1
    else if (file.kind === 'plot') counts.plot += 1
    else if (file.ext === 'csv') counts.csv += 1
    else if (file.ext === 'md') counts.md += 1
    else if (file.ext === 'pdf') counts.pdf += 1
    else counts.other += 1
  }
  const fileBreakdown: IDashboardBreakdownItem[] = (Object.keys(counts) as Array<IDashboardBreakdownItem['key']>)
    .filter((key) => counts[key] > 0)
    .map((key) => ({ key, count: counts[key], accent: ACCENT_BY_CAT[key] }))

  const now = new Date()
  const dayMap = new Map<string, IDashboardActivityPoint>()
  const activity: IDashboardActivityPoint[] = []
  for (let offset = 13; offset >= 0; offset--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - offset))
    const key = d.toISOString().slice(0, 10)
    const pt: IDashboardActivityPoint = { date: key, label: key.slice(5), files: 0, quizzes: 0, tasks: 0, total: 0 }
    dayMap.set(key, pt); activity.push(pt)
  }
  for (const file of allFiles) { const pt = dayMap.get(dayKey(file.updatedAt)); if (pt) { pt.files += 1; pt.total += 1 } }
  for (const q of study.quizResults) { const pt = dayMap.get(dayKey(q.completedAt)); if (pt) { pt.quizzes += 1; pt.total += 1 } }
  for (const task of tasks) { const pt = dayMap.get(dayKey(task.updatedAt || task.createdAt)); if (pt) { pt.tasks += 1; pt.total += 1 } }

  let streakDays = 0
  for (let i = activity.length - 1; i >= 0; i--) {
    if (activity[i]!.total > 0) streakDays += 1
    else if (i < activity.length - 1) break
  }

  const nowMs = Date.now()
  const dueCardsCount = study.cards.filter((c) => new Date(c.dueAt).getTime() <= nowMs).length
  const masteredCardsCount = study.cards.filter((c) => c.reps >= 2 && c.intervalDays >= 2).length
  const deckStats = study.decks.map((deck) => {
    const cards = study.cards.filter((c) => c.deck === deck.name)
    return {
      name: deck.name, accent: deck.accent, cards: cards.length,
      mastered: cards.filter((c) => c.reps >= 2 && c.intervalDays >= 2).length,
      quizzes: study.quizResults.filter((r) => r.deck === deck.name).length,
    }
  })

  return {
    activity, fileBreakdown, totalFiles: allFiles.length, totalBytes, boardsCount: boards.length,
    decksCount: study.decks.length, dueCardsCount, masteredCardsCount, streakDays,
    projects: projectList.map((p) => ({ slug: p.slug, name: p.name, accent: p.accent, fileCount: p.fileCount })),
    deckStats,
  }
}
