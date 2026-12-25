# Đánh giá Chuyên sâu Bộ Skills/Toolkit, Đối chiếu GitHub & Kế hoạch Tối ưu (Senior Unity · Dreamy Stack · Bộ nhớ Tự học Chi phí Quota Thấp)

- **Ngày lập:** 2026-12-25 (Asia/Bangkok)
- **Trạng thái:** Audit chuyên sâu + Kế hoạch bổ sung/tối ưu (chưa sửa code sản phẩm trong lượt này)
- **Mục tiêu cốt lõi:**
  1. **Code chuẩn kiến trúc & Senior Unity (Unity 6 / 6000.x LTS)**
  2. **Code xoay quanh hệ sinh thái `com.dreamy.*` packages** (không bịa API, đúng ownership/lifecycle/MVP/root-DI)
  3. **Có bộ nhớ dự án, tự học hỏi & tự xây dựng skill/pattern**
  4. **Tiết kiệm tối đa quota & thời gian** (**0 background LLM calls**, giảm mạnh Tier-1 & Tier-2 context, giảm số turn `grep`/đọc file thừa)

---

## 1. Bốn Phát hiện Cốt lõi Từ Số liệu Thực tế (Observed)

Quét trực tiếp toàn bộ 95 `SKILL.md` (405.129 bytes), `compatibility/dreamy-packages.json`, `src/knowledge/*` và `src/skill-evolution.mjs`:

| # | Phát hiện thực tế (Observed) | Hệ quả trực tiếp tới chất lượng code & quota |
|---|---|---|
| **1** | **0 / 95 skills có ví dụ C# (`withCodeExamples = 0`)**. Ngay cả các file tham chiếu như `skills/dreamy/dreamy-core/references/service-locator.md` và `skills/dreamy/dreamy-ui/references/panel-lifecycle.md` chỉ dài **3 dòng văn xuôi**. | Agent biết nguyên tắc trừu tượng (*"unbind symmetrically"*), nhưng vẫn dễ viết sai idiom Unity 6, sai wiring giữa `DataConfig` / `Datasave` / `PanelManager` / `AssetLoader` / `UniTask`, hoặc phải tự đọc nhiều file mẫu để đoán pattern. |
| **2** | **80 / 95 skills (84%)** và **16 / 16 Dreamy skills (100%)** vẫn dùng mẫu legacy 13 headings (~4.85 KB/skill, tổng 77.6 KB cho nhóm Dreamy), trong đó **~65–70% nội dung là boilerplate lặp y nguyên từng chữ**. | Mỗi lần task kích hoạt 2–3 skills (`dreamy-feature` + `dreamy-ui` + `unity-async`), agent đốt **~15 KB văn bản lặp** ở Tier-2 mà không có hợp đồng API thật hay mẫu WRONG/RIGHT. |
| **3** | **Thuế Tier-1 (Discovery Tax) cao khi cài preset rộng:** 95 skill descriptions được nạp vào system prompt ở **mọi lượt chat**; nhiều skill gameplay/unity tách quá vụn (`unity-particles` vs `unity-vfx` vs `unity-vfx-authoring`, `combat` vs `weapon` vs `projectile` vs `health-damage`), làm tăng token nền và nguy cơ chọn nhầm skill. | Tốn quota tích lũy theo số lượt hội thoại và làm loãng độ chính xác routing. |
| **4** | **Hệ thống bộ nhớ/tự học (`src/knowledge/*`) có nền tảng 0-LLM-call rất tốt, nhưng trải nghiệm dùng hàng ngày quá nhiều ma sát:** để ghi 1 bài học phải tạo 3–4 file JSON + gọi 4–5 lệnh CLI; **chưa có Project Architecture Map tĩnh**; **chưa có ADR/decision memory nhẹ**; **chưa có auto-recall tại thời điểm gặp lỗi (`PostToolUseFailure`)**. | Agent tốn thêm 3–4 turn chỉ để ghi bài học, và mỗi phiên mới vẫn phải `grep`/đọc 10–15 file mới nắm được cấu trúc `Assets/_Project`, `GameInstaller`, `asmdef` và các `com.dreamy.*` đang dùng. |

---

## 2. Đối chiếu & Học hỏi Có Chọn Lọc từ các Repo GitHub Nổi Tiếng

> **Nguyên tắc lọc:** Chỉ tiếp thu cơ chế giúp **tăng chất lượng kiến trúc Unity/Dreamy** và **giảm tổng token + số turn**. Loại bỏ thẳng tay các cơ chế tốn quota ngầm (background observer LLM, AI compression worker sau mỗi tool call, multi-agent wave cho task nhỏ).

| Repo GitHub tham khảo | Tinh hoa áp dụng cho Dreamy Toolkit | Cơ chế **LOẠI BỎ** để bảo vệ quota & thời gian |
|---|---|---|
| **`Unity-Technologies/skills`** *(Official Unity)* | Chuẩn Unity 6 LTS (`Awaitable`, `Rigidbody.linearVelocity`/`linearDamping`, `FindFirstObjectByType`, URP/UI Toolkit), gắn skill trực tiếp với kiểm chứng CLI/Editor. | Không copy tài liệu Unity API chung chung dài dòng vào `SKILL.md`. |
| **`Nice-Wolf-Studio/unity-claude-skills`** | Định dạng **WHEN / WRONG / RIGHT / GOTCHA** bằng đoạn C# 10–20 dòng siêu cô đọng — mật độ thông tin/token cao gấp 4–5 lần văn xuôi. | Không nhồi hàng trăm KB tài liệu vào 1 entrypoint skill. |
| **`CoplayDev/unity-mcp`** & **`IvanMurzak/Unity-MCP`** | Dùng live Editor bridge khi có `Temp/UnityLockfile`, kết hợp reflection tool (`[McpPluginTool]`) để đọc Console/chạy test/inspect scene thay vì đoán mù. | Không xây thêm 1 Unity MCP server riêng cạnh tranh; dùng adapter + workflow thống nhất. |
| **`obra/superpowers`** | **Hard workflow gates ở đầu skill** (chặn agent code bừa 10 turn rồi đập đi làm lại) và kiểm thử skill bằng artifact thực thi thay vì chấm từ khóa. | Không ép bug nhỏ (5–20 dòng) đi qua full chuỗi brainstorm → spec → nhiều vòng review. |
| **`affaan-m/everything-claude-code` (ECC)** | Khái niệm **Project-scoped Instincts / Patterns** (đếm số lần lặp lại của lỗi/pattern trong cùng repo để đề xuất gom thành skill) + progressive disclosure. | **Loại bỏ** background LLM observer/scorer chạy ngầm (đốt quota ngầm liên tục). |
| **`thedotmack/claude-mem`** | **Index-first Progressive Disclosure** (trả mục lục ngắn gọn <300 bytes trước, chỉ đọc chi tiết khi khớp nhu cầu). | **Loại bỏ** background AI compression worker chạy sau mỗi tool call (đốt quota & tăng độ trễ). |
| **`steveyegge/beads` (`gastownhall/beads`)** | Lưu trí nhớ quyết định/tác vụ dạng **JSONL siêu nhẹ, git-friendly** (`.dreamy/decisions.jsonl`) để giữ ngữ cảnh xuyên phiên chỉ bằng ~200–400 bytes. | Không biến toolkit thành hệ thống issue tracker cồng kềnh. |
| **`oraios/serena`** | Tư duy **Symbol-level & Architecture-level retrieval** thay vì `grep` mù cả repo (giảm 50–70% token đọc code). | Không bắt buộc chạy nặng LSP/JetBrains daemon; xây **Static C# + Asmdef + Dreamy Indexer thuần Node.js (<0.5s, 0 LLM call)**, cộng thêm tích hợp Serena MCP tùy chọn. |
| **`anthropics/skills`** & **`trailofbits/skills`** | Kỷ luật 3 tầng: **Tier-1 description ~80–120 chars** (tối ưu trigger), **Tier-2 `SKILL.md` < 2.0–2.5 KB**, **Tier-3 `references/` + `scripts/` = 0 token** cho tới khi cần. | Không giữ boilerplate 13 headings lặp ở mọi skill. |

---

## 3. Năm Trụ cột Bổ sung & Tối ưu Đề xuất (Tối ưu Chất lượng / Quota)

### Trụ cột 1 — Nén toàn bộ 16 Dreamy Skills & Core Unity Skills sang Compact + Code Idioms (Giảm ~55–60% Tier-2 token, tăng mạnh chất lượng code)
- **Chuyển 16/16 Dreamy skills** (và top 12 Core Unity skills) từ legacy 13 headings (~4.85 KB) sang **`compact-workflow` (~1.6–2.2 KB/skill)**:
  - Bỏ 65% văn bản boilerplate đã có trong `dreamy-core.md` (rules) và `AGENTS.md`/`CLAUDE.md`.
  - Giữ đúng 4 phần sắc bén: `Scope` (kèm Hard Gate 2 dòng kiểu Superpowers), `Decisions & Dreamy Wiring`, `WRONG vs RIGHT` (1 đoạn C# 10–15 dòng đánh trúng lỗi đắt giá nhất), và `Verification + References`.
- **Làm giàu Tier-3 `references/` (0 token khi chưa đọc!) cho hệ sinh thái Dreamy:**
  - Tạo **`references/api-contract.md`** cho từng package trong 9 `com.dreamy.*` packages dựa trên `compatibility/dreamy-packages.json` (verified commit, assemblies, public entry types đã quan sát, dependencies, **cảnh báo drift rõ ràng** như `com.dreamy.ui` thiếu `com.unity.textmeshpro` và `com.dreamy.dataconfig` thiếu `com.cysharp.unitask`).
  - Thêm **`dreamy-vertical-slice`** (hoặc nâng cấp `dreamy-feature` + `references/vertical-slice-blueprint.md`): bản vẽ chuẩn Senior Unity nối trọn bộ Dreamy Stack (`GameInstaller` → `DataConfig` → `Datasave` → `RuntimeService` → `Presenter` → `UIPanel` → `AssetLoader` → `Audio`/`Feedback`) kèm sơ đồ ownership & lifecycle cleanup.

### Trụ cột 2 — Bổ sung Tri thức Senior Unity 6 LTS Thực chiến (Tránh lỗi đắt tiền nhất)
Tạo/nâng cấp 2 skill/reference chuyên sâu cực kỳ cô đọng (không phình số lượng tràn lan):
1. **`unity-6-modern-csharp`** (hoặc bổ sung vào `unity-foundations/references/unity6-senior-idioms.md` + `unity-async/references/async-cancellation-idioms.md` — **không tăng Tier-1 skill count!**):
   - Unity 6 API shifts (`linearVelocity`, `linearDamping`, `FindFirstObjectByType`, `destroyCancellationToken`, `Awaitable` vs `UniTask` decision rule: khi project có `com.cysharp.unitask` như Dreamy stack → chuẩn hóa dùng `UniTask`, không trộn lung tung).
   - Zero-GC hot path checklist (`NonAlloc` physics/colliders, `ObjectPool<T>`, `Animator.StringToHash`, `Shader.PropertyToID`, `TMP_Text.SetText`, tránh closure/LINQ/boxing trong `Update`/`FixedUpdate`).
   - Domain Reload / Fast Enter Play Mode safety (`[RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.SubsystemRegistration)]` reset mọi `static` state/event).
   - Lifecycle symmetry: `OnEnable`/`OnDisable`, `CancellationTokenSource` disposal, `DOTween` kill on disable/destroy, `Addressables` release owner.
2. **Mở rộng `harness/dreamy-harness` với static Senior Unity checks (<0.5s, 0 quota):**
   - Bổ sung `dreamy-architecture-lint` (static C# check, opt-in/advisory): phát hiện `ServiceLocator.Get` đặt trong `Update()`/`FixedUpdate()` hoặc trong lớp leaf (projectile/item/vfx), phát hiện `async void` ngoài Unity event handler, phát hiện `FindObjectOfType` (deprecated Unity 6), phát hiện `static` field không reset hoặc thiếu `UNITY_EDITOR` guard.

### Trụ cột 3 — Zero-LLM-Call Project Architecture Indexer (`dreamy-kit index`) — Tiết kiệm 50–70% quota đọc codebase!
Học trực tiếp từ **`oraios/serena`** nhưng chạy thuần Node.js tĩnh trong **<0.5 giây, 0 LLM call, 0 daemon**:
- Lệnh `dreamy-kit index [--target PATH]` quét dự án Unity và sinh `.dreamy/project-map.json` + `.dreamy/project-map.md` (giới hạn cứng **< 2.5 KB**):
  - Phiên bản Unity + Render Pipeline (URP/HDRP/Built-in) + danh sách `com.dreamy.*` & drift warnings.
  - Sơ đồ Assembly Definitions (`.asmdef`) và hướng phụ thuộc.
  - **Bản đồ Symbol kiến trúc cốt lõi** (regex/parser C# nhẹ, không cần Roslyn):
    - Composition Roots / Installers (`*Installer`, `*Bootstrap`, `*EntryPoint`)
    - Services (`*Service`, `*Manager`, class đăng ký vào `ServiceLocator`)
    - UI Panels & Presenters (`: UIPanel`, `*Presenter`, `*Popup`, `*Screen`)
    - DataConfig tables & Datasave models (`*Config`, `*SaveData`, `*Repository`)
    - Event structs/classes (`MyEventBus<...>`, `*Event`)
- **Tác động quota:** Ở `SessionStart`, hook chỉ cần nhắc 1 dòng: *"Project map ready: `.dreamy/project-map.md` (1.8 KB, hash fresh)"*. Agent đọc 1 file 1.8 KB duy nhất thay vì chạy 10–20 lệnh `grep`/`find` đốt 15.000–30.000 input tokens mỗi phiên mới!

### Trụ cột 4 — Bộ nhớ & Tự học 1-Lệnh Không Tốn Quota (Học từ `beads` + `ECC` + `claude-mem`, 0 LLM ngầm)
Cải tiến trực tiếp `src/knowledge/` và `src/hooks/` mà **không thêm bất kỳ background model call nào**:
1. **Thêm Architectural Decision Memory (`.dreamy/decisions.jsonl`, kiểu `beads`):**
   - Lệnh `dreamy-kit remember --kind adr|gotcha|convention --scope "Assets/_Project/UI" --summary "..." --rationale "..."` (1 lệnh duy nhất, 0 file JSON trung gian!).
   - Lưu append-only JSONL gọn, có thể commit chung với Git cho cả team (hoặc giữ local trong `.dreamy/`).
   - Khác với `lessons` (chỉ dành cho lỗi đã verify), `decisions` lưu **quyết định kiến trúc & quy ước riêng của dự án** (ví dụ: *"ShopPresenter owns purchase lock; ShopPanel never calls Datasave directly"*).
2. **1-Command Fast Learn (`dreamy-kit learn`):**
   - Gộp chuỗi 4 bước JSON thủ công hiện tại thành **1 lệnh CLI duy nhất**:
     `dreamy-kit learn --task <id> --trigger "..." --action "..." --files Assets/... [--verify validate]`
   - Tự tạo observation + candidate lesson + (tùy chọn) chạy `task verify` & `lessons verify` trong 1 lượt → **giảm từ 4–5 turn xuống còn 1 tool call!**
3. **Auto-Recall Siêu Nhẹ & Đúng Thời Điểm (Context-Aware + Error-Triggered):**
   - Nâng cấp `src/knowledge/recall.mjs`: hỗ trợ lọc/xếp hạng theo `--files` (đường dẫn file đang sửa), `--packages` (`com.dreamy.*`), và `--error` (error signature).
   - Trong `PostToolUse` / `PostToolUseFailure`: khi tool trả lỗi có signature khớp một `verified-local` lesson hoặc `decision`, trả ngay 1 gợi ý **< 300 bytes** (`dedupe` theo session) — giúp agent nhớ đúng fix đã kiểm chứng ngay lập tức mà không tốn 1 turn thử sai lại từ đầu!
4. **Deterministic Pattern Counter → Tự gợi ý xây Skill (Instincts 0-LLM-Call kiểu ECC):**
   - Theo dõi `recurrenceCount` theo `signature` / `scope` trong `.dreamy/knowledge/patterns.json` (tính toán thuần JS khi có observation/lesson mới, **0 LLM call**).
   - Khi một lỗi hoặc pattern lặp lại **≥ 2–3 lần** trong dự án, `dreamy-kit doctor` và `dreamy-kit skills suggest` tự động đề xuất lệnh `dreamy-kit skills draft <lesson-id> --name <slug>` để kết tinh thành project skill chuẩn compact!

### Trụ cột 5 — Cắt Giảm Tier-1 Discovery Tax bằng Profile Skills Tinh Gọn
- Thêm preset **`dreamy-lean`** (dành cho coder ưu tiên tiết kiệm quota tối đa):
  - Chỉ cài ~18–22 skills cốt lõi thực sự dùng hàng ngày (tự lọc theo `com.dreamy.*` đang có trong `manifest.json` + `unity-foundations`, `unity-async`, `unity-serialization`, `unity-ui`, `unity-testing`, `architecture-patterns`, `production-code-review`), **giảm ~70% lượng Tier-1 skill metadata nạp ở mỗi lượt chat** so với `dreamy-full`!
- Kiểm toán & tinh gọn `description` của 95 skills về chuẩn **1–2 câu hành động ngắn gọn (80–160 ký tự)** theo chuẩn `anthropics/skills` (rõ trigger, rõ phạm vi, không dùng chữ thừa).

---

## 4. Lộ trình Triển khai Đề xuất (4 Giai đoạn Gọn — Tác động Cao Nhất Trước)

| Giai đoạn | Hạng mục cụ thể | Tác động chính | Ước lượng |
|---|---|---|---|
| **S1 — Zero-Quota Project Map & Fast Memory** | `dreamy-kit index` (Static C#/Asmdef/Dreamy map <2.5 KB), `dreamy-kit remember` (`.dreamy/decisions.jsonl`), `dreamy-kit learn` (1-command learn), nâng cấp `recall` theo `--files`/`--error`, `patterns.json` recurrence counter + `skills suggest` | Giảm ngay 50–70% quota tìm hiểu codebase & biến bộ nhớ tự học thành thực dụng hàng ngày (**0 LLM call**) | 2 ngày |
| **S2 — Dreamy Stack Contracts & Senior Unity 6 Idioms** | Nén **16/16 Dreamy skills** sang compact (~1.8 KB/skill) + thêm `references/api-contract.md` (có verified commit & drift warnings) + C# `WRONG vs RIGHT` ngắn; bổ sung `dreamy-feature/references/vertical-slice-blueprint.md` & `unity-foundations/references/unity6-senior-idioms.md` | Nâng chất lượng code Senior Unity + đúng Dreamy package APIs; giảm ~55–60% Tier-2 context của nhóm Dreamy | 2.5 ngày |
| **S3 — Harness Architecture Lint & Lean Preset** | Thêm `dreamy-harness architecture-lint` (static C#: `ServiceLocator` trong `Update`/leaf, `async void`, `FindObjectOfType`, static reset check); thêm preset **`dreamy-lean`** (~20 skills cốt lõi) + tối ưu Tier-1 descriptions | Bắt lỗi kiến trúc Senior Unity trong <0.5s không cần Unity Editor; giảm ~70% Tier-1 context cho user ưu tiên quota | 1.5 ngày |
| **S4 — Auto-Recall Hook & Validation Gates** | Nối auto-recall <300 bytes khi gặp lỗi khớp bài học trong `PostToolUseFailure`/`SessionStart` (cả Codex, Claude, Antigravity), cập nhật `validate-skills.mjs` & `context report` để đo Tier-1/Tier-2 budget, bổ sung unit tests đầy đủ | Tự động nhắc đúng bài học cũ khi gặp lỗi lặp; giữ `npm test` xanh 100% | 1.5 ngày |

**Tổng ước lượng:** ~7.5 ngày kỹ thuật. **Chi phí quota vận hành thêm = 0 background LLM calls**; dự kiến **GIẢM RÒNG 35–60% lượng token tiêu thụ mỗi phiên làm việc Unity**.

---

## 5. Khuyến nghị Hành động Tiếp theo

- **Nên làm ngay S1 + S2 trước:** đây là 2 hạng mục mang lại hiệu quả lớn nhất cho đúng 4 mục tiêu của bạn (**code chuẩn Senior Unity**, **xoay quanh `com.dreamy.*`**, **nhớ & tự học nhanh**, **giảm quota thay vì tăng quota**).
- Sau khi hoàn tất S1–S4, có thể chạy A/B benchmark bằng `claude-exec.mjs` / `codex-exec.mjs` trên cohort Unity/Dreamy để đo chính xác số byte/token thực tế và tỷ lệ pass artifact trước/sau.
