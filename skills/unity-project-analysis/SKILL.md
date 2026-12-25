---
name: unity-project-analysis
description: Inspect unfamiliar Unity projects read-only before planning, routing, migration or architecture work to produce an evidence-backed capability profile.
---

# Unity Project Analysis

## Scope

Use when onboarding an unfamiliar Unity repository or selecting presets, skills, agents, or harness checks. Skip if the profile/map was already generated at the same commit with unchanged inputs.
**Hard gate:** Strictly **read-only** — never mutate `AGENTS.md`, `CLAUDE.md`, manifests, scenes, or assets during analysis. Classify every field honestly as `observed`, `inferred`, `unknown`, `drift`, or `unsupported`.

## Decisions

- **Run Zero-Quota Tools First:** Execute `dreamy-kit index` (emits `.dreamy/project-map.md` + `.dreamy/dreamy-api-surface.md` in <0.5s with 0 LLM calls) and `dreamy-kit harness project-inspect` before manual file grepping.
- **Verify Core Inputs Separately:** Inspect `ProjectSettings/ProjectVersion.txt`, `Packages/manifest.json` (declared) vs `Packages/packages-lock.json` (resolved), `*.asmdef` Runtime/Editor/Test boundaries, and `GraphicsSettings.asset` (active render pipeline asset, not just package presence).
- **Installed Package Source Wins:** For `com.dreamy.*`, check installed source (`Packages/com.dreamy.*` / `Library/PackageCache/com.dreamy.*@*`) alongside `compatibility/dreamy-packages.json` baseline & drift warnings.
- **Blockers First:** Flag Runtime→Editor asmdef violations, missing lockfile, or missing `.meta`/duplicate GUIDs before recommending feature work.

## Verification

- Every capability claim cites an inspected file path or harness JSON output.
- Declared vs resolved package versions and unknown/unsupported capabilities remain explicit.

## References

- `references/capability-profile.md` — structured profile fields & evidence rules.
- `compatibility/dreamy-packages.json` & `schemas/project-profile.schema.json`.
