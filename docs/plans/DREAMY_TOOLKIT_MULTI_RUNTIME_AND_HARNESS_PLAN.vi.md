# Kế hoạch Đánh giá, Tối ưu, Bổ sung Toolkit/Harness và Tích hợp Đa Runtime (Codex + Claude Code + Antigravity)

- **Ngày lập kế hoạch:** 2026-12-25 (Asia/Bangkok)
- **Trạng thái:** Audit + Implementation Plan đã chốt quyết định thiết kế (chưa sửa code sản phẩm; không đổi version/maturity trong `toolkit.json`)
- **Baseline canonical:** `toolkit.json` (`0.1.0-alpha.4`, status `alpha`)
- **Nguyên tắc bằng chứng:** Phân tách rõ **Observed/Executed** (đọc source & chạy test thực tế), **Intended Contract** (thiết kế đề xuất), và **Unresolved / External Gate** (cần runtime thật, Unity Editor hoặc model budget để xác nhận).

---

## 1. Tóm tắt điều hành (Executive Summary)

**Dreamy Codex Toolkit** hiện có nền tảng kỹ thuật rất vững cho **OpenAI Codex**: kỷ luật bằng chứng nghiêm ngặt, installer có SHA-256 ownership & rollback, harness XML parser `saxes` chống false-pass, hệ thống verification freshness, lessons/checkpoints và 178 unit/contract tests pass trên Node.js.

Tuy nhiên, để vận hành thực chiến ở quy mô đội ngũ và hỗ trợ **đồng thời Codex, Claude Code và Antigravity** trên cùng dự án Unity, bộ toolkit/harness hiện có **6 nhóm điểm nghẽn cốt lõi**:

1. **Khóa cứng 100% vào Codex ở 4 tầng:** installer (`.codex/agents`, `AGENTS.md`), hook protocol (`codex-adapter.mjs`, `apply_patch`/`Bash`, `hookSpecificOutput`), native probe (`CodexAppServer`), và benchmark adapter (`codex-exec.mjs`).
2. **50 Rules (`rules/`) bị "mồ côi" ở consumer & link gãy trong agent prompts:** `installProject()` không cài `rules/` ra vị trí native; nhiều file `agents/codex/*.toml` trỏ tới `docs/agent-kernel.md` và `rules/core/senior-core.md` — những file không tồn tại ở root dự án Unity consumer.
3. **Hook guards có lỗ hổng đa runtime:** `serialized-risk` chỉ bắt cú pháp `*** Delete File: *.meta` của Codex `apply_patch` (mù hoàn toàn với `rm *.meta` qua shell hay tool `Edit`/`Write`/`write_file`/`edit_file` của Claude & Antigravity); `verify-stop` trả `{ decision: "block" }` sai schema strict protojson của Antigravity.
4. **Harness thiếu guard & static checks quan trọng cho Unity:** chưa kiểm tra `Temp/UnityLockfile` trước khi spawn batchmode (rủi ro đụng Editor đang mở), thiếu static checks giá trị cao không cần Unity (`meta-integrity`, `serialized-diff`, `csharp-editor-leak`), và log tạm rải trong `os.tmpdir()`.
5. **Phình dung lượng cài đặt & context skills:** `.dreamy-codex/cli-runtime` đang copy trùng cả `skills/` (405 KB), `benchmarks/`, `docs/`, `evals/` vào từng dự án Unity; 7 skills vượt ngưỡng 5 KB; 77/95 skills chưa có `evalCases` mapping trực tiếp; `validate-skills.mjs` parse YAML frontmatter bằng regex đơn dòng (vỡ với block scalar `>-` của chuẩn Agent Skills / Antigravity).
6. **Chưa đóng gói chuẩn Plugin cho Claude Code & Antigravity:** cả Claude Code (`.claude-plugin/plugin.json`) và Antigravity (`plugins/<name>/plugin.json`) đều hỗ trợ phân phối trọn gói Skills + Rules + Hooks + MCP config, nhưng toolkit chưa có exporter/adapter cho định dạng này.

**Đề xuất kiến trúc:** Không sao chép mã hay tách repo. Xây dựng lớp **Canonical IR + Runtime Adapter** (`codex`, `claude`, `antigravity`) dùng chung 1 nguồn chuẩn cho **Skills, Agents, Rules, Hooks và Harness**, hỗ trợ cài đơn lẻ hoặc **cài song song nhiều runtime trên cùng 1 dự án Unity** với cơ chế đồng sở hữu an toàn (ref-counting & per-runtime ownership state).

---

## 2. Baseline Đã Quan Sát & Thực Thi (Observed / Executed)

| Thành phần | Quan sát / Thực thi thực tế | Nguồn kiểm chứng |
|---|---|---|
| Canonical catalog | **95 skills** (405.129 byte, TB 4.265 B/skill), **15 agent templates** (36.509 B), **50 rules** (27.254 B), **10 modules**, **10 presets**, **210 eval cases** | `toolkit.json`, `skills/index.json`, `rules/index.json`, `evals/catalog.json` |
| Validation & Unit Tests | `npm test`: **178 tests, 177 pass, 0 fail, 1 skip** (Windows-only PowerShell test) trong 6.72s | Thực thi `npm test` ngày 2026-12-25 |
| Context & Skill sizing | 7 size advisories (>5 KB), lớn nhất `unity-ui-reskin` (7.789 B); 77/95 skills có `evalCases: []`; 9/95 skills có `agents/openai.yaml`; 5 compact pilot drafts đã có nhưng chưa rollout | `scripts/validate-context-budget.mjs`, `skills/index.json` |
| Harness | 14 operations; `saxes` XML parser đã khóa lỗi zero-test/skipped false pass; `compatibility/unity.json.tested` vẫn là `[]` | `harness/dreamy-harness`, `src/lib/unity-test-results.mjs`, `compatibility/unity.json` |
| Installer & Runtime | `src/cli.js` (1.027 dòng) hardcode `.codex/agents`, `.agents/skills`, `AGENTS.md`, `.dreamy-codex`; `src/consumer-install.mjs` copy toàn bộ `package.json.files` vào `.dreamy-codex/cli-runtime` | `src/cli.js`, `src/consumer-install.mjs` |
| Hooks | 5 handlers (`session-context`, `tool-observation`, `checkpoint`, `verify-stop`, `serialized-risk`) dùng trực tiếp payload Codex trong `src/hooks/codex-adapter.mjs`; `hooks/catalog.json` ghi `"runtime": "codex"` | `src/hooks/*`, `hooks/catalog.json`, `hooks/profiles.json` |
| Working tree hiện có | Đang có thay đổi chưa commit của `afk-orchestrator` và `TELEGRAM_TASK_VISUAL_BRIDGE_PLAN.vi.md` — **giữ nguyên, không đụng tới** | `git status --short` |

---

## 3. Đánh Giá Chi Tiết Bộ Toolkit & Harness Hiện Tại

### 3.1. Điểm mạnh cần bảo toàn tuyệt đối
- **Evidence Honesty & Schema Discipline:** 19 JSON Schemas (`ajv`), phân biệt `pass / fail / degraded / not-run`, không chế điểm semantic hay số token khi runtime không cung cấp.
- **Ownership-first Lifecycle:** Quản lý block bằng SHA-256 delimiter trong `AGENTS.md`, `artifactHashes` phát hiện drift/collision, staged install + backup/rollback, transactional journal + `hooks recover`, giữ lại `.dreamy/knowledge`, `.dreamy/checkpoints`, `.dreamy/evidence` khi uninstall.
- **Verification Freshness:** Fingerprint bao gồm cả source files, implicit Unity project inputs (`manifest.json`, `packages-lock.json`, `*.asmdef`), và checker hash — loại bỏ hoàn toàn receipt cũ bị stale.
- **Hook Architecture nhẹ và có trần tài nguyên:** Không gọi model ngầm, fail-open, có `maxInputBytes`, `maxOutputBytes`, `deadlineMs`, `taskContextBytes`, dedupe theo session/epoch.

### 3.2. Các lỗ hổng & điểm yếu cần xử lý (theo mức độ ưu tiên)

| ID | Mức độ | Vấn đề cụ thể (Observed) | Tác động thực tế |
|---|---|---|---|
| **G1** | **P0** | Toàn bộ installer, hooks, agent format và doctor bị khóa vào Codex | Không thể dùng chính thức trên Claude Code hoặc Antigravity; `README.md` phải gắn nhãn reference/experimental |
| **G2** | **P0** | `agents/codex/*.toml` tham chiếu `docs/agent-kernel.md` và `rules/core/senior-core.md`; 50 rules trong `rules/` không được cài vào consumer | Agent trong consumer project đọc đường dẫn không tồn tại; 27 KB tri thức rules bị lãng phí hoặc bỏ qua |
| **G3** | **P0** | `serialized-risk` chỉ check `apply_patch` `*** Delete File: *.meta`; `tool-observation` chỉ hiểu `tool_response.exit_code` | Trên Claude (`Bash`/`Edit`/`Write`) và Antigravity (`run_command`/`write_file`/`edit_file`), guard bảo vệ `.meta` vô hiệu và không ghi nhận failure chuẩn |
| **G4** | **P1** | `harness/dreamy-harness` không check `Temp/UnityLockfile` trước khi chạy batchmode; thiếu static checks (`meta-integrity`, `serialized-diff`, `csharp-editor-leak`); log tạm rác trong `os.tmpdir()` | Dễ gây crash/treo khi dev đang mở Unity Editor; bỏ lỡ các lỗi Unity phổ biến nhất mà đáng lẽ bắt được trong <1 giây không cần mở Editor |
| **G5** | **P1** | `copyRuntime()` chép toàn bộ `package.json.files` (gồm `skills/`, `benchmarks/`, `docs/`, `evals/`) vào `.dreamy-codex/cli-runtime` | Mỗi dự án Unity gánh bản sao trùng lặp nặng nề và nhiều file thừa không cần thiết cho runtime CLI/harness |
| **G6** | **P1** | `scripts/validate-skills.mjs` và `src/cli.js` parse YAML frontmatter bằng regex đơn dòng (`^description:\s*(.+)$`) | Không tương thích chuẩn YAML multiline (`>-` / `|`) của Agent Skills & Antigravity; dễ lỗi khi authoring skill mới |
| **G7** | **P1** | `src/cli.js` monolithic (>1.000 dòng) gom chung arg parsing, managed block, install/update/uninstall, doctor, UI formatting | Rất khó thêm runtime mới sạch sẽ nếu không tách module `src/core/` và `src/runtimes/` trước |
| **G8** | **P2** | 7 skills >5 KB, 77/95 skills chưa có `evalCases` ở index, 5 compact pilots chưa chốt rollout; `compatibility/unity.json.tested` rỗng | Context metadata/body vẫn lớn; chưa có bằng chứng thực nghiệm đa runtime và Unity Editor thật |
| **G9** | **P2** | File plan cũ còn sót ở root repo (`DREAMY_CODEX_TOOLKIT_LEAN_SENIOR_RULES_PLAN (1).md`); `benchmarks/adapters/` mới có `codex-exec.mjs` | Lộn xộn root; chưa đo được chất lượng toolkit trên Claude và Antigravity |

---

## 4. Ma Trận Thiết Kế Tích Hợp Đa Runtime (Codex × Claude Code × Antigravity)

> **Lưu ý về nguồn đặc tả:** Phần Antigravity dựa trên tài liệu chính thức nội bộ (`agy-customizations`: `rules.md`, `skills.md`, `hooks.md`, `plugins.md`, `mcp_servers.md`, `json_configs.md`). Phần Claude Code dựa trên tài liệu chính thức Claude Code (`CLAUDE.md`, `.claude/rules/`, `.claude/skills/`, `.claude/agents/`, `.claude/settings.json`, `.claude-plugin/plugin.json`, `.mcp.json`). Mọi hành vi native delivery trên từng runtime vẫn chỉ được nâng trạng thái acceptance sau khi chạy native probe/smoke thực tế.

### 4.1. So sánh cơ chế bản địa (Native Surfaces)

| Lớp tính năng | OpenAI Codex | Claude Code | Antigravity |
|---|---|---|---|
| **Project Instructions** | `AGENTS.md` (managed block) | `CLAUDE.md` (managed block) | `AGENTS.md` (hoặc `GEMINI.md`; **dùng chung được `AGENTS.md` với Codex!**; cap 24 KB/file, 20k tokens tổng) |
| **Global Instructions** | `~/.codex/AGENTS.md` | `~/.claude/CLAUDE.md` | `~/.gemini/config/AGENTS.md` |
| **Project Skills** | `.agents/skills/<name>/SKILL.md` | `.claude/skills/<name>/SKILL.md` | `.agents/skills/<name>/SKILL.md` (**chia sẻ trực tiếp với Codex!**) hoặc `.agents/skills.json` |
| **Global Skills** | `~/.agents/skills/<name>/SKILL.md` | `~/.claude/skills/<name>/SKILL.md` | `~/.gemini/config/skills/<name>/SKILL.md` (hoặc `~/.gemini/config/skills.json` trỏ vào `~/.agents/skills`) |
| **Modular / Path-Scoped Rules** | Không có path-scoped native → nhúng link/summary gọn trong `AGENTS.md` + runtime copy | `.claude/rules/dreamy-<domain>.md` với YAML frontmatter `paths: [...]` (chỉ nạp khi đụng file khớp glob!) | `.agents/rules/dreamy-*.md` (hoặc `rules/AGENTS.md` trong plugin; tôn trọng cap 24 KB/file) |
| **Specialist Subagents** | `.codex/agents/<name>.toml` | `.claude/agents/<name>.md` (YAML frontmatter: `name`, `description`, `tools`, `model`) | Không có file agent tĩnh riêng → cung cấp **Specialist Playbook Skill** (`dreamy-specialists`) + routing table trong `AGENTS.md`/plugin để dùng với `define_subagent`/`invoke_subagent` |
| **Hooks Config File** | `.codex/hooks.json` (`{ "hooks": { ... } }`) | `.claude/settings.json` (key `"hooks": { ... }`, merge an toàn không đè settings khác của user) | `.agents/hooks.json` (top-level named key `"dreamy-toolkit": { "enabled": true, ... }`) |
| **Hooks Event Structure** | Grouped `{ matcher?, hooks: [...] }` | Grouped `{ matcher?, hooks: [...] }` | **Hỗn hợp:** `PreToolUse`/`PostToolUse` là Grouped `{ matcher, hooks: [...] }`; `SessionStart`/`PreInvocation`/`PostInvocation`/`Stop` là **Flat array** `[{ type, command, timeout }]` |
| **Hooks Input (stdin)** | `snake_case`: `hook_event_name`, `session_id`, `tool_name`, `tool_input`, `tool_response`, `stop_hook_active`, `cwd` | `snake_case`: `hook_event_name`, `session_id`, `tool_name`, `tool_input`, `tool_response`/`error`, `stop_hook_active`, `cwd` | `camelCase` (protojson): `hookEventName`, `conversationId`, `workspacePaths`, `toolCall: { id, name, args }`, `error`, `cwd`, `continuationActive`, `terminationReason`, `invocationNum` |
| **Tool Matcher Names** | `Bash`, `apply_patch` | `Bash`, `Edit`, `Write`, `MultiEdit` | `run_command`, `write_file`, `edit_file` |
| **Failure Observation Event** | `PostToolUse` (response exit code; tùy chọn transcript adapter) | **`PostToolUseFailure`** (native!) + `PostToolUse` | `PostToolUse` (field `error` non-empty) |
| **Hooks Output (stdout)** | `SessionStart`: `{ hookSpecificOutput: { hookEventName, additionalContext } }`<br>`PreToolUse`: `{ hookSpecificOutput: { hookEventName, permissionDecision: "deny", permissionDecisionReason } }`<br>`Stop`: `{ decision: "block", reason }` | `SessionStart`: `{ hookSpecificOutput: { hookEventName: "SessionStart", additionalContext } }`<br>`PreToolUse`: `{ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason } }`<br>`Stop`: `{ decision: "block", reason }` | **Strict protojson (sai/thừa key → fail open!):**<br>`SessionStart`/`PreInvocation`: `{ injectSteps: [{ systemMessage: { systemMessage: "..." } }] }`<br>`PreToolUse`: `{ decision: "deny", reason: "..." }`<br>`PostToolUse`: `{}`<br>`Stop`: `{ decision: "continue", reason: "..." }` |
| **Plugin Bundle Format** | Chưa áp dụng | `.claude-plugin/plugin.json` + `skills/` + `agents/` + `hooks/hooks.json` + `.mcp.json` | `.agents/plugins/dreamy-toolkit/plugin.json` + `skills/` + `rules/AGENTS.md` + `hooks.json` (**bắt buộc ở plugin root!**) + `mcp_config.json` |
| **MCP Config** | `.codex/config.toml` | `.mcp.json` (project) / `~/.claude.json` | `~/.gemini/config/mcp_config.json` hoặc `<plugin>/mcp_config.json` (Stdio & Streamable HTTP) |

### 4.2. Kiến trúc Đồng Sở Hữu Khi Cài Nhiều Runtime Cùng Lúc
Một lập trình viên Unity thực tế thường dùng **song song** Codex, Claude Code và Antigravity trên cùng 1 repo (ví dụ qua Orca hoặc chuyển đổi theo tác vụ). Thiết kế bắt buộc:

- **Chia sẻ không xung đột:**
  - `AGENTS.md` được dùng chung giữa Codex và Antigravity với **cùng 1 managed block** (marker giữ tương thích ngược `<!-- DREAMY-CODEX:START schema=1 -->` hoặc chấp nhận cả `DREAMY-TOOLKIT:START schema=2` khi nâng cấp có migration rõ ràng).
  - `CLAUDE.md` có managed block độc lập dành riêng cho Claude Code (ngắn gọn, trỏ tới `docs/agents/dreamy-workflow.md` và `.claude/rules/`).
  - `.agents/skills/` được dùng chung bởi Codex & Antigravity; `install-state.json` (nâng lên `schemaVersion: 3`, tương thích đọc v1/v2) theo dõi danh sách `installedRuntimes: ["codex", "claude", "antigravity"]` và `sharedArtifactOwners`. Khi chạy `dreamy-kit uninstall --runtime codex`, hệ thống chỉ xóa `.codex/agents/` và `.codex/hooks.json`, **giữ nguyên** `.agents/skills/` và `AGENTS.md` vì `antigravity` vẫn đang sở hữu chúng!
- **Tách state directory ổn định:**
  - Giữ `.dreamy/` cho dữ liệu người dùng (knowledge, checkpoints, evidence) — hoàn toàn runtime-agnostic.
  - Giữ `.dreamy-codex/` cho tương thích ngược với consumer đã cài alpha.4, đồng thời hỗ trợ đọc/migrate sang cấu trúc state thống nhất có `runtimes.{codex,claude,antigravity}` mà không làm vỡ test/install cũ.

---

## 5. Thiết Kế Chi Tiết Các Trụ Cột Tối Ưu, Bổ Sung & Đa Runtime

### Trụ cột A — Tái cấu trúc Core & Runtime Adapter Architecture (Nền tảng)
Tách `src/cli.js` (1.027 dòng) thành các module gọn, dễ test:
- `src/core/managed-block.mjs`: quản lý delimiter, CRLF/LF, SHA-256 block hash cho cả `AGENTS.md` và `CLAUDE.md`.
- `src/core/preset-resolver.mjs`: giải quyết preset → modules → skills, agents, rules theo profile Unity.
- `src/core/install-state.mjs`: đọc/ghi `install-state.json` v3 (auto-read v1/v2), ref-counting cho shared paths (`.agents/skills`, `AGENTS.md`).
- `src/core/frontmatter.mjs`: parser YAML frontmatter chuẩn (hỗ trợ block scalar `>-`, `|`, mảng YAML và inline JSON `requires.packages`), thay thế toàn bộ regex đơn dòng ở `src/cli.js`, `src/context-budget.mjs`, `scripts/validate-skills.mjs`.
- `src/runtimes/`:
  - `src/runtimes/registry.mjs`: đăng ký và resolve `--runtime codex|claude|antigravity|all` (hỗ trợ danh sách phẩy `codex,claude,antigravity`; mặc định vẫn là `codex` để không phá vỡ hành vi hiện tại).
  - `src/runtimes/codex.mjs`: phát hành `.codex/agents/*.toml`, `.agents/skills/`, `AGENTS.md`, `.codex/hooks.json`.
  - `src/runtimes/claude.mjs`: phát hành `.claude/agents/*.md`, `.claude/skills/`, `.claude/rules/dreamy-*.md`, `CLAUDE.md`, merge hooks vào `.claude/settings.json`.
  - `src/runtimes/antigravity.mjs`: phát hành `.agents/skills/` (hoặc `~/.gemini/config/skills/` + `skills.json` ở chế độ global), `.agents/rules/dreamy-core.md`, `AGENTS.md`, `.agents/hooks.json`, và chế độ đóng gói plugin `.agents/plugins/dreamy-toolkit/`.

### Trụ cột B — Canonical Agent & Rules Compiler (Sửa G2 + Tối ưu Context)
1. **Canonical Agents (`agents/canonical/*.md` hoặc parser đọc từ 1 nguồn chuẩn + `agents/depth.json`):**
   - Tích hợp `writePolicy` từ `agents/depth.json` để sinh chính xác quyền tool cho Claude Code:
     - `read-only` / `planning-only` → `tools: [Read, Grep, Glob]` (thêm `Bash` chỉ khi read-only inspection cần thiết hoặc giữ nghiêm ngặt)
     - `docs-only` / `architecture-docs-only` → `tools: [Read, Grep, Glob, Edit, Write]`
     - `assigned-*` → `tools: [Read, Grep, Glob, Edit, Write, Bash]`
   - Ánh xạ `model` gợi ý tùy chọn (mặc định `inherit` để tôn trọng cấu hình user, không ép model đắt tiền).
   - **Sửa triệt để đường dẫn gãy (G2):** Khi biên dịch agent cho consumer, thay `docs/agent-kernel.md` và `rules/core/senior-core.md` bằng đường dẫn thật đã cài (`.claude/rules/dreamy-core.md` cho Claude, `.agents/rules/dreamy-core.md` cho Antigravity, hoặc inline phần kernel 13 dòng + đường dẫn `.dreamy-codex/cli-runtime/rules/core/senior-core.md` cho Codex).
   - Cho **Antigravity**: sinh `dreamy-specialists` skill (hoặc reference) chứa bảng định tuyến 15 vai trò + nguyên tắc delegation để Antigravity dùng ngay với `define_subagent` / `invoke_subagent` mà không tốn budget `AGENTS.md`.
2. **Path-Scoped Rules Projection (biến 50 rules thành tài sản sống):**
   - Nhóm 50 rules trong `rules/index.json` theo domain và gắn glob patterns chuẩn Unity:
     - `dreamy-core.md` (always-on, < 4 KB): `agent-kernel` + `senior-core` + `core/*`.
     - `dreamy-csharp-unity.md` (`paths: ["Assets/**/*.cs", "Packages/**/*.cs"]`): `csharp/*`, `unity/*` cốt lõi.
     - `dreamy-serialization-assets.md` (`paths: ["**/*.meta", "**/*.prefab", "**/*.unity", "**/*.asset", "**/*.asmdef"]`): bảo vệ GUID, prefab override, Runtime→Editor asmdef.
     - `dreamy-packages.md` (`paths: ["Packages/manifest.json", "Packages/packages-lock.json", "Packages/com.dreamy.*/**"]`): `dreamy/*` + compatibility discipline.
     - `dreamy-mobile-production.md` (`paths: ["ProjectSettings/**", "Assets/**/Android/**", "Assets/**/iOS/**", "**/*Gradle*", "**/Podfile*"]`): `mobile/*`, `production/*`.
   - **Claude Code:** cài thẳng vào `.claude/rules/dreamy-*.md` có `paths:` frontmatter → nạp theo ngữ cảnh file, tiết kiệm đáng kể token khởi động!
   - **Antigravity:** cài `dreamy-core.md` vào `.agents/rules/` (hoặc plugin `rules/AGENTS.md`) kèm kiểm tra tự động tổng dung lượng luôn **< 16 KB** (an toàn dưới ngưỡng cứng 24 KB/file của Antigravity), các nhóm domain còn lại mở theo skill/reference.

### Trụ cột C — Canonical Hook IR & Multi-Runtime Hook Engine (Sửa G1, G3)
1. **Canonical Event IR (`src/hooks/canonical.mjs`):**
   ```js
   // Chuẩn hóa mọi sự kiện từ Codex / Claude / Antigravity về 1 cấu trúc duy nhất:
   {
     runtime: "codex" | "claude" | "antigravity",
     kind: "SessionStart" | "PreToolUse" | "PostToolUse" | "PostToolUseFailure" | "PreCompact" | "Interrupt" | "Stop",
     sessionId: string,
     cwd: string,
     tool: {
       rawName: string,
       category: "shell" | "patch" | "edit" | "write" | "other",
       command: string | null,
       filePaths: string[],
       patchText: string | null,
     } | null,
     outcome: {
       failed: boolean | null,
       exitCode: number | null,
       errorText: string | null,
       responseKind: string,
     } | null,
     stop: {
       continuationActive: boolean,
       terminationReason: string | null,
     } | null,
     raw: object,
   }
   ```
2. **3 Runtime Adapters độc lập:**
   - `src/hooks/adapters/codex.mjs`: giữ 100% tương thích hành vi hiện tại (kể cả opt-in `codex-transcript-0.163`).
   - `src/hooks/adapters/claude.mjs`:
     - Decode `SessionStart`, `PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `PreCompact`, `Stop`.
     - Map tools `Bash` (`tool_input.command`), `Edit`/`Write`/`MultiEdit` (`tool_input.file_path`).
     - Encode: `SessionStart` → `{ hookSpecificOutput: { hookEventName: "SessionStart", additionalContext } }`; `PreToolUse` deny → `{ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason } }`; `Stop` → `{ decision: "block", reason }`.
     - Installer merge an toàn vào `.claude/settings.json` (chỉ thêm/xóa phần tử thuộc sở hữu Dreamy, giữ nguyên permissions/env/user hooks của user, có backup + transactional journal).
   - `src/hooks/adapters/antigravity.mjs`:
     - Decode `camelCase` protojson: `hookEventName`, `conversationId` → `sessionId`, `toolCall.{name, args}` (`run_command.CommandLine`, `write_file.Path`, `edit_file.Path`), `error` → `outcome.failed = true`, `continuationActive` → `stop.continuationActive`.
     - Encode **strict protojson** (có schema validator riêng test không lọt key lạ!):
       - `SessionStart` → `{ injectSteps: [{ systemMessage: { systemMessage: text } }] }`
       - `PreToolUse` deny → `{ decision: "deny", reason }`
       - `PostToolUse` → `{}`
       - `Stop` → `{ decision: "continue", reason }` (bỏ qua nếu `continuationActive === true` hoặc `terminationReason === "USER_CANCELED"`)
     - Installer ghi vào `.agents/hooks.json` dưới top-level key `"dreamy-toolkit"` với đúng cấu trúc **Flat** cho `SessionStart`/`Stop` và **Grouped (`matcher` + `hooks`)** cho `PreToolUse`/`PostToolUse` (`matcher: "run_command|write_file|edit_file"`).
3. **Nâng cấp `serialized-risk` & `tool-observation` handlers:**
   - `serialized-risk` (strict profile) bảo vệ trên **cả 3 runtime**:
     - Chặn xóa `.meta` qua `apply_patch` (`*** Delete File: *.meta`), qua shell (`rm`, `git rm`, `del`, `Remove-Item` nhắm vào `*.meta`), và chặn `write_file`/`Write` ghi đè rỗng hoặc mất dòng `guid:` trong file `.meta`.
     - Tùy chọn cảnh báo/chặn sửa trực tiếp file nhị phân/YAML Unity lớn nếu vi phạm policy.
   - `tool-observation` nhận diện failure chuẩn từ `PostToolUseFailure` (Claude), `event.error` (Antigravity), và `exit_code` (Codex/Claude).
4. **Native Probe & Doctor đa runtime:**
   - Giữ `probeNativeHooks` cho Codex (`CodexAppServer`).
   - Thêm `probeClaudeHooks(root)`: kiểm tra `claude --version`, tính hợp lệ JSON của `.claude/settings.json`, khớp command & runtimeHash, phát hiện xung đột với foreign hooks.
   - Thêm `probeAntigravityHooks(root)`: kiểm tra `.agents/hooks.json` (hoặc plugin `hooks.json`), validate strict structure (Flat vs Grouped), kiểm tra `enabled !== false`, kiểm tra sự tồn tại của `agy` CLI nếu có, báo trung thực `delivery: "not-established"` cho tới khi chạy native smoke.

### Trụ cột D — Tối Ưu & Bổ Sung Harness (`harness/dreamy-harness`) (Sửa G4)
1. **Editor Lock Guard (`Temp/UnityLockfile`):**
   - Trước khi chạy `compile`, `console`, `test-editmode`, `test-playmode`, `build-android`, `build-ios`, kiểm tra `Temp/UnityLockfile` (trừ khi truyền cờ tường minh `--allow-locked` cho test fixture).
   - Nếu phát hiện Editor đang mở: trả `status: "degraded"`, `exitCode: 2`, `degradedReason: "Unity Editor lockfile detected (Temp/UnityLockfile); do not run batchmode against an open Editor. Use Unity MCP or close Editor first."` kèm `recommendedBridge: "unity-mcp"`.
2. **Bổ sung 3 Static Unity Operations (chạy <1s, không cần Unity license):**
   - `meta-integrity`: quét `Assets/` và `Packages/` (nếu local) phát hiện: (a) asset thiếu `.meta`, (b) orphan `.meta` không có asset tương ứng, (c) **duplicate GUID** giữa các file `.meta` (nguyên nhân số 1 gây hỏng prefab/scene!).
   - `serialized-diff`: đọc `git diff` / `git status` phát hiện các thay đổi rủi ro cao trên `.meta`, `.prefab`, `.unity`, `.asset` (xóa `.meta`, thay đổi `guid:` trong `.meta`, thay đổi `m_Script` guid, thêm file asset chưa kèm `.meta`).
   - `csharp-editor-leak`: quét nhanh file `.cs` nằm trong runtime asmdef (dựa trên `asmdefInventory` đã có!) để phát hiện `using UnityEditor;` hoặc `UnityEditor.` không được bọc bởi `#if UNITY_EDITOR`.
3. **Bổ sung `console-tail` (read-only live Editor log inspection):**
   - Đọc an toàn Editor.log theo nền tảng (Linux `~/.config/unity3d/Editor.log`, macOS `~/Library/Logs/Unity/Editor.log`, Windows `%LOCALAPPDATA%\Unity\Editor\Editor.log` hoặc `DREAMY_UNITY_EDITOR_LOG`), kiểm tra freshness + khớp `projectPath` trong log trước khi trích lỗi/exception; nếu log không khớp project hoặc stale → trả `degraded`, không bao giờ báo `pass` giả.
4. **Artifact Output Hygiene:**
   - Thêm flag `--out-dir <path>` cho harness (mặc định ghi vào `.dreamy/harness-runs/<op>-<timestamp>/` nếu có thể ghi, hoặc `os.tmpdir()` kèm retention policy dọn run cũ quá N lần).
5. **Tích hợp vào `verification-plan.mjs`:**
   - Mở rộng `commandsFor(files)` để khi sửa `*.cs`/`*.meta`/`*.prefab`/`*.unity`/`*.asmdef`, ngoài `unity` (cần Editor) sẽ luôn có check tĩnh chạy được ngay (`meta-integrity` / `asmdef` / `serialized-diff`).

### Trụ cột E — Tối Ưu Đóng Gói Runtime, Skills & Plugin Export (Sửa G5, G6, G8, G9)
1. **Cắt gọn `cli-runtime` bundle (G5):**
   - Trong `src/consumer-install.mjs`, tách danh sách `runtimeFiles` chỉ gồm những gì CLI + Harness + Hooks + Doctor thực sự cần (`src/`, `harness/`, `hooks/`, `schemas/`, `compatibility/`, `templates/`, `presets/`, `modules/`, `rules/`, `skills/index.json`, `agents/depth.json`, `toolkit.json`, `package.json`), **loại bỏ** `benchmarks/`, `docs/` nặng (chỉ giữ `docs/agent-kernel.md` + `docs/toolkit-evolution.md` hoặc đường dẫn ngắn), `evals/`, và toàn bộ body `skills/` (vì skills đã cài ở `.agents/skills` / `.claude/skills` rồi!).
   - Ước tính giảm **>60–75% dung lượng** `.dreamy-codex/cli-runtime` ở mỗi consumer project và tăng tốc `install`/`update`.
2. **Native Plugin Export (`dreamy-kit export-plugin`):**
   - `--runtime claude --preset <name> --out <dir>`: sinh gói plugin hoàn chỉnh có `.claude-plugin/plugin.json`, `skills/`, `agents/`, `rules/`, `hooks/hooks.json`, và template `.mcp.json` (tùy chọn `--with-unity-mcp`).
   - `--runtime antigravity --preset <name> --out <dir>`: sinh gói plugin chuẩn Antigravity có `plugin.json`, `hooks.json` (**đặt trực tiếp ở plugin root theo đúng spec `plugins.md`**), `rules/AGENTS.md` (<24 KB), `skills/`, và `mcp_config.json` (tùy chọn `--with-unity-mcp`).
   - Hỗ trợ cài thẳng Antigravity plugin vào `.agents/plugins/dreamy-toolkit/` bằng `--install-mode plugin` (song song với mode tiêu chuẩn `files`).
3. **MCP Configuration Helper (`dreamy-kit mcp configure --runtime ...`):**
   - Hỗ trợ cấu hình non-destructive cho Unity MCP server (ví dụ `ai-game-developer` / `CoplayDev/unity-mcp` qua Stdio hoặc Streamable HTTP) cho cả 3 runtime mà không tự động bật nếu user chưa opt-in.
4. **Chuẩn hóa Skills & Benchmark Đa Runtime (G6, G8, G9):**
   - Nâng cấp `validate-skills.mjs` dùng `src/core/frontmatter.mjs` chuẩn YAML; kiểm tra tính trung lập runtime (cảnh báo nếu skill phổ thông hardcode đường dẫn `.codex/` không cần thiết).
   - Hoàn thiện mapping `evalCases` trực tiếp trong `skills/index.json` cho nhóm skills cốt lõi và đẩy tiếp lộ trình compact skill pilots (theo gate A3/A4 sẵn có, không giảm chất lượng).
   - Bổ sung benchmark adapters `benchmarks/adapters/claude-exec.mjs` (`claude -p --output-format json ...` trong môi trường cách ly) và `benchmarks/adapters/antigravity-exec.mjs` (nếu `agy` CLI có mặt, ngược lại trả `not-run` trung thực).
   - Dọn file rác ở root (`DREAMY_CODEX_TOOLKIT_LEAN_SENIOR_RULES_PLAN (1).md` → chuyển vào `docs/history/` hoặc xóa sau khi xác nhận).
   - Cập nhật `scripts/install.sh`, `scripts/install.ps1`, `scripts/install.bat` nhận tham số `--runtime` (ví dụ `bash -s project dreamy-project off claude,antigravity,codex`).

---

## 6. Lộ Trình Triển Khai Theo Phase (Execution Roadmap)

| Phase | Mục tiêu chính | Phạm vi file dự kiến | Phụ thuộc | Ước lượng |
|---|---|---|---|---|
| **Phase 0: Refactor Nền Tảng & Runtime Bundle** | Tách `src/cli.js` thành `src/core/*`, thêm `frontmatter.mjs` chuẩn YAML, cắt gọn `cli-runtime` trong `consumer-install.mjs`, nâng `install-state` v3 (tương thích ngược v1/v2) | `src/cli.js`, `src/core/*`, `src/consumer-install.mjs`, `scripts/validate-skills.mjs`, `schemas/install-state.schema.json`, tests | Không | 1.5–2 ngày |
| **Phase 1: Canonical Agents + Path-Scoped Rules Compiler** | Sửa lỗi đường dẫn gãy `agent-kernel`/`senior-core`, sinh `.claude/agents/*.md`, `.claude/rules/dreamy-*.md`, `.agents/rules/dreamy-core.md`, Antigravity `dreamy-specialists` routing skill | `src/runtimes/*`, `agents/*`, `rules/*`, `templates/*`, tests | Phase 0 | 1.5–2 ngày |
| **Phase 2: Multi-Runtime Installer, Doctor & Shared Ownership** | Thêm `--runtime codex\|claude\|antigravity\|all`, hỗ trợ cài song song nhiều runtime với ref-counting cho `.agents/skills` & `AGENTS.md`, `CLAUDE.md` managed block, cập nhật `doctor`, `purge`, `setup` wizard, `install.sh/.ps1/.bat` | `src/runtimes/*`, `src/cli.js`, `src/consumer-doctor.mjs`, `scripts/install.*`, `tests/unit/multi-runtime-install.test.mjs` | Phase 1 | 2–2.5 ngày |
| **Phase 3: Canonical Hook IR + Claude & Antigravity Hook Adapters** | Tách `src/hooks/canonical.mjs` + 3 adapters (`codex`, `claude`, `antigravity`), mở rộng `serialized-risk` & `tool-observation` cho cả 3 runtime, merge `.claude/settings.json` & `.agents/hooks.json`, thêm `hooks doctor/probe/smoke` theo `--runtime` | `src/hooks/canonical.mjs`, `src/hooks/adapters/*`, `src/hooks/dispatcher.mjs`, `src/hooks/runner.mjs`, `src/hooks/install.mjs`, `src/hooks/handlers/*`, `hooks/catalog.json`, `schemas/hook-policy.schema.json`, tests | Phase 2 | 2.5–3 ngày |
| **Phase 4: Harness Hardening & Static Unity Checks** | Thêm `Temp/UnityLockfile` guard, 3 static ops (`meta-integrity`, `serialized-diff`, `csharp-editor-leak`), `console-tail` read-only, `--out-dir` & retention, nối vào `verification-plan.mjs` | `harness/dreamy-harness`, `src/lib/unity-static-checks.mjs`, `src/verification-plan.mjs`, `schemas/evidence.schema.json`, `tests/unit/harness-*.test.mjs` | Độc lập (có thể làm song song Phase 2–3) | 2 ngày |
| **Phase 5: Plugin Packaging, MCP Helper, Multi-Runtime Benchmark & Docs** | `export-plugin` cho Claude & Antigravity, `mcp configure` opt-in, `benchmarks/adapters/claude-exec.mjs` + `antigravity-exec.mjs`, dọn root file, cập nhật `README.md` & `docs/installation.md`, chạy `pack:smoke` & native smoke trials | `src/plugins/*`, `src/mcp/*`, `benchmarks/adapters/*`, `README.md`, `docs/*`, tests | Phase 3 + 4 | 2–3 ngày |
| **Phase 6: Rebrand & Non-Breaking Migration (`dreamy-agent-toolkit`)** | Đổi tên package/repo sang tên trung lập (`dreamy-agent-toolkit`), giữ bin `dreamy-kit`, migration tương thích ngược cho `.dreamy-codex/` → `.dreamy-toolkit/`, marker `DREAMY-CODEX` → `DREAMY-TOOLKIT`, schema `$id` alias, cập nhật URL trong `install.sh/.ps1/.bat` & release notes | `package.json`, `toolkit.json`, `schemas/*`, `src/core/install-state.mjs`, `src/core/managed-block.mjs`, `scripts/install.*`, `README.md`, `docs/*`, migration tests | Phase 5 (chạy ngay trước mốc cắt release beta/v0.2.0) | 1.5–2 ngày |

**Tổng ước lượng kỹ thuật:** ~13–16.5 ngày (chưa tính thời gian chờ chạy thử Unity Editor thật / model benchmark budget).

### Chi tiết Kế hoạch Chuyển đổi Tên Trung Lập (`dreamy-codex-toolkit` → `dreamy-agent-toolkit`) — Phase 6

Để đổi tên gói và repository sang tên trung lập mà **không làm hỏng bất kỳ dự án Unity nào đã cài alpha.4**, triển khai theo 5 quy tắc tương thích ngược:

1. **Giữ nguyên CLI binary `dreamy-kit` và entrypoint `Tools/dreamy-kit` (`Tools\dreamy-kit.cmd`):** Mọi script CI, workflow doc và thói quen gõ lệnh của lập trình viên không đổi.
2. **State & Managed Block Migration không phá hủy:**
   - Hỗ trợ đọc cả `.dreamy-codex/install-state.json` (v1/v2) lẫn `.dreamy-toolkit/install-state.json` (v3). Khi người dùng chạy `dreamy-kit update`, CLI tự migrate state an toàn (staged + rollback) và giữ nguyên `.dreamy/` (knowledge, checkpoints, evidence).
   - `managed-block.mjs` nhận diện cả cặp delimiter cũ `<!-- DREAMY-CODEX:START schema=1 -->` / `<!-- DREAMY-CODEX:END -->` lẫn mới `<!-- DREAMY-TOOLKIT:START schema=2 -->` / `<!-- DREAMY-TOOLKIT:END -->`, nâng cấp mượt mà khi `update` và gỡ sạch khi `uninstall` / `purge`.
3. **Schema & Env Vars Alias:**
   - Giữ bảng ánh xạ tương thích cho `$id` schema cũ (`https://dreamy.tools/codex/schemas/*.json`) song song `$id` mới (`https://dreamy.tools/toolkit/schemas/*.json`) để không làm gãy validator/receipt cũ.
   - Giữ nguyên `DREAMY_CODEX_HOME` (riêng cho Codex), `DREAMY_AGENTS_HOME`, `DREAMY_UNITY_PATH`, bổ sung `DREAMY_CLAUDE_HOME` và `DREAMY_ANTIGRAVITY_HOME`.
4. **Repository & 1-Line Installer Continuity:**
   - Đổi tên GitHub repo `Dreamy-Game-Foundation/dreamy-codex-toolkit` → `Dreamy-Game-Foundation/dreamy-agent-toolkit` (GitHub tự động redirect git/HTTPS URL cũ) sau khi PR cập nhật `package.json`, `toolkit.json`, `scripts/install.sh`, `scripts/install.ps1`, `scripts/install.bat`, `README.md` đã pass toàn bộ `npm test` và `npm run pack:smoke`.
   - Kiểm tra test riêng cho kịch bản: **dự án cài từ bản alpha.4 (`dreamy-codex-toolkit`) nâng cấp trực tiếp lên bản `dreamy-agent-toolkit` bằng `dreamy-kit update`** → pass không lỗi ownership drift.
5. **Version & Release Cut:**
   - Chỉ thực hiện đổi tên trong một PR cắt mốc riêng (ví dụ `0.2.0-beta.1` hoặc `0.1.0-alpha.5`), đi kèm `CHANGELOG.md` và ghi rõ bảng ánh xạ tên cũ → mới.

---

## 7. Kế Hoạch Kiểm Thử & Tiêu Chí Nghiệm Thu (Verification & Acceptance Gates)

### 7.1. Kiểm thử tự động bắt buộc sau mỗi Phase (`npm test`)
1. **Backward compatibility tuyệt đối:** Toàn bộ 178 tests hiện có phải pass 100% khi không truyền `--runtime` (mặc định giữ `codex`).
2. **Multi-runtime install/update/uninstall matrix:**
   - Cài đơn lẻ từng runtime: `codex`, `claude`, `antigravity` (project & global).
   - Cài đồng thời `codex,claude,antigravity` trên cùng 1 project: kiểm tra `AGENTS.md` chỉ có 1 managed block, `CLAUDE.md` có 1 managed block, `.agents/skills` được chia sẻ.
   - Gỡ `codex` khi `antigravity` vẫn cài → `.agents/skills` & `AGENTS.md` phải còn nguyên vẹn; gỡ nốt `antigravity` → dọn sạch hoàn toàn nhưng giữ lại `.dreamy/knowledge`, `.dreamy/checkpoints`, `.dreamy/evidence`.
   - Kiểm tra drift detection & preservation: user chỉnh tay `CLAUDE.md`, `.claude/settings.json`, `.agents/hooks.json` → installer từ chối ghi đè và không làm mất cấu hình user.
3. **Hook Protocol Contract Tests (Fixture + Schema Strictness):**
   - Test `codex`, `claude`, `antigravity` adapters với full fixture payloads cho `SessionStart`, `PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `PreCompact`, `Stop`.
   - **Strict protojson gate cho Antigravity:** xác minh output của adapter Antigravity CHỈ chứa các key hợp lệ theo `hooks.md` (`injectSteps`, `decision`, `reason`, `overwrite`, `overwriteResult`, `terminationBehavior`); xác minh cấu trúc `.agents/hooks.json` đúng Flat vs Grouped.
   - **Cross-runtime `.meta` guard:** test `serialized-risk` chặn xóa `.meta` cho cả 3 dạng tool call (`apply_patch`, `Bash`/`rm`, `run_command`/`rm`, `write_file` phá `guid:`).
   - **Stop anti-loop gate:** xác minh `verify-stop` dừng lại khi `stop_hook_active: true` (Codex/Claude) hoặc `continuationActive: true` / `terminationReason: "USER_CANCELED"` (Antigravity).
4. **Harness Static & Lockfile Tests:**
   - Fixture Unity có `Temp/UnityLockfile` → `compile`/`test-editmode` trả `status: "degraded"`, exit 2, không spawn process Unity.
   - Fixture có orphan `.meta`, missing `.meta`, duplicate GUID → `meta-integrity` trả `status: "fail"`, exit 1, liệt kê đúng file/GUID.
   - Fixture có `using UnityEditor;` trong runtime `.cs` (không có `#if UNITY_EDITOR`) → `csharp-editor-leak` trả `status: "fail"`; có `#if UNITY_EDITOR` → `status: "pass"`.
5. **Plugin & Pack Smoke Tests:**
   - `npm run pack:smoke` pass với source-bound report.
   - Validate cấu trúc output của `export-plugin --runtime claude` (`.claude-plugin/plugin.json`) và `--runtime antigravity` (`plugin.json` + `hooks.json` tại root + `rules/AGENTS.md` < 24 KB).

### 7.2. External Acceptance Gates (tách riêng, không làm giả)
- **Native Delivery Smoke:** Chạy thử trên CLI/IDE thực tế của từng runtime (Codex, Claude Code, Antigravity) rồi mới cập nhật trạng thái `verifiedNativeSurfaces` trong `hooks/catalog.json` và `toolkit.json`.
- **Unity Editor Vertical Slice:** Cấu hình `DREAMY_UNITY_PATH` chạy `compile`, `test-editmode`, `test-playmode` trên `tests/fixtures/unity/vertical-slice` rồi mới ghi vào `compatibility/unity.json.tested`.

---

## 8. Rủi Ro, Rollback & Phạm Vi Không Làm Trong Đợt Này

- **Rủi ro chính:**
  - *Lệch schema hooks khi runtime upstream thay đổi:* giảm thiểu bằng versioned adapter tests + fail-open + không nâng trạng thái `operational: true` nếu chưa có native smoke.
  - *Xung đột file khi user đã cài sẵn bộ skill/hook khác trong `.claude/settings.json` hoặc `.agents/hooks.json`:* giảm thiểu bằng ownership hash + backup `.dreamy-backup` + transactional journal + từ chối ghi đè khi phát hiện drift.
  - *Tăng chi phí context khi cài nhiều rules/skills:* giảm thiểu bằng path-scoped `.claude/rules/`, ngân sách cứng <24 KB cho Antigravity rules, và giữ `context report` làm gate CI.
- **Chiến lược Rollback:** Triển khai từng Phase theo PR hẹp, độc lập. Mỗi thay đổi installer giữ tương thích đọc state v1/v2; không bao giờ xóa dữ liệu `.dreamy/` khi rollback.
- **Hoãn ngoài phạm vi đợt này:**
  - Không thêm vector memory, background LLM daemon, hay dashboard điều khiển task trước khi đa runtime + harness ổn định.
  - Không tự động nâng trạng thái `verifiedNativeSurfaces` hoặc `compatibility/unity.json.tested` khi chưa có bằng chứng thực thi thực tế.

---

## 9. Quyết Định Thiết Kế Đã Chốt (Locked Decisions — 2026-12-25)

1. **Mặc định `--runtime` cho `dreamy-kit install`:** **Giữ mặc định `codex`** (100% tương thích ngược với consumer & test hiện tại); cài đặt runtime mới qua `--runtime claude`, `--runtime antigravity`, `--runtime codex,claude,antigravity` hoặc `--runtime all`.
2. **Chế độ cài Antigravity ở mức project:** **Mặc định cài dạng files trực tiếp** (`.agents/skills/`, `.agents/rules/`, `.agents/hooks.json`) để chia sẻ trực tiếp `.agents/skills/` và `AGENTS.md` với Codex mà không nhân bản file; cung cấp thêm tùy chọn đóng gói/cài đặt dạng Antigravity Plugin (`export-plugin --runtime antigravity` / `--install-mode plugin`).
3. **Đặt tên thương hiệu trung lập:** **Đưa lộ trình đổi tên package & repo sang tên trung lập (đề xuất `dreamy-agent-toolkit`) vào Phase 6**, giữ nguyên CLI binary `dreamy-kit` và đảm bảo nâng cấp không đứt gãy từ consumer alpha.4.
4. **Trạng thái hiện tại:** **Chốt xong plan, chưa triển khai code ngay.** Khi bắt đầu thực thi sẽ chạy tuần tự từ **Phase 0 → Phase 6** (Phase 4 có thể chạy song song với Phase 2–3 nếu cần dùng sớm cho dự án Unity).
