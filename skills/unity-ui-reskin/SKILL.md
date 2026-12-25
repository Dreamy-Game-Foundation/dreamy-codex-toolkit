---
name: unity-ui-reskin
description: Restyle Unity uGUI prefabs from screenshots or art, replace TMP fonts/outline materials and repair adaptive anchors while preserving nested prefabs and bindings.
---

# Unity UI Reskin

## Scope

Use when rebuilding or restyling a Canvas-based uGUI panel, popup, HUD, or widget from screenshots/supplied art (sprites, TMP fonts, outline presets, adaptive anchors). Route pure navigation/presenter logic to `dreamy-ui` and standalone responsive repairs to `unity-ui-responsive`.
**Hard gate:** Keep reskin work strictly inside the View layer. Preserve `.meta` GUIDs, nested prefab ownership, button/event bindings, state indicators, and excluded subtrees; never flatten interactive UI into a static screenshot or alter shared global font/material assets for one panel.

## Decisions

- **Prefab & Scaler Authority:** Modify existing serialized panels/prefabs directly (prefer authored prefabs over runtime UI construction). Respect existing `CanvasScaler` (new mobile canvas default: Scale With Screen Size, 1080x1920 portrait / 1920x1080 landscape, Match 0.5) and `SafeArea` owner (interactive content inside SafeArea; full-bleed background outside).
- **Sprite Mode Discipline:** Default to `Simple` preserving aspect ratio. Use `Sliced` only after verifying borders and a continuous stretchable center (frames/bars) — never blindly slice icons or illustrations.
- **TMP Fonts & Presets:** Select a compatible `TMP_FontAsset` and persistent outline/shadow material preset tied to the exact same font atlas (never assign unsaved runtime material instances).
- **Animation & Raycast Safety:** Isolate animated scale/tween targets from `LayoutGroup` containers so layout rebuilds and tweens do not fight. Disable `Raycast Target` on purely decorative images/text.
- **Clone / Reference Fidelity:** Compare baseline resolution renders first, fix visible diffs, then verify multiple aspect ratios and SafeArea insets; never invent hidden functionality not wired in code.

## Verification

- Inspect actual rendered output against reference (text clipping, borders, overlap, aspect ratios, SafeArea).
- Verify saved serialized bindings, zero missing scripts, Console delta, and excluded-asset preservation.
- Separate geometric bounds checks from rendered visual checks and PlayMode interaction checks.

## References

- `references/adaptive-layout.md` — anchor/scaler ownership, container & layout isolation decisions.
- `references/tmp-materials.md` — TMP font replacement and persistent atlas-bound outline presets.
- `references/visual-verification.md` — rendered evidence, aspect matrix, and regression checks.
