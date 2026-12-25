---
name: thirdparty-unitask
description: Use Cysharp UniTask safely in Unity for zero-allocation async flows, destroy/panel cancellation, Forget exception handling and PlayerLoop timing.
requires.packages: ["com.cysharp.unitask"]
---

# Third-Party: UniTask

## Scope

Use for `Cysharp.Threading.Tasks.UniTask` async methods, cancellation tokens, `.Forget()`, `UniTask.WhenAll`, and `PlayerLoopTiming` in Unity projects with `com.cysharp.unitask`.
**Hard gate:** Never write `async UniTaskVoid` without a cancellation token and exception policy, never ignore returned `UniTask` without `.Forget(ex => ...)`, and never await the same non-`Preserve()` `UniTask` twice!

## Decisions

- **Standardize on UniTask:** When `com.cysharp.unitask` is installed (Dreamy stack), prefer `UniTask` over `System.Threading.Tasks.Task` and Coroutines for Unity main-thread async flows to avoid heap allocations.
- **Cancellation Tokens Everywhere:** Pass `CancellationToken ct` through every async service/loader method; derive from `this.GetCancellationTokenOnDestroy()` (or Unity 6 `destroyCancellationToken`) linked with panel/scope CTS.
- **Suppress Expected Cancellation Cleanly:** Use `.SuppressCancellationThrow()` on hot cancel paths (e.g. debounced UI/AI cancel) to avoid throwing/allocating `OperationCanceledException`.
- **Single-Await Rule:** A `UniTask` struct is pooled and can be awaited ONLY ONCE; call `.Preserve()` if multiple callers must await the same in-flight operation.

### C# Pattern (WRONG vs RIGHT)

```csharp
// WRONG: Unobserved UniTask + missing cancellation + double-await bug
LoadAsync(); // warning/unobserved exception!

// RIGHT: Explicit CTS, SuppressCancellationThrow, and observed Forget at boundary
public async UniTask ShowWithDelayAsync(CancellationToken ct) {
    bool canceled = await UniTask.Delay(300, cancellationToken: ct).SuppressCancellationThrow();
    if (canceled || this == null) return;
    ApplyVisuals();
}
// Caller boundary: ShowWithDelayAsync(destroyCancellationToken).Forget(Debug.LogException);
```

## Verification

- Check every `UniTask` call site for cancellation propagation, single-await safety, and observed `.Forget(...)`.
- Confirm `com.cysharp.unitask` is declared in `Packages/manifest.json` (especially when using `com.dreamy.dataconfig`).

## References

- `references/cancellation.md`, `references/fire-and-forget.md`, `references/player-loop.md`, `references/unity-lifecycle.md` — read only when touching that UniTask surface.
- `unity-async` — general Unity async ownership rules.
