# com.dreamy.ui — Verified API Contract Card

- **Package:** `com.dreamy.ui`
- **Verified Version / Commit:** `0.1.1` (`dbfec0cf95733c4b8193676b45b5b15c53eba2c4`), Unity `6000.0`
- **Status:** `drift` ⚠️
- **Known Drift:** Runtime asmdef (`Dreamy.UI.Runtime`) references `Unity.TextMeshPro`, but `package.json` does **not** declare `com.unity.textmeshpro`. Verify `com.unity.textmeshpro` (or `com.unity.ugui` in Unity 6) is present in the consumer's `Packages/manifest.json` before assuming compile health.
- **Runtime Assembly:** `Dreamy.UI.Runtime` (Editor assemblies: none)
- **Dependencies:** Dreamy: `com.dreamy.core@1.1.2`, `com.dreamy.assets@0.1.1` | Third-party: `com.cysharp.unitask@2.5.10`, `com.demigiant.dotween@0.0.3`
- **Observed Capabilities:** `UIPanel`, `PanelManager`, `UILayerRoot`, screen/popup/overlay layers, panel cache, transitions, tabs, safe area.
- **Tests Observed:** Sample only; no package test assembly observed — write focused project tests for presenter/reopen behavior.
