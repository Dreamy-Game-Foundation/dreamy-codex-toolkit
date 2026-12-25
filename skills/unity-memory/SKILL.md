---
name: unity-memory
description: Eliminate Unity GC spikes, managed/native heap leaks, texture/audio bloat and unreleased handles using pooled allocations and profiler evidence.
---

# Unity Memory

## Scope

Use for GC allocation elimination, managed/native memory leaks, texture/audio memory budgets, object pooling, and unreleased Addressables/RenderTexture/Mesh/Material cleanup.
**Hard gate:** Never guess memory bottlenecks or rewrite clean cold-path code without profiler/allocation evidence. Eliminate per-frame hot-path GC first and guarantee symmetric disposal for every manually allocated Unity native object (`new Material`, `new RenderTexture`, `new Texture2D`, `NativeArray`).

## Decisions

- **Zero-GC Frame Loops:** Remove LINQ, capturing lambdas, string concat, `params` arrays, boxing, and allocating physics queries (`OverlapSphere`/`RaycastAll`) from `Update`/`FixedUpdate`. Use `NonAlloc` APIs, `List<T>.Clear()`, `ObjectPool<T>`, and `TMP_Text.SetText`.
- **Native Object Disposal:** Manually instantiated `Material`, `Texture2D`, `RenderTexture`, `Mesh`, and `NativeArray<T>` are NOT freed by C# GC — explicitly call `Destroy(obj)` / `Release()` / `Dispose()` in `OnDestroy`.
- **Asset Memory Hygiene:** Use mobile texture compression (ASTC), disable `Read/Write Enabled` on textures/meshes unless CPU reads are required, and release unused Addressables bundles on scene exit.

### C# Pattern (WRONG vs RIGHT)

```csharp
// WRONG: Allocates array + LINQ enumerator every FixedUpdate
void FixedUpdate() {
    var hits = Physics.OverlapSphere(pos, r).Where(c => c.CompareTag("Enemy")).ToList();
}

// RIGHT: Preallocated NonAlloc buffer with zero GC allocation per physics step
private readonly Collider[] _hitBuffer = new Collider[32];
void FixedUpdate() {
    int count = Physics.OverlapSphereNonAlloc(pos, r, _hitBuffer, _enemyMask);
    for (int i = 0; i < count; i++) ProcessEnemy(_hitBuffer[i]);
}
```

## Verification

- Run `dreamy-kit harness architecture-lint` for static hot-path smells.
- Capture Unity Profiler / Memory Profiler snapshots before and after optimization; never claim MB/GC savings without measured data.

## References

- `unity-foundations/references/unity6-senior-idioms.md` — Unity 6 zero-GC hot-path checklist.
- Pair with `unity-profiling` and `dreamy-mobile`.
