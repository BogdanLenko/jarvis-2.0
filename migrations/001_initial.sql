PRAGMA foreign_keys = ON;

BEGIN;

CREATE TABLE threads (
  id INTEGER PRIMARY KEY,
  bot_id INTEGER NOT NULL,
  chat_id INTEGER NOT NULL,
  message_thread_id INTEGER,
  kind TEXT NOT NULL CHECK (kind IN ('general', 'inbox', 'daemon', 'dynamic')),
  title TEXT NOT NULL,
  profile TEXT NOT NULL,
  workspace_path TEXT NOT NULL UNIQUE,
  opencode_session_id TEXT UNIQUE,
  should_rename INTEGER NOT NULL DEFAULT 0 CHECK (should_rename IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK ((kind = 'general') = (message_thread_id IS NULL))
);

CREATE UNIQUE INDEX threads_topic_address ON threads(bot_id, chat_id, message_thread_id)
  WHERE message_thread_id IS NOT NULL;
CREATE UNIQUE INDEX threads_general_address ON threads(bot_id, chat_id)
  WHERE message_thread_id IS NULL;
CREATE UNIQUE INDEX threads_system_kind ON threads(bot_id, chat_id, kind)
  WHERE kind IN ('inbox', 'daemon');

CREATE TABLE tasks (
  id INTEGER PRIMARY KEY,
  thread_id INTEGER NOT NULL REFERENCES threads(id),
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done', 'cancelled')),
  due_at_utc TEXT,
  timezone TEXT NOT NULL,
  recurrence_rule TEXT,
  next_run_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX tasks_due ON tasks(status, next_run_at);

CREATE TABLE artifacts (
  id INTEGER PRIMARY KEY,
  thread_id INTEGER NOT NULL REFERENCES threads(id),
  relative_path TEXT NOT NULL,
  kind TEXT NOT NULL,
  mime_type TEXT,
  size_bytes INTEGER,
  status TEXT NOT NULL DEFAULT 'created',
  telegram_message_id INTEGER,
  telegram_file_id TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (thread_id, relative_path)
);

CREATE TABLE pending_approvals (
  id INTEGER PRIMARY KEY,
  thread_id INTEGER NOT NULL REFERENCES threads(id),
  opencode_session_id TEXT NOT NULL,
  permission_request_id TEXT NOT NULL UNIQUE,
  action TEXT NOT NULL,
  resource TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'expired')),
  expires_at TEXT NOT NULL,
  decided_by INTEGER,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  decided_at TEXT
);

CREATE TABLE jobs (
  id INTEGER PRIMARY KEY,
  thread_id INTEGER NOT NULL REFERENCES threads(id),
  kind TEXT NOT NULL,
  status TEXT NOT NULL,
  opencode_session_id TEXT,
  draft_id INTEGER,
  last_error TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE deliveries (
  id INTEGER PRIMARY KEY,
  event_key TEXT NOT NULL UNIQUE,
  job_id INTEGER REFERENCES jobs(id),
  task_id INTEGER REFERENCES tasks(id),
  thread_id INTEGER NOT NULL REFERENCES threads(id),
  status TEXT NOT NULL,
  telegram_message_id INTEGER,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

PRAGMA user_version = 1;
COMMIT;
