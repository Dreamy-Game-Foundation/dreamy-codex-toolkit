---
name: unity-serialization
description: Protect Unity serialized fields, ScriptableObjects, SerializeReference types, prefabs, scenes and .meta GUIDs with safe migration paths.
---

# Unity Serialization

## Scope

Use whenever renaming/retyping serialized fields, moving scripts/namespaces, editing `ScriptableObject` schemas, changing `[SerializeReference]` types, or touching `.meta` files, prefabs, or scenes.
**Hard gate:** Compile success does NOT prove serialized data survived. Never delete/recreate assets as a rename strategy, never edit/regenerate `.meta` GUIDs manually, and never rename serialized fields without `[FormerlySerializedAs]` or an explicit migration.

## Decisions

- **Compatible Field Renames:** Add `[FormerlySerializedAs("oldName")]` (from `UnityEngine.Serialization`) so existing prefabs, scenes, and ScriptableObjects deserialize smoothly until resaved.
- **Incompatible Type / `[SerializeReference]` Changes:** Keep the old field or add a versioned migration pass + serialized fixture test before removing legacy fields.
- **Script Moves & Namespace Renames:** Always move `.cs` together with its `.cs.meta` (`git mv` both) so `MonoScript` GUID references in scenes/prefabs stay unbroken.
- **Serialized Production Assets:** Treat `ScriptableObject` assets as production data, not disposable defaults; validate references after changes.

### C# Pattern (WRONG vs RIGHT)

```csharp
// WRONG: Renaming serialized field silently resets every prefab/ScriptableObject value to 0!
[SerializeField] private int _maxHealth; // was: private int maxHp;

// RIGHT: Preserve existing serialized prefab/scene data via FormerlySerializedAs
[FormerlySerializedAs("maxHp")]
[SerializeField] private int _maxHealth;
```

## Verification

- Run `dreamy-kit harness meta-integrity` and `dreamy-kit harness serialized-diff` (<1s, catches missing/orphan/duplicate GUIDs and mutated `.meta` files).
- Re-open affected prefabs/scenes in Unity Editor (or MCP) to verify zero missing scripts and preserved values.

## References

- `rules/unity/serialization-safety.md` — complete serialization invariants and decision tree.
- Pair with `unity-scene-prefab` or `unity-mcp` when mutating scenes/prefabs.
