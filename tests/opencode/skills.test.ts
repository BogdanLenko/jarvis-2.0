import { describe, expect, test } from 'bun:test'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { DEFAULT_SYSTEM_INSTRUCTIONS } from '@/opencode/runtime/instructions'
import { syncJarvisSkills } from '@/opencode/sync-skills'

const EXPECTED_SKILLS = [
  'jarvis-2d-physics',
  'jarvis-browser',
  'jarvis-lab',
  'jarvis-math-physics',
  'jarvis-media-tools',
  'jarvis-presentations',
  'jarvis-sources',
  'jarvis-tasks',
  'jarvis-telegram-assistant',
  'jarvis-telegram-media',
  'jarvis-tutor',
  'jarvis-typst-pdf',
  'jarvis-widgets',
]

describe('Jarvis OpenCode skills and instructions router', () => {
  test('syncJarvisSkills copies all 13 repo skills with valid YAML frontmatter', async () => {
    const repoRoot = resolve(import.meta.dir, '../..')
    const workspacesDir = mkdtempSync(join(tmpdir(), 'jarvis-skills-'))
    try {
      const synced = await syncJarvisSkills(repoRoot, workspacesDir)
      expect(synced).toEqual(EXPECTED_SKILLS)

      for (const skillName of EXPECTED_SKILLS) {
        const content = readFileSync(join(workspacesDir, '.opencode', 'skills', skillName, 'SKILL.md'), 'utf8')
        expect(content.startsWith('---\n')).toBe(true)
        expect(content).toContain(`name: ${skillName}`)
        expect(content).toMatch(/description:\s+\S+/)
      }
    } finally {
      rmSync(workspacesDir, { recursive: true, force: true })
    }
  })

  test('syncJarvisSkills rejects symlinked destination directories and returns empty when source missing', async () => {
    const repoRoot = mkdtempSync(join(tmpdir(), 'jarvis-repo-empty-'))
    const workspacesDir = mkdtempSync(join(tmpdir(), 'jarvis-ws-sym-'))
    const outsideDir = mkdtempSync(join(tmpdir(), 'jarvis-outside-'))
    try {
      expect(await syncJarvisSkills(repoRoot, workspacesDir)).toEqual([])

      const srcSkillDir = join(repoRoot, '.opencode', 'skills', 'jarvis-demo')
      mkdirSync(srcSkillDir, { recursive: true })
      writeFileSync(join(srcSkillDir, 'SKILL.md'), '---\nname: jarvis-demo\ndescription: demo\n---\n')
      symlinkSync(outsideDir, join(workspacesDir, '.opencode'))

      await expect(syncJarvisSkills(repoRoot, workspacesDir)).rejects.toThrow('symlink')
    } finally {
      rmSync(repoRoot, { recursive: true, force: true })
      rmSync(workspacesDir, { recursive: true, force: true })
      rmSync(outsideDir, { recursive: true, force: true })
    }
  })

  test('DEFAULT_SYSTEM_INSTRUCTIONS routes all 13 skills and keeps compact syntax cheat-sheet', () => {
    for (const skillName of EXPECTED_SKILLS) {
      expect(DEFAULT_SYSTEM_INSTRUCTIONS).toContain(skillName)
    }
    expect(DEFAULT_SYSTEM_INSTRUCTIONS).toContain('(DD.MM.YYYY)')
    expect(DEFAULT_SYSTEM_INSTRUCTIONS).toContain('.pptx')
    expect(DEFAULT_SYSTEM_INSTRUCTIONS).toContain('handout.pdf')
    expect(DEFAULT_SYSTEM_INSTRUCTIONS).toContain('```tg-widget')
    expect(DEFAULT_SYSTEM_INSTRUCTIONS).toContain('tg-widget:')
    expect(DEFAULT_SYSTEM_INSTRUCTIONS).toContain('widgets/state.json')
    expect(DEFAULT_SYSTEM_INSTRUCTIONS).toContain('```tg-task')
    expect(DEFAULT_SYSTEM_INSTRUCTIONS).toContain('```tg-ask')
    expect(DEFAULT_SYSTEM_INSTRUCTIONS).toContain('tasks/list.json')
    expect(DEFAULT_SYSTEM_INSTRUCTIONS).toContain('![Caption](relative/path/image.png)')
    expect(DEFAULT_SYSTEM_INSTRUCTIONS).toContain('tg-document:')
    expect(DEFAULT_SYSTEM_INSTRUCTIONS).toContain('ScenePassport')
    expect(DEFAULT_SYSTEM_INSTRUCTIONS).toContain('CircuitPassport')
    expect(DEFAULT_SYSTEM_INSTRUCTIONS).toContain('ambiguities[]')
    expect(DEFAULT_SYSTEM_INSTRUCTIONS).toContain('informally')
    expect(DEFAULT_SYSTEM_INSTRUCTIONS).toContain('маты')
  })
})
