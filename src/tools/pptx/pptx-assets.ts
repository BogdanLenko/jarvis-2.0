import { readFile } from 'node:fs/promises'
import { isAbsolute, resolve } from 'node:path'
import { renderLatexToStandaloneSvg } from '@/hub/routes/boards/latex-to-svg'
import { renderCircuitToSvg } from '@/tools/render-circuit-svg'
import type { ICircuitDocument } from '../../../web/src/features/lab/viewers/circuit/engine/circuit-types'

export interface IPreparedImage {
  dataUri: string
  widthPx: number
  heightPx: number
}

const MIME_BY_EXT: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
}

async function rasterizeSvgToPng(svgText: string, widthPx = 2000): Promise<Uint8Array> {
  const proc = Bun.spawn(['/usr/bin/rsvg-convert', '-w', String(widthPx), '-f', 'png'], {
    stdin: 'pipe',
    stdout: 'pipe',
    stderr: 'pipe',
  })
  proc.stdin.write(svgText)
  await proc.stdin.end()
  const [bytes, stderrText, exitCode] = await Promise.all([
    new Response(proc.stdout).arrayBuffer(),
    new Response(proc.stderr).text(),
    proc.exited,
  ])
  if (exitCode !== 0) throw new Error(`rsvg-convert failed (${exitCode}): ${stderrText.slice(-180)}`)
  return new Uint8Array(bytes)
}

function readPngDimensions(bytes: Uint8Array): { widthPx: number; heightPx: number } {
  if (bytes.length >= 24 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const widthPx = view.getUint32(16, false)
    const heightPx = view.getUint32(20, false)
    if (widthPx > 0 && heightPx > 0) return { widthPx, heightPx }
  }
  return { widthPx: 1600, heightPx: 900 }
}

function toDataUri(bytes: Uint8Array, mime: string): IPreparedImage {
  const { widthPx, heightPx } = mime === 'image/png' ? readPngDimensions(bytes) : { widthPx: 1600, heightPx: 900 }
  return {
    dataUri: `data:${mime};base64,${Buffer.from(bytes).toString('base64')}`,
    widthPx,
    heightPx,
  }
}

export async function prepareSlideImage(assetPath: string, baseDir: string): Promise<IPreparedImage> {
  const absPath = isAbsolute(assetPath) ? assetPath : resolve(baseDir, assetPath)
  const ext = absPath.toLowerCase().split('.').pop() ?? ''
  if (ext === 'circuit') {
    const doc = JSON.parse(await readFile(absPath, 'utf8')) as ICircuitDocument
    return toDataUri(await rasterizeSvgToPng(renderCircuitToSvg(doc), 2000), 'image/png')
  }
  if (ext === 'svg') {
    return toDataUri(await rasterizeSvgToPng(await readFile(absPath, 'utf8'), 2000), 'image/png')
  }
  const mime = MIME_BY_EXT[ext]
  if (!mime) throw new Error(`Unsupported slide image format: .${ext}`)
  return toDataUri(new Uint8Array(await readFile(absPath)), mime)
}

export async function prepareFormulaImage(latex: string): Promise<IPreparedImage> {
  const svg = renderLatexToStandaloneSvg(latex)
  return toDataUri(await rasterizeSvgToPng(svg, 1400), 'image/png')
}
