---
name: jarvis-telegram-media
description: Sending and receiving images, documents, PDFs, audio, and workspace files in Telegram. Use whenever the user sends files/photos/voice, asks for an image/file/presentation PNG, or needs a downloadable artifact.
---

# Jarvis Telegram Media & Files

## Hard Rules (MUST follow)
1. **Only workspace-relative paths.** Save outgoing files inside the current workspace (e.g. `exports/plot.png`, `reports/summary.pdf`). NEVER link `/tmp/...`, `../...`, absolute host paths outside the workspace, or symlinks — the delivery guard blocks them.
2. **Incoming files** (photos, documents, PDFs, code files, music/audio files) are saved permanently under `uploads/` in the current workspace. Refer to them by `uploads/<filename>`.
3. **Voice messages**: ordinary voice instructions (`message.voice`) are processed strictly in memory (attached as `data:` audio when the model supports native audio, or auto-transcribed via STT) and are **NOT saved to disk** to preserve space. Only `message.audio` (music/recordings), audio documents, and voice notes with an explicit save/convert caption are persisted under `uploads/`.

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

### Combine both in one reply (preview + lossless original)
```markdown
![Превью графика](exports/curve.png)
[Оригинал без сжатия](tg-document:exports/curve.png)
```

## Checklist Before Replying
- Verify the file actually exists in the current workspace before referencing it.
- Do not wrap the `![...](...)` or `[...](tg-document:...)` link in backticks or a code block, or it will be sent as plain text instead of media.
- If the user asked for an **interactive chart with sliders**, use the `jarvis-widgets` skill (` ```tg-widget ` JSON) instead of a static PNG.
