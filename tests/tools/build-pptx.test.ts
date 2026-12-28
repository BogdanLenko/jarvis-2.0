import { describe, expect, test } from 'bun:test'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DEMO_CIRCUIT } from '@/hub/workspace/ops'
import { buildPptxBuffer } from '@/tools'

describe('Editable PowerPoint builder (build-pptx)', () => {
  test('builds valid editable .pptx containing native slides, notes, table, embedded .circuit & LaTeX PNGs, and dated source link', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'jarvis-pptx-'))
    try {
      const circuitPath = join(dir, 'demo.circuit')
      const outPath = join(dir, 'deck.pptx')
      await writeFile(circuitPath, JSON.stringify(DEMO_CIRCUIT), 'utf8')

      const bytes = await buildPptxBuffer({
        title: 'RC Lamp Experiment',
        subtitle: 'Measured vs MNA simulation',
        author: 'Owner',
        date: '28.12.2026',
        theme: 'light',
        slides: [
          { layout: 'cover', assertion: 'RC Lamp Experiment', subtitle: 'Measured vs MNA simulation' },
          {
            layout: 'assertion-visual',
            assertion: 'Current in the lamp matches MNA prediction within 1%.',
            imagePath: 'demo.circuit',
            imageCaption: 'Solved RC lamp circuit',
            points: ['I = 64.3 mA', 'KCL residual < 1e-12 A'],
            formula: 'I = \\frac{U}{R_1 + R_L}',
            sources: [{ label: 'Wikipedia: Ohm law', url: 'https://en.wikipedia.org/wiki/Ohm%27s_law', date: '28.12.2026' }],
            notes: 'Highlight capacitor transient.',
          },
          {
            layout: 'table',
            assertion: 'Resistance sweeps confirm linear drop in branch current.',
            table: {
              headers: ['R (Ohm)', 'I theory (mA)', 'I measured (mA)'],
              rows: [['100', '64.3', '64.0'], ['200', '37.5', '37.2']],
            },
          },
          {
            layout: 'statement',
            assertion: 'Key takeaway',
            body: 'Editable PowerPoint deck paired with a 1-page Typst handout.',
            sources: [{ label: 'Typst docs', url: 'https://typst.app/docs/', date: '28.12.2026' }],
          },
        ],
      }, dir)

      expect(bytes[0]).toBe(0x50) // 'P'
      expect(bytes[1]).toBe(0x4b) // 'K'
      expect(bytes.byteLength).toBeGreaterThan(15_000)

      await writeFile(outPath, bytes)
      const listProc = Bun.spawn(['unzip', '-l', outPath], { stdout: 'pipe', stderr: 'pipe' })
      const zipList = await new Response(listProc.stdout).text()
      expect(await listProc.exited).toBe(0)
      expect(zipList).toContain('ppt/slides/slide1.xml')
      expect(zipList).toContain('ppt/slides/slide2.xml')
      expect(zipList).toContain('ppt/slides/slide3.xml')
      expect(zipList).toContain('ppt/slides/slide4.xml')
      expect(zipList).toContain('ppt/notesSlides/notesSlide1.xml')
      expect(zipList).toContain('ppt/media/image-')

      const slide2Proc = Bun.spawn(['unzip', '-p', outPath, 'ppt/slides/slide2.xml'], { stdout: 'pipe' })
      const slide2Xml = await new Response(slide2Proc.stdout).text()
      expect(slide2Xml).toContain('Current in the lamp matches MNA prediction within 1%.')
      expect(slide2Xml).toContain('(28.12.2026)')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
