---
name: jarvis-typst-pdf
description: Default PDF generation skill using Typst. Produces strict, minimalist, publication-grade editorial PDFs with clean typography, booktabs tables, math equations, and embedded Hub charts/scenes/circuits—without AI-slop layouts. Load whenever the user asks to create or export a PDF document, report, summary, lab sheet, or cheat-sheet.
---

# Minimalist Editorial PDF Generation with Typst (`jarvis-typst-pdf`)

**Default Engine:** Whenever the user asks to generate a PDF, ALWAYS author it in **Typst** (`.typ` → `typst compile` → `.pdf`). Do not fall back to HTML-to-PDF or ReportLab unless the user explicitly requests it or Typst is unavailable.

## 1. Anti-AI-Slop Editorial Design Rules (STRICT)

What screams "AI-generated PDF": giant bright blue banner headers, rounded pastel callout boxes around normal text, emoji icons, vertical-ruled Excel-like tables, excessive padding, rainbow accents, and bolding every second phrase. **Eliminate all of it.**

- **Typography:** restrained classic pairing installed on Linux:
  - Body: `"Liberation Serif"` (or `"Libertinus Serif"` / `"New Computer Modern"` if installed) at `10.5pt`, soft charcoal `#1A1A19` (never harsh `#000000`), `leading: 0.7em`, justified paragraphs.
  - Headings & captions: `"Liberation Sans"` (or `"Adwaita Sans"`), `weight: "medium"` (not screaming bold), smaller than you think (`14pt` / `11.5pt` / `10.5pt`).
  - Code / numeric tables: `"JetBrainsMono NF"` or `"DejaVu Sans Mono"`.
- **Page Geometry:** generous A4 margins (`top: 2.4cm, bottom: 2.4cm, left: 2.8cm, right: 2.8cm`) yielding a calm ~65–75 char measure.
- **Color Restraint:** monochrome charcoal (`#1A1A19`, `#575652`, `#8C8B85`) + at most ONE muted accent (`#4D7CA8` slate) reserved exclusively for links or a hairline divider.
- **Quiet Structure:** separate sections with whitespace (`above: 1.8em, below: 0.6em`), NOT colored rectangles or heavy horizontal bars. Use `rect(fill: ...)` ONLY for genuine code blocks or key theorem/definition statements with a `1.5pt` left hairline rule.
- **Booktabs Tables ONLY:** horizontal rules only (`stroke: none`, top `0.8pt`, header rule `0.4pt`, bottom `0.8pt`). ZERO vertical lines, ZERO zebra-rainbow rows.
- **Sources:** ALWAYS follow `jarvis-sources` — live-verify every URL via `verify-urls.ts` first, format strictly as `#link("https://...")[Title] (DD.MM.YYYY)`.

## 2. Modern Typst (`0.12–0.15`) Starter Template

> Never use deprecated `locate(loc => ...)`. Always use `context { ... }`!

```typst
#set document(title: "Title", author: "Author")
#set page(
  paper: "a4",
  margin: (top: 2.4cm, bottom: 2.4cm, left: 2.8cm, right: 2.8cm),
  header: context {
    if counter(page).get().first() > 1 {
      set text(font: "Liberation Sans", size: 8pt, fill: rgb("#8C8B85"))
      grid(
        columns: (1fr, auto),
        [Document Title],
        [#counter(page).display("1 / 1", both: true)],
      )
      v(4pt)
      line(length: 100%, stroke: 0.4pt + rgb("#E5E4DF"))
    }
  },
  footer: context {
    if counter(page).get().first() == 1 {
      align(center, text(font: "Liberation Sans", size: 8.5pt, fill: rgb("#8C8B85"))[1])
    }
  },
)

#set text(font: "Liberation Serif", size: 10.5pt, fill: rgb("#1A1A19"), lang: "ru")
#set par(justify: true, leading: 0.7em, spacing: 1.15em)
#set heading(numbering: "1.1")
#show link: set text(fill: rgb("#4D7CA8"))
#show heading: it => block(above: 1.9em, below: 0.7em, sticky: true)[
  #set text(font: "Liberation Sans", weight: "medium", fill: rgb("#1A1A19"),
    size: if it.level == 1 { 13.5pt } else if it.level == 2 { 11pt } else { 10pt })
  #if it.numbering != none { text(fill: rgb("#8C8B85"))[#counter(heading).display() #h(0.4em)] }
  #it.body
]

// Quiet title block (no giant colored banner)
#block(below: 1.8em)[
  #text(font: "Liberation Sans", size: 20pt, weight: "medium")[Заголовок документа]
  #v(4pt)
  #text(font: "Liberation Sans", size: 9.5pt, fill: rgb("#575652"))[Подзаголовок · 28.12.2026]
  #v(10pt)
  #line(length: 100%, stroke: 0.6pt + rgb("#1A1A19"))
]

// Booktabs table example
#table(
  columns: (1fr, auto, auto),
  stroke: none,
  inset: (x: 6pt, y: 5pt),
  table.hline(stroke: 0.8pt + rgb("#1A1A19")),
  table.header[*Параметр*][*Значение*][*Ед.*],
  table.hline(stroke: 0.4pt + rgb("#8C8B85")),
  [Период $T$], [2.39], [с],
  table.hline(stroke: 0.8pt + rgb("#1A1A19")),
)

// Math & ecosystem visuals
$ omega_x / omega_z = sqrt(l_z / l_x) $
// #figure(image("exports/plot.png", width: 88%), caption: [Затухающее колебание.])
```

## 3. Compiling, Checking & Sending

1. **Check Typst binary:** try `typst compile doc.typ exports/doc.pdf`. If the `mise` shim reports no default version, run `mise x typst -- typst compile doc.typ exports/doc.pdf` (or report honestly if Typst is missing/offline).
2. **Verify URLs inside `.typ`:** `bun run <absVerifyUrlsPath> --file doc.typ`.
3. **Visual QA:** render pages with `typst compile --format png --ppi 144 doc.typ /tmp/pdf-preview-{p}.png` (or `pdftoppm -png`) to confirm no broken formulas, clipped tables, or orphan headings.
4. **Deliver to Telegram:** `[document.pdf](tg-document:exports/doc.pdf)`.
