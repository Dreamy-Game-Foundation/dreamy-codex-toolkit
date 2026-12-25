# AFK Execution Plan (`PLAN.md`)

- **Integration Branch:** `afk/YYYY-MM-DD` (branched from `<base-branch>`)
- **Coordinator:** `<Codex | Antigravity>`
- **Aggregate Verify Command:** `<full test / build / check command>`
- **Forbidden Paths:** `.env`, `*.env`, `main`/`master`, `<project-specific forbidden paths>`
- **Telegram Reporting:** `<enabled via .dreamy/telegram.env | disabled>`

## Tracks

| Track | Worker Agent | Parallel Group | Allowed Files | Verify Command |
| --- | --- | --- | --- | --- |
| Track 1: `<goal>` | `codex` | Wave 1 | `<disjoint paths>` | `<command>` |
| Track 2: `<goal>` | `codex` | Wave 1 | `<disjoint paths>` | `<command>` |

## Invariants & Risks
- Zero overlapping `Allowed Files` within the same parallel wave.
- Single Unity Editor owned exclusively by the Coordinator (if Unity project).
- Assumptions / fallback choices: `<list>`
