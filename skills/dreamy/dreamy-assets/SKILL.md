---
name: dreamy-assets
description: Load, cache, instantiate and release Unity Addressables/Resources via Dreamy AssetLoader with explicit owner lifetime and cancellation.
requires.packages: ["com.dreamy.assets"]
---

# Dreamy Assets

## Scope

Use for asset loading, shared in-flight deduplication, typed caching, prefab instantiation, and explicit unload/release in projects with `com.dreamy.assets`.
**Hard gate:** Never load an asset without naming the exact owner responsible for calling unload/release and cancelling in-flight loads when that owner closes or destroys.

## Decisions

- **Single Lifetime Owner:** A feature controller, `PanelManager`, or scene scope owns the load handle and its release; leaf views/pooled items receive ready assets or sprites rather than opening unmanaged loads.
- **In-Flight Dedupe & Cancellation:** Pass a cancellation token tied to the caller's lifetime (`destroyCancellationToken` / `GetCancellationTokenOnDestroy()` / panel close CTS). Guard against owner destruction after `await`.
- **Fail-Safe & No Double Release:** Handle missing keys/failed Addressables loads gracefully without corrupting cache state; track release ownership idempotently so scene teardown cannot double-release shared cached assets.
- **Keep `Resources/` Bounded:** Prefer Addressables for large/dynamic content (sprites, prefabs, audio); reserve `Resources` for tiny always-resident bootstrap assets.

### C# Pattern (WRONG vs RIGHT)

```csharp
// WRONG: Fire-and-forget load inside UI list item, no cancellation, no release owner
async void Bind(string iconKey) {
    iconImage.sprite = await loader.LoadAsync<Sprite>(iconKey); // may mutate destroyed Image + leaks handle
}

// RIGHT: Async UniTask with owner CTS + validity guard; release owned at feature/panel scope
public async UniTask BindIconAsync(string iconKey, CancellationToken ct) {
    var sprite = await _assetLoader.LoadAsync<Sprite>(iconKey, ct);
    if (ct.IsCancellationRequested || this == null) return;
    iconImage.sprite = sprite;
}
```

## Verification

- Verify every load path has a matching unload/release path on panel close, feature exit, or scene transition.
- Verify cancellation mid-load does not throw unobserved exceptions or touch destroyed objects.
- Run `dreamy-kit harness asmdef`, `meta-integrity`, and compile/tests (or report exact degraded reason).

## References

- `references/api-contract.md` — verified `com.dreamy.assets` v0.1.1 commit, assemblies, and dependencies.
- `references/load-ownership.md`, `references/addressables-policy.md` — read when modifying cache or shared load lifetimes.
