import { realpath } from 'node:fs/promises'
import { basename } from 'node:path'
import {
  MAX_RICH_MEDIA_ITEMS,
  MAX_TELEGRAM_PHOTO_BYTES,
  resolveSafeWorkspaceFile,
} from '@/telegram/delivery/rich-media/workspace-media-file'

export interface IOutgoingPhoto {
  id: string
  absolutePath: string
  fileName: string
  mimeType: string
  caption?: string
}

export interface IOutgoingDocument {
  absolutePath: string
  fileName: string
  mimeType: string
  caption?: string
}

export interface IPreparedOutgoingMedia {
  richMarkdown: string
  fallbackMarkdown: string
  photos: IOutgoingPhoto[]
  documents: IOutgoingDocument[]
}

const CODE_SEGMENT_RE = /(```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]+`)/g
const MEDIA_TOKEN_RE = /(!?)\[([^\]\n]*)\]\(([^)\n]+?)\)/g
const EXTERNAL_SCHEME_RE = /^(?:https?:|tg:|data:)/i
const DOCUMENT_SCHEME_RE = /^(?:tg-document:|tg-file:)/i

function splitTargetAndTitle(rawInner: string): { rawTarget: string; title?: string } {
  const trimmed = rawInner.trim()
  const titled = trimmed.match(/^(\S+|<[^>]+>)\s+"([\s\S]*)"$/)
  if (titled) {
    return { rawTarget: (titled[1] ?? '').replace(/^<|>$/g, ''), title: titled[2] }
  }
  return { rawTarget: trimmed.replace(/^<|>$/g, '') }
}

function escapeTitle(caption: string): string {
  return caption.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ').trim()
}

async function processProseSegment(
  segment: string,
  realWorkspace: string,
  photos: IOutgoingPhoto[],
  documents: IOutgoingDocument[],
): Promise<{ rich: string; fallback: string }> {
  let rich = ''
  let fallback = ''
  let lastIndex = 0
  MEDIA_TOKEN_RE.lastIndex = 0
  for (const match of segment.matchAll(MEDIA_TOKEN_RE)) {
    const index = match.index ?? 0
    rich += segment.slice(lastIndex, index)
    fallback += segment.slice(lastIndex, index)
    lastIndex = index + match[0].length

    const isImage = match[1] === '!'
    const label = (match[2] ?? '').trim()
    const { rawTarget, title } = splitTargetAndTitle(match[3] ?? '')
    const isExplicitDoc = !isImage && DOCUMENT_SCHEME_RE.test(rawTarget)

    if ((!isImage && !isExplicitDoc) || (isImage && EXTERNAL_SCHEME_RE.test(rawTarget))) {
      rich += match[0]
      fallback += match[0]
      continue
    }

    const cleanedTarget = isExplicitDoc ? rawTarget.replace(DOCUMENT_SCHEME_RE, '') : rawTarget
    const file = await resolveSafeWorkspaceFile(cleanedTarget, realWorkspace)
    if (!file) {
      const note = `⚠️ Файл недоступен или вне рабочей папки: ${basename(cleanedTarget)}`
      rich += note
      fallback += note
      continue
    }

    const caption = (title || label || undefined)?.trim() || undefined
    const shouldInlinePhoto = isImage && Boolean(file.photoMime)
      && file.size <= MAX_TELEGRAM_PHOTO_BYTES && photos.length < MAX_RICH_MEDIA_ITEMS

    if (shouldInlinePhoto && file.photoMime) {
      const id = `media_${photos.length + 1}`
      photos.push({ id, absolutePath: file.absolutePath, fileName: file.fileName, mimeType: file.photoMime, caption })
      rich += caption ? `![](tg://photo?id=${id} "${escapeTitle(caption)}")` : `![](tg://photo?id=${id})`
      fallback += `🖼 ${caption ?? file.fileName}`
      continue
    }
    documents.push({ absolutePath: file.absolutePath, fileName: file.fileName, mimeType: file.docMime, caption })
    const docText = `📎 ${caption ?? file.fileName}`
    rich += docText
    fallback += docText
  }
  const tail = segment.slice(lastIndex)
  return { rich: rich + tail, fallback: fallback + tail }
}

export async function prepareOutgoingMedia(text: string, workspacePath: string): Promise<IPreparedOutgoingMedia> {
  if (!text.includes('](')) {
    return { richMarkdown: text, fallbackMarkdown: text, photos: [], documents: [] }
  }
  let realWorkspace: string
  try {
    realWorkspace = await realpath(workspacePath)
  } catch {
    return { richMarkdown: text, fallbackMarkdown: text, photos: [], documents: [] }
  }
  const photos: IOutgoingPhoto[] = []
  const documents: IOutgoingDocument[] = []
  let richMarkdown = ''
  let fallbackMarkdown = ''
  let lastIndex = 0
  CODE_SEGMENT_RE.lastIndex = 0
  for (const codeMatch of text.matchAll(CODE_SEGMENT_RE)) {
    const start = codeMatch.index ?? 0
    const prose = await processProseSegment(text.slice(lastIndex, start), realWorkspace, photos, documents)
    richMarkdown += prose.rich + codeMatch[0]
    fallbackMarkdown += prose.fallback + codeMatch[0]
    lastIndex = start + codeMatch[0].length
  }
  const tailProse = await processProseSegment(text.slice(lastIndex), realWorkspace, photos, documents)
  return {
    richMarkdown: richMarkdown + tailProse.rich,
    fallbackMarkdown: fallbackMarkdown + tailProse.fallback,
    photos,
    documents,
  }
}
