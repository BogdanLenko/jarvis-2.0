---
name: jarvis-media-tools
description: Fast one-command recipes for everyday file and media conversions using installed system CLIs (ffmpeg, ffprobe, rsvg-convert, ImageMagick, pdftoppm, pdfunite, qpdf, gs, LibreOffice, zip). Use for quick conversions like WAV→MP3, image→PDF, SVG→PNG, video compress/trim, PDF merge/split, and PPTX/DOCX→PDF.
---

# Fast Everyday Media & File Tools Skill (`jarvis-media-tools`)

**Fast-Path Policy:** For simple utility and conversion requests, skip long plans and essays. Run the exact command below on the file in `uploads/` (or workspace), save output to `exports/`, verify the output exists and is non-empty, and immediately deliver via `[output.ext](tg-document:exports/output.ext)`.

## Audio (`ffmpeg` / `ffprobe`)
- **WAV / FLAC / OGG / M4A → MP3:**
  `ffmpeg -y -i in.wav -c:a libmp3lame -q:a 2 exports/out.mp3`
- **Any audio → WAV (16-bit PCM):**
  `ffmpeg -y -i in.mp3 -c:a pcm_s16le exports/out.wav`
- **Any audio → compact OGG/Opus:**
  `ffmpeg -y -i in.wav -c:a libopus -b:a 64k exports/out.ogg`
- **Extract audio from video:**
  `ffmpeg -y -i video.mp4 -vn -c:a libmp3lame -q:a 2 exports/audio.mp3`
- **Trim audio (fast, copy or re-encode):**
  `ffmpeg -y -ss 00:00:10 -to 00:00:45 -i in.mp3 -c copy exports/clip.mp3`
- **Normalize loudness:**
  `ffmpeg -y -i in.mp3 -af loudnorm -c:a libmp3lame -q:a 2 exports/norm.mp3`
- **Inspect duration / codec / resolution:**
  `ffprobe -v error -show_format -show_streams in.mp4`

## Video (`ffmpeg`)
- **Any video → Telegram-ready MP4 (H.264, faststart):**
  `ffmpeg -y -i in.webm -vf "scale=trunc(iw/2)*2:trunc(ih/2)*2" -c:v libx264 -preset veryfast -crf 23 -pix_fmt yuv420p -c:a aac -b:a 128k -movflags +faststart exports/out.mp4`
- **Compress / downscale to 720p:**
  `ffmpeg -y -i in.mp4 -vf "scale=-2:720" -c:v libx264 -preset veryfast -crf 26 -pix_fmt yuv420p -c:a aac -b:a 96k -movflags +faststart exports/out-720p.mp4`
- **Trim video:**
  `ffmpeg -y -ss 00:00:05 -to 00:00:25 -i in.mp4 -c copy exports/clip.mp4`
- **Grab single frame PNG:**
  `ffmpeg -y -ss 00:00:03 -i in.mp4 -frames:v 1 exports/frame.png`
- **Video → smooth GIF:**
  `ffmpeg -y -i in.mp4 -vf "fps=12,scale=640:-1:flags=lanczos" exports/out.gif`

## Generating Scene Photos & Videos (ONLY On Explicit User Request)
- **NEVER run `capture-scene` unprompted** after creating/editing a scene — only when the user explicitly asks for a photo, screenshot, PNG, preview image, or video/MP4.
- **3D/2D Hub scene (`*.scene`) → PNG snapshot or MP4 video:**
  ```bash
  bun run --cwd /app capture-scene <absSceneDir> --mode png --out <projectDir>/output/<name>.png --mirror exports/<name>.png [--at 2.5 --theme light|dark --cam x,y,z --target x,y,z --param k=v]
  bun run --cwd /app capture-scene <absSceneDir> --mode mp4 --out <projectDir>/output/<name>.mp4 --mirror exports/<name>.mp4 [--at 0 --duration 5 --fps 30 --width 1280 --height 720 --theme light|dark --cam x,y,z --target x,y,z --param k=v]
  ```
- **PNG frame sequence → Telegram MP4:**
  `ffmpeg -y -framerate 30 -i frames/%04d.png -c:v libx264 -preset veryfast -crf 21 -pix_fmt yuv420p -movflags +faststart -an exports/out.mp4`
- **Custom Python graphics/animations:** install extra libs in the persistent sandbox venv via `uv pip install matplotlib pillow` (or one-off `uv run --with <pkg> python ...`), render frames/PNGs, and encode with `ffmpeg`.
- **Deliver in Telegram:** PNG inline via `![Caption](exports/<name>.png)`, MP4 via `[Видео](tg-file:exports/<name>.mp4)`.

## Images & SVG (`magick`, `rsvg-convert`)
- **SVG → crisp high-res PNG:**
  `rsvg-convert -w 2400 -f png in.svg -o exports/out.png`
- **Single or multiple images → PDF (instant):**
  `magick img1.png img2.jpg -auto-orient exports/out.pdf`
- **Convert PNG ↔ JPG ↔ WebP:**
  `magick in.png -quality 90 exports/out.jpg`
- **Resize (keep aspect ratio, never upscale):**
  `magick in.jpg -resize 1920x1920\> -quality 88 exports/resized.jpg`

## PDF Utilities (`pdftoppm`, `pdfunite`, `qpdf`, `gs`, `pdfinfo`, `pdftotext`)
- **PDF → PNG pages:** `pdftoppm -png -r 150 in.pdf exports/page`
- **Merge PDFs:** `pdfunite a.pdf b.pdf exports/merged.pdf`
- **Extract/split page range:** `qpdf in.pdf --pages . 1-3 -- exports/part.pdf`
- **Compress PDF:** `gs -sDEVICE=pdfwrite -dPDFSETTINGS=/ebook -dNOPAUSE -dBATCH -sOutputFile=exports/compressed.pdf in.pdf`
- **Page count & metadata:** `pdfinfo in.pdf`
- **Extract plain text:** `pdftotext in.pdf -`

## Office & Archives (`soffice`, `zip`, `unzip`)
- **PPTX / DOCX / XLSX → PDF:** `soffice --headless --convert-to pdf in.pptx --outdir exports/`
- **Create / extract ZIP:** `zip -r exports/archive.zip folder/` | `unzip in.zip -d extracted/`

## Safety & Delivery
- Always `mkdir -p exports` first and avoid overwriting originals in `uploads/`.
- If output is an image and user wants it inline: `![Caption](exports/out.png)`. Otherwise send as uncompressed file: `[out.ext](tg-document:exports/out.ext)`.
