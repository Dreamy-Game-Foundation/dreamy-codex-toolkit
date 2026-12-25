---
name: afk-orchestrator
description: Orchestrate autonomous AFK multi-worker cycles with Codex or Antigravity as Coordinator over isolated git worktrees, enforcing disjoint file ownership, single Unity Editor lock, coordinator minimum-usage guardrails, and optional Telegram text/screenshot reporting.
---

# AFK Orchestrator

## Scope

Coordinate unattended or low-supervision multi-track implementation, verification and polish cycles on Orca ADE. Supports **Codex -> Codex**, **Antigravity -> Codex**, or mixed worker agents. Skip for single-file edits, pure Q&A or interactive exploration.

## Decisions

1. **Autonomy & Plan Gate:** Follow user mode: execute AFK immediately, or write `PLAN.md` ([plan-template.md](assets/plan-template.md)) and stop for approval/model switch. Once running, never pause for minor details; pick the simplest convention-matching option and log it in `AFK_REPORT.md`. Mark missing secrets, permissions or unreachable services `[BLOCKED]` immediately.
2. **Dynamic Workers & Disjoint Ownership:** Survey only directly relevant files. Pick `1..N` workers (no fixed cap) based on workload and rate-limit safety while keeping: (a) strictly disjoint `Allowed Files` across parallel workers, (b) dependent/same-module tasks grouped on one linear worker for prompt cache reuse, and (c) **single Unity Editor ownership** — only the Coordinator drives the live Unity Editor / Unity MCP; workers never start a second Editor. Read [orchestration-protocol.md](references/orchestration-protocol.md).
3. **Coordinator Minimum-Usage Guardrails:** The Coordinator plans, dispatches, reviews `git diff --stat`, merges verified branches and runs aggregate checks. **Never write feature code or fix failing tests inside the Coordinator** (even on worker quota exhaustion); dispatch a worker fix for at most 2 post-merge rounds. Enforce **Zero-Poll** (end turn to wait for Orca wakeups; never `while`/`sleep`). If the Coordinator hits or nears a usage limit and cannot rotate accounts, stop launching cycles, write `AFK_REPORT.md`, notify Telegram if configured, and stop cleanly.
4. **Worker Contract:** Every brief must specify `Allowed Files`, `Verify Command` (exit 0), small milestone commits, **Circuit Breaker** (same error fails 3 times -> `BLOCKED`), and **Context Firewall** (`<= 15` lines, no long logs). Read [worker-contract.md](references/worker-contract.md).
5. **Git, Secrets & Quota:** Use one integration branch (`afk/YYYY-MM-DD`, never edit `main`/`master` directly, never `--force`). Merge only `DONE` verified workers; keep `BLOCKED`/`PAUSED_QUOTA` worktrees unmerged and log their branches. Verify `.gitignore` blocks `.env`/`*.env`. Treat `429`/`usage limit` as account limits: retry once for account rotation from the last commit; if still exhausted, mark remaining tracks `[PAUSED_QUOTA]` and stop spawning workers.
6. **Telegram Visual Reporting & Clean Exit:** When local untracked `.dreamy/telegram.env` or `TELEGRAM_BOT_TOKEN` + `TELEGRAM_CHAT_ID` exist, send concise milestone updates (`sendMessage`) and optional real screenshots (`sendPhoto`) captured outside Git. Read [telegram-and-visual-reporting.md](references/telegram-and-visual-reporting.md). If continuous polish is requested after primary tracks finish, loop audit -> fix -> verify -> cleanup until stopped or quota-paused. Write `AFK_REPORT.md` ([afk-report-template.md](assets/afk-report-template.md)), send a short summary, and stop.

## Verification

Require passing worker `Verify Command` plus Coordinator integration verification (Unity EditMode/PlayMode, `dotnet build`, lint/typecheck, or visual capture for presentation changes). Report degraded or unrun checks honestly; never claim runtime/visual parity from static compile alone. Keep secrets and temporary captures out of Git.

## References

- Topology, dynamic sizing, Unity lock and quota rules: [orchestration-protocol.md](references/orchestration-protocol.md).
- Worker brief, Circuit Breaker and Context Firewall: [worker-contract.md](references/worker-contract.md).
- Telegram milestone alerts and screenshot capture: [telegram-and-visual-reporting.md](references/telegram-and-visual-reporting.md).
- Templates: [plan-template.md](assets/plan-template.md) and [afk-report-template.md](assets/afk-report-template.md).
