# Changelog

## Unreleased

- Added full multi-runtime integration for **Claude Code** and **Google Antigravity** alongside **OpenAI Codex** (`--runtime codex|claude|antigravity|all`, defaulting to `codex`): canonical agent compiler (`.claude/agents/*.md` with `writePolicy`-derived tools; Antigravity `dreamy-specialists` skill), path-scoped `.claude/rules/dreamy-*.md` and `<24 KB` `.agents/rules/dreamy-core.md`, ref-counted multi-runtime coexistence/uninstall, native plugin export (`export-plugin`), opt-in MCP helper (`mcp`), multi-runtime benchmark adapters (`claude-exec.mjs`, `antigravity-exec.mjs`), and non-destructive `migrate` command (`DREAMY-CODEX` → `DREAMY-TOOLKIT`) with schema `$id` aliases.
- Refactored hooks onto a canonical Event/Action IR with Codex, Claude Code (`PostToolUseFailure`, `.claude/settings.json`), and Antigravity (strict protojson, Flat/Grouped `.agents/hooks.json`) adapters, cross-runtime `.meta`/GUID guards, `hooks probe --runtime ...`, and fixed empty-config cleanup on uninstall when no prior user hook file existed.
- Hardened `harness/dreamy-harness` with `Temp/UnityLockfile` guard (`recommendedBridge: "unity-mcp"`), `--out-dir`, and 5 new Unity checks: `meta-integrity`, `serialized-diff`, `csharp-editor-leak`, `architecture-lint`, `static-unity` (also wired into `task verify --command static-unity`), and read-only `console-tail`.
- Added zero-LLM-call project memory and fast learning: `dreamy-kit index` (`.dreamy/project-map.md` <2.5 KB + live `.dreamy/dreamy-api-surface.md` <3.5 KB scanning `Packages/com.dreamy.*` and `Library/PackageCache/com.dreamy.*` with "Installed Package Source Wins"), `remember`/`decisions` (`.dreamy/decisions.jsonl`), 1-command `learn`, recurrence-based `skills suggest`, and bounded `<300 B` auto-recall on Claude `PostToolUseFailure`.
- Compacted all 16 Dreamy skills and 15 core Unity/third-party skills into `compact-workflow` with Senior Unity 6 C# `WRONG vs RIGHT` idioms, verified `references/api-contract.md` cards, `vertical-slice-blueprint.md`, `unity6-senior-idioms.md`, eliminated all context size advisories (`7 -> 0`), and added the low-quota `dreamy-lean` preset.
- Replaced single-line frontmatter regexes with a YAML frontmatter parser (`src/core/frontmatter.mjs`) supporting multiline block scalars and trimmed author-only benchmarks/plans out of bundled consumer `cli-runtime`. Live native hook delivery and real Unity Editor runs remain separate acceptance gates.

- Reworked `unity-shader` as an experimental author/debug/optimize workflow with visual matching, version-bound pipeline/pass inspection, Shader Graph/Custom Function guidance, variant/device evidence boundaries, a brief template and 16 catalog specifications. Keeps the existing rendering module and preset scope; catalog validation is separate from Unity and semantic acceptance.

- Added the experimental, client-independent `visual-review` skill for real screenshots on visual tasks, with a standalone ignored image store, opt-in source-bound commit cleanup and regression coverage. Installation does not enable cleanup; real capture/client acceptance remains separate.

- Fixed consumer receipt freshness to include implicit Unity inspection inputs, checker/schema/compatibility sources, and compile/test project inputs and Editor configuration. Old consumer receipts remain stored but require fresh verification before lesson reuse.
- Fixed doctor command suggestions so ordinary warnings or ownership drift never automatically recommend forced uninstall; suggested commands preserve the inspected target and use dry-run reconciliation.
- Added read-only `lessons explain` using the same eligibility and recall selection logic, including source/context/log/applicability/query/budget/session reasons.
- Excluded local toolkit metadata and knowledge from project assembly inspection; staged matching checker inputs in hook runtimes without granting native trust.
- Generated README/eval counts from canonical catalogs and added a validation gate against documentation drift.

- Install/setup/update now provide portable project and global entrypoints, a self-contained CLI/harness snapshot with production dependencies, and a short agent workflow; missing/old Node has actionable guidance.
- Kept managed AGENTS.md thin and moved lessons/checkpoint/harness instructions to the installed workflow. Existing project knowledge/evidence/checkpoints remain after normal uninstall.
- Added explicit setup/install/update hook profile selection (new install default off), preservation of existing policy and foreign config, and separate doctor diagnostics for CLI, stores, static harness, Unity setup, native discovery/trust and delivery limitations. No trust bypass, background model calls, transcript adapter opt-in or automatic promotion.
- Added workflow/runtime ownership hashes and collision/drift checks, plus agent/skill checksums for new installs. Normal global uninstall now removes recorded ownership rather than all matching catalog names.
- Added portable consumer lifecycle/smoke coverage and packed-install checks after removing the original npm source location. Experimental maturity and native/semantic acceptance are unchanged.

- Strengthened clone intake in `game-vibe-workflow`/`game-clone`: per-feature/state image and video research, inspected-media coverage, indexed feature plans and reusable source/plan templates. Missing video, version conflicts and unimplemented functions remain explicit gaps; catalog specifications do not establish exhaustive research or semantic pass.

- Added experimental `unity-vfx-authoring` in `unity-core` for editable 2D/3D effects: technique routing, art/texture preparation, prefab authoring, visual iteration and owned lifecycle/budget verification. Includes templates, versioned Unity sources, routing specifications and installer lifecycle coverage; VFX Graph and device support require separate evidence.

- Added experimental `game-clone` in `unity-core`: a clone-specific contract connecting REA findings and AssetRipper recovery to asset bindings, Dreamy integration and separate fidelity gates. Reuses existing extraction/game workflows, includes routing specifications and installer lifecycle coverage; no third-party tool, game asset or real-game parity claim is included.

- Added an exact-whole-game branch to game-vibe-workflow: complete brief and web/gameplay research before implementation, original state screenshots, per-file asset links, full functional flows with suitable source assets, and explicit notification before interactive Unity/MCP. Applied preparation to Pixel Flow before promotion; fidelity gaps remain open.
- Added metadata-only asset catalog creation/verification with source-object status preservation, source-free regression fixtures and additional routing/anti-fake-service eval specifications. No proprietary game captures/assets or service credentials are included in the toolkit.

- Strengthened game-vibe intake with a detailed task template, player journey/screen contracts, reference/asset roles and a behavior-to-acceptance matrix. Distinguishes an agent pilot from owner-confirmed clone scope; preserves no-build instructions and separate fidelity evidence. Added catalog specifications; semantic behavior remains unproven.
- Added experimental `game-asset-extraction` to `unity-core`, standalone or routed from the vibe workflow: ZIP-family inventory/extraction, optional UnityPy exports, bounded level-JSON decoding and output hash verification.
- Added source-free regression fixtures, Pixel Flow extraction evidence, optional AssetRipper guidance and a Vietnamese usage guide. No game assets or third-party tool binaries are distributed; Unity import/play/build remain separate checks.
- Added experimental `game-vibe-workflow` to `unity-core`: clone/original slices, AI/existing/procedural asset routes, bounded recovery and final-build gates.
- Added optional REA `off`/`auto`/`required` investigation guidance with pinned upstream sources, portable project templates and routing/conflict eval specifications. REA remains an external optional tool; no package, provider or MCP registration is installed.

## 0.1.0-alpha.4 — 2026-10-23

- Synchronized canonical toolkit, npm package, lockfile and README version for a pinned GitHub prerelease. No npm registry publication; experimental behavior stays opt-in.

- Documented the complete feature/fix inventory, project upgrade path, CLI action groups, current native evidence and remaining alpha gates across README and operating/handoff/implementation guides.
- Merged PR #1 as alpha source at `076e60a`; candidate push/PR passed eight CI jobs and merged main passed four jobs. No new stable release, npm publication or toolkit version bump.

- Added an isolated acceptance lab with retained CLI/runner evidence and observed Extension SessionStart, Interrupt and PreCompact trials.
- Added an optional Codex 0.163.0 transcript metadata adapter for missing native Bash exit status, bounded correlation checks and privacy diagnostics; native PostToolUse retest recorded one sanitized failure observation. Default response-only behavior is preserved.

- Recorded the authorized two-turn native smoke: SessionStart completed in 37 ms, 13,915 total tokens, no unexpected tools. Original exact-field grades remain failed; clarified quick-docs observer labels for future prompts without rerunning the model.

- Fixed native smoke/benchmark timing for Codex 0.163.0: SessionStart is deferred until the first user turn. Zero-model smoke explains the deferred result; authorized trials require delivery before accepting results and retain measured usage on delivery failures.

- Added zero-model skill drafting/evaluation preparation, retained promotion report provenance and package-lock-aware lesson eligibility.
- Added a bounded built-in native decision adapter, exact payload authorization plans, replay protection, a two-turn smoke manifest and daily rollout snapshots.
- Added a Vietnamese owner handoff for native trust, benchmark authorization, Unity readiness and rollout; no additional model calls are enabled by default.

- Fixed portable unit-test discovery and npm packaging invocation for the Linux/Windows CI matrix.
- Bound package release evidence to version, source fingerprint, run identity and tarball hash; reordered CI gates and uploaded run artifacts.
- Added opt-in project hook profiles, ownership-preserving installation/recovery, quiet local handlers and bounded verification continuation.
- Added project-scoped lessons, fresh verification receipts, lexical recall/deduplication and gated project skill candidates; no background model calls.
- Added context inventory/budget validation, compact authoring pilots and a development evolution benchmark cohort. Native lifecycle and semantic improvements remain unestablished pending external gates.

- Added `unity-ui-reskin` for reference-driven uGUI prefab restyling, adaptive anchors, TMP outline presets and evidence-based visual verification.
- Included the skill in `unity-core` and added routing from Unity UI and Dreamy UI.

## 0.1.0-alpha.3

- Bumped the toolkit package version and synchronized package metadata for the next updateable release.

## 0.1.0-alpha.2

- Repaired native Codex skill paths for project and user installs.
- Added native agent names, sandbox guidance, orchestration docs, and agent coverage validation.
- Added install-state v2, preset module dependency resolution, delta update, and richer doctor diagnostics.
- Added rendering skills, more system/rendering evals, pack smoke, and release/eval artifacts.
- Replaced false semantic eval passes with hash-bound catalog validation and full JSON Schema checks.
- Added machine-readable Unity project profiles, local batchmode harness adapters, and a pinned vertical-slice fixture.
- Added a treatment-aware benchmark command adapter with isolated artifacts and deterministic pilot grading.


## 0.1.0-alpha.1

- Added canonical toolkit maturity metadata.
- Added standard skill authoring docs and template.
- Expanded Dreamy P0 skills.
- Added Unity daily development skills, gameplay skills, mobile system skills, execution agents, harness operations, and deterministic eval seed set.
- Added production-oriented module and preset composition.
