---
name: jarvis-browser
description: Browse public web pages, extract JS-rendered article text and links, click buttons, fill forms, capture page screenshots/PDFs, and download files via headless Chromium into exports/ for Telegram delivery.
---

# Jarvis Headless Browser Skill (`jarvis-browser`)

You have a built-in headless Chromium browser CLI (`/usr/bin/chromium` + CDP). Use it whenever the user shares a URL to read, inspect a JS-rendered site, click a button, grab a page screenshot/PDF, or download a file to send back in Telegram.

## Commands
Always save outputs inside the current workspace (e.g. `exports/`):

1. **Read page text, links, and clickable buttons (JS-rendered):**
   ```bash
   bun run --cwd /app browse read "<url>" [--click "<selector or button text>"] [--fill "sel=val"] [--scroll 800] [--wait 1200] [--max-chars 15000]
   ```
2. **Capture webpage screenshot (PNG):**
   ```bash
   bun run --cwd /app browse screenshot "<url>" --out exports/page.png [--full] [--click "..."] [--width 1280 --height 800]
   ```
3. **Export webpage as PDF:**
   ```bash
   bun run --cwd /app browse pdf "<url>" --out exports/page.pdf [--click "..."]
   ```
4. **Download a file (fast direct download, or click through browser JS):**
   ```bash
   bun run --cwd /app browse download "<url>" --out exports/file.ext
   bun run --cwd /app browse download "<url>" --browser --click "Download" --out exports/file.ext
   ```
   *(Flags `--click`, `--fill`, `--wait`, `--scroll` are repeatable and run in exact order.)*

## Delivering Results in Telegram
- **Screenshot PNG:** `![Скриншот страницы](exports/page.png)`
- **PDF / downloaded file (`<= 50 MB`):** `[Файл](tg-document:exports/file.ext)`
- **Summary of an article:** give a clear concise summary plus the verified link `URL (DD.MM.YYYY)`.

## Safety & Honesty Rules (MANDATORY)
- **Public URLs only:** private IPs, `localhost`, and internal hostnames are blocked by design. Never try to work around SSRF checks.
- **Anti-bot / CAPTCHA / login walls:** if output returns `"blocked": true` or asks for a CAPTCHA / Cloudflare check / login, **stop immediately and tell the user honestly** which site blocked it. Never attempt to bypass CAPTCHAs or anti-bot challenges.
- **Verify downloaded files exist and check `sizeBytes`** before claiming you sent them.
