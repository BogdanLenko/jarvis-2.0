---
name: jarvis-tasks
description: Scheduled reminders, recurring automated agent tasks (daily/weekdays/weekly/hourly/interval), and reading open tasks from tasks/list.json. Use whenever the user asks to set a reminder, schedule a repeating job, run something at a specific time, or list/complete/snooze/cancel tasks.
---

# Jarvis Tasks & Scheduled Reminders

## Hard Rules (MUST follow)
1. To create, complete, snooze, or cancel a task or reminder, output a strict valid JSON block inside ```` ```tg-task ... ``` ```` (double quotes, no comments, no trailing commas).
2. Choose `mode` accurately:
   - `"reminder"` — send a notification with buttons (`Готово`, `+1ч`, `Завтра`, `Отменить`) into `# Daemon`.
   - `"agent"` — actually run Jarvis on `title` as an instruction at the scheduled time and deliver the result into `# Daemon` (e.g. "каждый день в 10:00 делай сводку / проверяй / считай").
3. **Reading current tasks**: whenever the user asks what tasks/reminders are scheduled, **ALWAYS read `tasks/list.json` in the current workspace first**. Never invent task IDs or times from memory.
4. Keep `title` clear, actionable, and concise (<= 240 chars).

## Supported Schedules
- `runAt`: ISO 8601 (`"2026-12-28T10:00:00Z"`), relative (`"in 30m"`, `"in 2h"`, `"in 1d"`), or local clock (`"10:00"` — today if future, else tomorrow in the bot timezone).
- `rrule`:
  - `"daily@10:00"`
  - `"weekdays@09:00"`
  - `"weekly@mon,wed,fri@18:00"`
  - `"hourly"`
  - `"interval:30m"` or `"interval:6h"`

## Copy-Paste Templates

### Daily automated agent task
```tg-task
{ "action": "create", "mode": "agent", "title": "Сделай краткий утренний план задач и проверь открытые пункты", "rrule": "daily@10:00" }
```

### One-shot reminder
```tg-task
{ "action": "create", "mode": "reminder", "title": "Выключить духовку", "runAt": "in 45m" }
```

### Recurring reminder
```tg-task
{ "action": "create", "mode": "reminder", "title": "Проверить почту и оплатить счета", "rrule": "weekdays@09:30" }
```

### Complete / Snooze / Cancel (use exact ID from `tasks/list.json`)
```tg-task
{ "action": "complete", "id": 3 }
```
```tg-task
{ "action": "snooze", "id": 3, "minutes": 60 }
```
```tg-task
{ "action": "cancel", "id": 3 }
```

## Notes
- The user can also manage tasks directly with `/tasks` in Telegram.
- Confirm briefly in prose what you scheduled after emitting the ```` ```tg-task ```` block.
