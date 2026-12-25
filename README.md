# Dreamy Codex Toolkit

[![Version](https://img.shields.io/badge/version-0.1.0--alpha.4-blue.svg)](toolkit.json)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Node: >=20](https://img.shields.io/badge/node-%3E%3D20-green.svg)](package.json)

**Dreamy Codex Toolkit** is a standardized AI agent, skill, memory, and verification harness toolkit designed for **Senior Unity & Dreamy Ecosystem** development across **OpenAI Codex**, **Claude Code**, and **Google Antigravity** (`--runtime codex|claude|antigravity|all`; defaults to `codex` for backward compatibility). Adapters, installers, hooks, plugin exporters, and static harness checks are fixture- and E2E-tested; live native hook delivery in each app and real Unity Editor runs remain separate acceptance gates.

`toolkit.json` serves as the canonical source of truth for versioning, maturity, presets, modules, rules, skills, and harness metadata.

<!-- DREAMY-CATALOG:START -->
Catalog: **95 skills, 15 agent templates, 50 rules, 10 modules, 11 presets and 210 eval cases**. Counts describe the catalog, not measured model success.
<!-- DREAMY-CATALOG:END -->

For responsive uGUI prefab changes, use experimental [`unity-ui-responsive`](skills/unity-ui-responsive/SKILL.md) in `unity-core`; see the [Vietnamese guide and validation limits](docs/unity-ui-responsive.vi.md). SafeArea contains interactive content while full-bleed backgrounds remain outside.

For screenshot-based checks with existing editor/browser/device tools, see [Visual review](docs/visual-review.md). Temporary-image cleanup is an explicit project setup step.

Current prerelease: **0.1.0-alpha.4** (GitHub prerelease; no npm registry publication). For a pinned install after the release is available:

```bash
npm install --global https://github.com/Dreamy-Game-Foundation/dreamy-codex-toolkit/releases/download/v0.1.0-alpha.4/dreamy-codex-toolkit-0.1.0-alpha.4.tgz
dreamy-kit --help
# Then explicitly install/update the intended global or project target.
```

For clone or original game slices, use the experimental [`game-vibe-workflow`](skills/gameplay/game-vibe-workflow/SKILL.md) in `unity-core`. It supports AI, existing and procedural assets, with optional REA investigation (`off` / `auto` / `required`); see the [Vietnamese usage guide](docs/game-vibe-workflow.vi.md). REA is not installed or required by the toolkit.

For requested asset extraction from a supplied APK/XAPK or Unity build, use experimental [`game-asset-extraction`](skills/gameplay/game-asset-extraction/SKILL.md), standalone or from the vibe workflow. It includes source-preserving helpers and hash receipts; see the [Vietnamese extraction guide](docs/game-asset-extraction.vi.md). UnityPy/AssetRipper are optional task-local tools, and exported assets do not establish a runnable game.

For a dedicated Unity clone workflow combining REA findings, AssetRipper recovery and target-project fidelity, use experimental [`game-clone`](skills/gameplay/game-clone/SKILL.md), also in `unity-core`. It reuses the two workflows above and preserves plan-only, slice, whole-game and tool-mode choices; see the [Vietnamese clone guide](docs/game-clone.vi.md). Tool setup and real-game verification remain separate tasks.

For existing gameplay or UI interaction polish, use experimental [`game-polish`](skills/production/game-polish/SKILL.md) in `production`: diagnose responsiveness, impact, readability and rhythm, tune scoped changes and compare evidence. See the [Vietnamese guide](docs/game-polish.vi.md) and [validation limits](docs/evidence/game-polish-validation.json).

For editable 2D/3D Unity effects, use experimental [`unity-vfx-authoring`](skills/unity-vfx-authoring/SKILL.md) in `unity-core`: brief, technique/asset selection, prefab authoring, preview and lifecycle/performance evidence. It supports Particle System, sprites, mesh/trails and capability-gated VFX Graph without requiring a new provider or package. See the [Vietnamese guide](docs/unity-vfx-authoring.vi.md) and [validation scope](docs/evidence/unity-vfx-authoring-validation.json).

For shader creation, debugging or optimization, use experimental [`unity-shader`](skills/unity-shader/SKILL.md) in `unity-rendering` (`unity-full` / `dreamy-full`): visual matching, version-bound HLSL/Graph authoring, pass contracts and separate shader/render/player/device evidence. See the [Vietnamese guide](docs/unity-shader.vi.md).

Current readiness and next steps:

- [Tổng hợp tính năng, bản sửa và trạng thái đã nghiệm thu](docs/toolkit-evolution-implementation.md#feature-and-fix-inventory--23-october-2026)
- [Báo cáo lab và kết quả native hooks](docs/toolkit-acceptance-lab-report.vi.md)
- [Prompt test sẵn và kết quả mong đợi](docs/toolkit-evolution-test-prompts.vi.md)
- [Local hooks, project lessons and skill evolution](docs/toolkit-evolution.md)
- [Evolution implementation and acceptance status](docs/toolkit-evolution-implementation.md)
- [Các bước chủ dự án cần thực hiện](docs/toolkit-evolution-handoff.vi.md)
- [ECC / Superpowers evolution plan](docs/plans/DREAMY_TOOLKIT_ECC_SUPERPOWERS_EVOLUTION_PLAN.md)
- [Toolkit assessment](docs/toolkit-assessment-2026-08-15.md)
- [Comparison with The1 Unity Claude Agents](docs/toolkit-comparison-the1.md)
- [Completion plan](docs/toolkit-completion-plan.md)
- [Benchmark plan](docs/toolkit-benchmark-plan.md)
- [Dogfood protocol](docs/dogfood-protocol.md)

The eval command validates catalog structure and deliberately emits no semantic pass score. The separate benchmark runner executes a configured agent command and stores treatment-level artifacts. Unity harness operations use local batchmode when `DREAMY_UNITY_PATH` is configured and otherwise report `degraded`; no tested Unity matrix is claimed yet.

---

## ⚡ 1-Click Copy & Paste Installation

Choose your installation scope below and run in your terminal:

### 🌐 Global System User Profile Installation (For All Projects on Machine)
*Installs Dreamy agents and skills globally into `~/.codex/` and `~/.agents/skills/`. No Unity manifest warning required.*

- **Via npm (Recommended)**:
  ```bash
  npm install --global https://github.com/Dreamy-Game-Foundation/dreamy-codex-toolkit/archive/refs/heads/main.tar.gz && dreamy-kit install --target global
  ```

- **Via 1-Line Script (macOS / Linux)**:
  ```bash
  curl -fsSL https://raw.githubusercontent.com/Dreamy-Game-Foundation/dreamy-codex-toolkit/main/scripts/install.sh | bash -s global
  ```

- **Via 1-Line Script (Windows PowerShell)**:
  ```powershell
  & ([scriptblock]::Create((iwr -useb https://raw.githubusercontent.com/Dreamy-Game-Foundation/dreamy-codex-toolkit/main/scripts/install.ps1))) -Target global
  ```

---

### 📁 Single Unity Project Installation (For Current Directory)
*Open terminal inside your specific Unity project folder and run:*

- **Via npm (Recommended)**:
  ```bash
  npm install --global https://github.com/Dreamy-Game-Foundation/dreamy-codex-toolkit/archive/refs/heads/main.tar.gz && dreamy-kit install
  ```

- **Via npx (No Global CLI Install)**:
  ```bash
  npx --yes github:Dreamy-Game-Foundation/dreamy-codex-toolkit#main install
  ```

- **Via 1-Line Script (macOS / Linux)**:
  ```bash
  curl -fsSL https://raw.githubusercontent.com/Dreamy-Game-Foundation/dreamy-codex-toolkit/main/scripts/install.sh | bash
  ```

- **Via 1-Line Script (Windows PowerShell)**:
  ```powershell
  iwr -useb https://raw.githubusercontent.com/Dreamy-Game-Foundation/dreamy-codex-toolkit/main/scripts/install.ps1 | iex
  ```

---

## 📋 Table of Contents

- [⚡ 1-Click Copy & Paste Installation](#-1-click-copy--paste-installation)
- [✨ Key Features](#-key-features)
- [📦 Architecture & Concepts](#-architecture--concepts)
- [⚙️ Prerequisites](#️-prerequisites)
- [🚀 Installation Guide](#-installation-guide)
  - [1. Global User Profile Installation (`--target global`)](#1-global-user-profile-installation---target-global)
  - [2. Current Project Installation](#2-current-project-installation)
  - [3. Interactive Setup Wizard](#3-interactive-setup-wizard)
  - [4. Local Repository Clone (Development)](#4-local-repository-clone-development)
- [🗑️ Uninstallation & Global Purge](#️-uninstallation--global-purge)
  - [Local Project Uninstall](#local-project-uninstall)
  - [Global Toolkit Purge](#global-toolkit-purge)
- [⚙️ Configuration & Presets](#️-configuration--presets)
- [🛠️ CLI Reference (`dreamy-kit`)](#️-cli-reference-dreamy-kit)
- [🤖 Agents & Skills Ecosystem](#-agents--skills-ecosystem)
- [🔄 Maintenance & Diagnostics](#-maintenance--diagnostics)
- [🧪 Development & Testing](#-development--testing)

---

## ✨ Key Features

- **Professional Terminal Output**: Clean, human-readable CLI logs with emojis and status checks by default (use `--json` for machine JSON output).
- **Dual Target Scopes**: Install globally into your user profile (`~/.codex/`) for all projects or locally into a specific Unity project.
- **Default Current Directory (`.`)**: All project commands work in the current terminal directory without typing or modifying path arguments.
- **Non-Destructive Managed Block**: Modifies only the Dreamy-managed `AGENTS.md` block using SHA256 block ownership checks and explicit delimiter markers.
- **Native Codex Agent Templates**: Installs specialized `.toml` agent prompts into `.codex/agents/`.
- **Modular Presets & Skill Discovery**: Automatically filters skills based on installed `com.dreamy.*` Unity packages.
- **Global Purge Capability**: Single command `dreamy-kit purge` to completely clean global user profile assets.
- **Opt-in Project Hooks**: Off/minimal/standard/strict profiles, native trust/discovery diagnostics, ownership-preserving installation and transaction recovery. Minimal SessionStart, Interrupt and PreCompact were observed in an Extension session.
- **Native Bash Failure Observations**: Optional Codex 0.163.0 adapter correlates bounded transcript metadata when native output omits exit status. Native retest recorded one sanitized failure; the adapter remains off by default.
- **Task Checkpoints and Verification**: Session-bound checkpoints, source fingerprints, cancellation, fixed verification commands and receipts; standard Stop allows at most one continuation per task/source.
- **Evidence-backed Local Learning**: Scoped lessons require matching failure and fresh successful verification; bounded lexical recall filters stale evidence and deduplicates per session.
- **Gated Skill Drafting**: Generate candidates locally without model calls, prepare positive/negative/conflict cases and require reviewed behavioral evidence before explicit project promotion.
- **Context Budgets**: Inventory actual installed skills, measure bytes without inventing token counts, and use compact skill entries/references on demand.
- **Portable CI and Acceptance Lab**: Explicit test discovery, portable npm invocation, source-bound pack/release evidence, Linux/Windows × Node 20/22 checks and a reproducible isolated consumer lab.

These features remain **alpha/experimental**. Native standard/strict enforcement, automatic checkpoint injection/replay, broad skill quality, Unity Editor/build/device checks and multi-day rollout remain separate acceptance gates. Installing skills globally does not install project hooks. See the [complete feature/fix inventory](docs/toolkit-evolution-implementation.md#feature-and-fix-inventory--23-october-2026).

---

## 📦 Architecture & Concepts

```text
dreamy-codex-toolkit/
├── toolkit.json                  # Canonical toolkit manifest & source of truth
├── package.json                  # npm package definition (exports `dreamy-kit` bin)
├── agents/codex/*.toml           # Codex agent prompt definitions
├── compatibility/               # Unity & Dreamy package compatibility registries
├── docs/                         # Specifications and installation guides
├── harness/                      # Evidence collector and execution harness
├── modules/                      # Modular groupings of skills, rules, and agents
├── presets/                      # Target configuration bundles
├── rules/                        # Core architecture & safety rules catalog
├── schemas/                      # JSON Schema definitions
├── scripts/                      # 1-line installation scripts (sh, ps1, bat)
├── skills/                       # Domain skills
└── src/cli.js                    # Toolkit CLI entry point (`dreamy-kit`)
```

---

## ⚙️ Prerequisites

- **Node.js**: `v20.0.0` or newer
- **npm**: `v9.0.0` or newer
- **Git**: Installed and accessible in PATH

---

## 🚀 Installation Guide

### 1. Global User Profile Installation (`--target global`)

Installs Dreamy Codex agents into `~/.codex/agents/` and skills into `~/.agents/skills/`. This makes all agents and skills globally active for your AI coding assistant in every project.

```bash
# Via npm
npm install --global https://github.com/Dreamy-Game-Foundation/dreamy-codex-toolkit/archive/refs/heads/main.tar.gz && dreamy-kit install --target global

# Via 1-line bash script (macOS/Linux)
curl -fsSL https://raw.githubusercontent.com/Dreamy-Game-Foundation/dreamy-codex-toolkit/main/scripts/install.sh | bash -s global
```

---

### 2. Current Project Installation

Installs Dreamy Codex agents and skills into the current Unity project directory (`./.codex/agents` and `./.agents/skills`), updating the local `AGENTS.md`.

```bash
# Via npm
npm install --global https://github.com/Dreamy-Game-Foundation/dreamy-codex-toolkit/archive/refs/heads/main.tar.gz && dreamy-kit install

# Via npx
npx --yes github:Dreamy-Game-Foundation/dreamy-codex-toolkit#main install
```

---

### 3. Interactive Setup Wizard

Run `dreamy-kit` or `npx` with zero arguments to launch the interactive prompt:

```bash
dreamy-kit
```

---

### 4. Local Repository Clone (Development)

```bash
git clone https://github.com/Dreamy-Game-Foundation/dreamy-codex-toolkit.git
cd dreamy-codex-toolkit
npm test
node src/cli.js install
```

---

## 🗑️ Uninstallation & Global Purge

### Local Project Uninstall

To remove managed Dreamy blocks and agents from the current Unity project folder:

```bash
dreamy-kit uninstall
```

If a previous alpha install left a Dreamy marker without state, review `AGENTS.md` and then run:

```bash
dreamy-kit uninstall --force
```

---

### Global Toolkit Purge

To completely purge all Dreamy managed files from your global user profile (`~/.codex` and `~/.agents`), including stale alpha-era agents and skills:

```bash
dreamy-kit purge
```

---

## ⚙️ Configuration & Presets

### Presets Reference

| Preset Name | Target Use Case | Included Capabilities |
| :--- | :--- | :--- |
| `core` | Base minimum | Essential foundation rules & core CLI modules |
| `unity-minimal` | Simple Unity project | Essential C# safety rules & basic Unity skills |
| `unity-production` | Commercial Unity project | Advanced Unity optimization, UI, safety & asset rules |
| `unity-full` | Complete Unity setup | Full suite of Unity systems, rendering, gameplay & mobile |
| `interface-design` | Optional UI design | Web, tool and Unity Editor presentation; Geist-inspired defaults, responsive states and commercial asset guidance |
| `dreamy-lean` | Low-quota Dreamy game | Core Unity foundations + auto-filtered `com.dreamy.*` skills only (**~75% less Tier-1 metadata** vs `dreamy-full`) |
| **`dreamy-project`** *(Default)* | Standard Dreamy game | Auto-detects `com.dreamy.*` packages and installs relevant skills |
| `dreamy-production` | Enterprise Dreamy game | Full Dreamy project setup with strict safety & release gates |
| `dreamy-package` | Dreamy UPM package | Tailored for package maintainers, asmdef & API compatibility |
| `dreamy-template` | Boilerplate template | Base configuration for authoring project starters |
| `dreamy-full` | Comprehensive Unity/Dreamy setup | All Unity/Dreamy modules; interface design is a separate opt-in bundle |

The experimental `interface-design` preset includes `frontend-design`, `tool-ui-design` and `unity-editor-ui`. Their default visual direction takes inspiration from Geist while preserving existing brands, frameworks and native editor behavior. Shared references cover icon/font/image provenance and source redistribution. Install with `node src/cli.js install --target /path/to/project --preset interface-design` (or `--target global`). Preview with `--dry-run`: presets select the managed skill set rather than adding to the previous preset, so use a separate target if retaining another installation unchanged. Existing Unity presets keep their context budgets. This is a skill bundle, not a UI framework or proof of visual/Unity compatibility. See the [implementation plan and verification limits](docs/plans/UI_DESIGN_SKILLS_PLAN.vi.md).

---

## 🛠️ CLI Reference (`dreamy-kit`)

Commands default to the current directory unless `--target global` is specified. Output is clean, human-readable terminal text with copyable command blocks. Add `--json` for machine JSON output.

| Subcommand | Description | Key Options |
| :--- | :--- | :--- |
| `setup` / `init` | Interactive step-by-step setup wizard | *(None)* |
| `harness` | Runs evidence harness operations and preserves harness exit codes | `[operation] [target]`, `--target PATH` |
| `install` | Installs agents, path-scoped rules, skills, and `AGENTS.md`/`CLAUDE.md` block | `--target PATH\|global`, `--preset NAME`, `--runtime codex\|claude\|antigravity\|all`, `--hooks off\|minimal\|standard\|strict`, `--dry-run`, `--json` |
| `update` | Refreshes managed assets across installed runtimes | `--target PATH\|global`, `--runtime ...`, `--force`, `--backup`, `--dry-run`, `--json` |
| `uninstall` | Removes owned files (ref-counted when multiple runtimes share `.agents/skills` & `AGENTS.md`) | `--target PATH\|global`, `--runtime ...`, `--force`, `--dry-run`, `--json` |
| **`purge`** | **Purges known global Dreamy managed assets** | `--runtime ...`, `--dry-run`, `--json` |
| `index` | Zero-LLM-call static Unity/Dreamy architecture & live `com.dreamy.*` API indexer (`.dreamy/project-map.md` + `.dreamy/dreamy-api-surface.md`) | `--target PATH`, `--json` |
| `remember` / `decisions` | Git-friendly JSONL architectural decision & convention memory (`.dreamy/decisions.jsonl`) | `--kind adr\|gotcha\|convention\|api`, `--scope PATH`, `--summary TEXT`, `--files a,b` |
| `learn` | 1-command fast learning: records failure, saves candidate lesson, tracks recurrence, and optionally verifies | `--trigger TEXT`, `--action TEXT`, `--files a,b`, `--verify validate\|static-unity\|unit\|unity` |
| `export-plugin` | Exports self-contained native Claude Code (`.claude-plugin/plugin.json`) or Antigravity (`plugin.json` + root `hooks.json`) plugin bundle | `--runtime claude\|antigravity`, `--preset NAME`, `--out PATH`, `--with-unity-mcp`, `--dry-run` |
| `mcp` | Non-destructive opt-in MCP server config (`status`, `configure`, `remove`) | `--runtime claude\|antigravity\|codex`, `--target PATH\|global`, `--url URL \| --command CMD` |
| `migrate` | Non-destructive marker migration (`DREAMY-CODEX` → `DREAMY-TOOLKIT`) | `--target PATH`, `--dry-run`, `--json` |
| `doctor` | Runs diagnostic health checks | `--target PATH\|global`, `--json`, `--fix` |
| `detect` | Inspects Unity engine & `com.dreamy.*` packages | `--target PATH`, `--json` |
| `validate` | Validates schemas, rules, and acceptance tests | *(None)* |
| `list` | Catalogs presets, modules, rules, and skills | `--resolved`, `--target PATH\|global`, `--preset NAME` |
| `eval` | JSON-Schema validates the eval catalog without semantic pass claims | `--runner catalog` |
| `context report` | Inventories preset or actual managed skills; reports bytes, tokens null when unmeasured | `--target PATH`, `--preset NAME`, `--json` |
| `hooks configure` | Installs/updates/removes opt-in owned project hooks | `--target PATH`, `--profile off\|minimal\|standard\|strict`, `--input policy.json`, `--record-receipts`, `--disabled ID`, `--dry-run` |
| `hooks doctor` / `probe` / `smoke` | Local checks, native discovery/trust and fixture or native SessionStart smoke | `--target PATH`, `--native` (smoke), `--json` |
| `hooks recover` | Recovers an interrupted owned hook transaction | `--target PATH`, `--json` |
| `task checkpoint` | Writes a checkpoint via validated JSON input; not a top-level `checkpoint` command | `--session NATIVE_ID`, `--input task.json`, `--target PATH` |
| `task verify` | Runs a fixed validate/unit/pack/unity check and stores receipt/log hashes | `--command ID`, `--input task.json`, `--target PATH` |
| `lessons list/show/record/verify/recall/explain/forget/prune/export` | Manages scoped observations, verified local lessons and bounded recall | See [operating guide](docs/toolkit-evolution.md#project-lessons) for action-specific options |
| `skills draft/propose/prepare-evaluation/revise/promote` | Creates candidates, prepares cases and explicitly promotes evaluated skills | See [operating guide](docs/toolkit-evolution.md#skill-evolution); `--dry-run` only for promote |
| `rollout snapshot` | Records runtime/policy cohort and distinct UTC observation days without model calls | `--target PATH`, `--json` |

Evolution commands target a project, not `--target global`. Native trust review is separate from configuration. Benchmark execution uses the scripts and explicit authorization described in the [operating guide](docs/toolkit-evolution.md#ci-and-benchmark).

---

## 🤖 Agents & Skills Ecosystem

### Codex Agents

| Agent | Responsibility |
|---|---|
| `dreamy_project_analyst` | Read-only project capability profile and routing preflight |
| `dreamy_plan` | Repository-aware implementation plans |
| `dreamy_architect` | Ownership, dependency, data and lifecycle decisions |
| `dreamy_unity_developer` | Gameplay, UI wiring and Unity C# implementation |
| `dreamy_unity_editor` | Safe scene, prefab and Editor state mutation |
| `dreamy_mcp_operator` | Unity MCP/editor bridge inspection, narrow state mutation and degraded fallback |
| `dreamy_debugger` | Evidence-driven root-cause diagnosis and fixes |
| `dreamy_tester` | Test-layer selection, fixtures and execution |
| `dreamy_code_reviewer` | Correctness, safety and regression review |
| `dreamy_performance_engineer` | Profile-driven CPU/GPU/memory/mobile optimization |
| `dreamy_build_engineer` | Unity, Android, iOS and CI build work |
| `dreamy_package_maintainer` | UPM manifests, asmdefs and compatibility truth |
| `dreamy_release_validator` | Release gates and evidence validation |
| `dreamy_docs_manager` | README, architecture, install and source-grounded docs |
| `dreamy_skill_author` | Skill and reference creation/maintenance |

---

## 🔄 Maintenance & Diagnostics

### Diagnostics (`doctor`)

```bash
dreamy-kit doctor
dreamy-kit doctor --target global
```

### Updating Managed Installs

```bash
dreamy-kit update
dreamy-kit update --target global
```

---

## 🧪 Development & Testing

Run developer tests inside the repository directory:

```bash
cd /path/to/dreamy-codex-toolkit
npm test
```

---

## 📄 License & Documentation

- **License**: MIT License - see [LICENSE](LICENSE).
- **Master Plan**: See [`docs/plans/DREAMY_CODEX_TOOLKIT_MASTER_PLAN.md`](docs/plans/DREAMY_CODEX_TOOLKIT_MASTER_PLAN.md).
- **Installation Doc**: See [`docs/installation.md`](docs/installation.md).

Project bootstrap installs `Tools/dreamy-kit` (Windows: `Tools\dreamy-kit.cmd`), a bundled CLI/harness runtime and a short workflow. Lessons/checkpoints work through explicit CLI commands with hooks off by default. See [installation and readiness](docs/installation.md) for project/global setup, hook profiles, doctor, update and uninstall retention.
