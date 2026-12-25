---
name: dreamy-datasave
description: Persist versioned mutable player state via Dreamy Datasave with atomic writes, transactions, migrations, stable IDs and corruption backup recovery.
requires.packages: ["com.dreamy.datasave"]
---

# Dreamy Datasave

## Scope

Use for persistent player profiles, inventory/currency/progression saves, schema version bumps, migrations, atomic save writes, and backup recovery in projects with `com.dreamy.datasave`.
**Hard gate:** Never mutate save files from UI panels or hot `Update()` loops, and never change a persisted field's type/key without an explicit versioned migration and regression fixture.

## Decisions

- **Single Save Owner & Transactions:** Route all mutations through a dedicated repository/service (e.g., `PlayerEconomyService` → `SaveService`). Batch multi-step economy/grant mutations atomically so a crash mid-purchase cannot deduct currency without granting the item.
- **Schema Versioning & Migrations:** Persist an explicit `schemaVersion` inside the save envelope. Add deterministic step migrations (`v1 -> v2`) with safe defaults for newly added fields; preserve unknown/legacy fields during migration where feasible.
- **Stable IDs Only:** Store stable IDs (`"item_potion_hp"`) and counts/levels — never store Unity `InstanceID`, array indices, scene paths, or localized display strings.
- **Corruption & Pause/Quit Safety:** Rely on `com.dreamy.datasave` atomic write + backup restore. Flush dirty state at meaningful checkpoints (`OnApplicationPause(true)` on mobile, end of purchase/level), not every frame.

### C# Pattern (WRONG vs RIGHT)

```csharp
// WRONG: UI mutates save directly and saves twice mid-transaction (crash = lost coins)
playerSave.Coins -= price;
saveService.Save();
playerSave.OwnedItems.Add(itemId);
saveService.Save();

// RIGHT: Service validates, mutates in one atomic unit, then commits once
public bool TryPurchase(string offerId, ShopOfferDef def) {
    if (_save.Coins < def.PriceCoins || _save.OwnedItems.Contains(offerId)) return false;
    _save.Coins -= def.PriceCoins;
    _save.OwnedItems.Add(offerId);
    _saveService.MarkDirtyAndCommit(); // atomic write + backup
    return true;
}
```

## Verification

- Add pure C# / EditMode tests covering: fresh save creation, round-trip load, migration from previous schema JSON fixture, and corrupt primary file fallback to backup.
- Verify no UI view or leaf MonoBehaviour writes directly to save storage.
- Run `dreamy-kit harness asmdef` and targeted EditMode tests (or report exact degraded reason).

## References

- `references/api-contract.md` — verified `com.dreamy.datasave` v0.2.0 commit, assemblies, and codec/backup capabilities.
- `references/migration.md`, `references/transactions.md`, `references/corruption-recovery.md` — read when altering save schemas or recovery paths.
