---
name: dreamy-architecture
description: Decide Dreamy Unity ownership, dependency direction, asmdef boundaries, DataConfig/Datasave/runtime split and lifecycle cleanup before coding.
---

# Dreamy Architecture

## Scope

Use for architecture decisions, ownership boundaries, assembly dependency direction, package vs project splits, and service/event/state selection across Dreamy Unity projects.
**Hard gate:** Do not add a new DI framework, speculative interface, or extra abstraction layer without naming the concrete architectural force and the simpler rejected option.

## Decisions

- **Dependency Direction:** `Foundation (Dreamy.Core)` → `Domain (Pure C#)` → `Feature Services` → `Presentation / Composition Root`. Reusable packages NEVER reference `Assets/_Project`; Runtime asmdefs NEVER reference Editor asmdefs.
- **Data Ownership Matrix:**
  - Static designer data → `DataConfig` (`com.dreamy.dataconfig`) or read-only `ScriptableObject`
  - Persistent mutable player state → `Datasave` (`com.dreamy.datasave`)
  - Transient session/combat/tab state → Runtime C# model/controller
  - Tiny device preferences (mute/graphics) → `PlayerPrefs` or settings service
- **Composition vs Inheritance & SOLID Pragmatically:** Favor composition and pure C# domain classes (fast EditMode tests) over deep `MonoBehaviour` inheritance hierarchies. Introduce interfaces only at real seams (I/O, persistence, SDKs, time, platform, test doubles).
- **Lifecycle Ownership:** Every created subscription, `CancellationTokenSource`, tween, pooled item, and Addressables handle has one named owner responsible for cleanup.

### C# Pattern (WRONG vs RIGHT)

```csharp
// WRONG: MonoBehaviour God-Manager mixing save, config, UI, and gameplay in one class
public class GameManager : MonoBehaviour {
    public static GameManager Instance;
    public void BuyAndRefreshUI() { /* parses JSON, edits save, updates TextMeshPro, plays SFX */ }
}

// RIGHT: Cohesive owners with clear dependency arrow (Presenter -> Pure C# Service -> Save/Config)
public sealed class EconomyService { /* pure C#, owns validation + atomic save commit */ }
public sealed class ShopPresenter { /* binds EconomyService <-> ShopPanel + Audio/Feedback */ }
```

## Verification

- Record significant project architecture decisions via `dreamy-kit remember --kind adr --scope ... --summary "..."`.
- Run `dreamy-kit harness asmdef`, `csharp-editor-leak`, and `architecture-lint`.

## References

- `references/ownership-decision-table.md`, `references/adr-mini-format.md` — read when resolving cross-package ownership or writing an ADR.
- `dreamy-feature/references/vertical-slice-blueprint.md` — concrete Dreamy feature layout.
