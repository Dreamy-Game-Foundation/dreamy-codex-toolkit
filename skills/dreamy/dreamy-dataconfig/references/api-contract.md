# com.dreamy.dataconfig — Verified API Contract Card

- **Package:** `com.dreamy.dataconfig`
- **Verified Version / Commit:** `0.2.0` (`6d199250c544ff7a42414c44fb560217b734af8b`), Unity `6000.0`
- **Status:** `drift` ⚠️
- **Known Drift:** Runtime asmdef (`Dreamy.DataConfig.Runtime`) references `UniTask`, but `package.json` does **not** declare `com.cysharp.unitask`. Verify `com.cysharp.unitask` is explicitly present in consumer `Packages/manifest.json`.
- **Assemblies:** Runtime `Dreamy.DataConfig.Runtime` | Editor `Dreamy.DataConfig.Editor`
- **Dependencies:** Dreamy: none | Third-party: `com.unity.nuget.newtonsoft-json@3.2.1` (+ undeclared UniTask reference)
- **Observed Capabilities:** Typed read-only JSON tables, local source, remote source seam, composite source, editor validation.
- **Tests Observed:** Prior tests removed; editor validation observed — add pure C# / EditMode parsing & missing-ID tests in the consumer project.
