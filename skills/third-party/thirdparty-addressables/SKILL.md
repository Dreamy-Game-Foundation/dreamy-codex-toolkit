---
name: thirdparty-addressables
description: Apply com.unity.addressables package compatibility, handle lifecycle, label/group discipline and safe async release alongside Dreamy Assets.
requires.packages: ["com.unity.addressables"]
---

# Third-Party: Addressables

## Scope

Use for `com.unity.addressables` package integration, dependency checks, handle lifetimes, and build/catalog contracts (especially alongside `com.dreamy.assets`).
**Hard gate:** Never release an Addressables handle owned by another cache/service, and never assume Addressables content builds pass from C# compile alone.

## Decisions

- **Prefer `dreamy-assets` Wrapper:** When `com.dreamy.assets` is installed, route asset loads and typed caching through `AssetLoader` rather than mixing raw `Addressables.LoadAssetAsync` calls across features.
- **Explicit Handle Cleanup:** If calling `Addressables` directly, hold the `AsyncOperationHandle`, check `IsValid()` before releasing, and release immediately if owner destruction/cancellation occurs mid-load.
- **Catalog & Group Validation:** Separate static manifest checks (`project-inspect`, `validate-addressables` returns `degraded` without Editor) from real Editor Analyze / Content Build verification.

### C# Pattern (WRONG vs RIGHT)

```csharp
// WRONG: Releases asset directly while shared cache still holds reference
Addressables.Release(sprite); // corrupts shared AssetLoader cache!

// RIGHT: Release through the owning handle or AssetLoader API
if (_handle.IsValid()) Addressables.Release(_handle);
```

## Verification

- Confirm `com.unity.addressables` version in `Packages/packages-lock.json` and check every new load has an explicit release owner.

## References

- `references/handle-ownership.md` — Addressables handle ownership details.
- `unity-addressables` & `dreamy-assets` — full handle ownership & in-flight dedupe patterns.
- `compatibility/third-party.json` — verified third-party package baseline.
