---
name: dreamy-dataconfig
description: Author and consume typed read-only static tables via Dreamy DataConfig with stable IDs, validation and strict separation from player save state.
requires.packages: ["com.dreamy.dataconfig"]
---

# Dreamy DataConfig

## Scope

Use for static designer-authored balance tables, item/offer/level definitions, local/remote/composite config sources, and editor validation in projects with `com.dreamy.dataconfig`.
**Hard gate:** Never store mutable player progress, currency balances, or session state in `DataConfig`. Check `Packages/manifest.json` for `com.cysharp.unitask` (known `com.dreamy.dataconfig` manifest drift).

## Decisions

- **Read-Only Immutability:** Treat loaded config rows/tables as immutable data owned by the config service. Expose read-only views (`IReadOnlyList<T>`, `IReadOnlyDictionary<TKey, TVal>`) — never hand out mutable lists that gameplay code could accidentally mutate at runtime.
- **Stable String/Enum IDs:** Reference items, upgrades, and offers by stable IDs (`"sword_iron_01"`), never by array index or display name (which breaks localization and saves on reorder).
- **Validate Early at Load/Editor:** Reject missing required IDs, duplicate keys, negative costs, or broken cross-table references at Editor validation / bootstrap time, not silently mid-gameplay.
- **Keep Parsing Out of UI:** Services/repositories query `DataConfig` and pass clean domain/view DTOs to presenters; `UIPanel` scripts never parse JSON or raw config tables.

### C# Pattern (WRONG vs RIGHT)

```csharp
// WRONG: Mutating static config row to track player ownership + indexing by array position
var offer = shopTable.Offers[0];
offer.PurchasedCount++; // corrupts static designer table!

// RIGHT: Static immutable definition referenced by stable ID; mutable state lives in Datasave
public sealed class ShopOfferDef {
    public string Id { get; init; }
    public int PriceCoins { get; init; }
}
// Service joins ShopOfferDef (DataConfig) + PlayerShopSave (Datasave) by offer.Id
```

## Verification

- Verify zero mutable player state was placed into config models and all lookups handle missing IDs explicitly.
- Verify `com.cysharp.unitask` & `com.unity.nuget.newtonsoft-json` exist in `Packages/manifest.json`.
- Run `dreamy-kit harness project-inspect`, `asmdef`, and config validation/EditMode tests (or report exact degraded reason).

## References

- `references/api-contract.md` — verified `com.dreamy.dataconfig` v0.2.0 commit and known UniTask manifest drift.
- `references/key-stability.md`, `references/schema-validation.md` — read when configuring stable keys or schema validation.
