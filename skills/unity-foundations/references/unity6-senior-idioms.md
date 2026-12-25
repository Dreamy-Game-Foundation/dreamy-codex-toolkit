# Unity 6 (6000.x LTS) Senior C# & Architecture Idioms

Load this reference when implementing or reviewing non-trivial Unity C# code, performance-sensitive loops, async lifecycles, or Unity 6 upgrades.

## 1. Unity 6 API Shifts (Avoid Deprecated APIs)

| Legacy Unity (<6) | Unity 6 (6000.x LTS) Preferred | Why |
|---|---|---|
| `Rigidbody.velocity` / `Rigidbody2D.velocity` | `linearVelocity` | Renamed in Unity 6; avoids deprecation warnings |
| `Rigidbody.drag` / `angularDrag` | `linearDamping` / `angularDamping` | Renamed in Unity 6 |
| `FindObjectOfType<T>()` / `FindObjectsOfType<T>()` | `FindFirstObjectByType<T>()` / `FindAnyObjectByType<T>()` | Deterministic/faster lookup; still NEVER call in `Update` |
| Manual `CancellationTokenSource` for destroy only | `this.destroyCancellationToken` (built-in) or `this.GetCancellationTokenOnDestroy()` (UniTask) | Zero boilerplate destroy cancellation |

## 2. Async Choice: `UniTask` vs Unity 6 `Awaitable`

- **If `com.cysharp.unitask` is installed** (true in the Dreamy stack: `com.dreamy.assets`, `com.dreamy.ui`, `com.dreamy.feedback`, `com.dreamy.dataconfig`): **standardize on `UniTask`** across the project so cancellation, `WhenAll`/`WhenAny`, `PlayerLoopTiming`, and zero-allocation pooling stay uniform.
- **If a pure Unity 6 project has NO UniTask:** prefer built-in `Awaitable` over `Coroutine` for sequential async flows and over `System.Threading.Tasks.Task` for main-thread Unity operations.
- **Universal Rules:**
  - Never use `async void` outside top-level Unity UI/event callbacks (always wrap callback bodies with try/catch or `.Forget(Debug.LogException)`).
  - Always check `ct.IsCancellationRequested` and `this != null` after every `await` before touching UnityEngine objects.

## 3. Fast Enter Play Mode / Domain Reload Safety

When **Reload Domain** is disabled (common in Unity 6 for fast iteration), static fields and static C# events **persist across Play sessions**!

```csharp
public static class MatchRegistry {
    private static readonly List<int> _activeIds = new();
    public static event Action OnMatchEnded;

    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.SubsystemRegistration)]
    private static void ResetStatics() {
        _activeIds.Clear();
        OnMatchEnded = null;
    }
}
```

## 4. Zero-GC Hot-Path Checklist (`Update` / `FixedUpdate` / `LateUpdate`)

- **No LINQ, no lambdas capturing locals, no `foreach` over boxed `IEnumerable<T>`** inside frame loops.
- **No string concatenation** (`"HP: " + hp`) per frame — update UI only on dirty state change and use `TMP_Text.SetText("HP: {0}", hp)`.
- **No `Physics.OverlapSphere` / `RaycastAll`** allocating arrays per frame — use `OverlapSphereNonAlloc` / `RaycastNonAlloc` with a preallocated buffer.
- **No `Camera.main` or `GetComponent<T>()`** in `Update` — cache references in `Awake`/`Bind`.
- **Pre-hash Animator & Shader IDs** with `static readonly int SpeedHash = Animator.StringToHash("Speed")` and `Shader.PropertyToID("_BaseColor")`.
- **Pool short-lived entities** (`UnityEngine.Pool.ObjectPool<T>` or Dreamy pool): always implement an explicit `ResetForPool()` that clears timers, velocities, buffs, and event delegates.

## 5. Pure C# Domain vs MonoBehaviour Split

- Keep game rules, economy math, cooldown calculators, save transactions, and state transitions in **pure C# classes** (constructor-injected dependencies, zero `MonoBehaviour`, zero `ServiceLocator.Get`).
- Keep `MonoBehaviour` classes thin: serialize scene/prefab references, forward Unity lifecycle (`Awake`, `OnEnable`, `OnDisable`, `OnDestroy`, `OnApplicationPause`), and render visuals.
- Result: **90% of business logic runs in EditMode tests in milliseconds** instead of flaky PlayMode scene tests.
