# Service Locator Boundary Guide

## Allowed Resolution Points
- `GameInstaller` / Bootstrap composition root (registration + initial graph wiring)
- Feature root controllers & UI Presenters (`ShopPresenter`, `HUDPresenter`)
- Established Dreamy root managers

## Forbidden Resolution Points
- Leaf UI list items (`ShopItemView`, `InventorySlotView`)
- Pooled entities (`Projectile`, `Enemy`, `DamagePopup`, `VFX`)
- `Update()`, `FixedUpdate()`, `LateUpdate()`, or animation event callbacks
- Reusable domain models / pure C# calculators (pass dependencies via constructor for zero-Unity EditMode testability!)

## Audit Checklist
1. Grep `ServiceLocator.` in git diff; verify each call is at an allowed boundary.
2. Confirm registration happens before first consumer resolution (no Awake execution-order race).
3. Verify cleanup/unregistration for scene-scoped services so Domain Reload or scene transitions never leave stale references.
