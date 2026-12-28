export type TStudyMode = 'cards' | 'quiz' | 'match'

export interface IStudyDeckItem {
  id: string
  name: string
  description: string
  accent: string
  createdAt: string
}

export interface IStudyCardItem {
  id: string
  deck: string
  front: string
  back: string
  formula?: string
  intervalDays: number
  ease: number
  dueAt: string
  reps: number
}

export interface IStudyQuizQuestion {
  id: string
  prompt: string
  formula?: string
  options: string[]
  correctIndex: number
  explanation: string
}

export interface IStudyQuiz {
  id: string
  deck: string
  title: string
  questions: IStudyQuizQuestion[]
}

export interface IStudyQuizResult {
  id: string
  quizId: string
  deck: string
  score: number
  total: number
  completedAt: string
  wrongQuestionIds: string[]
}

export interface IStudyMatchRecord {
  deck: string
  bestMs: number
  updatedAt: string
}

export interface IStudyPayload {
  decks: IStudyDeckItem[]
  cards: IStudyCardItem[]
  quizzes: IStudyQuiz[]
  quizResults: IStudyQuizResult[]
  matchRecords: IStudyMatchRecord[]
  updatedAt: string
}
