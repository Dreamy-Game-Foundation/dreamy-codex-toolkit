---
name: dreamy-package-maintainer
description: Maintain Dreamy UPM package.json manifests, asmdefs, dependency direction, semver, compatibility records and consumer validation cleanly.
---

# Dreamy Package Maintainer

## Scope

Use when creating, updating, versioning, or validating `com.dreamy.*` UPM packages (`package.json`, `.asmdef`, `CHANGELOG.md`, `compatibility/dreamy-packages.json`).
**Hard gate:** Every assembly reference in a package `.asmdef` MUST have a matching dependency declared in `package.json` (never ship undeclared dependencies like TMP or UniTask), and packages MUST NEVER reference project code.

## Decisions

- **Manifest ↔ Asmdef Parity:** Cross-check every `references` entry in Runtime and Editor `.asmdef` files against `package.json -> dependencies`. Explicitly fix or document any drift.
- **Runtime / Editor Isolation:** Put all `UnityEditor` code inside `Editor/` with `"includePlatforms": ["Editor"]`. Keep Runtime assemblies 100% free of Editor references.
- **SemVer & Verified Commit Truth:** Update `compatibility/dreamy-packages.json` only with observed commit SHAs and exact observed capabilities/tests — never list intended APIs as observed.
- **Consumer Validation:** Test package changes in an isolated consumer project (`manifest.json` + `packages-lock.json` + EditMode tests) before bumping tags.

### C# / Asmdef Pattern (WRONG vs RIGHT)

```json
// WRONG: Runtime .asmdef references Unity.TextMeshPro / UniTask without declaring it in package.json
{ "name": "Dreamy.UI.Runtime", "references": ["Unity.TextMeshPro"] }
// RIGHT: Declare exact minimum version in package.json -> dependencies AND match asmdef references cleanly
```

## Verification

- Run `dreamy-kit harness asmdef`, `package-check`, `meta-integrity`, and `csharp-editor-leak`.
- Validate `npm run compatibility:validate` when editing compatibility catalogs.

## References

- `compatibility/dreamy-packages.json` — canonical Dreamy package compatibility & drift ledger.
- `dreamy-architecture/references/package-boundaries.md` — package dependency rules.
