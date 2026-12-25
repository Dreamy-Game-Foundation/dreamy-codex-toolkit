---
name: dreamy-ui
description: Structure Dreamy UI panels, popups, overlays, PanelManager layers, presenter boundaries, tween/async cleanup and back navigation safely.
requires.packages: ["com.dreamy.ui"]
---

# Dreamy UI

## Scope

Use when creating, wiring, or fixing `UIPanel`, `PanelManager`, `UILayerRoot`, popups, overlays, tabs, or presenters in projects with `com.dreamy.ui`.
**Hard gate:** Keep views purely render + user intent; never mutate economy, `Datasave`, SDKs, or parse `DataConfig` directly inside a `UIPanel` or button script. Check `Packages/manifest.json` for `com.unity.textmeshpro` (known `com.dreamy.ui` manifest drift).

## Decisions

- **Strict MVP Boundary:** `UIPanel`/View renders bound view-model state and raises events/callbacks (`OnBuyClicked`). Presenter/Service owns validation, `DataConfig` reads, `Datasave` transactions, and navigation policy.
- **Symmetric Panel Lifecycle:** Every listener, `MyEventBus<T>` subscription, `UniTask` CTS, and DOTween sequence started on `Show`/open MUST be unsubscribed, cancelled, and killed on `Hide`/close/destroy so repeated open/close never stacks callbacks or tweens.
- **Prefabs Over Runtime Construction:** Modify existing serialized panels/prefabs preserving `.meta` GUIDs and nested overrides. Use `unity-ui-responsive` for SafeArea/layout fixes (full-bleed backgrounds stay outside SafeArea) and `unity-ui-reskin` for visual restyling.
- **Tab & Navigation Ownership:** Tab selection is transient UI state unless explicitly persisted. Back-button routing belongs at `PanelManager`/root presenter level, not inside individual popups.

### C# Pattern (WRONG vs RIGHT)

```csharp
// WRONG: Panel owns persistence, leaks listener & stacks tweens on reopen
void OnShow() {
    buyButton.onClick.AddListener(() => { SaveManager.Coins -= 100; }); // duplicates on reopen + UI mutates save
    transform.DOScale(1f, 0.2f);
}

// RIGHT: Symmetric bind/unbind + CTS/tween cleanup; intent delegated to Presenter
private CancellationTokenSource _showCts;
private Tween _showTween;
public event Action OnBuyRequested;

protected void OnPanelShow() {
    _showCts?.Cancel(); _showCts?.Dispose(); _showCts = new CancellationTokenSource();
    _showTween?.Kill();
    buyButton.onClick.RemoveAllListeners();
    buyButton.onClick.AddListener(() => OnBuyRequested?.Invoke());
    _showTween = transform.DOScale(1f, 0.2f).SetLink(gameObject);
}
protected void OnPanelHide() {
    _showCts?.Cancel(); _showCts?.Dispose(); _showCts = null;
    _showTween?.Kill(); _showTween = null;
    buyButton.onClick.RemoveAllListeners();
}
```

## Verification

- Test open → close → reopen (and destroy mid-async/mid-tween) for zero duplicate clicks or stale UI mutations.
- Run `dreamy-kit harness asmdef`, `meta-integrity`, `architecture-lint`, and compile/tests (or report degraded reason).

## References

- `references/api-contract.md` — `com.dreamy.ui` v0.1.1 commit & known TMP drift.
- `references/panel-lifecycle.md`, `references/presenter-boundary.md` — cleanup & MVP boundary checklists.
