# Деплой Jarvis 2.0 + Studio в Docker

Миграции SQLite, создание папок, конфиг OpenCode (`opencode.json`), сборка фронтенда и все системные утилиты (`opencode`, `typst`, `ffmpeg`, `rsvg-convert`, `python3` с `sympy/scipy/numpy/pint`) уже внутри образа — вручную ничего настраивать не нужно.

## 1. Подготовь `.env`

```bash
cp .env.docker.example .env
nano .env
```

Обязательно заполни:
- `TELEGRAM_BOT_API_KEY` и `ALLOWED_USER_ID`
- `OPENCODE_SERVER_PASSWORD`
- `HUB_DOMAIN` и `HUB_PUBLIC_URL` (например, `https://hub.твой-домен.com`)
- `HUB_ADMIN_USER`, `HUB_ADMIN_PASSWORD` (минимум 8 символов) и `HUB_SESSION_SECRET` (`openssl rand -hex 32`)

## 2. Запусти одной командой

**Вариант A — со встроенным HTTPS (Caddy, Let's Encrypt автоматически):**
```bash
docker compose --profile https up -d --build
```

**Вариант B — если на VPS уже стоит свой Nginx:**
```bash
docker compose up -d --build
```
И подключи конфиг из [deploy/nginx-hub.conf](deploy/nginx-hub.conf) (важно: `/api/events` должен быть с `proxy_buffering off;` для live-синхронизации).

## 3. Настрой BotFather (один раз)

- `Bot Settings → Threaded mode → Enable`
- (Опционально) `Menu Button` → укажи `HUB_PUBLIC_URL`, чтобы открывать Studio в любой момент.
- Когда Jarvis создаёт сцену (`.scene`), график (`.plot`) или схему (`.circuit`), к сообщению в Telegram автоматически прикрепляется кнопка **«Открыть в Studio»**, которая сразу открывает нужный файл.

## Полезные команды

```bash
# Логи
docker compose logs -f jarvis opencode

# Быстрое обновление (только бот/интерфейс, без перезапуска opencode)
git pull && docker compose up -d --build --no-deps jarvis

# Полное обновление после git pull (включая opencode)
git pull && docker compose --profile https up -d --build

# Бэкап всех данных (БД + проекты + конфиг OpenCode)
docker run --rm -v jarvis_2_0_jarvis_data:/data -v "$PWD":/backup alpine \
  tar czf /backup/jarvis-backup-$(date +%F).tar.gz -C /data .

# Остановка
docker compose --profile https down
```

> Провайдеров, API-ключи и кастомные модели (включая OpenRouter-слаги) добавляй прямо из Telegram командой `/providers` и `/models` — они автоматически сохраняются в том `jarvis_data`.
