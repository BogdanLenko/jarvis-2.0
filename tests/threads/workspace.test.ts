import { afterEach, describe, expect, test } from 'bun:test'
import { mkdtemp, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ensureWorkspace } from '@/threads/workspace'

const created: string[] = []
afterEach(async () => {
  await Promise.all(created.splice(0).map((path) => rm(path, { recursive: true, force: true })))
})

async function makeRoot(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'jarvis-workspace-test-'))
  created.push(root)
  return root
}

describe('workspace', () => {
  test('creates deterministic private workspaces for distinct chats and topics', async () => {
    const root = await makeRoot()
    const first = await ensureWorkspace(root, 55, 77, 101)
    const second = await ensureWorkspace(root, 55, 77, 102)
    const general = await ensureWorkspace(root, 55, 77, null)
    expect(first).toBe(join(root, '55', '77', '101'))
    expect(second).not.toBe(first)
    expect(general).toBe(join(root, '55', '77', 'general'))
    expect(await ensureWorkspace(root, 55, 77, 101)).toBe(first)
  })

  test('rejects invalid ids and symlinked topic directories', async () => {
    const root = await makeRoot()
    const first = await ensureWorkspace(root, 55, 77, 101)
    const outside = await makeRoot()
    await symlink(outside, join(root, '55', '77', '102'))
    await expect(ensureWorkspace(root, 55, 77, 102)).rejects.toThrow()
    await expect(ensureWorkspace(root, 55, 77, -1)).rejects.toThrow()
    expect(first).not.toBe(outside)
  })
})
