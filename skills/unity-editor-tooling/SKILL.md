---
name: unity-editor-tooling
description: Author Unity EditorWindow, custom inspectors, MenuItems, AssetPostprocessors and batchmode tools with Undo, dirty/save safety and strict Editor asmdef isolation.
---

# Unity Editor Tooling

## Scope

Use for Unity Editor scripts (`MenuItem`, `EditorWindow`, custom `Editor` inspectors, `AssetPostprocessor`, validators, batchmode build/export scripts).
**Hard gate:** Editor code MUST live in an Editor-only assembly (`includePlatforms: ["Editor"]`) or `Editor/` folder. Never reference `UnityEditor` from runtime code without `#if UNITY_EDITOR`. Every asset mutation must support `Undo` / `SetDirty` and offer a dry-run preview before destructive batch changes.

## Decisions

- **Explicit Dirty, Undo & Save:** Wrap interactive mutations in `Undo.RecordObject` + `EditorUtility.SetDirty`, and call `AssetDatabase.SaveAssets()` once at the end of a batch (wrap bulk edits in `AssetDatabase.StartAssetEditing()` / `StopAssetEditing()`).
- **Safe `AssetPostprocessor` Rules:** Guard importers tightly by path/folder so an importer does not silently reimport the entire project or overwrite artist-tuned overrides on every refresh.
- **Deterministic Batchmode Contracts:** Batchmode `-executeMethod` entrypoints must never pop modal `EditorUtility.DisplayDialog` dialogs; return explicit non-zero exit codes (`EditorApplication.Exit(1)`) on validation/build failure.

### C# Pattern (WRONG vs RIGHT)

```csharp
// WRONG: Silent bulk asset edit with no Undo, no SetDirty, and modal popup that hangs CI batchmode
so.value = 10;
EditorUtility.DisplayDialog("Done", "Updated!", "OK");

// RIGHT: Undo/Dirty safe + batchmode-safe logging
Undo.RecordObject(so, "Update config value");
so.value = 10;
EditorUtility.SetDirty(so);
if (!Application.isBatchMode) Debug.Log("Updated config value", so);
```

## Verification

- Run `dreamy-kit harness asmdef` and `dreamy-kit harness csharp-editor-leak` to guarantee zero Runtime→Editor leakage.
- Verify dry-run preview and clean `git diff` before running batch mutations on real project assets.

## References

- Use `unity-editor-ui` when designing polished `EditorWindow` / Inspector UI Toolkit or IMGUI layouts.
- Pair with `dreamy-editor-tools` when extending `com.dreamy.editor-tools`.
