import { liteAdaptor } from 'mathjax-full/js/adaptors/liteAdaptor.js'
import { RegisterHTMLHandler } from 'mathjax-full/js/handlers/html.js'
import { TeX } from 'mathjax-full/js/input/tex.js'
import { AllPackages } from 'mathjax-full/js/input/tex/AllPackages.js'
import { mathjax } from 'mathjax-full/js/mathjax.js'
import { SVG } from 'mathjax-full/js/output/svg.js'

const adaptor = liteAdaptor()
RegisterHTMLHandler(adaptor)

const texInput = new TeX({ packages: AllPackages })
const svgOutput = new SVG({ fontCache: 'none' })
const htmlDoc = mathjax.document('', { InputJax: texInput, OutputJax: svgOutput })

export function renderLatexToStandaloneSvg(latex: string, color = '#1A1A19'): string {
  const cleaned = latex.trim().replace(/^\$\$|\$\$$/g, '').replace(/^\$|\$$/g, '').trim()
  if (!cleaned) throw new Error('Empty LaTeX expression')
  const node = htmlDoc.convert(cleaned, { display: true })
  const rawHtml = adaptor.innerHTML(node)
  const svgMatch = rawHtml.match(/<svg[\s\S]*<\/svg>/)
  if (!svgMatch) throw new Error('MathJax failed to produce SVG')

  let svg = svgMatch[0]
  if (!svg.includes('xmlns=')) {
    svg = svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"')
  }
  svg = svg.replace(/currentColor/g, color)
  const vbMatch = svg.match(/viewBox="([-\d.\s]+)"/)
  if (vbMatch?.[1]) {
    const parts = vbMatch[1].trim().split(/\s+/).map(Number)
    if (parts.length === 4 && parts.every((n) => Number.isFinite(n))) {
      const pad = 180
      const [x, y, w, h] = parts as [number, number, number, number]
      svg = svg.replace(vbMatch[0], `viewBox="${x - pad} ${y - pad} ${w + pad * 2} ${h + pad * 2}"`)
    }
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n${svg}\n`
}
