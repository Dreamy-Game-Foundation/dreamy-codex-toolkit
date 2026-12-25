# Worker Contract

Include these rules verbatim (or adapted concisely) in every worker dispatch brief:

## Mandatory Directives

1. **Strict File Scope (`Allowed Files`):** Only create or edit files inside the explicit `Allowed Files` list. Never refactor, reformat or touch files outside scope.
2. **Autonomous Execution:** Do not ask follow-up questions. Choose the simplest safe convention-matching implementation for minor ambiguities and note assumptions in the final report.
3. **Verification Gate:** Only report `DONE` after `Verify Command` exits with code `0`.
4. **Milestone Commits:** After each verified sub-step, run `git commit` immediately on the worktree branch so account rotation or interruption resumes from the last good commit.
5. **Single Unity Editor Rule (Unity repos):** Never launch a second Unity Editor instance or touch the shared Editor lock. Verify C# with `dotnet build` and leave Unity Test Runner execution to the Coordinator; never commit `Library/`, `Temp/`, or generated `.csproj` files.
6. **Circuit Breaker:** If the exact same failure persists after **3 repair attempts**, stop immediately and return `BLOCKED` with the root cause.
7. **Context Firewall:** Keep the completion report to **at most 15 lines**:
   - Status (`DONE` or `BLOCKED`)
   - Modified files
   - Commit hash(es)
   - Verification command and outcome
   - Exact blocker reason (if `BLOCKED`)
   - **Never** paste long build or test logs.

## Compact Brief Skeleton

```text
Track: <name>
Base branch: <integration-branch>
Allowed Files:
- <exact path or folder>
Forbidden Files:
- Any file outside Allowed Files, .env / *.env, Library/, main/master
Goal:
- <concrete deliverable and acceptance criteria>
Verify Command:
- <exact command returning exit code 0>
Rules:
- Commit each verified sub-milestone on this worktree branch.
- Circuit Breaker: stop and report BLOCKED after 3 failed attempts on the same error.
- Context Firewall: reply in <= 15 lines (status, files, commit hash, verify result, blocker if any); no long logs.
- Unity repos: do not start a second Unity Editor.
```
