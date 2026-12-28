import katex from 'katex'

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function renderLatexHtml(formula: string, displayMode = false): string {
  try {
    return katex.renderToString(formula, {
      displayMode,
      throwOnError: false,
      strict: false,
      trust: false,
    })
  } catch {
    return escapeHtml(formula)
  }
}

export function renderMarkdownWithLatex(source: string): string {
  const escaped = source
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')

  const withDisplay = escaped.replace(/\$\$([\s\S]+?)\$\$/g, (_, math: string) =>
    `<div class="my-4 overflow-x-auto text-center">${renderLatexHtml(math.trim(), true)}</div>`,
  )
  const withInline = withDisplay.replace(/\$([^$\n]+?)\$/g, (_, math: string) =>
    renderLatexHtml(math.trim(), false),
  )

  const lines = withInline.split('\n')
  const out: string[] = []
  let inList = false
  for (const line of lines) {
    if (line.startsWith('## ')) {
      if (inList) { out.push('</ul>'); inList = false }
      out.push(`<h2>${line.slice(3)}</h2>`)
    } else if (line.startsWith('# ')) {
      if (inList) { out.push('</ul>'); inList = false }
      out.push(`<h1>${line.slice(2)}</h1>`)
    } else if (line.startsWith('- ')) {
      if (!inList) { out.push('<ul>'); inList = true }
      out.push(`<li>${formatInline(line.slice(2))}</li>`)
    } else if (!line.trim()) {
      if (inList) { out.push('</ul>'); inList = false }
    } else {
      if (inList) { out.push('</ul>'); inList = false }
      out.push(`<p>${formatInline(line)}</p>`)
    }
  }
  if (inList) out.push('</ul>')
  return out.join('\n')
}

function formatInline(text: string): string {
  return text
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
}
