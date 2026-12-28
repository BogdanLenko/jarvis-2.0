import { describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createOpenCodeClient } from '@/opencode/client/create-opencode-client'
import { validateAttachments } from '@/opencode/client/attachments'
import type { IOpenCodeRawClient } from '@/opencode/client/opencode-types'

describe('createOpenCodeClient', () => {
  test('attaches Basic auth header with opencode username when password is set', async () => {
    const requests: Array<{ url: string; authorization: string | null }> = []
    const client = createOpenCodeClient(
      { baseUrl: 'http://127.0.0.1:4097', password: 'secret' },
      async (input, init) => {
        const headers = new Headers(init?.headers)
        requests.push({ url: String(input), authorization: headers.get('authorization') })
        return Response.json({
          data: {
            id: 'sess-1',
            projectID: 'proj-1',
            cost: 0,
            tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
            time: { created: 1, updated: 1 },
          },
        })
      },
    )
    const raw: IOpenCodeRawClient = client
    const session = await raw.session.create({ title: 'Test' })
    expect(session.id).toBe('sess-1')
    expect(requests[0]?.url).toBe('http://127.0.0.1:4097/api/session')
    expect(requests[0]?.authorization).toBe(`Basic ${Buffer.from('opencode:secret').toString('base64')}`)
  })
})

describe('validateAttachments', () => {
  test('accepts supported data URLs and rejects unsupported media or oversized payloads', async () => {
    const ok = await validateAttachments([
      { uri: 'data:image/png;base64,iVBORw0KGgo=', name: 'plot.png' },
      { uri: 'data:image/svg+xml;utf8,<svg/>', name: 'diagram.svg' },
      { uri: 'data:application/pdf;base64,JVBERi0=', name: 'paper.pdf' },
      { uri: 'data:audio/ogg;base64,T2dnUw==', name: 'voice.ogg' },
      { uri: 'data:audio/mpeg;base64,SUQz', name: 'clip.mp3' },
    ])
    expect(ok).toHaveLength(5)

    await expect(validateAttachments([{ uri: 'https://example.com/a.png' }])).rejects.toThrow('file: or data:')
    await expect(validateAttachments([{ uri: 'data:image/avif;base64,AAAA' }])).rejects.toThrow('PNG')
    await expect(validateAttachments([{ uri: 'data:image/bmp;base64,AAAA' }])).rejects.toThrow('PNG')
    await expect(validateAttachments([{ uri: 'data:video/mp4;base64,AAAA' }])).rejects.toThrow('Unsupported attachment')

    const oversizedBase64 = 'A'.repeat(28_000_000)
    await expect(validateAttachments([{ uri: `data:image/png;base64,${oversizedBase64}` }])).rejects.toThrow('20 MiB')
  })

  test('validates local file: attachments for existence, type, and 20 MiB cap', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'jarvis-attach-'))
    try {
      const pngPath = join(dir, 'graph.png')
      writeFileSync(pngPath, Buffer.from([137, 80, 78, 71]))
      const pyPath = join(dir, 'script.py')
      writeFileSync(pyPath, 'print(1)\n')
      const oggPath = join(dir, 'voice.ogg')
      writeFileSync(oggPath, Buffer.from('OggS'))
      const customTextPath = join(dir, 'notes.cfgfile')
      writeFileSync(customTextPath, 'key = value\n')
      const result = await validateAttachments([
        { uri: pathToFileURL(pngPath).toString(), name: 'graph.png' },
        { uri: pathToFileURL(pyPath).toString(), name: 'script.py' },
        { uri: pathToFileURL(oggPath).toString(), name: 'voice.ogg' },
        { uri: pathToFileURL(customTextPath).toString(), name: 'notes.cfgfile' },
      ])
      expect(result).toHaveLength(4)

      const binPath = join(dir, 'data.bin')
      writeFileSync(binPath, Buffer.from([0, 1, 2, 3]))
      await expect(validateAttachments([{ uri: pathToFileURL(binPath).toString() }])).rejects.toThrow('Unsupported attachment')

      const bmpPath = join(dir, 'bad.bmp')
      writeFileSync(bmpPath, Buffer.from('BM'))
      await expect(validateAttachments([{ uri: pathToFileURL(bmpPath).toString() }])).rejects.toThrow('PNG')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
