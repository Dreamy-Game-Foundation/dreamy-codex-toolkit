---
name: unity-ui
description: Build responsive, mobile-safe Unity uGUI canvases, EventSystem input, TMP text, dynamic pooled lists and clean panel lifecycles without layout/GC rebuild spikes.
---

# Unity UI

## Scope

Use for uGUI Canvas setup, raycast/EventSystem routing, TMP text updates, dynamic scroll lists, SafeArea containers, and mobile UI performance. For Dreamy `UIPanel`/`PanelManager` presenter wiring pair with `dreamy-ui`; for layout repairs use `unity-ui-responsive`; for screenshot restyling use `unity-ui-reskin`.
**Hard gate:** Never put gameplay/save/economy mutations inside UI button callbacks, and never dirty an entire Canvas every frame with per-frame `text = ...` allocations or unnecessary `LayoutRebuilder` calls.

## Decisions

- **Split Static vs Dynamic Canvases:** Isolate frequently animating elements (damage numbers, progress bars, timers) into a child sub-`Canvas` so dirty vertices do not force the whole screen canvas to rebuild.
- **Raycast Hygiene:** Disable `Raycast Target` on all decorative `Image` and `TMP_Text` widgets; keep `GraphicRaycaster` focused only on interactive targets.
- **Zero-GC Text & Lists:** Update `TMP_Text` only when values change using `SetText("x{0}", count)` (avoid string concat in `Update`). Pool/recycle dynamic scroll list items rather than calling `Instantiate`/`Destroy` repeatedly.
- **SafeArea & Input Gating:** Place interactive HUD/buttons inside SafeArea (full-bleed backgrounds stay outside); ensure modal popups block underlying world/HUD clicks cleanly through the `EventSystem`.

### C# Pattern (WRONG vs RIGHT)

```csharp
// WRONG: Rebuilds Canvas + allocates string every frame in Update
void Update() { coinLabel.text = _coins.ToString(); }

// RIGHT: Event-driven dirty update with zero-GC TMP_Text.SetText
public void RenderCoins(int coins) {
    if (_renderedCoins == coins) return;
    _renderedCoins = coins;
    coinLabel.SetText("{0}", coins);
}
```

## Verification

- Test panel reopen, dynamic list refresh, and multi-aspect SafeArea framing (16:9, 19.5:9, 4:3).
- Run `dreamy-kit harness architecture-lint` and inspect Unity Profiler UI Canvas rebuilds when optimizing.

## References

- `unity-ui-responsive` — SafeArea, anchor, and multi-aspect layout verification.
- `unity-ui-reskin` — screenshot-driven visual restyling & TMP material presets.
- `dreamy-ui` — `UIPanel`/`PanelManager` MVP ownership when `com.dreamy.ui` is installed.
