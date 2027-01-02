# Деплой Jarvis 2.0 + Studio в Docker

Миграции SQLite, создание папок, сборка фронтенда и все системные утилиты (`agy`, `opencode`, `typst`, `ffmpeg`, `rsvg-convert`, `python3` с `sympy/scipy/numpy/pint`) уже внутри образа — вручную ничего настраивать не нужно.

По умолчанию в Docker работает **Google Antigravity (`agy acp`)** — нужен только один контейнер `jarvis`. Весь код и конфиг **OpenCode** сохранены на месте, чтобы в любой момент вернуться назад за пару команд.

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

## 3. Авторизуйся в Google Antigravity (один раз)

```bash
docker compose exec -it jarvis agy login --no-browser
```
Открой ссылку в браузере, войди в Google-аккаунт с подпиской и вставь код обратно в терминал. Сессия сохраняется в томе `jarvis_data` (`/data/antigravity/home`).

Проверить статус входа:
```bash
docker compose exec jarvis agy login --status
docker compose exec jarvis agy models
```

## 4. Настрой BotFather (один раз)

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

> Не запускай `docker compose up -d --no-deps jarvis`, если используешь `AGENT_BACKEND=opencode` и контейнер `opencode` не запущен.

## Как вернуться на OpenCode (если подписка Antigravity закончится)

Полная инструкция (включая пошаговый чек-лист для будущего AI-агента) находится в [ROLLBACK_OPENCODE.md](ROLLBACK_OPENCODE.md).

Весь код OpenCode, провайдеры, OAuth, кастомные слаги и автосжатие контекста оставлены в репозитории и образе. Переключение обратно занимает 1 минуту:

1. В `.env` поменяй бэкенд:
   ```env
   AGENT_BACKEND="opencode"
   ```
2. Запусти оба контейнера с профилем `opencode`:
   ```bash
   docker compose --profile opencode up -d
   ```
3. Сбрось старые сессии Antigravity в существующих топиках: отправь `/new` в каждом нужном топике **или** выполни SQL из [ROLLBACK_OPENCODE.md](ROLLBACK_OPENCODE.md) (`UPDATE threads SET opencode_session_id = NULL;`), так как `OpenCodeBridge` не сбрасывает автоматически незнакомые UUID от Antigravity. Файлы проектов и переписка в Telegram не теряются.
4. В Telegram открой `/model_settings` или `/providers` и выбери нужную модель OpenRouter / OpenCode.
