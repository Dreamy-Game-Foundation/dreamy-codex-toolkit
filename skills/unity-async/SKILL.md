---
name: unity-async
description: Enforce Unity async ownership for UniTask, Awaitable, Task and coroutines with cancellation on destroy/close, exception handling and owner validity checks.
---

# Unity Async

## Scope

Use for any async/await flow (`UniTask`, Unity 6 `Awaitable`, `Task`), coroutines, timers, or async callbacks in Unity gameplay, UI, or asset loading.
**Hard gate:** Every async operation MUST have an explicit lifetime owner, a `CancellationToken` bound to destroy/hide/close, and observed exception handling. Never write `async void` gameplay/service methods.

## Decisions

- **Standardize Async Primitive:** If `com.cysharp.unitask` is installed (Dreamy stack), prefer `UniTask` uniformly; otherwise prefer Unity 6 `Awaitable` over raw `Task`/coroutines. Do not mix `Task.Run` with UnityEngine API calls (Unity APIs are main-thread only).
- **Two Cancellation Scopes:**
  - *Object lifetime:* `destroyCancellationToken` (Unity 6) or `this.GetCancellationTokenOnDestroy()` (UniTask).
  - *Transient/re-entrant scope (panel show, skill cast, search debounce):* create a child `CancellationTokenSource` linked to destroy token; cancel & dispose it on hide/re-trigger/destroy.
- **Post-Await Validity:** Cancellation is normal control flow (do not log `OperationCanceledException` as an error); always check `ct.IsCancellationRequested || this == null` before mutating Unity objects after `await`.
- **Observe Failures:** Fire-and-forget entrypoints must use `.Forget(ex => ...)` or explicit try/catch so exceptions are never silently swallowed.

### C# Pattern (WRONG vs RIGHT)

```csharp
// WRONG: async void, no cancellation, mutates destroyed component after await
async void RefreshAsync() {
    var data = await _service.FetchAsync();
    label.text = data.Title; // MissingReferenceException if panel closed/destroyed!
}

// RIGHT: Linked CTS, cancelled on hide/re-entry, safe post-await guard
private CancellationTokenSource _cts;
public async UniTask RefreshAsync() {
    _cts?.Cancel(); _cts?.Dispose();
    _cts = CancellationTokenSource.CreateLinkedTokenSource(destroyCancellationToken);
    var ct = _cts.Token;
    var data = await _service.FetchAsync(ct);
    if (ct.IsCancellationRequested || this == null) return;
    label.SetText(data.Title);
}
```

## Verification

- Test destroy-mid-await and rapid double-call/reopen cancellation paths.
- Run `dreamy-kit harness architecture-lint` to verify zero unguarded `async void` methods.

## References

- `unity-foundations/references/unity6-senior-idioms.md` — `UniTask` vs Unity 6 `Awaitable` & Domain Reload rules.
- `rules/csharp/async-lifetime.md` — canonical async lifetime invariants.
