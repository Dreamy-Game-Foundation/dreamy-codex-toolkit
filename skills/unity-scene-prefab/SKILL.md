---
name: unity-scene-prefab
description: Mutate Unity scenes, prefabs, prefab variants, nested prefabs, overrides and serialized references safely while preserving GUIDs and component ownership.
---

# Unity Scene & Prefab

## Scope

Use when editing `.unity` scenes, `.prefab` assets, prefab variants, nested prefabs, component wiring, or prefab overrides.
**Hard gate:** Do NOT blindly hand-edit raw Unity YAML for complex component/override mutations. Prefer Unity Editor / verified MCP operations; inspect prefab variant hierarchy and override ownership before mutating any instance.

## Decisions

- **Preserve Variant & Nested Ownership:** Distinguish changes belonging on the base prefab, a variant, or a single scene instance. Never click/run "Apply All" overrides across unrelated subtrees.
- **Component Wiring Over Runtime Search:** Wire known child references via `[SerializeField]` in prefabs rather than calling `GameObject.Find` / `FindObjectOfType` / `GetComponentInChildren` on `Awake`/`Update`.
- **Safe Component Replacement:** Before removing or replacing a `MonoBehaviour`, inspect all serialized fields, UnityEvents, and prefab overrides referencing it so references do not become `Missing (Mono Script)`.
- **Narrow Dirty Scope:** Save ONLY the intended scene or prefab asset; inspect `git diff` for accidental scene lighting/camera/transform churn.

### C# Pattern (WRONG vs RIGHT)

```csharp
// WRONG: Fragile hierarchy path lookup at runtime (breaks when artist renames child in prefab)
void Awake() => _hpBar = transform.Find("Canvas/Top/HP_Bar").GetComponent<Slider>();

// RIGHT: Explicit serialized reference validated in OnValidate / Editor
[SerializeField] private Slider _hpBar;
```

## Verification

- Run `dreamy-kit harness meta-integrity` and `dreamy-kit harness serialized-diff` after any prefab/scene change.
- Verify in Unity Editor/MCP: zero missing scripts, clean Console, and exact intended YAML diff.

## References

- `rules/unity/scene-prefab-safe-mutation.md` — scene/prefab mutation invariants.
- Pair with `unity-mcp` and `unity-serialization`.
