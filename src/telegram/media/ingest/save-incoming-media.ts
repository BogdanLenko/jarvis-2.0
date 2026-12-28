import { lstat, mkdir, realpath, writeFile } from 'node:fs/promises'
import { extname, join, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { IVoiceConfig } from '@/config/config-types'
import type { IOpenCodeAttachment } from '@/opencode/client'
import type { IModelInputCapabilities } from '@/opencode/providers'
import { MAX_TELEGRAM_DOWNLOAD_BYTES } from '@/telegram/api/media'
import type { IMessage } from '@/telegram/auth/update-types'
import {
  classifyIncomingMedia, extractDescriptors, formatFileSize, sanitizeFileName, shouldPersistVoice,
} from '@/telegram/media/ingest/media-descriptors'
import { hasUsableSttConfig, transcribeAudioFile } from '@/telegram/media/ingest/transcribe-audio'
import type { IIngestedMediaBatch, ISavedIncomingFile, TMediaDownloadApi } from '@/telegram/media/media-ingest-types'
import type { IThread } from '@/threads/thread-types'

const UPLOADS_DIR_NAME = 'uploads'
const DIR_MODE_PRIVATE = 0o700
const FILE_MODE_PRIVATE = 0o600
const MAX_COLLISION_INDEX = 10_000

export interface IIngestMediaOptions {
  voice?: IVoiceConfig
  getCapabilities?: (thread: IThread) => Promise<IModelInputCapabilities>
  transcribe?: typeof transcribeAudioFile
}

async function ensureUploadsDir(workspacePath: string): Promise<string> {
  const realWorkspace = await realpath(workspacePath)
  const uploadsDir = join(realWorkspace, UPLOADS_DIR_NAME)
  try {
    const info = await lstat(uploadsDir)
    if (info.isSymbolicLink() || !info.isDirectory()) throw new Error('Uploads path must be a real directory')
  } catch (error: unknown) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error
    await mkdir(uploadsDir, { recursive: true, mode: DIR_MODE_PRIVATE })
  }
  const realUploads = await realpath(uploadsDir)
  if (!realUploads.startsWith(`${realWorkspace}${sep}`)) throw new Error('Uploads directory escapes workspace')
  return realUploads
}

async function pickUniquePath(uploadsDir: string, fileName: string): Promise<{ fileName: string; absolutePath: string }> {
  const ext = extname(fileName)
  const stem = ext ? fileName.slice(0, -ext.length) : fileName
  for (let counter = 1; counter < MAX_COLLISION_INDEX; counter += 1) {
    const nextName = counter === 1 ? fileName : `${stem}-${counter}${ext}`
    const candidate = join(uploadsDir, nextName)
    try { await lstat(candidate) } catch (error: unknown) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return { fileName: nextName, absolutePath: candidate }
      throw error
    }
  }
  throw new Error('Could not allocate unique upload filename')
}

export async function ingestMediaMessages(
  api: TMediaDownloadApi, thread: IThread, messages: ReadonlyArray<IMessage>, options?: IIngestMediaOptions,
): Promise<IIngestedMediaBatch> {
  let cachedUploadsDir: string | undefined
  const getUploadsDir = async () => {
    if (!cachedUploadsDir) cachedUploadsDir = await ensureUploadsDir(thread.workspacePath)
    return cachedUploadsDir
  }
  const savedFiles: ISavedIncomingFile[] = []
  const attachments: IOpenCodeAttachment[] = []
  const transcripts: string[] = []
  const warnings: string[] = []
  const captions: string[] = []
  let cachedCaps: IModelInputCapabilities | undefined
  const loadCaps = async () => { if (!cachedCaps && options?.getCapabilities) cachedCaps = await options.getCapabilities(thread); return cachedCaps }
  const voiceMode = options?.voice?.mode ?? 'auto'
  const transcribe = options?.transcribe ?? transcribeAudioFile

  for (const message of messages) {
    if (message.caption?.trim()) captions.push(message.caption.trim())
    for (const descriptor of extractDescriptors(message)) {
      if (descriptor.fileSize !== undefined && descriptor.fileSize > MAX_TELEGRAM_DOWNLOAD_BYTES) {
        warnings.push(`Файл "${descriptor.fallbackName}" превышает лимит Telegram 20 МБ и не был скачан.`)
        continue
      }
      const isEphemeralVoice = descriptor.source === 'voice' && !shouldPersistVoice(message.caption)
      const uploadsDir = isEphemeralVoice ? undefined : await getUploadsDir()
      const meta = await api.getFile({ file_id: descriptor.fileId })
      if (!meta.file_path) { warnings.push(`Telegram не вернул путь для файла "${descriptor.fallbackName}".`); continue }
      const bytes = await api.downloadFile(meta.file_path)
      const safeName = sanitizeFileName(descriptor.fallbackName, meta.file_path)
      const { kind, resolvedMime } = classifyIncomingMedia(descriptor.mimeType, safeName, bytes)

      if (isEphemeralVoice) {
        const caps = await loadCaps()
        const supportsAudio = caps?.supportsAudio === true
        const attachNative = voiceMode === 'native' || (voiceMode === 'auto' && supportsAudio)
        const shouldTranscribe = voiceMode === 'transcribe' || (voiceMode === 'auto' && !supportsAudio)
        if (attachNative) {
          attachments.push({ uri: `data:${resolvedMime};base64,${Buffer.from(bytes).toString('base64')}`, name: safeName })
        }
        if (shouldTranscribe) {
          if (options?.voice && hasUsableSttConfig(options.voice)) {
            try {
              const text = await transcribe(options.voice, { fileName: safeName, mimeType: resolvedMime, data: bytes })
              transcripts.push(`[Голосовое сообщение (расшифровка)]:\n${text}`)
            } catch (error: unknown) {
              warnings.push(`Ошибка расшифровки голосового: ${error instanceof Error ? error.message : 'STT failed'}`)
            }
          } else {
            warnings.push(`Модель (${caps?.modelRef ?? 'текущая'}) не поддерживает аудио нативно, а STT_API_KEY не задан. Голосовое не сохранено на диск.`)
          }
        }
        continue
      }

      const unique = await pickUniquePath(uploadsDir!, safeName)
      await writeFile(unique.absolutePath, bytes, { mode: FILE_MODE_PRIVATE })
      const relativePath = `${UPLOADS_DIR_NAME}/${unique.fileName}`
      let attached = false
      if (kind === 'text') {
        attached = true
      } else if (kind === 'image' || kind === 'pdf') {
        const caps = await loadCaps()
        if (!caps?.isKnown || (kind === 'image' ? caps.supportsImage : caps.supportsPdf)) attached = true
        else warnings.push(`Текущая модель (${caps?.modelRef ?? 'неизвестна'}) не поддерживает нативный ${kind} — файл сохранён в ${relativePath}.`)
      } else if (kind === 'audio') {
        const caps = await loadCaps()
        const supportsAudio = caps?.supportsAudio === true
        attached = voiceMode === 'native' || (voiceMode === 'auto' && supportsAudio)
        if (voiceMode === 'transcribe' || (voiceMode === 'auto' && !supportsAudio)) {
          if (options?.voice && hasUsableSttConfig(options.voice)) {
            try {
              const text = await transcribe(options.voice, { fileName: unique.fileName, mimeType: resolvedMime, data: bytes })
              transcripts.push(`[Расшифровка аудио (${relativePath})]:\n${text}`)
            } catch (error: unknown) {
              warnings.push(`Ошибка расшифровки аудио (${relativePath}): ${error instanceof Error ? error.message : 'STT failed'}`)
            }
          } else {
            warnings.push(`Модель (${caps?.modelRef ?? 'текущая'}) не поддерживает аудио нативно, а STT_API_KEY не задан. Аудио сохранено в ${relativePath}.`)
          }
        }
      }
      if (attached) attachments.push({ uri: pathToFileURL(unique.absolutePath).href, name: unique.fileName })
      savedFiles.push({ relativePath, absolutePath: unique.absolutePath, fileName: unique.fileName, mimeType: resolvedMime, sizeBytes: bytes.byteLength, isOpenCodeAttachable: attached })
    }
  }
  const lines = savedFiles.length > 0 ? ['[Входящие файлы сохранены в рабочем каталоге]', ...savedFiles.map((f) => `- ${f.relativePath} (${f.mimeType}, ${formatFileSize(f.sizeBytes)})`)] : []
  const warningBlock = warnings.length > 0 ? ['[Предупреждения]', ...warnings.map((w) => `- ${w}`)] : []
  const fallbackPrompt = transcripts.length > 0 ? '' : (savedFiles.length === 0 && attachments.length > 0 ? 'Пользователь отправил голосовое сообщение. Прослушай его и выполни просьбу или ответь.' : 'Пользователь отправил файл(ы) без подписи. Изучи их и помоги пользователю или уточни задачу.')
  const promptText = [...lines, ...transcripts, ...warningBlock, captions.join('\n').trim() || fallbackPrompt].filter((part) => part.length > 0).join('\n\n')
  return { promptText, attachments, savedFiles, warnings }
}
