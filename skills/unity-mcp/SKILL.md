---
name: unity-mcp
description: Use Unity MCP or editor bridge tools safely for stateful scene, prefab, asset, console and test operations without treating tool availability as blanket approval.
---

# Unity MCP

## Scope

Use when inspecting or mutating live Unity Editor state (scenes, prefabs, ScriptableObjects, Console, Test Runner, serialized properties) through MCP (`CoplayDev/unity-mcp`, `IvanMurzak/Unity-MCP`, or `ai-game-developer`). Skip for pure C# logic or static checks where `dreamy-kit harness` suffices.
**Hard gate:** Tool availability is NOT approval. Always verify target project path, active scene/prefab stage, dirty state, and Console baseline before mutating anything; stop for approval before destructive deletes, broad reimports, or GUID regeneration.

## Decisions

- **Stateful Mutation Protocol:** `1. Verify target project & open scene/prefab -> 2. Capture baseline snapshot & Console -> 3. Mutate one narrow target -> 4. Save ONLY intended asset/scene -> 5. Refresh/compile & read Console -> 6. Capture after snapshot`.
- **Degraded Fallback:** If no Unity MCP server is connected, fall back to `dreamy-kit harness` static/batchmode checks and explicitly report missing live Editor evidence (never silently skip or fabricate).
- **Prefab & UI SafeArea Ownership:** Never blindly apply all prefab overrides or mutate a source prefab when only a variant/instance placement is requested. When creating full-screen, panel, popup, overlay, or HUD prefabs via MCP, wire the project's SafeArea container (full-bleed backgrounds remain outside SafeArea).
- **Lockfile Awareness:** When `Temp/UnityLockfile` exists, prefer Unity MCP / `console-tail` instead of spawning batchmode.

## Verification

- Compare before/after snapshots, saved asset references, Console error delta, and `git diff` on `.meta`/`.prefab`/`.unity`.
- Claim only state directly observed in MCP tool outputs.

## References

- `references/stateful-editor-ops.md` — narrow stateful mutation checklist & recovery steps.
- Pair with `unity-scene-prefab`, `unity-serialization`, or `unity-ui-responsive` for domain mutation rules.
