# Jarvis 2.0 — Зафиксированное состояние Telegram-бота (Snapshot)

> Дата фиксации: **2026-12-27**
> Статус: **СТАБИЛЬНО, ЗЕЛЁНЫЙ БЕЙЗЛАЙН** (заморожено перед разработкой Mini App).
> Цель документа: сохранить точный контекст Telegram-бота и агента, чтобы вернуться к их доработке в любой момент без повторного аудита.

---

## 1. Проверенная база

- **Стек:** TypeScript 5.9.3 + Bun 1.4.5 + `bun:sqlite` + raw Telegram Bot API HTTP (без grammY) + `@opencode/client@^2.3.0`.
- **Тесты:** `135 pass / 0 fail` (32 файла, 594 `expect()`).
- **Typecheck:** `tsc --noEmit` — 0 ошибок.
- **Сборка:** `bun run build` → `dist/main.js` (0.34 MB, 108 модулей).
- **Код-стайл (`AGENTS.md`):** 0 файлов `> 150` строк в `src/`, `I`/`T`-префиксы, named exports, threshold-4 структура папок, `@/*` алиасы.
- **БД:** `migrations/001_initial.sql` (не запускать миграции автоматически из кода).

---

## 2. Что уже реализовано и работает

### Ядро Telegram + OpenCode v2
- **Threaded Mode (приватные топики):** одна сессия OpenCode и один изолированный workspace на `message_thread_id`.
- **Системные топики:** `# Inbox` (быстрые голосовые/заметки/задачи) и `# Daemon` (cron, автозадачи, напоминания).
- **Авто-переименование топиков:** один раз по первому обычному сообщению (не `/command` и не системные топики).
- **4-слойная изоляция клона (`BOT_CLONE_MODE=true`):** отдельный токен, отдельный SQLite-файл, отдельная папка `workspaces-test`, отдельный OpenCode сервер/порт (`4097` vs `4096`) + проверка симлинков (`assertIsolatedStorage`).
- **Стриминг черновиков:** `sendRichMessageDraft` с heartbeat и кнопкой **Stop** (`stopped_message_generation` прерывает только свой draft), маскирование потоковых блоков ```` ```tg-widget ```` и ```` ```tg-task ````.
- **Доставка:** `sendRichMessage` с автоматическим fallback на чанкованный `sendMessage` (≤ 4096 символов) и поддержкой встроенных медиа-файлов из workspace.

### Управление провайдерами, моделями и OAuth прямо из Telegram
- `src/opencode/providers/` + `src/telegram/settings/`:
  - Просмотр и переключение моделей глобально и для конкретного топика.
  - Пошаговый мастер добавления кастомных провайдеров, API-ключей и произвольных слагов моделей (например, для OpenRouter) с записью в `OPENCODE_CONFIG_PATH` / `TEST_OPENCODE_CONFIG_PATH`.
  - Поддержка OAuth-действий через inline-кнопки.

### Медиа, файлы и эфемерные голосовые
- **Входящие файлы и фото:** сохраняются в `<workspace>/uploads/` (с проверкой симлинков до скачивания) и одновременно передаются в модель.
- **Голосовые инструкции (`message.voice`):** обрабатываются **только в RAM** (`data:audio/ogg;base64,...` для audio-capable моделей или in-memory STT fallback через OpenRouter/Whisper) — **0 байт на диске**, папка `uploads/` не создаётся, если нет явного caption на сохранение/конвертацию.
- **Аудио-файлы (`message.audio` / audio-document):** сохраняются в `uploads/` как и раньше.
- **Исходящие файлы и картинки:** модель умеет отправлять картинки inline и файлы как документы без сжатия.

### Интерактивные графики Wave 1 (`src/telegram/widgets/`)
- **5 типов:** `line`, `bar`, `donut`, `scatter`, `surface3d`.
- **Безопасный компилятор формул:** серверный allowlist-парсер (`compileFormulaToJs`, `evaluateFormula`) — исправлен приоритет `-2^2 = -4`.
- **Telegram Widget Profile:** все 5 шаблонов сжимаются в `3328–3863 B` (`<= 4096 B` zlib level 9), поддержка `sendWidget` / `answerWidgetQuery` / `editMessageWidgetData` и `widgets/state.json`.
- **Текущий статус Telegram:** в продакшене Telegram временно вернул `INPUT_MEDIA_WIDGET_NOT_ALLOWED` (ограничение QuickJS-виджетов на стороне Telegram). Поэтому `WidgetController` автоматически делает fallback на **`sendPhoto`** с чистым `2400×1440` HiDPI PNG (через `rsvg-convert`, без eyebrow-лейбла над заголовком); оригинал сохраняется в `<workspace>/exports/` для отправки документом по запросу. Код `sendWidget` остаётся активным и заработает автоматически, когда Telegram снимет блок.

### Планировщик задач и авто-действия агента (`src/tasks/`, `src/storage/tasks/`)
- Использует существующие таблицы `tasks` и `deliveries` из `001_initial.sql`.
- `schedule-parser.ts`: timezone-aware (`TZ`) парсинг `daily@HH:MM`, `weekdays@HH:MM`, `weekly@mon,wed@HH:MM`, `hourly`, `interval:<N>m|h`, `in <N>m|h|d`, `HH:MM`, ISO 8601; режим `reminder` или `agent` (`agent|<rule>`).
- `TaskWorker.ts`: опрос каждые 15с, идемпотентность через `deliveries.event_key`, кнопки `[✅ Готово | ⏰ +1ч | 📅 Завтра | 🗑 Отменить]` в `# Daemon` либо запуск `TopicAgentRunner.run` для `agent`-задач.
- `TaskController.ts`: команда `/tasks`, callback'и `tsk:`, обработка блоков ```` ```tg-task ```` от агента и синхронизация `<workspace>/tasks/list.json`.

### Интерактивные подтверждения опасных действий (`src/telegram/approvals/`)
- `pending_approvals` + `event-watcher.ts` → `ApprovalController`.
- Inline-кнопки `[✅ Разрешить один раз]` / `[❌ Отклонить]` (никогда не `always`), атомарная защита от двойного нажатия, авто-отклонение по таймауту 5 минут.

### 5 строгих скиллов OpenCode + авто-синк
- `.opencode/skills/jarvis-widgets/SKILL.md`
- `.opencode/skills/jarvis-tasks/SKILL.md`
- `.opencode/skills/jarvis-telegram-media/SKILL.md`
- `.opencode/skills/jarvis-math-physics/SKILL.md`
- `.opencode/skills/jarvis-telegram-assistant/SKILL.md`
- При старте бота `src/opencode/sync-skills.ts` копирует все скиллы в `<workspacesDir>/.opencode/skills/` (symlink-safe), а `instructions.ts` задаёт жёсткий Skill Router.

---

## 3. Что отложено по Telegram-боту (вернёмся позже)

1. **Wave 2 графики:** `histogram`, `heatmap`, `radar`, `boxplot`, `flow`.
2. **Нативные `sendWidget`:** автоматическое включение при снятии `INPUT_MEDIA_WIDGET_NOT_ALLOWED` на стороне Telegram (проверять после обновлений Bot API).
3. **2-этапные презентации:** структура/превью → подтверждение пользователя → генерация PPTX/PDF.
4. **Веб-поиск (SearXNG / прокси / MCP):** аудит и подключение стабильного поискового инструмента.
5. **Ручной smoke-тест клона:** допилить проверку всех сценариев на реальном клиенте Telegram.

---

## 4. Как запустить Telegram-бота вручную

1. Убедиться, что применён `migrations/001_initial.sql` к нужной БД (`TEST_DATABASE_PATH` для клона или `DATABASE_PATH` для прода).
2. Запустить OpenCode v2 сервер (например, для клона порт `4097` с изолированными `HOME`/`XDG_*`/`TMPDIR` и `OPENCODE_SERVER_PASSWORD`).
3. Запустить бота:
   ```bash
   bun run start
   ```
4. Проверки перед правками:
   ```bash
   bun --no-env-file test && bun run typecheck && bun run build
   ```
