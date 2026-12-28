import { readFile, realpath } from 'node:fs/promises'
import { basename } from 'node:path'
import { resolveSafeWorkspaceFile } from '@/telegram/delivery/rich-media/workspace-media-file'

export interface IExtractedWidget {
  rawSpec: string
  caption?: string
}

export interface IExtractedWidgetsResult {
  cleanedText: string
  widgets: IExtractedWidget[]
}

const WIDGET_FENCE_RE = /```tg-widget\s*\r?\n([\s\S]*?)```/gi
const WIDGET_LINK_RE = /\[([^\]\n]*)\]\(tg-widget:([^)\n]+?)\)/gi
const TASK_FENCE_RE = /```tg-task\s*\r?\n([\s\S]*?)```/gi
const ASK_FENCE_RE = /```tg-ask\s*\r?\n([\s\S]*?)```/gi

export function extractAskBlocks(text: string): { cleanedText: string; asks: string[] } {
  if (!text.includes('tg-ask')) return { cleanedText: text, asks: [] }
  const asks: string[] = []
  const cleaned = text.replace(ASK_FENCE_RE, (_full, body: string) => {
    const trimmed = body.trim()
    if (trimmed) asks.push(trimmed)
    return ''
  })
  return { cleanedText: cleaned.replace(/\n{3,}/g, '\n\n').trim(), asks }
}

export function extractTaskBlocks(text: string): { cleanedText: string; tasks: string[] } {
  if (!text.includes('tg-task')) return { cleanedText: text, tasks: [] }
  const tasks: string[] = []
  const cleaned = text.replace(TASK_FENCE_RE, (_full, body: string) => {
    const trimmed = body.trim()
    if (trimmed) tasks.push(trimmed)
    return ''
  })
  return { cleanedText: cleaned.replace(/\n{3,}/g, '\n\n').trim(), tasks }
}

export async function extractWidgetBlocks(text: string, workspacePath: string): Promise<IExtractedWidgetsResult> {
  if (!text.includes('tg-widget')) return { cleanedText: text, widgets: [] }
  const widgets: IExtractedWidget[] = []
  let cleaned = text.replace(WIDGET_FENCE_RE, (_full, body: string) => {
    const trimmed = body.trim()
    if (trimmed) widgets.push({ rawSpec: trimmed })
    return ''
  })

  if (!cleaned.includes('tg-widget:')) {
    return { cleanedText: cleaned.replace(/\n{3,}/g, '\n\n').trim(), widgets }
  }

  let realWorkspace: string
  try {
    realWorkspace = await realpath(workspacePath)
  } catch {
    return { cleanedText: cleaned.replace(/\n{3,}/g, '\n\n').trim(), widgets }
  }

  let result = ''
  let lastIndex = 0
  WIDGET_LINK_RE.lastIndex = 0
  for (const match of cleaned.matchAll(WIDGET_LINK_RE)) {
    const start = match.index ?? 0
    result += cleaned.slice(lastIndex, start)
    lastIndex = start + match[0].length
    const caption = (match[1] ?? '').trim() || undefined
    const target = (match[2] ?? '').trim()
    const file = await resolveSafeWorkspaceFile(target, realWorkspace)
    if (!file) {
      result += `⚠️ Файл виджета недоступен: ${basename(target)}`
      continue
    }
    try {
      const rawSpec = await readFile(file.absolutePath, 'utf8')
      widgets.push({ rawSpec, caption })
    } catch {
      result += `⚠️ Не удалось прочитать виджет: ${file.fileName}`
    }
  }
  result += cleaned.slice(lastIndex)
  return { cleanedText: result.replace(/\n{3,}/g, '\n\n').trim(), widgets }
}
