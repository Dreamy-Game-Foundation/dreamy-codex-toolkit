---
name: thirdparty-dotween
description: Manage DOTween animations, sequences and UI transitions safely with explicit Kill cleanup, SetLink(gameObject) and zero tween stacking on reopen.
requires.packages: ["com.demigiant.dotween"]
---

# Third-Party: DOTween

## Scope

Use for `DG.Tweening` UI transitions, scale/fade/move tweens, and `Sequence` lifecycles in Unity projects with `com.demigiant.dotween` (including `com.dreamy.ui`).
**Hard gate:** Always kill prior tweens before starting a replacement tween on the same target, bind every tween with `.SetLink(gameObject)`, and kill active tweens in `OnDisable`/`OnDestroy` (or pool reset) so callbacks never fire on destroyed or pooled objects!

## Decisions

- **No Stacked Tweens:** Store the active `Tween`/`Sequence` reference (or call `_tween?.Kill()`) before recreating it on rapid button clicks or panel open/close cycles.
- **Destroy & Pool Safety:** Chain `.SetLink(gameObject)` on GameObject tweens AND explicitly `_tween?.Kill(); _tween = null;` in `OnDisable` / `ResetForPool()` (remember `SetLink` alone does not auto-kill when returning an object to a pool unless `LinkBehaviour.KillOnDisable` is used!).
- **Do Not Couple Authority to `OnComplete`:** Never gate save commits, currency grants, or combat damage exclusively inside a tween's `OnComplete` callback (if killed early, state would be lost).
- **Avoid Tween vs LayoutGroup Fight:** Animate a child visual container rather than a `RectTransform` actively controlled by a `HorizontalLayoutGroup`/`VerticalLayoutGroup`.

### C# Pattern (WRONG vs RIGHT)

```csharp
// WRONG: Stacks tweens on repeated Show + leaks OnComplete callback after destroy/pool
transform.DOScale(1f, 0.25f).OnComplete(() => GrantReward());

// RIGHT: Kill previous, LinkBehaviour.KillOnDisable, domain state already committed
_scaleTween?.Kill();
_scaleTween = visualRoot.DOScale(1f, 0.25f)
    .SetLink(gameObject, LinkBehaviour.KillOnDisable)
    .SetUpdate(true);
```

## Verification

- Test rapid open→close→reopen and object destruction/pooling mid-tween for zero `MissingReferenceException` or stuck scale/alpha.

## References

- `references/tween-lifecycle.md` — sequence pooling and `LinkBehaviour` rules.
- `dreamy-ui/references/panel-lifecycle.md` — panel transition cleanup checklist.
