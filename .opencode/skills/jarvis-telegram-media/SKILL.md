---
name: jarvis-telegram-media
description: Sending and receiving images, documents, PDFs, audio, and workspace files in Telegram. Use whenever the user sends files/photos/voice, asks for an image/file/presentation PNG, or needs a downloadable artifact.
---

# Jarvis Telegram Media & Files

## Hard Rules (MUST follow)
1. **Only workspace-relative paths.** Save outgoing files inside the current workspace (e.g. `exports/plot.png`, `reports/summary.pdf`). NEVER link `/tmp/...`, `../...`, absolute host paths outside the workspace, or symlinks — the delivery guard blocks them.
2. **Incoming files** (photos, documents, PDFs, code files, music/audio files) are saved permanently under `uploads/` in the current workspace. Refer to them by `uploads/<filename>`.
3. **Voice messages**: ordinary voice messages (`message.voice`) are **always auto-transcribed to text via OpenRouter STT** (only the transcript reaches the model) and are **NOT saved to disk** to preserve space. Only `message.audio` (music/recordings), audio documents, and voice notes with an explicit save/convert caption are persisted under `uploads/`.

## Exact Output Syntax

### Embed an image inline inside your Telegram message
Save a PNG, JPEG, or WebP file (`<= 10 MB`) in the current workspace and write standard Markdown:
```markdown
![Подпись картинки](relative/path/image.png)
```

### Send any file or uncompressed image as a Telegram document
Save the file (`<= 50 MB`, e.g. PDF, CSV, XLSX, DOCX, ZIP, SVG, or full-resolution PNG for presentations) in the current workspace and write:
```markdown
[Подпись файла](tg-document:relative/path/file.ext)
```

### Send a video (MP4 / WebM)
Save the video (`<= 50 MB`) inside the current workspace (e.g. `exports/simulation.mp4`) and write:
```markdown
[Видео симуляции](tg-file:exports/simulation.mp4)
```
*(Or `tg-document:exports/simulation.mp4` — both deliver the file cleanly without touching the Hub.)*
For **3D/2D Hub scenes (`*.scene`)**, render photos (PNG) and videos (MP4) directly with `bun run --cwd /app capture-scene` (headless Chromium WebGL + `ffmpeg`) — see `jarvis-lab` or `jarvis-media-tools`.

### Combine both in one reply (preview + lossless original)
```markdown
![Превью графика](exports/curve.png)
[Оригинал без сжатия](tg-document:exports/curve.png)
```

## Photo Double-Check Rule (MANDATORY for diagrams, circuits, physics, math)
- Models routinely misread photos. On ANY incoming diagram/circuit/sketch/handwritten problem, **do not guess or jump straight to code/answers**.
- Re-inspect: labels, handwritten digits, units (`Ω/kΩ/MΩ`, `µF/nF`, `cm/m`), arrows & axes, battery/diode/LED polarity, wire dot junctions vs crossings, fixed vs movable pulleys, hidden angles/friction.
- First return a structured Passport (`ScenePassport` for 2D/3D, `CircuitPassport` for electronics, or extracted table/spec for plots/formulas) + numbered `ambiguities[]` questions with default assumptions, and **WAIT for explicit user confirmation** before writing code or finalizing ambiguous calculations.

## Checklist Before Replying
- Verify the file actually exists in the current workspace before referencing it.
- Do not wrap the `![...](...)` or `[...](tg-document:...)` link in backticks or a code block, or it will be sent as plain text instead of media.
- If the user asked for an **interactive chart with sliders**, use the `jarvis-widgets` skill (` ```tg-widget ` JSON) instead of a static PNG.
