import { posix } from 'node:path'
import { sanitizeFileName } from '@/hub/workspace/safe-path'

export interface ILabReviewComment {
  blockId: string
  blockTitle: string
  codeRef?: string
  text: string
}

export interface ILabReviewRecord {
  project: string
  path: string
  targetKind: 'scene' | 'plot'
  modelTitle: string
  comments: ILabReviewComment[]
  updatedAt: string
}

export function resolveReviewRelPath(targetPath: string, targetKind: 'scene' | 'plot'): string {
  const normalized = targetPath.trim().replace(/^\/+/, '')
  if (targetKind === 'scene') return posix.join(normalized, 'review.json')
  const flatName = sanitizeFileName(normalized.replaceAll('/', '__'))
  return posix.join('.reviews', `${flatName}.review.json`)
}

function asTrimmedString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

export function parseLabReviewInput(body: unknown): ILabReviewRecord | null {
  if (!body || typeof body !== 'object') return null
  const raw = body as Record<string, unknown>
  const project = asTrimmedString(raw.project)
  const path = asTrimmedString(raw.path)
  const targetKind = raw.targetKind === 'scene' || raw.targetKind === 'plot' ? raw.targetKind : null
  const modelTitle = asTrimmedString(raw.modelTitle) || path
  if (!project || !path || !targetKind || !Array.isArray(raw.comments)) return null

  const comments: ILabReviewComment[] = []
  for (const entry of raw.comments) {
    if (!entry || typeof entry !== 'object') continue
    const item = entry as Record<string, unknown>
    const blockId = asTrimmedString(item.blockId)
    const blockTitle = asTrimmedString(item.blockTitle) || blockId
    const codeRef = asTrimmedString(item.codeRef)
    const text = asTrimmedString(item.text)
    if (!blockId || !text) continue
    comments.push(codeRef ? { blockId, blockTitle, codeRef, text } : { blockId, blockTitle, text })
  }
  if (comments.length === 0) return null

  return {
    project,
    path,
    targetKind,
    modelTitle,
    comments,
    updatedAt: new Date().toISOString(),
  }
}

export function buildAgentReviewPrompt(
  review: ILabReviewRecord,
  absTargetPath: string,
  absReviewPath: string,
): string {
  const items = review.comments.map((comment, idx) => {
    const refPart = comment.codeRef ? ` (${comment.codeRef})` : ''
    return `${idx + 1}. [${comment.blockId}] ${comment.blockTitle}${refPart}\n   Комментарий: ${comment.text}`
  })

  return [
    `Пользователь отправил критику и правки по карте расчёта («Ход решения») из Interactive Scientific Workspace.`,
    `Обязательно загрузи скилл jarvis-lab и выполни полную переработку.`,
    ``,
    `Проект: ${review.project}`,
    `Тип: ${review.targetKind}`,
    `Модель: ${review.modelTitle}`,
    `Целевой файл/папка: ${absTargetPath}`,
    `Файл ревью: ${absReviewPath}`,
    ``,
    `Комментарии по блокам:`,
    ...items,
    ``,
    `Инструкции:`,
    `1. Разбери каждый отмеченный блок и внеси точные исправления в код/формулы/параметры.`,
    `2. Обязательно запусти численную самопроверку (инварианты, сохранение энергии, частоты, фазы).`,
    `3. Синхронно обнови logic.json (для .scene) или поле "logic" (для .plot).`,
    `4. Пришли пользователю краткий и точный отчёт о внесённых исправлениях и результатах проверки в Telegram.`,
  ].join('\n')
}
