---
name: dreamy-localization
description: Bind Dreamy Localization typed keys, CSV tables, locale switching, TMP/UGUI components and safe fallback strings without hardcoding UI copy.
requires.packages: ["com.dreamy.localization"]
---

# Dreamy Localization

## Scope

Use for localized UI copy, CSV-first key tables, typed keys, locale switching, TMP/UGUI binding, and font/fallback verification in projects with `com.dreamy.localization`.
**Hard gate:** Never persist localized display strings in `Datasave` or use translated copy as dictionary/lookup keys; always key by stable localization IDs.

## Decisions

- **Typed Keys & CSV Authority:** Define keys cleanly in the CSV/table source of truth; avoid ad-hoc concatenated sentences (breaks word order across languages like Vietnamese/Japanese/German — use parameterized format tokens).
- **Dynamic Locale Rebinding:** Components subscribed to locale change events MUST unsubscribe on `OnDisable`/`OnDestroy` and re-render cleanly when locale switches at runtime.
- **TMP Font & Overflow Safety:** Verify fallback font assets cover target scripts (Vietnamese diacritics, CJK, Cyrillic) and check responsive text sizing (longer strings in DE/RU/VI) with `unity-ui-responsive`.

### C# Pattern (WRONG vs RIGHT)

```csharp
// WRONG: Concatenated English fragments + hardcoded string saved as state
titleText.text = "Level " + level + " Complete!";

// RIGHT: Parameterized localization key; stable key only, formatting handled by locale table
titleText.SetText(_loc.Format(LocKeys.LevelComplete, level)); // inspect Packages/com.dreamy.localization for exact signature
```

## Verification

- Verify missing keys hit explicit fallback rather than throwing `NullReferenceException` or blanking buttons.
- Test locale switch on open panels for leak-free rebinding and text overflow.

## References

- `references/api-contract.md` — verified `com.dreamy.localization` v0.1.0 commit, assemblies, and dependencies.
