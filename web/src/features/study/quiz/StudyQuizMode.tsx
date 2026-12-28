import { useMemo, useState, type FC } from 'react'
import { ArrowRight, CheckCircle2, XCircle } from 'lucide-react'
import { Badge, Button, EmptyState } from '@/components/ui'
import { QuizSummary } from '@/features/study/quiz/QuizSummary'
import type { IStudyQuiz, IStudyQuizResult } from '@/features/study/types'
import { cn, renderLatexHtml, useT } from '@/lib'

export interface IStudyQuizModeProps {
  quizzes: IStudyQuiz[]
  results: IStudyQuizResult[]
  onSaveResult: (payload: { quizId: string; deck: string; score: number; total: number; wrongQuestionIds: string[] }) => Promise<void>
}

export const StudyQuizMode: FC<IStudyQuizModeProps> = ({ quizzes, results, onSaveResult }) => {
  const { t } = useT()
  const [activeQuizId, setActiveQuizId] = useState<string | null>(null)
  const [qIndex, setQIndex] = useState(0)
  const [selectedOption, setSelectedOption] = useState<number | null>(null)
  const [score, setScore] = useState(0)
  const [wrongIds, setWrongIds] = useState<string[]>([])
  const [isFinished, setIsFinished] = useState(false)

  const activeQuiz = quizzes.find((item) => item.id === activeQuizId) ?? null
  const currentQuestion = activeQuiz?.questions[qIndex] ?? null
  const formulaHtml = useMemo(
    () => (currentQuestion?.formula ? renderLatexHtml(currentQuestion.formula, true) : ''),
    [currentQuestion?.formula],
  )

  const startQuiz = (quizId: string): void => {
    setActiveQuizId(quizId); setQIndex(0); setSelectedOption(null)
    setScore(0); setWrongIds([]); setIsFinished(false)
  }

  const chooseOption = (idx: number): void => {
    if (!currentQuestion || selectedOption !== null) return
    setSelectedOption(idx)
    if (idx === currentQuestion.correctIndex) setScore((prev) => prev + 1)
    else setWrongIds((prev) => [...prev, currentQuestion.id])
  }

  const handleNext = async (): Promise<void> => {
    if (!activeQuiz) return
    if (qIndex + 1 < activeQuiz.questions.length) { setQIndex((prev) => prev + 1); setSelectedOption(null); return }
    setIsFinished(true)
    await onSaveResult({ quizId: activeQuiz.id, deck: activeQuiz.deck, score, total: activeQuiz.questions.length, wrongQuestionIds: wrongIds })
  }

  if (quizzes.length === 0) {
    return <EmptyState title={t('study.noQuizzes')} />
  }

  if (!activeQuiz) {
    return (
      <div className="grid w-full max-w-3xl grid-cols-1 gap-3 sm:grid-cols-2">
        {quizzes.map((quiz) => {
          const attempts = results.filter((item) => item.quizId === quiz.id)
          const best = attempts.length > 0 ? Math.max(...attempts.map((a) => Math.round((a.score / a.total) * 100))) : null
          return (
            <button
              key={quiz.id}
              type="button"
              onClick={() => startQuiz(quiz.id)}
              className="flex flex-col gap-3 rounded-2xl border border-hairline bg-surface p-5 text-left shadow-soft transition-colors hover:border-hairline-strong"
            >
              <div className="flex items-center justify-between gap-2">
                <Badge tone="slate">{quiz.deck}</Badge>
                {best !== null && <Badge tone={best >= 80 ? 'sage' : 'amber'}>{best}%</Badge>}
              </div>
              <h3 className="text-base font-semibold text-ink">{quiz.title}</h3>
              <span className="tabular-mono text-xs text-ink-muted">
                Вопросов: {quiz.questions.length}{attempts.length > 0 ? ` · Попыток: ${attempts.length}` : ''}
              </span>
            </button>
          )
        })}
      </div>
    )
  }

  if (isFinished || !currentQuestion) {
    return (
      <QuizSummary
        title={activeQuiz.title}
        score={score}
        total={activeQuiz.questions.length}
        recentResults={results.filter((item) => item.quizId === activeQuiz.id)}
        onRestart={() => startQuiz(activeQuiz.id)}
        onBackToList={() => setActiveQuizId(null)}
      />
    )
  }

  return (
    <div className="flex w-full max-w-2xl flex-col gap-5 rounded-3xl border border-hairline bg-surface p-7 shadow-float">
      <div className="flex items-center justify-between text-xs text-ink-muted">
        <Badge tone="slate">{activeQuiz.deck}</Badge>
        <span className="tabular-mono">Вопрос {qIndex + 1} из {activeQuiz.questions.length}</span>
      </div>

      <p className="text-lg font-medium leading-relaxed text-ink">{currentQuestion.prompt}</p>
      {formulaHtml && <div className="overflow-x-auto text-center text-ink" dangerouslySetInnerHTML={{ __html: formulaHtml }} />}

      <div className="flex flex-col gap-2">
        {currentQuestion.options.map((option, idx) => {
          const isPicked = selectedOption === idx
          const isCorrect = idx === currentQuestion.correctIndex
          const showState = selectedOption !== null
          return (
            <button
              key={option}
              type="button"
              onClick={() => chooseOption(idx)}
              className={cn(
                'flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left text-sm transition-colors',
                !showState && 'border-hairline bg-surface-2/60 text-ink hover:border-slate',
                showState && isCorrect && 'border-sage bg-sage-soft text-sage font-medium',
                showState && isPicked && !isCorrect && 'border-coral bg-coral-soft text-coral',
                showState && !isPicked && !isCorrect && 'border-hairline bg-surface text-ink-muted opacity-60',
              )}
            >
              <span>{option}</span>
              {showState && isCorrect && <CheckCircle2 size={16} className="shrink-0" aria-hidden="true" />}
              {showState && isPicked && !isCorrect && <XCircle size={16} className="shrink-0" aria-hidden="true" />}
            </button>
          )
        })}
      </div>

      {selectedOption !== null && (
        <div className="flex flex-col gap-3 rounded-2xl bg-surface-2 p-4">
          <p className="text-sm text-ink-secondary">{currentQuestion.explanation}</p>
          <div className="flex justify-end">
            <Button size="sm" variant="primary" onClick={() => void handleNext()}>
              <span>{qIndex + 1 < activeQuiz.questions.length ? t('study.next') : t('study.finish')}</span>
              <ArrowRight size={16} aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
