---
name: dreamy-editor-tools
description: Use Dreamy Editor Tools safely through verified editor windows/workflows without assuming unverified headless, dry-run or JSON CLI contracts.
requires.packages: ["com.dreamy.editor-tools"]
---

# Dreamy Editor Tools

## Scope

Use when inspecting or extending `com.dreamy.editor-tools` (scene, build, package, data editor windows, hotkeys, script templates).
**Hard gate:** `com.dreamy.editor-tools` has status `drift` with **no verified public headless API, no dry-run API, and no deterministic JSON evidence contract**. Never claim CLI/batchmode automation via this package without inspecting actual source.

## Decisions

- **Editor-Only Isolation:** Keep all extensions strictly inside `Editor` asmdefs (`includePlatforms: ["Editor"]`); never leak `Dreamy.EditorTools.Editor` into runtime assemblies.
- **Safe Asset Mutation:** Any editor tool mutating scenes, prefabs, or assets must use `Undo.RecordObject` / `EditorUtility.SetDirty` / `AssetDatabase.SaveAssets`, preserve `.meta` GUIDs, and provide a dry-run preview before destructive batch edits.
- **Prefer `dreamy-kit harness` for Headless Checks:** Use `dreamy-kit harness` (`project-inspect`, `asmdef`, `meta-integrity`, `csharp-editor-leak`) for deterministic JSON evidence instead of inventing batchmode calls into `com.dreamy.editor-tools`.

### C# Pattern (WRONG vs RIGHT)

```csharp
// WRONG: Mutating serialized asset silently with no Undo or Dirty mark
target.someValue = 42;

// RIGHT: Editor-safe mutation preserving Undo & serialization
Undo.RecordObject(target, "Update target value");
target.someValue = 42;
EditorUtility.SetDirty(target);
```

## Verification

- Run `dreamy-kit harness asmdef` and `csharp-editor-leak` to guarantee zero Runtime→Editor leakage.
- Verify no unsupported headless/dry-run claims appear in docs or CI scripts.

## References

- `references/api-contract.md` — verified `com.dreamy.editor-tools` v0.2.1 commit and explicit unsupported contracts.
