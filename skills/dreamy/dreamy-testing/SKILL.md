---
name: dreamy-testing
description: Select the fastest deterministic Unity test layer (pure C#, EditMode, PlayMode, fixtures, migrations) and report real execution evidence honestly.
---

# Dreamy Testing

## Scope

Use when planning, authoring, or reviewing tests for Dreamy Unity features, packages, save migrations, lifecycle cleanup, or verification harness receipts.
**Hard gate:** Always choose the **lowest, fastest test layer** that actually proves the risk (Pure C# / EditMode before PlayMode before device). Never report a static check or empty/skipped test run as proof of runtime behavior.

## Decisions

- **Test Pyramid for Unity/Dreamy:**
  1. **Pure C# / EditMode (Default — milliseconds):** Domain services (`UpgradeService`, `ShopService`), `DataConfig` parsing, `Datasave` schema migrations & corrupt backup recovery, `StateMachine` guards, event unsubscribe symmetry.
  2. **PlayMode (When Unity lifecycle matters):** `UIPanel` reopen/tween/CTS cleanup, Addressables load/cancel/unload, physics/colliders, pool despawn safety.
  3. **Static Harness (`dreamy-kit harness` — <1s, no Unity needed):** `asmdef`, `meta-integrity`, `serialized-diff`, `csharp-editor-leak`, `architecture-lint`.
- **Design for Testability:** Keep domain logic in pure C# classes with constructor-injected interfaces (`IClock`, `ISaveStore`) so tests run deterministically without `Time.time`, `PlayerPrefs`, or scenes.
- **Test the Real Failure Modes:** Prioritize duplicate subscription/reopen, mid-async cancellation/destroy, double-purchase/idempotency, and v1→v2 save migration fixtures.

### C# Pattern (WRONG vs RIGHT)

```csharp
// WRONG: Coupling business math to MonoBehaviour + DateTime.Now (forces slow PlayMode + flaky tests)
public class DailyReward : MonoBehaviour { public bool CanClaim() => DateTime.UtcNow.Day != lastDay; }

// RIGHT: Pure C# service with injected clock interface -> deterministic EditMode test in <1ms
public sealed class DailyRewardService {
    private readonly IUtcClock _clock;
    public DailyRewardService(IUtcClock clock) => _clock = clock;
    public bool CanClaim(DateTime lastClaimUtc) => _clock.UtcNow.Date > lastClaimUtc.Date;
}
```

## Verification

- Ensure every NUnit test suite executes ≥1 real passing test (empty/all-skipped runs fail harness verification).
- Record exact degraded reason when Unity Editor/license is unavailable; never fabricate test passes.

## References

- `references/failure-signatures.md` — common failure signatures and test-layer mapping.
- `unity-testing` — Unity Test Framework & NUnit XML details.
