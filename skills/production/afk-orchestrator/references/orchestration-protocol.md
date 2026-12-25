# Orchestration Protocol

## Supported Coordinator -> Worker Topologies

This workflow is coordinator-agnostic and works identically for:
- **Codex -> Codex:** A Codex Coordinator dispatches Codex workers on isolated Orca worktrees (`orca orchestration ...` / `orca-ide orchestration ...`).
- **Antigravity -> Codex:** An Antigravity Coordinator dispatches Codex workers on isolated Orca worktrees and owns live Unity MCP verification.
- **Mixed topologies:** Either Coordinator may dispatch a specific requested agent (`--agent codex`, `--agent claude`, etc.) per track when justified.

## Dynamic Worker Sizing (No Hardcoded Cap)

Choose `1..N` concurrent workers based on independent file groups and account headroom:
1. Prefer **1 worker** for tightly coupled tasks so prompt cache stays warm.
2. Fan out to **2..N parallel workers** only when `Allowed Files` have **zero overlap** and shared account rate limits (`429`) will not collide.
3. Never split a single module across two parallel workers just to maximize concurrency.

## Single Unity Editor Ownership

When working on a Unity project with an open Editor:
- **Coordinator owns the only live Unity Editor** (Unity MCP `refresh_unity`, `run_tests`, `execute_menu_item`, scene/prefab authoring, PlayMode/EditMode verification, screenshots).
- **Workers never launch a second Unity Editor instance** and never close the user's Editor to bypass the `Temp/UnityLockfile` lock.
- Workers verify C# changes via standalone `dotnet build` (using temporary read-only `Library` linkage only if needed, removed before commit; never commit `Library/`, `Temp/`, or generated `.csproj` files).
- After merging a worker's commit into the integration branch, the Coordinator runs `refresh_unity`, Console check, and targeted Unity EditMode/PlayMode tests.

## Coordinator Minimum-Usage & Quota Floor

To keep Coordinator token and turn consumption minimal:
- Read only directly relevant files during planning; do not scan the whole repository.
- Review merged worker work using `git diff --stat` and targeted hunks rather than reading full files.
- Batch parallel launches and merges per cycle to minimize wakeups.
- **Zero-Poll:** After dispatching workers, end the turn immediately. Orca wakes the Coordinator automatically when a worker finishes or escalates.
- **Quota Floor:** If the Coordinator itself hits `usage limit` / `429` and automatic account rotation does not recover, stop launching new tracks, write `AFK_REPORT.md` with current state, send a Telegram notice if configured, and stop cleanly.

## Worker Quota / 429 Handling

- Never treat `usage limit`, `quota exceeded` or `429` as a code defect.
- Retry the affected worker **at most once** so Orca rotates to the next managed account, resuming from the worker's latest commit on its worktree.
- If the retry still hits quota, mark remaining tracks `[PAUSED_QUOTA]`, keep their worktrees unmerged, and stop spawning new workers.

## Git Integration & Continuous Polish Loop

1. Create one integration branch before dispatching: `afk/YYYY-MM-DD` (or user-specified name) from the current clean base branch.
2. Branch every worker worktree from the integration branch.
3. Merge only verified `DONE` workers (`git merge --no-ff`), then remove their temporary worktrees and branches.
4. Keep `BLOCKED` and `PAUSED_QUOTA` worktrees intact and record their branch names in `AFK_REPORT.md`.
5. If all primary tracks finish and the user requested continuous polish, run bounded polish cycles (audit -> worker fix -> Coordinator verify -> worktree cleanup) until the user sends `stop`, no actionable defects remain, or quota is reached.
