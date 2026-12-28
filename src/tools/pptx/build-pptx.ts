import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import PptxGenJS from 'pptxgenjs'
import { prepareFormulaImage, prepareSlideImage } from '@/tools/pptx/pptx-assets'
import type { IPptxColumnSpec, IPptxDeckSpec, IPptxSlideSpec, IPptxSourceRef } from '@/tools/pptx/pptx-types'

const FONT = 'Liberation Sans'
const SLIDE_W = 13.333
const MARGIN_X = 0.75
const CONTENT_W = SLIDE_W - MARGIN_X * 2

const PALETTES = {
  light: { bg: 'F7F6F3', surface: 'FFFFFF', ink: '1A1A19', secondary: '575652', muted: '8C8B85', hairline: 'DFDDD6', accent: '4D7CA8' },
  dark: { bg: '0F0F11', surface: '17171A', ink: 'EFEFEE', secondary: 'A8A7A1', muted: '787771', hairline: '2C2C32', accent: '4D7CA8' },
} as const

type TPalette = (typeof PALETTES)['light'] | (typeof PALETTES)['dark']

function buildSourceRuns(sources: IPptxSourceRef[], palette: TPalette): PptxGenJS.TextProps[] {
  const runs: PptxGenJS.TextProps[] = []
  sources.forEach((src, idx) => {
    if (idx > 0) runs.push({ text: '  ·  ', options: { color: palette.muted, fontSize: 8.5, fontFace: FONT } })
    const dateSuffix = src.date ? ` (${src.date})` : ''
    if (src.url) {
      runs.push({ text: src.label, options: { color: palette.accent, fontSize: 8.5, fontFace: FONT, hyperlink: { url: src.url } } })
      if (dateSuffix) runs.push({ text: dateSuffix, options: { color: palette.muted, fontSize: 8.5, fontFace: FONT } })
    } else {
      runs.push({ text: `${src.label}${dateSuffix}`, options: { color: palette.muted, fontSize: 8.5, fontFace: FONT } })
    }
  })
  return runs
}

function addHeaderAndFooter(slide: PptxGenJS.Slide, spec: IPptxSlideSpec, index: number, total: number, palette: TPalette): void {
  slide.addText(spec.assertion, { x: MARGIN_X, y: 0.45, w: CONTENT_W, h: 0.85, fontFace: FONT, fontSize: 22, bold: false, color: palette.ink, valign: 'top' })
  slide.addShape('line', { x: MARGIN_X, y: 1.38, w: CONTENT_W, h: 0, line: { color: palette.hairline, width: 0.75 } })
  if (spec.sources && spec.sources.length > 0) {
    slide.addText(buildSourceRuns(spec.sources, palette), { x: MARGIN_X, y: 6.95, w: CONTENT_W - 1.4, h: 0.35, valign: 'middle' })
  }
  slide.addText(`${index + 1} / ${total}`, { x: SLIDE_W - MARGIN_X - 1.1, y: 6.95, w: 1.1, h: 0.35, fontFace: FONT, fontSize: 9, color: palette.muted, align: 'right', valign: 'middle' })
}

function addColumnBlock(slide: PptxGenJS.Slide, col: IPptxColumnSpec, x: number, y: number, w: number, h: number, palette: TPalette): void {
  let cy = y
  if (col.heading) {
    slide.addText(col.heading, { x, y: cy, w, h: 0.45, fontFace: FONT, fontSize: 15, bold: true, color: palette.ink })
    cy += 0.5
  }
  if (col.text) {
    slide.addText(col.text, { x, y: cy, w, h: Math.max(0.8, h - (cy - y) - (col.points?.length ? 1.8 : 0)), fontFace: FONT, fontSize: 14, color: palette.secondary, valign: 'top' })
    cy += 1.4
  }
  if (col.points && col.points.length > 0) {
    const runs = col.points.map((pt) => ({ text: pt, options: { bullet: true, color: palette.secondary, fontSize: 14, fontFace: FONT, breakLine: true } }))
    slide.addText(runs, { x, y: cy, w, h: Math.max(1.2, h - (cy - y)), valign: 'top', paraSpaceAfter: 8 })
  }
}

export async function buildPptxBuffer(spec: IPptxDeckSpec, baseDir = process.cwd()): Promise<Uint8Array> {
  const pres = new PptxGenJS()
  pres.layout = 'LAYOUT_WIDE'
  pres.title = spec.title
  if (spec.author) pres.author = spec.author
  const palette = PALETTES[spec.theme ?? 'light']
  const total = spec.slides.length

  for (let i = 0; i < total; i++) {
    const s = spec.slides[i]!
    const slide = pres.addSlide()
    slide.background = { color: palette.bg }
    if (s.notes) slide.addNotes(s.notes)

    if (s.layout === 'cover') {
      slide.addText(s.assertion || spec.title, { x: MARGIN_X, y: 2.35, w: CONTENT_W - 1.2, h: 1.5, fontFace: FONT, fontSize: 38, color: palette.ink, valign: 'bottom' })
      slide.addShape('line', { x: MARGIN_X, y: 4.05, w: 3.2, h: 0, line: { color: palette.accent, width: 2 } })
      const sub = s.subtitle ?? spec.subtitle
      if (sub) slide.addText(sub, { x: MARGIN_X, y: 4.3, w: CONTENT_W - 2, h: 0.7, fontFace: FONT, fontSize: 16, color: palette.secondary })
      const meta = [spec.author, spec.date].filter(Boolean).join('  ·  ')
      if (meta) slide.addText(meta, { x: MARGIN_X, y: 6.45, w: CONTENT_W, h: 0.4, fontFace: FONT, fontSize: 11, color: palette.muted })
      continue
    }

    addHeaderAndFooter(slide, s, i, total, palette)

    if (s.layout === 'assertion-visual') {
      const visualX = MARGIN_X; const visualY = 1.75; const visualW = 7.35; const visualH = 4.65
      if (s.imagePath) {
        const img = await prepareSlideImage(s.imagePath, baseDir)
        slide.addImage({ data: img.dataUri, x: visualX, y: visualY, w: visualW, h: visualH, sizing: { type: 'contain', w: visualW, h: visualH } })
      } else if (s.formula) {
        const fImg = await prepareFormulaImage(s.formula)
        slide.addImage({ data: fImg.dataUri, x: visualX, y: visualY + 1.1, w: visualW, h: 2.2, sizing: { type: 'contain', w: visualW, h: 2.2 } })
      }
      if (s.imageCaption) slide.addText(s.imageCaption, { x: visualX, y: 6.45, w: visualW, h: 0.35, fontFace: FONT, fontSize: 10, color: palette.muted })
      addColumnBlock(slide, { ...(s.body ? { text: s.body } : {}), ...(s.points ? { points: s.points } : {}) }, MARGIN_X + visualW + 0.6, visualY + 0.1, CONTENT_W - visualW - 0.6, 3.3, palette)
      if (s.imagePath && s.formula) {
        const fImg = await prepareFormulaImage(s.formula)
        slide.addImage({ data: fImg.dataUri, x: MARGIN_X + visualW + 0.6, y: 5.05, w: CONTENT_W - visualW - 0.6, h: 1.2, sizing: { type: 'contain', w: CONTENT_W - visualW - 0.6, h: 1.2 } })
      }
    } else if (s.layout === 'full-visual') {
      if (s.imagePath) {
        const img = await prepareSlideImage(s.imagePath, baseDir)
        slide.addImage({ data: img.dataUri, x: MARGIN_X, y: 1.65, w: CONTENT_W, h: 4.75, sizing: { type: 'contain', w: CONTENT_W, h: 4.75 } })
      }
      if (s.imageCaption || s.body) slide.addText(s.imageCaption ?? s.body ?? '', { x: MARGIN_X, y: 6.45, w: CONTENT_W, h: 0.35, fontFace: FONT, fontSize: 11, color: palette.muted, align: 'center' })
    } else if (s.layout === 'two-column') {
      const colW = (CONTENT_W - 0.9) / 2
      if (s.left) addColumnBlock(slide, s.left, MARGIN_X, 1.85, colW, 4.7, palette)
      slide.addShape('line', { x: MARGIN_X + colW + 0.45, y: 1.85, w: 0, h: 4.5, line: { color: palette.hairline, width: 0.75 } })
      if (s.right) addColumnBlock(slide, s.right, MARGIN_X + colW + 0.9, 1.85, colW, 4.7, palette)
    } else if (s.layout === 'table' && s.table) {
      const noBorder = { pt: 0, color: palette.bg }
      const headerRow: PptxGenJS.TableCell[] = s.table.headers.map((text) => ({
        text, options: { bold: true, fontFace: FONT, fontSize: 13, color: palette.ink, fill: { color: palette.bg }, border: [{ pt: 1.25, color: palette.ink }, noBorder, { pt: 0.75, color: palette.muted }, noBorder], margin: [6, 8, 6, 8] },
      }))
      const bodyRows: PptxGenJS.TableCell[][] = s.table.rows.map((row, rIdx) => row.map((text) => ({
        text, options: { fontFace: FONT, fontSize: 12.5, color: palette.secondary, fill: { color: palette.bg }, border: [noBorder, noBorder, rIdx === s.table!.rows.length - 1 ? { pt: 1.25, color: palette.ink } : { pt: 0.4, color: palette.hairline }, noBorder], margin: [6, 8, 6, 8] },
      })))
      slide.addTable([headerRow, ...bodyRows], { x: MARGIN_X, y: 1.85, w: CONTENT_W, autoPage: false })
      if (s.body) slide.addText(s.body, { x: MARGIN_X, y: 5.9, w: CONTENT_W, h: 0.8, fontFace: FONT, fontSize: 13, color: palette.secondary })
    } else if (s.layout === 'statement') {
      if (s.body) slide.addText(s.body, { x: MARGIN_X, y: 2.35, w: CONTENT_W - 1.5, h: 1.7, fontFace: FONT, fontSize: 22, color: palette.ink, valign: 'top' })
      if (s.formula) {
        const fImg = await prepareFormulaImage(s.formula)
        slide.addImage({ data: fImg.dataUri, x: MARGIN_X, y: 4.15, w: 7.5, h: 1.5, sizing: { type: 'contain', w: 7.5, h: 1.5 } })
      }
      if (s.points && s.points.length > 0) {
        addColumnBlock(slide, { points: s.points }, MARGIN_X, 4.1, CONTENT_W - 1, 2.5, palette)
      }
    }
  }

  const out = await pres.write({ outputType: 'nodebuffer' })
  return new Uint8Array(out as ArrayBufferLike)
}

export async function buildPptxFile(spec: IPptxDeckSpec, outputPath: string, baseDir = process.cwd()): Promise<void> {
  const bytes = await buildPptxBuffer(spec, baseDir)
  await mkdir(dirname(outputPath), { recursive: true, mode: 0o700 })
  await writeFile(outputPath, bytes)
}

if (import.meta.main) {
  const [specPath, outputPath] = process.argv.slice(2)
  if (!specPath || !outputPath) { console.error('Usage: bun run src/tools/pptx/build-pptx.ts <deck.json> <output.pptx>'); process.exit(1) }
  const absSpec = resolve(specPath)
  const spec = JSON.parse(await readFile(absSpec, 'utf8')) as IPptxDeckSpec
  await buildPptxFile(spec, resolve(outputPath), dirname(absSpec))
  console.log(`Built editable PPTX: ${outputPath}`)
}
