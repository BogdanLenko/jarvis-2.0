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
# Статус и логи обоих контейнеров
docker compose ps -a
docker compose logs --tail=50 opencode jarvis
docker compose logs -f jarvis opencode

# Обновление после git pull (кэширует слои и гарантирует запуск opencode + jarvis)
git pull && docker compose up -d --build

# Если используется встроенный Caddy (--profile https)
git pull && docker compose --profile https up -d --build

# Бэкап всех данных (БД + проекты + конфиг OpenCode)
docker run --rm -v jarvis_2_0_jarvis_data:/data -v "$PWD":/backup alpine \
  tar czf /backup/jarvis-backup-$(date +%F).tar.gz -C /data .

# Остановка
docker compose --profile https down
```

### Важно для Nginx Proxy Manager (`docker-compose.override.yml`)

Если подключаешь `jarvis` к внешней сети NPM через `docker-compose.override.yml`, **обязательно оставляй `default` в списке сетей**, иначе `jarvis` потеряет DNS-резолв `opencode` (`getaddrinfo ENOTFOUND opencode`):

```yaml
services:
  jarvis:
    networks:
      - default
      - npm_default # имя твоей внешней сети NPM

networks:
  npm_default:
    external: true
```

> Не запускай `docker compose up -d --no-deps jarvis`, если `opencode` не запущен — всегда используй `docker compose up -d --build`.

> Провайдеров, API-ключи и кастомные модели (включая OpenRouter-слаги) добавляй прямо из Telegram командой `/providers` и `/models` — они автоматически сохраняются в том `jarvis_data`.
