---
name: dreamy-mobile
description: Apply Dreamy mobile production constraints for frame budget, GC, memory, thermal, SafeArea, touch input, build size and Android/iOS store gates.
---

# Dreamy Mobile

## Scope

Use when implementing or reviewing mobile gameplay, UI, asset loading, or player build readiness for Android/iOS in Dreamy Unity projects.
**Hard gate:** Never ship per-frame allocations (`Update`/`FixedUpdate`), unbounded `Resources/` growth, or unmeasured performance "optimizations". Measure first and guard SafeArea/input/save-on-pause on mobile.

## Decisions

- **Zero-GC Hot Paths:** Eliminate LINQ, closures, string concatenation, `GetComponent` lookups, and `Instantiate`/`Destroy` churn inside `Update`/`FixedUpdate`. Use `ObjectPool<T>`, `NonAlloc` physics queries, `Animator.StringToHash`, and `TMP_Text.SetText`.
- **SafeArea & Touch Ergonomics:** Keep interactive HUD/buttons inside SafeArea (full-bleed backgrounds remain outside); disable `Raycast Target` on non-interactive `Image`/`TMP_Text` to avoid Unity UI raycast/rebuild waste.
- **Mobile Lifecycle & Persistence:** Flush dirty `Datasave` state on `OnApplicationPause(true)` (mobile OS kills background apps without reliably firing `OnApplicationQuit`).
- **Build & Memory Budgets:** Enforce IL2CPP + ARM64, compressed textures (ASTC), Addressables release on scene exit, and strip Editor/debug code via `#if UNITY_EDITOR`.

### C# Pattern (WRONG vs RIGHT)

```csharp
// WRONG: Per-frame GC allocation + string concat in Update
void Update() { scoreText.text = "Score: " + _score; }

// RIGHT: Event-driven dirty update + zero-alloc TMP formatting
public void SetScore(int score) {
    if (_lastDisplayed == score) return;
    _lastDisplayed = score;
    scoreText.SetText("Score: {0}", score);
}
```

## Verification

- Run `dreamy-kit harness architecture-lint`, `csharp-editor-leak`, and `meta-integrity`.
- Separate static/Editor checks from real Android/iOS device profiling evidence; never claim mobile thermal/FPS acceptance without device measurements.

## References

- `unity-foundations/references/unity6-senior-idioms.md` — Unity 6 zero-GC & lifecycle checklist.
- Use `android-build-release` / `ios-build-release` / `unity-ui-responsive` for platform build or SafeArea layout details.
