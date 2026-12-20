# Changelog

## 1.8.1

- Fix the client module registration id to match the renamed package (`dsh-kickoff-confirm`); the host prompt had loaded but Slots/settings were absent after the rename.

## 1.8.0

- Renamed the plugin to **开工确认单 / Kickoff Confirmation** across the UI, settings section, new-conversation toggle, prompts, docs and locale metadata.
- Package name is now `dsh-kickoff-confirm`; the GitHub repository moved to `zcmwhh/dsh-kickoff-confirm` (old links redirect).
- Internal identifiers (`align_first` tool, `/api/align-first/bridge`, state file name, `alignFirst*` projections) stay unchanged for compatibility with existing sessions and settings.

## 1.7.1

- Add a compact 「开工确认单：开 / 关」 toggle to the new-conversation row (next to the workspace / preset controls) so a blank conversation can be enabled before its first message. It uses the same persisted per-conversation override as Settings.
- Match the new toggle's height, font, padding, hover and colors to the preset selector chip.

## 1.7.0

- Stop re-opening the form after the same user message is already confirmed (`already_confirmed`).
- Add a double-click 「放弃本次」 action (`cancelled`) so the user can end an alignment without confirming.
- Persist in-progress fields and answers in `localStorage` (per conversation) and restore them after a reload.
- Add 「沿用上次确认单」 for follow-up messages, reusing the previous confirmed fields and answers.
- Settings page: global master switch, search, “only enabled” filter, and enabled/total counts per workspace.
- Move UI ↔ Host operations from logged slash commands to the same-origin HTTP bridge (`POST /api/align-first/bridge`). Legacy commands remain for compatibility.

## 1.6.x

- 1.6.2 — Hide internal command rows from the chat stream; stop refetching settings when the session list order changes.
- 1.6.1 — Group the settings page by workspace; click a workspace bar to reveal its conversations.
- 1.6.0 — Per-conversation enable switches in Settings → Kickoff Confirmation, persisted in `align-first-session-overrides.json`.

## 1.5.x

- 1.5.4 — Match the alignment card width, radius and elevation to the timeline dock above the composer.
- 1.5.1 — Move the form above the composer, default to a one-line collapsed summary, cap expanded height at ~42vh with internal scrolling and a always-visible confirm button.
- 1.5.0 — Editable alignment sheet: six text fields, selectable questions with custom answers, per-field polish with before/after preview, accepted edits only.

## Earlier

- Per-turn alignment gate for interactive sessions, safe read-only `pwsh` exceptions, automatic-message detection, preset scoping, and session-log-backed confirmation.
