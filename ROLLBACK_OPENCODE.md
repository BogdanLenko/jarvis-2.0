# Rollback Runbook: Google Antigravity → OpenCode

This document gives both operators and future coding agents exact, self-contained instructions for switching **Jarvis 2.0** back from Google Antigravity (`agy acp`) to **OpenCode**.

## Context & Reference Commit

- Jarvis 2.0 switched its default Docker agent backend to official Google Antigravity (`agy acp`) in commit `37dca0a` (`feat(agent): switch default Docker backend to Google Antigravity ACP with OpenCode fallback`).
- All OpenCode runtime code (`src/opencode/*`, `tests/opencode/*`, `ApprovalController`, `OpenCodeProviderService`, `SessionContextService`) and the `opencode` binary in `Dockerfile` were intentionally preserved untouched.
- Switching back requires either a 1-minute runtime toggle (**Mode 1**) or a small set of repo edits (**Mode 2**).

---

## Mode 1 — Instant Runtime Switch (Zero Code Changes, ~1 min)

Use this when you want to switch back immediately on the existing codebase.

1. **Update `.env`:**
   ```env
   AGENT_BACKEND="opencode"
   ```
   Ensure `OPENCODE_SERVER_PASSWORD` is set to a non-empty value.

2. **Start both `opencode` and `jarvis` with the `opencode` Compose profile:**
   ```bash
   docker compose --profile opencode up -d
   ```
   If you use the built-in Caddy reverse proxy, include both profiles:
   ```bash
   docker compose --profile opencode --profile https up -d
   ```

3. **CRITICAL PITFALL — Clear stale Antigravity session IDs in SQLite:**
   `OpenCodeBridge.ensureSession()` (`src/opencode/runner/OpenCodeBridge.ts`) trusts any non-null `threads.opencode_session_id` and does **not** auto-recover if OpenCode rejects an Antigravity UUID. Existing Telegram topics will fail on their next prompt unless their session ID is reset.
   - Option A: send `/new` in each active Telegram topic.
   - Option B (operator runs manually; do not run raw SQL against a production DB from an agent):
     ```bash
     docker compose exec jarvis sqlite3 /data/db/jarvis.db "UPDATE threads SET opencode_session_id = NULL;"
     ```
   Project files in `/data/workspaces` and Telegram chat history are unaffected.

4. **Re-check provider auth and default model in Telegram:**
   Open `/providers` and `/model_settings` in Telegram to connect OpenRouter / OpenCode providers and select your preferred model.

5. **Networking pitfall (Nginx Proxy Manager):**
   If `docker-compose.override.yml` attaches `jarvis` to an external proxy network (e.g. `npm_default`), **`default` must remain in `jarvis.networks`**, otherwise `jarvis` loses Docker DNS resolution for `http://opencode:4096` and fails with `getaddrinfo ENOTFOUND opencode`. Never run `docker compose up -d --no-deps jarvis` while `opencode` is stopped.

---

## Mode 2 — Permanent Rollback Checklist (For a Future Coding Agent)

### 2A. Make OpenCode the default again (minimal, recommended first)

1. **`docker-compose.yml`:**
   - Remove `profiles: ["opencode"]` from the `opencode` service.
   - Restore `depends_on` on the `jarvis` service:
     ```yaml
     depends_on:
       opencode:
         condition: service_healthy
     ```
   - Change `AGENT_BACKEND: "${AGENT_BACKEND:-antigravity}"` to `AGENT_BACKEND: "${AGENT_BACKEND:-opencode}"` (or remove `AGENT_BACKEND`, `ANTIGRAVITY_MODEL`, `ANTIGRAVITY_SANDBOX`, and `HOME: "/data/antigravity/home"` from `jarvis`).
   - Optional: remove the `jarvis_sandbox:/data/sandbox` volume mount and sandbox env vars (`SANDBOX_DIR`, `UV_CACHE_DIR`, `UV_PYTHON_INSTALL_DIR`, `PIP_CACHE_DIR`, `BUN_INSTALL_CACHE_DIR`, `VIRTUAL_ENV`) from `jarvis`, keeping them on `opencode`.
2. **`.env.docker.example`:**
   - Change `AGENT_BACKEND="antigravity"` to `AGENT_BACKEND="opencode"`.
3. **`DEPLOY.md`:**
   - Update the default backend note and deploy instructions so `docker compose up -d --build` documents starting both `opencode` and `jarvis` (and restore the `depends_on` / OpenCode-first framing).

### 2B. Optional full removal of Antigravity (only if explicitly requested)

If the user wants all Antigravity code removed from the repository:

1. **`Dockerfile`:**
   - Remove the `curl -fsSL https://antigravity.google/cli/install.sh` installation layer and `/data/antigravity/home` from `mkdir`.
   - **Keep** the `opencode` installation step.
2. **`docker/entrypoint.sh`:**
   - Remove `AGY_HOME="/data/antigravity/home"` (and its `mkdir`/`chmod` entries) and the Antigravity `else` branch in the `bot)` case; always run `wait_for_opencode`.
3. **Delete Antigravity source & tests:**
   - Remove `src/antigravity/` (`acp/*`, `bridge/*`, `create-agent-backend.ts`, `load-antigravity-config.ts`, `index.ts`).
   - Remove `tests/antigravity/antigravity-bridge.test.ts`.
4. **`src/config/config-types.ts` & `src/config/load-config.ts`:**
   - Remove `TAgentBackend`, `IAntigravityConfig`, `agentBackend`, and `antigravity`.
5. **`src/main.ts`:**
   - Replace `createAgentBackend(...)` with direct OpenCode instantiation, reusing the non-Antigravity branch currently in `src/antigravity/create-agent-backend.ts`.
6. **`src/opencode/sync-skills.ts`:**
   - Remove `.agents` from `targetRoots`, leaving `.opencode` only.
7. **`src/telegram/settings/views/model-views.ts`:**
   - Remove the `providerId === 'antigravity'` display branch if desired.

---

## What Is Unchanged / Preserved

- **OpenCode stack:** `src/opencode/client/`, `src/opencode/runner/OpenCodeBridge.ts`, `src/opencode/providers/OpenCodeProviderService.ts`, `src/opencode/context/SessionContextService.ts` (32k context cap, auto-compaction, `/context`, `/compact`), `src/telegram/approvals/ApprovalController.ts`, and `tests/opencode/`.
- **Voice / STT (`src/telegram/voice/`):** completely independent of the agent backend; uses `VOICE_STT_MODEL` and your OpenRouter API key.
- **Workspace Hub & Physics Lab (`web/`, `src/hub/`):** backend-agnostic; all projects and files under `/data/workspaces` remain intact across backend switches.

---

## Verification & Repo Rules

### Local checks
```bash
bun run build && bun test
```
If `web/` was modified:
```bash
cd web && bunx tsc --noEmit
```

### VPS checks
```bash
docker compose up -d --build
docker compose ps -a
docker compose logs --tail=50 opencode jarvis
```
Verify both `opencode` and `jarvis` reach `healthy` status (and `jarvis` can reach `http://opencode:4096`).

### Repo conventions for future agents
- Follow `AGENTS.md` (≤ 150 lines per TypeScript file, strict TS, no dev server launch).
- Never run raw SQL against a production database autonomously — hand SQL commands to the operator.
- Never commit untracked local folders/files (`.agents/`, `promo/`, `skills-lock.json`).
