---
name: dreamy-feature
description: Orchestrate end-to-end Dreamy Unity features across GameInstaller, DataConfig, Datasave, Runtime services, UI presenters, assets, audio and tests.
---

# Dreamy Feature

## Scope

Use as the entry orchestrator when a feature spans 2+ Dreamy domains (config + save + runtime service + UI + assets + audio/feedback). For a single-domain change, activate the narrower skill directly.
**Hard gate:** Before writing code, inspect `.dreamy/project-map.md` (run `dreamy-kit index` if stale/missing), `Packages/manifest.json`, and existing feature owners. Define the data/ownership split first; never put feature glue inside reusable packages.

## Decisions

- **Strict 4-Layer Ownership Split:**
  1. **Static Definition** (`com.dreamy.dataconfig`) — designer balance/catalog rows, immutable at runtime.
  2. **Persistent Player State** (`com.dreamy.datasave`) — versioned mutable state keyed by stable IDs.
  3. **Transient Session State** (`Assets/_Project/.../Runtime`) — in-memory combat/match/UI tab state; never persisted.
  4. **Presentation** (`com.dreamy.ui` + `com.dreamy.audio` + `com.dreamy.feedback`) — Views render DTOs and emit intent; Presenters call Services.
- **Dependency Direction:** `Dreamy.* packages` → `Project Core/Domain` → `Feature Service` → `Presenter` → `View`. Never allow a package to reference `Assets/_Project`, and never allow Runtime asmdefs to reference Editor asmdefs.
- **Composition Root Wiring:** Register services once in `GameInstaller` (or feature root); pass explicit interfaces/collaborators to pure C# services so domain logic is testable in EditMode without loading scenes.

### C# Pattern (Vertical Slice Wiring)

```csharp
// Pure C# domain service (EditMode-testable, zero MonoBehaviour/ServiceLocator dependency)
public sealed class UpgradeService {
    private readonly IUpgradeConfig _config;
    private readonly IUpgradeSave _save;
    public UpgradeService(IUpgradeConfig config, IUpgradeSave save) { _config = config; _save = save; }
    public bool TryUpgrade(string unitId) { /* validate cost from _config, commit atomically to _save */ return true; }
}
// Presenter resolves UpgradeService once at root boundary, binds to UpgradePanel view events,
// triggers Audio/Feedback ONLY after UpgradeService returns success.
```

## Verification

- Verify assembly direction (`dreamy-kit harness asmdef`), `.meta` integrity (`dreamy-kit harness meta-integrity`), and C# static architecture rules (`dreamy-kit harness architecture-lint`).
- Add pure C# / EditMode tests for domain transitions and save migration; test UI reopen & cancellation cleanup when UI is touched.

## References

- `references/vertical-slice-blueprint.md` — full end-to-end blueprint wiring all Dreamy packages cleanly.
- Read specific package skills (`dreamy-core`, `dreamy-ui`, `dreamy-assets`, `dreamy-dataconfig`, `dreamy-datasave`, `dreamy-audio`, `dreamy-feedback`) only for the layers this feature touches.
