import { describe, expect, test } from 'bun:test'
import { assertIsolatedStorage } from '@/config/isolation'

const config = {
  isClone: true,
  token: 'clone-token',
  allowedUserId: 77,
  databasePath: '/live/clone.sqlite',
  workspacesDir: '/live/clone-workspaces',
  telegramBaseUrl: 'https://api.telegram.org',
  inboxTopicName: 'Inbox',
  daemonTopicName: 'Daemon',
}

describe('clone storage isolation', () => {
  test('rejects a database symlink to production', async () => {
    const realpaths = new Map([['/live/clone.sqlite', '/prod/main.sqlite'], ['/live/clone-workspaces', '/live/clone-workspaces'], ['/prod/main.sqlite', '/prod/main.sqlite'], ['/prod/workspaces', '/prod/workspaces']])
    const resolve = async (path: string) => realpaths.get(path) ?? path
    await expect(assertIsolatedStorage(config, { DATABASE_PATH: '/prod/main.sqlite', WORKSPACES_DIR: '/prod/workspaces' }, '/', resolve)).rejects.toThrow()
  })

  test('rejects a workspace symlink inside production', async () => {
    const realpaths = new Map([['/live/clone.sqlite', '/live/clone.sqlite'], ['/live/clone-workspaces', '/prod/workspaces/clone'], ['/prod/main.sqlite', '/prod/main.sqlite'], ['/prod/workspaces', '/prod/workspaces']])
    const resolve = async (path: string) => realpaths.get(path) ?? path
    await expect(assertIsolatedStorage(config, { DATABASE_PATH: '/prod/main.sqlite', WORKSPACES_DIR: '/prod/workspaces' }, '/', resolve)).rejects.toThrow()
  })

  test('does not require test directories to exist yet', async () => {
    const resolve = async (path: string) => path
    await expect(assertIsolatedStorage(config, { DATABASE_PATH: '/prod/main.sqlite', WORKSPACES_DIR: '/prod/workspaces' }, '/', resolve)).resolves.toBeUndefined()
  })

  test('rejects a clone OpenCode config symlink pointing to production config', async () => {
    const cloneWithConfig = { ...config, opencode: { configPath: '/live/clone-opencode.json' } }
    const realpaths = new Map([
      ['/live/clone.sqlite', '/live/clone.sqlite'],
      ['/live/clone-workspaces', '/live/clone-workspaces'],
      ['/live/clone-opencode.json', '/prod/opencode.json'],
      ['/prod/main.sqlite', '/prod/main.sqlite'],
      ['/prod/workspaces', '/prod/workspaces'],
      ['/prod/opencode.json', '/prod/opencode.json'],
    ])
    const resolve = async (path: string) => realpaths.get(path) ?? path
    await expect(assertIsolatedStorage(
      cloneWithConfig,
      { DATABASE_PATH: '/prod/main.sqlite', WORKSPACES_DIR: '/prod/workspaces', OPENCODE_CONFIG_PATH: '/prod/opencode.json' },
      '/',
      resolve,
    )).rejects.toThrow('Clone OpenCode config')
  })
})
