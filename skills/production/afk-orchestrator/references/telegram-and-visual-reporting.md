# Telegram & Visual Reporting

## Secret Hygiene (Mandatory)

- Read Telegram credentials **only** from local untracked `.dreamy/telegram.env` or process environment variables `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`.
- Verify `.gitignore` ignores `.env`, `*.env` and `.env.*` before committing anything on the integration branch.
- Never print, echo, log or commit `TELEGRAM_BOT_TOKEN` into chat transcripts, `AFK_REPORT.md` or Git history.
- If credentials are missing or Telegram is unreachable, degrade gracefully: log the milestone in `AFK_REPORT.md` and continue without blocking the run.

## When to Notify

Send concise Telegram updates only at meaningful boundaries (to avoid noise and save Coordinator turns):
1. **Milestone completed:** Cycle/track merged + verified (include pass counts, key metrics, commit hash).
2. **Visual milestone (with photo):** After UI, map, shader or visual-polish changes verified in Unity, attach a real screenshot.
3. **Blocker / Quota pause / Final summary:** Immediately when a track is `[BLOCKED]`, `[PAUSED_QUOTA]`, or the entire AFK session finishes.

## Sending Text Updates (`sendMessage`)

```bash
set -a; [ -f .dreamy/telegram.env ] && source .dreamy/telegram.env; set +a
[ -n "$TELEGRAM_BOT_TOKEN" ] && [ -n "$TELEGRAM_CHAT_ID" ] && \
  curl -sS --max-time 15 -X POST "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage" \
    --data-urlencode "chat_id=${TELEGRAM_CHAT_ID}" \
    --data-urlencode "text=<concise milestone summary>" >/dev/null || true
```

## Capturing and Sending Screenshots (`sendPhoto`)

1. Capture a real screenshot via the Coordinator-owned Unity Editor (Game View, Scene View, or camera render) to a temporary path **outside the Git repository** (e.g., `/tmp/afk-shot-<milestone>.png`).
2. Send the image with a short caption:
```bash
set -a; [ -f .dreamy/telegram.env ] && source .dreamy/telegram.env; set +a
[ -n "$TELEGRAM_BOT_TOKEN" ] && [ -n "$TELEGRAM_CHAT_ID" ] && \
  curl -sS --max-time 25 -X POST "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendPhoto" \
    -F "chat_id=${TELEGRAM_CHAT_ID}" \
    -F "caption=<milestone caption>" \
    -F "photo=@/tmp/afk-shot-<milestone>.png" >/dev/null || true
```
3. Delete `/tmp/afk-shot-<milestone>.png` after sending (or keep temporary captures strictly outside Git).
