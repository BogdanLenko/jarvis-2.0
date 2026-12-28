---
name: jarvis-presentations
description: 4-stage frozen-content Swiss minimalist presentation workflow producing BOTH an editable Microsoft PowerPoint deck (.pptx via pptxgenjs) AND a mandatory 1-page A4 Typst handout (handout.pdf), reusing Hub charts, 3D scene PNGs, solved .circuit diagrams, and live-verified sources.
---

# Editable PowerPoint + 1-Page Handout Skill (`jarvis-presentations`)

**Deliverables by Default:** ALWAYS deliver **both**:
1. Editable Microsoft PowerPoint deck (`exports/<slug>.pptx`) — native editable text, tables, shapes, and speaker notes (NEVER flat slide images!).
2. **1-page A4 handout** (`exports/<slug>-handout.pdf` via Typst) — maximum **1 A4 page** by default (make shorter or multi-page ONLY if the user explicitly asks).

---

## Mandatory 4-Stage Frozen-Content Pipeline (NEVER MERGE OR SKIP)

### Stage 1 — Research & Assets (`presentations/<slug>/research.md`)
1. Gather facts, run Python/Bun calculations to verify every number, unit, and formula.
2. Prepare real visual assets from the Jarvis ecosystem (no decorative stock/clip-art):
   - Muted editorial charts (PNG/SVG in `#F7F6F3`, `#1A1A19`, `#4D7CA8`, `#5C8D6B`, `#C86D56`, `#C79A4A`),
   - 3D simulation snapshots (`<hubDir>/projects/<slug>/output/*.png`),
   - Electrical circuits (`.circuit` — `build-pptx.ts` auto-solves & rasterizes them cleanly, or use `render-circuit-svg.ts` for Typst handout!),
   - Standalone LaTeX formulas (`formula` field in `deck.json` or native math in Typst).
3. **Verify ALL external URLs** via `jarvis-sources` (`bun run <absVerifyUrlsPath> ...`). Keep only `ok: true` links with exact date `(DD.MM.YYYY)`.

### Stage 2 — Content Plan (`presentations/<slug>/plan.md` — 🔒 CONTENT FREEZE)
Write the exact blueprint covering **both** artifacts:
- Every slide: **Assertion Headline** (full takeaway sentence, NOT *"Overview"* or *"Results"*), exact concise copy (`<= 35–40` words), exact numbers/formulas, visual asset path, speaker notes, and verified sources `URL (DD.MM.YYYY)`.
- Exact **1-page A4 handout** summary: key takeaways, core formula/table, and verified sources list.
- If audience, depth, or slide count is unclear, ask via `tg-ask` BEFORE Stage 3.
- **🔒 FREEZE `plan.md`:** Once written, ALL facts, numbers, formulas, claims, and URLs are **LOCKED**.

### Stage 3 — Editable PowerPoint Deck (`deck.json` → `exports/<slug>.pptx`)
**STRICT CONTENT FREEZE:** During Stage 3, you are **FORBIDDEN** from inventing new facts, altering numbers, adding unverified URLs, or changing verified conclusions. Only apply Swiss editorial layout!

Author `presentations/<slug>/deck.json` following the deterministic `IPptxDeckSpec` JSON schema:
```json
{
  "title": "Заголовок презентации",
  "subtitle": "Подзаголовок",
  "author": "Имя",
  "date": "28.12.2026",
  "theme": "light",
  "slides": [
    { "layout": "cover", "assertion": "Заголовок презентации", "subtitle": "Подзаголовок" },
    {
      "layout": "assertion-visual",
      "assertion": "Двукратный рост R снижает ток в лампе с 64 мА до 38 мА.",
      "imagePath": "assets/rc-lamp.circuit",
      "imageCaption": "Схема RC-стенда (MNA расчёт)",
      "points": ["Ток ветви I = 64.3 мА", "Невязка Кирхгофа < 1e-12 А"],
      "formula": "I = \\frac{U}{R_1 + R_L}",
      "sources": [{ "label": "Wikipedia: Ohm's law", "url": "https://en.wikipedia.org/wiki/Ohm%27s_law", "date": "28.12.2026" }],
      "notes": "Заметки докладчика..."
    },
    {
      "layout": "table",
      "assertion": "Результаты измерений сходятся с теорией в пределах 2%.",
      "table": { "headers": ["R (Ω)", "I теор (мА)", "I факт (мА)"], "rows": [["100", "64.3", "63.9"]] }
    },
    { "layout": "statement", "assertion": "Вывод", "body": "Краткое итоговое утверждение.", "sources": [] }
  ]
}
```
Available `layout` values: `cover`, `assertion-visual`, `full-visual`, `two-column`, `table`, `statement`.
Build & run quick visual QA (max 2 iterations):
```bash
bun run <absBuildPptxPath> presentations/<slug>/deck.json exports/<slug>.pptx
soffice --headless --convert-to pdf exports/<slug>.pptx --outdir /tmp
pdftoppm -png -r 110 /tmp/<slug>.pdf /tmp/slide
```
Check rendered slides for zero text overflow, overlap, or cramped spacing.

### Stage 4 — Mandatory 1-Page A4 Handout (`handout.typ` → `exports/<slug>-handout.pdf`)
Using the **frozen** `plan.md` (no new facts!), create a tight, minimalist **1-page A4** Typst handout (`jarvis-typst-pdf` editorial style):
- Compact header (title, date, 1-line thesis).
- Clean 2-column or structured grid: key takeaways, core formulas/table, optionally 1 compact figure/circuit SVG.
- Compact **Источники** footer with `#link("https://...")[Title] (DD.MM.YYYY)` (zero extra words inside parentheses!).
- Compile and **strictly enforce 1 page**:
  ```bash
  typst compile presentations/<slug>/handout.typ exports/<slug>-handout.pdf
  pdfinfo exports/<slug>-handout.pdf | grep Pages
  ```
  If `Pages` > 1 (and user didn't request a longer handout), tighten margins/spacing/font (`9.5pt`) cleanly without deleting verified facts.

## Anti-AI-Slop Checklist
- Warm `#F7F6F3` canvas, `#1A1A19` ink, `#4D7CA8` slate accent only.
- Left-aligned assertion headlines; 35–45% open negative space.
- Zero 3-card KPI boxes with round icons, zero bullet walls, zero decorative blobs/gradients/emojis, zero *"Thank you!"* filler slides.

## Delivery
Send **both** documents in Telegram:
- `[<slug>.pptx](tg-document:exports/<slug>.pptx)`
- `[<slug>-handout.pdf](tg-document:exports/<slug>-handout.pdf)`
