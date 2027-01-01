import { readdir, writeFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { IBoardData, ISceneManifest, IStudyData } from '@/hub/hub-types'
import { DEFAULT_STUDY_QUIZZES } from '@/hub/routes/study/study-seed'
import { DEMO_BLACKBURN_LOGIC, DEMO_CIRCUIT, DEMO_PLOT_LOGIC } from '@/hub/workspace/ops'
import { ensureDir } from '@/hub/workspace/safe-path'

const DEMO_MANIFEST: ISceneManifest = {
  id: 'blackburn-pendulum',
  title: 'Маятник Блэкберна',
  description: 'Связанные колебания в плоскостях X и Z с формированием фигур Лиссажу.',
  engine: 'blackburn',
  params: [
    { id: 'ratio', label: 'Соотношение частот (ωx/ωz)', min: 0.5, max: 3.0, step: 0.05, value: 1.5, accent: 'slate', resetsTrajectory: false },
    { id: 'phase', label: 'Сдвиг фазы (δ)', min: 0, max: 180, step: 5, value: 45, unit: '°', accent: 'slate', resetsTrajectory: false },
    { id: 'speed', label: 'Скорость', min: 0.2, max: 2.5, step: 0.1, value: 1.0, unit: '×', accent: 'teal', resetsTrajectory: false },
    { id: 'damping', label: 'Затухание (γ)', min: 0.0, max: 0.25, step: 0.005, value: 0.005, accent: 'slate', resetsTrajectory: false },
    { id: 'gravity', label: 'Гравитация (g)', min: 1.6, max: 20.0, step: 0.1, value: 9.81, unit: 'м/с²', accent: 'slate', resetsTrajectory: false },
    { id: 'noise', label: 'Шум (стохаст.)', min: 0.0, max: 0.4, step: 0.01, value: 0.0, accent: 'slate', resetsTrajectory: false },
    { id: 'mass', label: 'Масса груза', min: 0.2, max: 5.0, step: 0.1, value: 1.2, unit: 'кг', accent: 'slate', resetsTrajectory: false },
  ],
  toggles: [{ id: 'showTrajectory', label: 'Показывать траекторию', value: true }, { id: 'showVectors', label: 'Показывать векторы', value: true }, { id: 'loop', label: 'Зациклить воспроизведение', value: true }],
  metrics: [{ id: 't', label: 't', unit: 's', precision: 2 }, { id: 'E', label: 'E', unit: 'J', precision: 2 }, { id: 'x', label: 'x(t)', unit: 'm', precision: 3 }, { id: 'z', label: 'z(t)', unit: 'm', precision: 3 }, { id: 'vx', label: 'v_x', unit: 'm/s', precision: 2 }, { id: 'vy', label: 'v_y', unit: 'm/s', precision: 2 }, { id: 'vz', label: 'v_z', unit: 'm/s', precision: 2 }, { id: 'maxAngleDeg', label: 'θ_max', unit: '°', precision: 1 }, { id: 'ek', label: 'E_k', unit: 'J', precision: 2 }, { id: 'ep', label: 'E_p', unit: 'J', precision: 2 }, { id: 'lx', label: 'L_x', unit: 'm', precision: 2 }, { id: 'lz', label: 'L_z', unit: 'm', precision: 2 }],
  camera: { position: [5.2, 3.6, 5.8], target: [0, 1.35, 0] },
  durationSec: 12,
}

const DEMO_PHYSICS = `// Связанный 3D-лагранжиан маятника Блэкберна (совпадает с blackburn-physics.ts)
export function computeLengths(ratio) {
  const r = Math.max(0.4, Math.min(3.0, ratio)); const L = 2.40
  return r >= 1 ? { lx: L / (r * r), lz: L, lUpper: L - L / (r * r), isSwapped: false }
    : { lx: L, lz: L * r * r, lUpper: L - L * r * r, isSwapped: true }
}
export function derivatives(s, p) {
  const { lx, lz, lUpper, isSwapped } = computeLengths(p.ratio); const drag = 2 * Math.max(0, p.damping)
  const a = isSwapped ? s.phi : s.theta, b = isSwapped ? s.theta : s.phi
  const da = isSwapped ? s.omegaZ : s.omegaX, db = isSwapped ? s.omegaX : s.omegaZ
  const lL = isSwapped ? lz : lx, R = lUpper + lL * Math.cos(a)
  const dda = -(p.gravity / lL) * Math.sin(a) * Math.cos(b) - (R / lL) * Math.sin(a) * db * db - drag * da
  const ddb = -(p.gravity / R) * Math.sin(b) + ((2 * lL * Math.sin(a)) / R) * da * db - drag * db
  return isSwapped ? { dTheta: s.omegaX, dPhi: s.omegaZ, dOmegaX: ddb, dOmegaZ: dda }
    : { dTheta: s.omegaX, dPhi: s.omegaZ, dOmegaX: dda, dOmegaZ: ddb }
}
`

const DEMO_SCENE = `// Декларативная карта объектов сцены
export const sceneLayout = {
  frame: { width: 3.4, height: 3.2 },
  bob: { radius: 0.16, material: 'brushed-metal' },
  trail: { maxPoints: 720, colorToken: 'slate' },
  vectors: { velocityToken: 'coral', accelToken: 'amber' },
}
`

const DEMO_PLOT = {
  type: 'line',
  title: 'Затухающее колебание',
  formula: 'A*exp(-gamma*t)*cos(omega*t)',
  xLabel: 't, с',
  yLabel: 'x(t)',
  xRange: [0, 10],
  params: [
    { id: 'A', label: 'Амплитуда (A)', min: 0.5, max: 3.0, step: 0.1, value: 1.8, accent: 'slate' },
    { id: 'gamma', label: 'Затухание (γ)', min: 0.0, max: 0.8, step: 0.02, value: 0.24, accent: 'coral' },
    { id: 'omega', label: 'Частота (ω)', min: 1.0, max: 8.0, step: 0.1, value: 3.6, accent: 'teal' },
  ],
  options: { showEnvelope: true, areaFill: true, accent: 'slate' },
  logic: DEMO_PLOT_LOGIC,
}

const DEMO_CSV = [
  't_s,x_m,z_m,vx_ms,vz_ms,E_k_J,E_p_J',
  '0.00,0.920,0.680,0.000,0.000,0.000,6.412', '0.40,0.714,0.342,-0.985,-1.540,2.008,4.365',
  '0.80,0.184,-0.296,-1.520,-1.412,2.584,3.720', '1.20,-0.412,-0.648,-1.180,-0.320,0.896,5.324',
  '1.60,-0.802,-0.492,-0.340,0.960,0.622,5.512', '2.00,-0.788,0.118,0.610,1.490,1.556,4.510',
  '2.40,-0.344,0.584,1.310,0.840,1.454,4.544', '2.80,0.298,0.592,1.380,-0.420,1.248,4.682',
  '3.20,0.742,0.146,0.760,-1.360,1.458,4.410', '3.60,0.794,-0.428,-0.280,-1.180,0.882,4.918',
].join('\n')

const DEMO_MD = `# Маятник Блэкберна

Двухмерный гармонический маятник с двумя эффективными длинами подвеса $l_1$ и $l_2$.

$$\\ddot{\\alpha} + 2\\gamma \\dot{\\alpha} + \\frac{g}{L_{\\text{lower}}}\\sin\\alpha\\cos\\beta + \\frac{R}{L_{\\text{lower}}}\\sin\\alpha\\,\\dot\\beta^2 = 0, \\qquad R(\\alpha) = L_{\\text{upper}} + L_{\\text{lower}}\\cos\\alpha$$

## Наблюдения
- При отношении частот $\\omega_x / \\omega_z = 3/2$ траектория образует устойчивую фигуру Лиссажу.
- Затухание $\\gamma > 0$ плавно стягивает фазовый портрет к положению равновесия.
- Все параметры можно крутить в правом **Inspector** и экспортировать кадр в PNG или MP4.
`

const DEMO_BOARD: IBoardData = {
  updatedAt: new Date().toISOString(),
  nodes: [
    { id: 'n-proj', type: 'project', title: 'Маятник Блэкберна', content: '3D-симуляция, графики и замеры', x: 120, y: 120, accent: 'slate', projectSlug: 'blackburn-pendulum' },
    { id: 'n-eq', type: 'formula', title: 'Уравнения движения', content: '\\frac{\\omega_x}{\\omega_z} = \\sqrt{\\frac{l_2}{l_1}}', x: 440, y: 120, accent: 'teal' },
    { id: 'n-note', type: 'note', title: 'Гипотеза к проверке', content: 'Сравнить скорость затухания при γ = 0.025 и γ = 0.08 на длине серии 12 секунд.', x: 440, y: 310, accent: 'amber' },
    { id: 'n-file', type: 'file', title: 'damped-wave.plot', content: 'Интерактивный график колебаний', x: 120, y: 320, accent: 'sage', projectSlug: 'blackburn-pendulum', refPath: 'damped-wave.plot' },
  ],
  edges: [
    { id: 'e-1', from: 'n-proj', to: 'n-eq' },
    { id: 'e-2', from: 'n-proj', to: 'n-file' },
    { id: 'e-3', from: 'n-eq', to: 'n-note' },
  ],
}

const DEMO_STUDY: IStudyData = {
  updatedAt: new Date().toISOString(),
  quizzes: DEFAULT_STUDY_QUIZZES,
  quizResults: [],
  matchRecords: [],
  cards: [
    { id: 'c1', deck: 'Механика', front: 'Формула периода математического маятника (малые углы)', back: 'Период не зависит от массы груза и амплитуды при малых отклонениях.', formula: 'T = 2\\pi \\sqrt{\\frac{l}{g}}', intervalDays: 1, ease: 2.5, dueAt: new Date().toISOString(), reps: 0 },
    { id: 'c2', deck: 'Механика', front: 'Кинетическая и потенциальная энергия гармонического осциллятора', back: 'Полная механическая энергия сохраняется при нулевом затухании.', formula: 'E = \\frac{1}{2}m\\dot{x}^2 + \\frac{1}{2}kx^2', intervalDays: 1, ease: 2.5, dueAt: new Date().toISOString(), reps: 0 },
    { id: 'c3', deck: 'Анализ', front: 'Решение затухающего колебательного уравнения (слабое трение)', back: 'Амплитуда убывает по экспоненте с декрементом затухания γ.', formula: 'x(t) = A e^{-\\gamma t} \\cos(\\omega t + \\varphi_0)', intervalDays: 1, ease: 2.5, dueAt: new Date().toISOString(), reps: 0 },
    { id: 'c4', deck: 'Анализ', front: 'Условие замкнутости фигур Лиссажу', back: 'Отношение частот должно быть рациональным числом p/q.', formula: '\\frac{\\omega_x}{\\omega_z} = \\frac{p}{q} \\in \\mathbb{Q}', intervalDays: 1, ease: 2.5, dueAt: new Date().toISOString(), reps: 0 },
    { id: 'c5', deck: 'Численные методы', front: 'Порядок точности классического метода Рунге–Кутты RK4', back: 'Локальная ошибка O(h⁵), глобальная накопленная ошибка O(h⁴).', formula: 'y_{n+1} = y_n + \\frac{h}{6}(k_1 + 2k_2 + 2k_3 + k_4)', intervalDays: 1, ease: 2.5, dueAt: new Date().toISOString(), reps: 0 },
    { id: 'c6', deck: 'Статистика', front: 'Коэффициент детерминации R² в линейной регрессии', back: 'Доля дисперсии зависимой переменной, объяснённая моделью.', formula: 'R^2 = 1 - \\frac{\\sum (y_i - \\hat{y}_i)^2}{\\sum (y_i - \\bar{y})^2}', intervalDays: 1, ease: 2.5, dueAt: new Date().toISOString(), reps: 0 },
  ],
}

async function exists(path: string): Promise<boolean> { try { await stat(path); return true } catch { return false } }

export async function ensureSeededWorkspace(hubDir: string): Promise<void> {
  const projectsDir = await ensureDir(join(hubDir, 'projects'))
  if ((await readdir(projectsDir)).length === 0) {
    const projDir = await ensureDir(join(projectsDir, 'blackburn-pendulum'))
    const sceneDir = await ensureDir(join(projDir, 'pendulum.scene'))
    const dataDir = await ensureDir(join(projDir, 'data')); const notesDir = await ensureDir(join(projDir, 'notes'))
    await ensureDir(join(projDir, 'output'))
    const elecDir = await ensureDir(join(projectsDir, 'electric-lab'))
    await Promise.all([
      writeFile(join(projDir, 'project.json'), JSON.stringify({ name: 'Маятник Блэкберна', description: 'Связанные колебания и фигуры Лиссажу', accent: 'slate' }, null, 2)),
      writeFile(join(sceneDir, 'manifest.json'), JSON.stringify(DEMO_MANIFEST, null, 2)),
      writeFile(join(sceneDir, 'physics.ts'), DEMO_PHYSICS), writeFile(join(sceneDir, 'scene.ts'), DEMO_SCENE),
      writeFile(join(sceneDir, 'logic.json'), JSON.stringify(DEMO_BLACKBURN_LOGIC, null, 2)),
      writeFile(join(projDir, 'damped-wave.plot'), JSON.stringify(DEMO_PLOT, null, 2)),
      writeFile(join(dataDir, 'experiment.csv'), DEMO_CSV), writeFile(join(notesDir, 'overview.md'), DEMO_MD),
      writeFile(join(elecDir, 'project.json'), JSON.stringify({ name: 'Electric Lab', description: 'Interactive MNA circuit bench', accent: 'amber' }, null, 2)),
      writeFile(join(elecDir, 'rc-lamp.circuit'), JSON.stringify(DEMO_CIRCUIT, null, 2)),
    ])
  }
  if (!(await exists(join(hubDir, 'board.json')))) await writeFile(join(hubDir, 'board.json'), JSON.stringify(DEMO_BOARD, null, 2))
  if (!(await exists(join(hubDir, 'study.json')))) await writeFile(join(hubDir, 'study.json'), JSON.stringify(DEMO_STUDY, null, 2))
}
