# Jarvis 2.0 — Premium Roadmap / Handoff for Next Model

> Purpose: continue development with a different AI model without re-auditing.
> Read this file first. Do not start coding until Section 2 (current state) is verified.

---

## 0. Mission

Rebuild personal assistant "Jarvis" inside Telegram (no separate client app):

- Private chat with bot, **Threaded Mode / private forum topics** ON.
- One OpenCode session + one isolated workspace per `message_thread_id`.
- Two system topics: `# Inbox` (quick voice/notes/tasks), `# Daemon` (cron, digest, long jobs).
- Rich Messages + streaming drafts + stop button, fallback to plain text.
- Human-in-the-loop approvals for dangerous actions.
- Offline HTML Widgets (Bot API 10.4) for interactive physics/math.
- Domain pipelines: physics verification (sympy/scipy/numpy/pint), 2-stage presentations, home task planner.
- Safety: `BOT_CLONE_MODE=true` test bot must never touch production token/DB/workspace/OpenCode storage.

Stack (locked): **TypeScript + Bun 1.4.3 + `bun:sqlite` + raw Telegram Bot API HTTP, no grammY.** Strict TS, `I`/`T` prefixes, named exports, ≤150 lines/file, threshold-4 grouping, `@/*` alias.

Reference v1 (read-only): `/home/badcoder/jarvis_bot` — Telegram shell over external OpenCode. Do not mutate it.

---

## 1. Repo map (verified 2026-12-26)

```
jarvis_2_0/
  AGENTS.md
  .env.example
  .gitignore
  package.json (scripts: start->src/main.ts, test, typecheck, build->src/main.ts; @opencode/client@^2.3.0)
  tsconfig.json (@/* -> src/*, strict, noUnusedLocals/Parameters)
  .opencode/skills/jarvis-{widgets,tasks,telegram-media,math-physics,telegram-assistant}/SKILL.md
  migrations/001_initial.sql (user_version=1, tables: threads/tasks/artifacts/pending_approvals/jobs/deliveries)
  src/
    main.ts
    config/config-types.ts, load-config.ts, isolation.ts, index.ts
    opencode/sync-skills.ts, index.ts
    opencode/client/opencode-types.ts, create-opencode-client.ts, attachments.ts, index.ts
    opencode/providers/{provider-types,provider-helpers,OpenCodeProviderService,index}.ts
    opencode/providers/config/{config-validation,opencode-config-file,index}.ts
    opencode/runner/extract-reply.ts, event-watcher.ts, OpenCodeBridge.ts, index.ts
    opencode/runtime/ThreadQueue.ts, instructions.ts, TopicAgentRunner.ts, index.ts
    telegram/api/types.ts, create-telegram-api.ts, TelegramApiError.ts, error-types.ts, index.ts
    telegram/api/media/{media-types,build-multipart,index}.ts
    telegram/auth/update-types.ts, authorize-update.ts, index.ts
    telegram/delivery/delivery-types.ts, create-delivery.ts, index.ts
    telegram/delivery/rich-media/{workspace-media-file,rich-media-parser,widget-block-parser,index}.ts
    telegram/media/{media-ingest-types,MediaGroupBuffer,index}.ts
    telegram/media/ingest/{media-descriptors,save-incoming-media,transcribe-audio,index}.ts
    telegram/settings/{settings-types,CallbackCatalog,SettingsController,index}.ts
    telegram/settings/actions/{handle-model-action,handle-oauth-action,handle-provider-action,index}.ts
    telegram/settings/views/{settings-messenger,model-views,provider-views,index}.ts
    telegram/settings/wizard/{WizardSessionStore,wizard-prompts,run-wizard-step,index}.ts
    telegram/streaming/streaming-types.ts, DraftRegistry.ts, create-draft-session.ts, index.ts
    telegram/updates/validation.ts, parse-update.ts, update-key.ts, poll-updates.ts, BotController.ts, index.ts
    telegram/widgets/{widget-types,validate-widget,WidgetController,index}.ts
    telegram/widgets/store/{widget-state-codec,WidgetStateStore,index}.ts
    telegram/widgets/templates/{formula-runtime,widget-shell,build-widget-html,index}.ts
    telegram/widgets/templates/charts/{cartesian-charts,categorical-charts,surface3d-chart,index}.ts
    telegram/widgets/export/{render-widget-png,index}.ts
    telegram/widgets/export/svg/{svg-cartesian,svg-categorical,svg-surface3d,index}.ts
    threads/thread-types.ts, topic-api.ts, workspace.ts, ThreadRouter.ts, index.ts
    storage/thread-row.ts, SqliteThreadStore.ts, MemoryThreadStore.ts, open-storage.ts, index.ts
    storage/approvals/{approval-types,SqliteApprovalStore,index}.ts
    storage/tasks/{task-types,SqliteTaskStore,index}.ts
    tasks/{schedule-parser,TaskWorker,TaskController,index}.ts
    telegram/approvals/{approval-types,ApprovalController,index}.ts
  tests/
    main.test.ts
    config/load-config.test.ts, isolation.test.ts
    opencode/client.test.ts, config-file.test.ts, provider-service.test.ts, runner.test.ts, runtime.test.ts, skills.test.ts
    storage/thread-store.test.ts, open-storage.test.ts
    threads/workspace.test.ts, thread-router.test.ts, topic-api.test.ts
    telegram/auth/authorize-update.test.ts
    telegram/api/client.test.ts, forum.test.ts, messaging.test.ts, failures/{envelope,telegram,transport}.test.ts
    telegram/media/media-ingest.test.ts
    telegram/settings/settings-controller.test.ts
    telegram/streaming/draft-streaming.test.ts
    telegram/updates/bot-controller.test.ts, parse-update.test.ts, poll-updates.test.ts
    telegram/delivery/create-delivery.test.ts
    telegram/approvals/approval-controller.test.ts
    telegram/widgets/widget-engine.test.ts, widget-controller.test.ts
    tasks/tasks.test.ts
```

Test status: **135 pass / 0 fail** (32 files). Typecheck clean (`tsc --noEmit`). Build succeeds (`dist/main.js`).

---

## 2. What is already DONE (do not redo)

- `createTelegramApi`: typed raw HTTP client, baseUrl normalisation, token redaction in errors, kinds `api/http/network/parse/abort`, retry_after + migrate_to_chat_id preserved. Tested: envelope, transport, 52-bit IDs, abort vs network.
- `authorizeUpdate`: private-chat only, `chat.id == allowedUserId`, `from.id == allowedUserId && !is_bot`. Callback/widget require originating private message. `stopped_message_generation` has **no `from`** — must pass `ownsDraft` ownership check. Tested.
- `parse-update` + `validation`: strict unknown→IUpdate, rejects bad IDs, multi-key updates, bad topic/stop/widget fields; unknown updates → `{update_id}` ignored envelope. Tested.
- `poll-updates`: long-poll 25s, explicit `allowed_updates=[message,callback_query,widget_query,stopped_message_generation]`, per-topic parallel groups, stops/callbacks bypass slow topics, offset advances only on success, retry-with-delay, abort-aware. Tested incl. concurrency.
- `ThreadRouter`: `resolve(null)`→General, `registerCreated` for `forum_topic_created`, `ensureSystemTopics` idempotent + concurrent-safe via `pending` map, auto-rename once for implicit topics (≥3 chars, no `/commands`, 128-char cap, skips system/explicit). Tested.
- `ensureWorkspace`: `root/botId/chatId/threadId|general`, 0700, symlink/lstat/realpath guards, invalid ID rejection. Tested (real tmp dirs).
- `SqliteThreadStore` + `MemoryThreadStore`: bound params, `IS ?` null-safe General lookup, insert+re-read, rename affects exactly 1 row. Tested with fake driver.
- `load-config` + `assertIsolatedStorage`: clone/prod separation, `USER_TELEGRAM_ID` v1 alias, safe-int user IDs, lexical + canonical (symlink-resolved) overlap checks. Tested.
- `BotController`: auth-first, topic-created registration, `/start` bootstraps systems, text → resolve+maybe-rename+placeholder delivery. Tested.
- `migrations/001_initial.sql`: full v2 schema with partial unique indexes for General/system topics, FKs, checks. **NOT APPLIED — user must apply manually per AGENTS.md.**

## 3. Known defects to fix first (Stage 1 finish)

1. **Missing `src/telegram/delivery/`** — test expects `createDelivery(api, chatId).send(threadId|null, text)`: rich first (`sendRichMessage {chat_id, message_thread_id?, rich_message:{markdown}}`), fallback chunked `sendMessage` ≤4096 chars, omit `message_thread_id` for General. Implement `create-delivery.ts` + `delivery-types.ts` (keep each ≤150 lines), then `tests` + `typecheck` must go green.
2. **Missing `src/main.ts`** — do not invent full app yet; Stage 1 entrypoint = load config → assert isolation → openStorage → wire api/router/controller/poll. Keep thin; heavy wiring goes in `src/app/` later.
3. **`open-storage.ts` Bun flag bug**: uses `new Database(path,{create:false,strict:true})`. On Bun 1.4.3 this can still create DB. Must be `{readwrite:true, create:false, strict:true}`. Also reject `""`, `":memory:"`, URI paths for production. Add test with fake? Real `bun:sqlite` open test only on throwaway tmp path, never prod path.
4. `package.json:build` points to non-existent `src/main.ts` — fix after (2).
5. `poll-updates` logs to console — replace with injectable logger before production.
6. `ThreadRouter.once` pending map never rejects-cache — on failure deletes entry (correct) but concurrent callers after failure retry (correct). Document this; no change needed unless tests demand.

---

## 4. Stage 1 — finish plan (current stage)

Goal: runnable poller on **clone bot only**, no OpenCode execution yet.

- [x] Implement delivery module (defect 1).
- [x] Fix open-storage flags (defect 3).
- [x] Add `src/main.ts` minimal bootstrap + graceful shutdown (SIGINT/SIGTERM → abort polling → close DB).
- [x] Wire `getMe` check: assert `has_topics_enabled`, log `allows_users_to_create_topics` (informational only).
- [x] Wire `createTopic/editTopic` adapter: `ITopicApi` ← `api.createForumTopic/editForumTopic`.
- [x] `bun test` 100% green, `typecheck` clean, `build` succeeds.
- [x] Bot state snapshot frozen in `docs/BOT_STATE.md` (2026-12-27, 135/135 tests pass).
- [ ] Manual smoke (user runs, you do NOT run app/SQL yourself):
  1. Copy `.env.example` → `.env`, fill `TEST_*`, `BOT_CLONE_MODE=true`.
  2. User applies `migrations/001_initial.sql` to TEST DB path.
  3. Start on clone: General + `/start` creates Inbox/Daemon once; restart creates none.
  4. New user topic → first text renames once; `/command` never renames; system topics never rename.
  5. Two topics interleave without blocking; bad update doesn't advance offset.
  6. Symlinked workspace dir → startup fails closed.
  7. Delete clone DB → startup error tells user to apply migration (no auto-migrate).

Exit criteria: all green + user-confirmed smoke on clone. No prod token ever used.

## 5. Stage 2 — OpenCode bridge + Rich streaming

Prereqs: OpenCode **2.2.5+ server**, client `@opencode/client@^2.3.0` (NOT `@opencode-ai/sdk@1.17.11` — that's v1 API). Server 2.x API is incompatible with v1 SDK.

- [x] Session per thread: `client.session.create({title, location:{directory: absoluteWorkspace}})` → store `opencode_session_id` in `threads`. Serialize prompts **per thread**, parallel across threads.
- [x] Prompt: `client.session.prompt({sessionID, text, files?:[{uri,name}], delivery:"queue", resume:true})`. `system` inside prompt is NOT supported — use `session.switchModel` + `session.switchAgent` + `experimental.session.instructions.entry.put` (contextual, verify equivalence).
- [x] Wait: `experimental.session.wait({sessionID})` means idle, NOT success. Then page `message.list({order:desc,limit:200})` via `cursor.next` to `receipt.id`; take subsequent `assistant.content type==text`; check `idle.outcome` + assistant errors.
- [x] Attachments: absolute `file:` URLs or `data:` URLs; images PNG/JPEG/GIF/WebP, PDF needs capable model; SVG=text; AVIF/BMP/audio/video rejected → convert first (PNG for images). 20 MiB cap.
- [x] Events: `client.event.subscribe({signal})` → wait `server.connected` first; filter `event.data.sessionID` + `location`; track `session.inbox.delivered`, `session.execution.{succeeded,failed,interrupted}`, `session.text.delta`. No replay/reconnect — resync history after drop.
- [x] Permissions: `ask` blocks `wait` forever → handle `permission.asked` explicitly or deny-safe; `session.interrupt({sessionID,resume:false})` on Stop. Client timeout ≠ server cancel.
- [x] Isolation: separate server/storage for clone: own `HOME/XDG_* /TMPDIR`, no inherited `OPENCODE_DB`, explicit URL (`TEST_OPEN_CODE_BASE_URL` defaults to `http://127.0.0.1:4097` vs prod `4096`, never auto `Service.ensure()`). Old sessions do NOT migrate blindly (shadow-session bug reported on 2.2.5) — test on isolated copy.
- [x] Telegram: `sendRichMessageDraft` (30s ephemeral, non-zero `draft_id`, `<tg-thinking>` only in draft) + heartbeat ≤20s (15s default), `can_stop` → `stopped_message_generation` → interrupt owned draft only; final `sendRichMessage` (32k chars / 500 blocks / 16 nesting / 50 media / 20 cols); `editMessageText {rich_message}` where needed; chunk + plain-text fallback.
- [x] Delivery gateway: all cron/subagent/background sends go through same rich+fallback path with topic routing.

- [ ] Smoke: 2 parallel topics, long step heartbeat, Stop kills only its draft, no late send after cancel, markup failure falls back without text loss, table/LaTeX/media render.

## 6. Stage 3 — tasks, approvals, domain pipelines

- DB: implement `tasks` repo + worker (poll `status/next_run_at`, timezone-aware, recurrence), `# Daemon` delivery with `[Done|+1h|Tomorrow]` inline buttons + morning digest. Idempotent `deliveries.event_key`.
- Approvals: `permission.asked` → `pending_approvals` (session+request+resource+expiry) → inline approve/deny → `session.permission.reply({decision: once|reject})`. Default deny on unknown/expired. Never `always` without explicit user opt-in.
- Science: system prompt rule — complex integrals/systems/units MUST run local Python (`sympy/scipy/numpy/pint`) first; attach script output in collapsed `<details>`.
- Presentations (2-stage): structure+preview → user approves → build PPTX/PDF. Never build before approval. Artifacts tracked in `artifacts` table, served via `sendDocument`, workspace-scoped paths only.
- Carry over from v1: voice transcription, photo/document ingest paths, send-file skill — but rewire to topic-aware delivery, add path validation + auth (old Hono endpoints had none).

## 7. Stage 4 — Widgets (Bot API 10.4) — Wave 1 DONE

- [x] Wave 1 charts (`line`, `bar`, `donut`, `scatter`, `surface3d`), safe formula precompiler, `<= 4096 B` zlib level 9, `2400×1440` HiDPI PNG `sendPhoto` fallback (Telegram currently returns `INPUT_MEDIA_WIDGET_NOT_ALLOWED`).
- [ ] Wave 2 charts (`histogram`, `heatmap`, `radar`, `boxplot`, `flow`).
- [ ] Re-test native `sendWidget` once Telegram lifts lockdown.

## 7.5. Stage 5 — Interactive Scientific Workspace Mini App (`src/hub/` + `web/`)

- **Zero Jarvis/AI branding in main UI** — all assistant stats, models, skills, memory, and system info live strictly inside the Preferences (`⚙️`) popup modal.
- **Top bar:** `Lab · Board · Kanban · Study` pill + right `[📁 Files]` floating modal trigger + Theme toggle + Preferences (`⚙️`).
- **Hub backend (`src/hub/`):** Telegram `initData` HMAC-SHA256 auth (plus explicit `HUB_DEV_LOCAL_ONLY=true` loopback bypass), project & file tree CRUD (`*.scene/` collapsed as single node), Send-to-Telegram, Lab PNG/MP4 (`ffmpeg libx264`) export, Board JSON, Kanban (`SqliteTaskStore`), Study FSRS JSON, Preferences API.
- **Frontend (`web/`):** React + Vite + Tailwind v4 + Three.js + KaTeX + Zustand + `lucide-react`, exact editorial Light/Dark palette, animated collapsible Inspector sections, built-in viewers for `.scene`, `.plot`, `.csv`, `.md`, `.pdf`, code, and media.
- **OpenCode skill:** `.opencode/skills/jarvis-lab/SKILL.md`.

---

## 8. Ops & safety (non-negotiable)

- Never read real `.env`/tokens; never run migrations yourself — hand SQL to user. Never launch app/server unless explicitly asked. Never `mise`/`opencode` CLI (wrapper mutates global config).
- Clone separation is 4-layer: token, DB file, workspace dir, OpenCode server/storage/ports. Symlink-aware checks required.
- `cwd`/`external_directory`/prompt are NOT a sandbox — shell has host authority. Real isolation = separate UID/container, minimal mounts, no Docker socket/secrets, egress control.
- Keep files ≤150 lines, one class/component per file, threshold-4 grouping, `I`/`T` prefixes, no `any`, typed IO boundaries.

## 9. Starter prompt for next model

> Continue Jarvis 2.0 from ROADMAP.md Section 4. First reproduce `bun test` + `typecheck` failures, fix defects 1–3 with TDD (test RED before code), keep files ≤150 lines. Do not touch `/home/badcoder/jarvis_bot`, real `.env`, or run migrations/app. Ask before widening permissions or adding deps.

## 10. Sources consulted

Telegram Bot API + Widgets + changelog + forum + ToS; Bun sqlite + env docs; OpenCode v2 client/API/permissions/attachments/web docs; local code + tests listed in §1.
