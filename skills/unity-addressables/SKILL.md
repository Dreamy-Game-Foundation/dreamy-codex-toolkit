---
name: unity-addressables
description: Manage Unity Addressables handles, labels, groups, remote catalogs, prefab instantiation and deterministic release without handle leaks or double-release bugs.
---

# Unity Addressables

## Scope

Use for `com.unity.addressables` loading (`LoadAssetAsync`, `InstantiateAsync`), labels, groups, profiles, remote catalogs, and handle release lifetimes. When `com.dreamy.assets` is installed, prefer routing through `dreamy-assets` (`AssetLoader`).
**Hard gate:** Every `AsyncOperationHandle` or `InstantiateAsync` instance MUST have a single explicit owner that releases it exactly once (`Addressables.Release` / `ReleaseInstance`). Never drop handles on the floor or release a handle still referenced by active scenes/UI.

## Decisions

- **Handle Ownership & Idempotent Release:** Store the `AsyncOperationHandle<T>` on the owning scope; check `handle.IsValid()` before calling `Addressables.Release(handle)` on `OnDestroy`/feature exit.
- **Cancellation & Failure Safety:** Check `handle.Status == AsyncOperationStatus.Succeeded` before accessing `handle.Result`. If the owner was destroyed mid-load, immediately release the completed handle instead of assigning it!
- **Group & Bundle Granularity:** Avoid putting every tiny sprite in its own bundle or dumping unrelated features into one giant bundle; inspect Addressables Analyze before changing group schemas.
- **No `Resources/` Duplication:** Never keep an asset referenced both in `Resources/` and an Addressables group (duplicates asset bytes in the build!).

### C# Pattern (WRONG vs RIGHT)

```csharp
// WRONG: Leaks handle if GameObject destroyed mid-load and never checks Status
async UniTask LoadIconAsync(string key) {
    var sprite = await Addressables.LoadAssetAsync<Sprite>(key).ToUniTask();
    _image.sprite = sprite; // handle lost forever + MissingReferenceException if destroyed
}

// RIGHT: Store handle, guard destroy/cancel, release cleanly on failure or owner destroy
private AsyncOperationHandle<Sprite> _handle;
public async UniTask LoadIconAsync(string key, CancellationToken ct) {
    var h = Addressables.LoadAssetAsync<Sprite>(key);
    await h.ToUniTask(cancellationToken: ct);
    if (ct.IsCancellationRequested || this == null || h.Status != AsyncOperationStatus.Succeeded) {
        if (h.IsValid()) Addressables.Release(h);
        return;
    }
    if (_handle.IsValid()) Addressables.Release(_handle);
    _handle = h;
    _image.sprite = h.Result;
}
```

## Verification

- Verify every `LoadAssetAsync` / `InstantiateAsync` has a matching release path (including cancel/error branches).
- Report Addressables content build/Editor checks honestly as degraded when Unity Editor is unavailable.

## References

- `dreamy-assets` — preferred wrapper when `com.dreamy.assets` is installed.
- `thirdparty-addressables` — package-level Addressables compatibility notes.
