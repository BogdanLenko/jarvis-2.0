import { describe, expect, test } from 'bun:test'
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { IVoiceConfig } from '@/config/config-types'
import { validateAttachments, type IOpenCodeAttachment } from '@/opencode/client'
import { MediaGroupBuffer, ingestMediaMessages, transcribeAudioFile } from '@/telegram/media'
import type { IThread } from '@/threads/thread-types'

function makeThread(workspacePath: string): IThread {
  return {
    id: 1, botId: 55, chatId: 77, messageThreadId: 101, kind: 'dynamic',
    title: 'Files', profile: 'dynamic', workspacePath, opencodeSessionId: 'sess-1', shouldRename: false,
  }
}

describe('incoming media ingest', () => {
  test('saves photos as attachable files and saves arbitrary unsupported files on disk only', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'jarvis-ingest-'))
    try {
      const files = new Map<string, Uint8Array>([
        ['photos/a.jpg', new Uint8Array([255, 216, 255])],
        ['documents/sheet.xlsx', new Uint8Array([80, 75, 3, 4])],
      ])
      const api = {
        getFile: async ({ file_id }: { file_id: string }) => ({
          file_id,
          file_unique_id: `u-${file_id}`,
          file_path: file_id === 'p1' ? 'photos/a.jpg' : 'documents/sheet.xlsx',
        }),
        downloadFile: async (path: string) => files.get(path) ?? new Uint8Array(),
      }
      const thread = makeThread(dir)

      const photoBatch = await ingestMediaMessages(api, thread, [{
        message_id: 1, chat: { id: 77, type: 'private' }, caption: 'Посмотри фото',
        photo: [
          { file_id: 'small', file_unique_id: 'u0', width: 90, height: 90 },
          { file_id: 'p1', file_unique_id: 'u1', width: 1200, height: 900 },
        ],
      }])
      expect(photoBatch.savedFiles[0]?.relativePath).toBe('uploads/photo.jpg')
      expect(photoBatch.attachments).toHaveLength(1)
      expect(photoBatch.attachments[0]?.uri.startsWith('file://')).toBe(true)
      expect(photoBatch.promptText).toContain('uploads/photo.jpg')
      expect(photoBatch.promptText).toContain('Посмотри фото')
      expect([...readFileSync(join(dir, 'uploads', 'photo.jpg'))]).toEqual([255, 216, 255])

      const docBatch = await ingestMediaMessages(api, thread, [{
        message_id: 2, chat: { id: 77, type: 'private' },
        document: { file_id: 'd1', file_unique_id: 'u2', file_name: '../../report.xlsx', mime_type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
      }])
      expect(docBatch.savedFiles[0]?.relativePath).toBe('uploads/report.xlsx')
      expect(docBatch.attachments).toHaveLength(0)
      expect(docBatch.promptText).toContain('uploads/report.xlsx')

      const dupBatch = await ingestMediaMessages(api, thread, [{
        message_id: 3, chat: { id: 77, type: 'private' },
        document: { file_id: 'd1', file_unique_id: 'u3', file_name: 'report.xlsx' },
      }])
      expect(dupBatch.savedFiles[0]?.relativePath).toBe('uploads/report-2.xlsx')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('warns on oversized files and rejects symlinked uploads directory', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'jarvis-ingest-'))
    const outside = mkdtempSync(join(tmpdir(), 'jarvis-outside-'))
    try {
      const api = {
        getFile: async () => { throw new Error('should not download oversized') },
        downloadFile: async () => new Uint8Array(),
      }
      const batch = await ingestMediaMessages(api, makeThread(dir), [{
        message_id: 1, chat: { id: 77, type: 'private' },
        document: { file_id: 'big', file_unique_id: 'ub', file_name: 'huge.zip', file_size: 25 * 1024 * 1024 },
      }])
      expect(batch.savedFiles).toHaveLength(0)
      expect(batch.warnings[0]).toContain('20 МБ')

      const symDir = mkdtempSync(join(tmpdir(), 'jarvis-sym-'))
      symlinkSync(outside, join(symDir, 'uploads'))
      await expect(ingestMediaMessages(api, makeThread(symDir), [{
        message_id: 2, chat: { id: 77, type: 'private' },
        document: { file_id: 'x', file_unique_id: 'ux', file_name: 'a.txt' },
      }])).rejects.toThrow('real directory')
      rmSync(symDir, { recursive: true, force: true })
    } finally {
      rmSync(dir, { recursive: true, force: true })
      rmSync(outside, { recursive: true, force: true })
    }
  })

  test('debounces multi-photo albums into a single dispatch with merged caption', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'jarvis-album-'))
    try {
      const dispatched: Array<{ prompt: string; attachments: IOpenCodeAttachment[] }> = []
      const api = {
        getFile: async ({ file_id }: { file_id: string }) => ({ file_id, file_unique_id: file_id, file_path: `photos/${file_id}.jpg` }),
        downloadFile: async () => new Uint8Array([255, 216, 255]),
      }
      const buffer = new MediaGroupBuffer({ api, debounceMs: 25 })
      const thread = makeThread(dir)
      const dispatch = (_t: IThread, prompt: string, attachments: IOpenCodeAttachment[]) => {
        dispatched.push({ prompt, attachments })
      }
      await buffer.handleMedia(thread, { message_id: 1, chat: { id: 77, type: 'private' }, media_group_id: 'alb-1', photo: [{ file_id: 'p1', file_unique_id: 'u1', width: 100, height: 100 }] }, dispatch)
      await buffer.handleMedia(thread, { message_id: 2, chat: { id: 77, type: 'private' }, media_group_id: 'alb-1', caption: 'Альбом', photo: [{ file_id: 'p2', file_unique_id: 'u2', width: 100, height: 100 }] }, dispatch)
      await new Promise((resolve) => setTimeout(resolve, 60))

      expect(dispatched).toHaveLength(1)
      expect(dispatched[0]?.attachments).toHaveLength(2)
      expect(dispatched[0]?.prompt).toContain('Альбом')
      expect(dispatched[0]?.prompt).toContain('uploads/photo.jpg')
      expect(dispatched[0]?.prompt).toContain('uploads/photo-2.jpg')
      buffer.dispose()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('saves UTF-8 code/custom-ext files to disk AND attaches them natively', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'jarvis-utf8-'))
    try {
      const api = {
        getFile: async ({ file_id }: { file_id: string }) => ({ file_id, file_unique_id: file_id, file_path: 'documents/calc.custom' }),
        downloadFile: async () => new TextEncoder().encode('x = 42\nprint(x)\n'),
      }
      const batch = await ingestMediaMessages(api, makeThread(dir), [{
        message_id: 1, chat: { id: 77, type: 'private' },
        document: { file_id: 'f1', file_unique_id: 'u1', file_name: 'calc.custom', mime_type: 'application/octet-stream' },
      }])
      expect(batch.savedFiles[0]?.relativePath).toBe('uploads/calc.custom')
      expect(batch.attachments).toHaveLength(1)
      expect(batch.attachments[0]?.uri.startsWith('file://')).toBe(true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('keeps ordinary voice instructions in memory and saves audio files or explicit save voice notes to uploads/', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'jarvis-voice-'))
    try {
      const api = {
        getFile: async ({ file_id }: { file_id: string }) => ({
          file_id,
          file_unique_id: file_id,
          file_path: file_id === 'a1' ? 'music/track.mp3' : 'voice/v.ogg',
        }),
        downloadFile: async () => new Uint8Array([79, 103, 103, 83]),
      }
      const voiceCfg: IVoiceConfig = {
        mode: 'auto', sttBaseUrl: 'https://openrouter.ai/api/v1', sttApiKey: 'or-key', sttModel: 'qwen/asr', sttProtocol: 'auto',
      }
      let sttCalls = 0
      const fakeStt = async () => { sttCalls += 1; return 'Привет, посчитай интеграл' }

      // 1. Ordinary voice + auto mode even on audio-capable model -> STT text only, NO raw audio attachment, no uploads/ created
      const autoVoiceBatch = await ingestMediaMessages(
        api, makeThread(dir),
        [{ message_id: 1, chat: { id: 77, type: 'private' }, voice: { file_id: 'v1', file_unique_id: 'u1', mime_type: 'audio/ogg' } }],
        {
          voice: voiceCfg,
          getCapabilities: async () => ({ modelRef: 'google/gemini-2.5-flash', supportsImage: true, supportsPdf: true, supportsAudio: true, isKnown: true }),
          transcribe: fakeStt,
        },
      )
      expect(autoVoiceBatch.attachments).toHaveLength(0)
      expect(sttCalls).toBe(1)
      expect(autoVoiceBatch.promptText).toContain('Привет, посчитай интеграл')
      expect(autoVoiceBatch.savedFiles).toHaveLength(0)
      expect(existsSync(join(dir, 'uploads'))).toBe(false)

      // 2. Explicit VOICE_MODE=native -> in-memory data: URI, no STT, no uploads/
      const nativeBatch = await ingestMediaMessages(
        api, makeThread(dir),
        [{ message_id: 11, chat: { id: 77, type: 'private' }, voice: { file_id: 'v1n', file_unique_id: 'u1n', mime_type: 'audio/ogg' } }],
        {
          voice: { ...voiceCfg, mode: 'native' },
          getCapabilities: async () => ({ modelRef: 'google/gemini-2.5-flash', supportsImage: true, supportsPdf: true, supportsAudio: true, isKnown: true }),
          transcribe: fakeStt,
        },
      )
      expect(nativeBatch.attachments).toHaveLength(1)
      expect(nativeBatch.attachments[0]?.uri.startsWith('data:audio/ogg;base64,')).toBe(true)
      expect(await validateAttachments(nativeBatch.attachments)).toHaveLength(1)
      expect(sttCalls).toBe(1)
      expect(nativeBatch.savedFiles).toHaveLength(0)
      expect(nativeBatch.promptText).toContain('голосовое сообщение')
      expect(existsSync(join(dir, 'uploads'))).toBe(false)

      // 3. Ordinary voice + resolveVoice dynamic OpenRouter key/model -> STT in memory, still no uploads/ created
      let seenResolvedModel = ''
      const sttBatch = await ingestMediaMessages(
        api, makeThread(dir),
        [{ message_id: 2, chat: { id: 77, type: 'private' }, voice: { file_id: 'v2', file_unique_id: 'u2', mime_type: 'audio/ogg' } }],
        {
          resolveVoice: async () => ({ mode: 'transcribe', sttBaseUrl: 'https://openrouter.ai/api/v1', sttApiKey: 'dynamic-or-key', sttModel: 'google/gemini-2.5-flash', sttProtocol: 'auto' }),
          getCapabilities: async () => ({ modelRef: 'anthropic/claude-sonnet-4', supportsImage: true, supportsPdf: true, supportsAudio: false, isKnown: true }),
          transcribe: async (cfg) => { seenResolvedModel = `${cfg.sttApiKey}:${cfg.sttModel}`; return fakeStt() },
        },
      )
      expect(sttBatch.attachments).toHaveLength(0)
      expect(sttCalls).toBe(2)
      expect(seenResolvedModel).toBe('dynamic-or-key:google/gemini-2.5-flash')
      expect(sttBatch.promptText).toContain('Привет, посчитай интеграл')
      expect(sttBatch.promptText).not.toContain('без подписи')
      expect(sttBatch.savedFiles).toHaveLength(0)
      expect(existsSync(join(dir, 'uploads'))).toBe(false)

      // 4. Ordinary voice without OpenRouter/STT key -> warns without writing dead file to disk
      const noKeyBatch = await ingestMediaMessages(
        api, makeThread(dir),
        [{ message_id: 3, chat: { id: 77, type: 'private' }, voice: { file_id: 'v3', file_unique_id: 'u3', mime_type: 'audio/ogg' } }],
        {
          voice: { mode: 'transcribe', sttBaseUrl: 'https://openrouter.ai/api/v1', sttModel: 'qwen/asr', sttProtocol: 'auto' },
          getCapabilities: async () => ({ modelRef: 'anthropic/claude-sonnet-4', supportsImage: true, supportsPdf: true, supportsAudio: false, isKnown: true }),
        },
      )
      expect(noKeyBatch.attachments).toHaveLength(0)
      expect(noKeyBatch.savedFiles).toHaveLength(0)
      expect(noKeyBatch.warnings[0]).toContain('/providers')
      expect(existsSync(join(dir, 'uploads'))).toBe(false)

      // 5. Music / recording sent as message.audio -> persisted to uploads/
      const audioBatch = await ingestMediaMessages(
        api, makeThread(dir),
        [{ message_id: 4, chat: { id: 77, type: 'private' }, audio: { file_id: 'a1', file_unique_id: 'ua1', file_name: 'track.mp3', mime_type: 'audio/mpeg' } }],
        {
          voice: voiceCfg,
          getCapabilities: async () => ({ modelRef: 'google/gemini-2.5-flash', supportsImage: true, supportsPdf: true, supportsAudio: true, isKnown: true }),
        },
      )
      expect(audioBatch.savedFiles[0]?.relativePath).toBe('uploads/track.mp3')
      expect(existsSync(join(dir, 'uploads', 'track.mp3'))).toBe(true)

      // 6. Voice note with explicit save caption -> persisted to uploads/ AND transcribed (no raw audio attached)
      const savedVoiceBatch = await ingestMediaMessages(
        api, makeThread(dir),
        [{ message_id: 5, chat: { id: 77, type: 'private' }, caption: 'Сохрани это голосовое на диск', voice: { file_id: 'v4', file_unique_id: 'uv4', mime_type: 'audio/ogg' } }],
        {
          voice: voiceCfg,
          getCapabilities: async () => ({ modelRef: 'google/gemini-2.5-flash', supportsImage: true, supportsPdf: true, supportsAudio: true, isKnown: true }),
          transcribe: fakeStt,
        },
      )
      expect(savedVoiceBatch.savedFiles[0]?.relativePath).toBe('uploads/voice.ogg')
      expect(savedVoiceBatch.attachments).toHaveLength(0)
      expect(savedVoiceBatch.promptText).toContain('Привет, посчитай интеграл')
      expect(existsSync(join(dir, 'uploads', 'voice.ogg'))).toBe(true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('transcribeAudioFile supports openrouter-json, openrouter-chat, auto fallback, multipart, and scrubs API keys', async () => {
    const audio = { fileName: 'voice.ogg', mimeType: 'audio/ogg', data: new Uint8Array([79, 103, 103, 83]) }
    let seenJson: unknown
    const orText = await transcribeAudioFile(
      { mode: 'transcribe', sttBaseUrl: 'https://openrouter.ai/api/v1', sttApiKey: 'secret-or', sttModel: 'qwen/asr', sttProtocol: 'auto' },
      audio,
      async (_url, init) => {
        seenJson = JSON.parse(String(init?.body))
        return Response.json({ text: '  OR ok  ' })
      },
    )
    expect(orText).toBe('OR ok')
    expect((seenJson as { input_audio: { format: string } }).input_audio.format).toBe('ogg')

    const seenUrls: string[] = []
    const chatText = await transcribeAudioFile(
      { mode: 'transcribe', sttBaseUrl: 'https://openrouter.ai/api/v1', sttApiKey: 'secret-or', sttModel: 'google/gemini-2.5-flash', sttProtocol: 'auto' },
      audio,
      async (url) => {
        seenUrls.push(String(url))
        return Response.json({ choices: [{ message: { content: '  Gemini transcript  ' } }] })
      },
    )
    expect(chatText).toBe('Gemini transcript')
    expect(seenUrls[0]).toContain('/chat/completions')

    const fallbackUrls: string[] = []
    const fbText = await transcribeAudioFile(
      { mode: 'transcribe', sttBaseUrl: 'https://openrouter.ai/api/v1', sttApiKey: 'secret-or', sttModel: 'qwen/qwen3-asr-flash', sttProtocol: 'auto' },
      audio,
      async (url) => {
        fallbackUrls.push(String(url))
        if (String(url).includes('/audio/transcriptions')) return new Response('not found', { status: 404 })
        return Response.json({ choices: [{ message: { content: [{ type: 'text', text: 'Fallback OK' }] } }] })
      },
    )
    expect(fbText).toBe('Fallback OK')
    expect(fallbackUrls).toEqual([
      'https://openrouter.ai/api/v1/audio/transcriptions',
      'https://openrouter.ai/api/v1/chat/completions',
    ])

    let seenForm: FormData | undefined
    const mpText = await transcribeAudioFile(
      { mode: 'transcribe', sttBaseUrl: 'https://api.openai.com/v1', sttApiKey: 'secret-oa', sttModel: 'whisper-1', sttProtocol: 'auto', sttLanguage: 'ru' },
      audio,
      async (_url, init) => {
        seenForm = init?.body as FormData
        return Response.json({ text: 'OA ok' })
      },
    )
    expect(mpText).toBe('OA ok')
    expect(seenForm?.get('model')).toBe('whisper-1')
    expect(seenForm?.get('language')).toBe('ru')
    expect(seenForm?.get('file')).toBeInstanceOf(File)

    await expect(transcribeAudioFile(
      { mode: 'transcribe', sttBaseUrl: 'https://openrouter.ai/api/v1', sttApiKey: 'leak-me', sttModel: 'qwen/asr', sttProtocol: 'openrouter-json' },
      audio,
      async () => new Response('bad key leak-me', { status: 401 }),
    )).rejects.toThrow('[REDACTED]')
  })
})
