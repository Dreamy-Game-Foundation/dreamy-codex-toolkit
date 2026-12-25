---
name: dreamy-feedback
description: Trigger Dreamy Feedback VFX, haptics, floating text, icon fly, screen effects and camera shake while keeping gameplay authority decoupled.
requires.packages: ["com.dreamy.feedback"]
---

# Dreamy Feedback

## Scope

Use for juice and player feedback (VFX bursts, haptics, floating numbers, icon fly, camera shake, screen flash, feedback sequences) in projects with `com.dreamy.feedback`.
**Hard gate:** Feedback is strictly observational/presentational — never gate currency grants, damage resolution, save commits, or win/loss state transitions on feedback animation completion.

## Decisions

- **Authority Stays in Domain:** Commit gameplay/economy results FIRST, then emit feedback. If a panel closes or scene unloads mid-sequence, gameplay state must already be consistent.
- **Pool & Cancel Sequences:** Cancel/kill active feedback sequences (`UniTask` CTS / tweens) when the owning panel/entity disables or returns to pool so floating texts or camera shakes never stick.
- **Respect User & Mobile Settings:** Gate haptics behind user settings and avoid spawning unbounded floating text/VFX bursts per frame on mobile.

### C# Pattern (WRONG vs RIGHT)

```csharp
// WRONG: Granting reward only after icon-fly animation finishes (close panel = lost reward!)
await _feedback.PlayCoinFlyAsync(startPos, endPos);
_economyService.GrantCoins(100);

// RIGHT: Commit reward atomically first, then play cancellable visual feedback
if (_economyService.TryGrantCoins(100)) {
    _feedback.PlayCoinFlyAsync(startPos, endPos, destroyCancellationToken).Forget();
}
```

## Verification

- Verify gameplay/save mutation succeeds even if feedback is cancelled, skipped, or disabled.
- Verify no stuck camera shake or leaked pooled feedback items on scene unload/panel close.

## References

- `references/api-contract.md` — verified `com.dreamy.feedback` v0.1.0 commit, assemblies, and dependencies.
