---
name: dreamy-template
description: Wire Dreamy template bootstrap, GameInstaller composition root, scene loading, package glue and Addressables setup after version inspection.
---

# Dreamy Template

## Scope

Use when working on project bootstrap, `GameInstaller`, startup scene transitions, Addressables initialization, or project-specific glue in a Dreamy Unity template project.
**Hard gate:** Inspect `Packages/manifest.json` and `Packages/packages-lock.json` first — template versions may pin older `com.dreamy.core` (`1.1.1`) while other packages require `1.1.2`. Resolve or record skew before adding features.

## Decisions

- **Single Composition Root (`GameInstaller`):** Register core services (`DataConfig`, `Datasave`, `AssetLoader`, `PanelManager`, `Audio`, feature services) in explicit dependency order in one deterministic async bootstrap flow (`UniTask`) — never rely on implicit `Awake()` script execution order across multiple scenes.
- **Deterministic Boot Sequence:** `1. Core/Logging → 2. Load DataConfig → 3. Load/Migrate Datasave → 4. Construct Pure C# Domain Services → 5. Bind UI/Audio/Feedback → 6. Enter First Scene/State`.
- **Keep Template Minimal:** Put reusable patterns in packages and keep template glue thin, easy to trace, and free of sample-specific dead code.

### C# Pattern (WRONG vs RIGHT)

```csharp
// WRONG: Multiple MonoBehaviours registering services in Awake() with race conditions
void Awake() { ServiceLocator.Register(this); var cfg = ServiceLocator.Get<ConfigService>(); } // execution order bug!

// RIGHT: Deterministic async bootstrap order in GameInstaller
public async UniTask BootAsync(CancellationToken ct) {
    await _configService.LoadAsync(ct);
    await _saveService.LoadAndMigrateAsync(ct);
    RegisterDomainServices();
    await _sceneFlow.EnterMainMenuAsync(ct);
}
```

## Verification

- Verify startup order has zero `Awake()`/`Start()` race conditions and survives Domain Reload disabled.
- Run `dreamy-kit index` + `dreamy-kit harness project-inspect` + `asmdef`.

## References

- `dreamy-feature/references/vertical-slice-blueprint.md` — full Dreamy Stack wiring order.
- `compatibility/dreamy-packages.json` — check `globalDrift` notes on template version skew.
