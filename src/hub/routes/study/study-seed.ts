import type { IStudyData, IStudyQuiz } from '@/hub/hub-types'

const DECK_ACCENTS = ['slate', 'teal', 'sage', 'amber', 'plum', 'coral'] as const

export const DEFAULT_STUDY_QUIZZES: IStudyQuiz[] = [
  {
    id: 'q-mech-1',
    deck: 'Механика',
    title: 'Колебания и маятник Блэкберна',
    questions: [
      {
        id: 'qm1',
        prompt: 'Как изменится период математического маятника, если увеличить его длину в 4 раза?',
        formula: 'T = 2\\pi\\sqrt{\\frac{l}{g}}',
        options: ['Уменьшится в 2 раза', 'Увеличится в 2 раза', 'Увеличится в 4 раза', 'Не изменится'],
        correctIndex: 1,
        explanation: 'Период пропорционален квадратному корню из длины: √4 = 2.',
      },
      {
        id: 'qm2',
        prompt: 'При каком условии фигура Лиссажу в маятнике Блэкберна будет замкнутой?',
        formula: '\\frac{\\omega_x}{\\omega_z} = \\sqrt{\\frac{l_2}{l_1}}',
        options: ['Отношение частот иррационально', 'Затухание больше критического', 'Отношение частот рационально (p/q)', 'Масса груза равна 1 кг'],
        correctIndex: 2,
        explanation: 'Траектория повторяется через конечное число периодов только при рациональном ωx / ωz.',
      },
      {
        id: 'qm3',
        prompt: 'Какая величина сохраняется у идеального гармонического осциллятора без трения?',
        options: ['Импульс', 'Только кинетическая энергия', 'Только потенциальная энергия', 'Полная механическая энергия'],
        correctIndex: 3,
        explanation: 'При отсутствии диссипации сумма E_k + E_p постоянна.',
      },
    ],
  },
  {
    id: 'q-an-1',
    deck: 'Анализ',
    title: 'Затухание и фазовый портрет',
    questions: [
      {
        id: 'qa1',
        prompt: 'Как ведёт себя амплитуда слабо затухающих колебаний со временем?',
        formula: 'A(t) = A_0 e^{-\\gamma t}',
        options: ['Убывает линейно', 'Убывает экспоненциально', 'Растёт квадратично', 'Остаётся постоянной'],
        correctIndex: 1,
        explanation: 'Огибающая затухающего гармонического колебания задаётся экспонентой e^(-γt).',
      },
      {
        id: 'qa2',
        prompt: 'Какую траекторию образует фазовый портрет (x, v) при слабом трении γ > 0?',
        options: ['Окружность', 'Гипербола', 'Скручивающаяся спираль', 'Прямая линия'],
        correctIndex: 2,
        explanation: 'Потеря энергии плавно стягивает траекторию к устойчивому фокусу (0, 0).',
      },
    ],
  },
  {
    id: 'q-num-1',
    deck: 'Численные методы',
    title: 'Интегрирование ОДУ (RK4)',
    questions: [
      {
        id: 'qn1',
        prompt: 'Каков глобальный порядок точности классического метода Рунге–Кутты 4-го порядка?',
        options: ['O(h)', 'O(h²)', 'O(h⁴)', 'O(h⁵)'],
        correctIndex: 2,
        explanation: 'Локальная ошибка одного шага O(h⁵), глобальная накопленная ошибка — O(h⁴).',
      },
      {
        id: 'qn2',
        prompt: 'Что означает коэффициент детерминации R² = 1 в линейной регрессии?',
        formula: 'R^2 = 1 - \\frac{\\sum (y_i - \\hat{y}_i)^2}{\\sum (y_i - \\bar{y})^2}',
        options: ['Модель не объясняет дисперсию', 'Все точки лежат точно на прямой', 'Данные полностью случайны', 'Высокий уровень шума'],
        correctIndex: 1,
        explanation: 'При нулевой сумме квадратов остатков R² равен 1.',
      },
    ],
  },
]

export function normalizeStudyData(raw: Partial<IStudyData>): Required<IStudyData> {
  const cards = Array.isArray(raw.cards) ? raw.cards : []
  const quizzes = Array.isArray(raw.quizzes) && raw.quizzes.length > 0 ? raw.quizzes : DEFAULT_STUDY_QUIZZES
  const existingDecks = Array.isArray(raw.decks) ? [...raw.decks] : []
  const knownNames = new Set(existingDecks.map((d) => d.name))
  const now = new Date().toISOString()
  let accentIdx = existingDecks.length
  const ensureDeck = (name: string): void => {
    const trimmed = name.trim()
    if (!trimmed || knownNames.has(trimmed)) return
    knownNames.add(trimmed)
    existingDecks.push({ id: `deck-${accentIdx + 1}-${trimmed.toLowerCase().replace(/[^a-z0-9а-яё]+/gi, '-')}`, name: trimmed, description: '', accent: DECK_ACCENTS[accentIdx % DECK_ACCENTS.length]!, createdAt: now })
    accentIdx += 1
  }
  for (const card of cards) ensureDeck(card.deck)
  for (const quiz of quizzes) ensureDeck(quiz.deck)

  return {
    decks: existingDecks,
    cards,
    quizzes,
    quizResults: Array.isArray(raw.quizResults) ? raw.quizResults : [],
    matchRecords: Array.isArray(raw.matchRecords) ? raw.matchRecords : [],
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : now,
  }
}
