import { describe, expect, test } from 'bun:test'
import { Database } from 'bun:sqlite'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { openStorage } from '@/storage/open-storage'

const MIGRATION_PATH = resolve(import.meta.dir, '../../migrations/001_initial.sql')

function withTempDir(run: (dir: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), 'jarvis-storage-'))
  try {
    run(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

describe('openStorage', () => {
  test('fails without creating a missing database file', () => {
    withTempDir((dir) => {
      const missingPath = join(dir, 'missing.db')
      expect(() => openStorage(missingPath)).toThrow('migrations/001_initial.sql')
      expect(existsSync(missingPath)).toBe(false)
    })
  })

  test('rejects empty, in-memory, and URI database paths', () => {
    for (const invalidPath of ['', '   ', ':memory:', 'file:test.db', 'file:///tmp/test.db']) {
      expect(() => openStorage(invalidPath)).toThrow('Invalid database path')
    }
  })

  test('rejects an unmigrated database file', () => {
    withTempDir((dir) => {
      const unmigratedPath = join(dir, 'empty.db')
      const raw = new Database(unmigratedPath, { create: true, readwrite: true, strict: true })
      raw.close()
      expect(() => openStorage(unmigratedPath)).toThrow('Unsupported schema version')
    })
  })

  test('opens a migrated database with foreign keys enabled', () => {
    withTempDir((dir) => {
      const dbPath = join(dir, 'migrated.db')
      const migrationSql = readFileSync(MIGRATION_PATH, 'utf8')
      const seed = new Database(dbPath, { create: true, readwrite: true, strict: true })
      seed.exec(migrationSql)
      seed.close()

      const { database, threads } = openStorage(dbPath)
      try {
        const fk = database.query('PRAGMA foreign_keys').get() as { foreign_keys: number } | null
        expect(fk?.foreign_keys).toBe(1)
        expect(threads).toBeDefined()
      } finally {
        database.close()
      }
    })
  })
})
