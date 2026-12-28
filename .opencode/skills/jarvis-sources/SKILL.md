---
name: jarvis-sources
description: Strict live source and URL verification protocol. Mandatory before putting any external link, reference, paper, or citation into PDFs, presentations, notes, or chat replies. Enforces clickable HTTP checks and exact (DD.MM.YYYY) date format.
---

# Live Source & Link Verification Skill (`jarvis-sources`)

**Zero-Hallucination Rule:** NEVER invent, guess, or recall URLs from memory. Every single external link included in any PDF, presentation, Markdown note, or reply MUST be actively checked right before writing.

## Mandatory Verification Workflow

1. **Collect candidate URLs** from live search results or user-provided documents.
2. **Run the deterministic verifier CLI** (use the exact absolute path from `jarvis-hub-context`):
   ```bash
   bun run <absVerifyUrlsPath> "https://example.org/paper" "https://another.org/doc"
   # Or scan an entire draft file:
   bun run <absVerifyUrlsPath> --file path/to/draft.typ
   ```
3. **Evaluate results strictly:**
   - Include ONLY links returning `"ok": true` (HTTP `2xx`, real non-404/non-CAPTCHA/non-Cloudflare-challenge page).
   - Confirm the returned `"title"` actually matches the claim you cite.
   - If a link fails (`404`, `403`, timeout, soft-404, challenge page), **DROP it or find a working primary source** (official docs, arXiv, DOI, Wikipedia, peer-reviewed page). Never silently keep a broken URL or fake a replacement.
   - If no live check is possible in the environment, explicitly tell the user the link could not be verified and omit it from formal deliverables.

## Exact Citation Date Format (STRICT — ZERO EXTRA WORDS)

Immediately after EVERY cited link, place the verification date **alone inside parentheses** using `DD.MM.YYYY`:

- **Markdown / Chat:**
  - `[Title](https://example.org/paper) (28.12.2026)`
  - `https://example.org/paper (28.12.2026)`
- **Typst (PDF & Presentations):**
  - `#link("https://example.org/paper")[Title] (28.12.2026)`
  - `#link("https://example.org/paper") (28.12.2026)`

### FORBIDDEN inside parentheses:
- ❌ `(проверено 28.12.2026)`
- ❌ `(дата обращения: 28.12.2026)`
- ❌ `(accessed 28.12.2026)`
- ❌ `(retrieved Dec 28, 2026)`
- ✅ `(28.12.2026)` — **ONLY the date `DD.MM.YYYY`. Nothing else.**
