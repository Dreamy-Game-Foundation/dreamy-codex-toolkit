import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dispatch } from "../../src/hooks/dispatcher.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const cli = path.join(root, "src", "cli.js");
const harness = path.join(root, "harness", "dreamy-harness");

function makeDir(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function runCli(args) {
  return JSON.parse(
    execFileSync(process.execPath, [cli, ...args, "--json"], {
      cwd: root,
      encoding: "utf8",
    }),
  );
}

function unityProject(t) {
  const dir = makeDir(t, "dreamy-senior-unity-");
  fs.mkdirSync(path.join(dir, "Packages"), { recursive: true });
  fs.mkdirSync(path.join(dir, "ProjectSettings"), { recursive: true });
  fs.mkdirSync(path.join(dir, "Assets", "_Project", "Features", "Shop"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, "Packages", "manifest.json"),
    JSON.stringify({ dependencies: { "com.dreamy.core": "1.1.2", "com.dreamy.ui": "0.1.1" } }),
  );
  fs.writeFileSync(
    path.join(dir, "Packages", "packages-lock.json"),
    JSON.stringify({
      dependencies: {
        "com.dreamy.core": { version: "1.1.2" },
        "com.dreamy.ui": { version: "0.1.1" },
      },
    }),
  );
  fs.writeFileSync(path.join(dir, "ProjectSettings", "ProjectVersion.txt"), "m_EditorVersion: 6000.0.23f1\n");
  fs.writeFileSync(
    path.join(dir, "Assets", "_Project", "GameInstaller.cs"),
    "public sealed class GameInstaller { void Boot() { ServiceLocator.Register(new ShopService()); } }\n",
  );
  fs.writeFileSync(
    path.join(dir, "Assets", "_Project", "Features", "Shop", "ShopService.cs"),
    "public sealed class ShopService { public bool TryBuy(string id) => true; }\n",
  );
  fs.writeFileSync(
    path.join(dir, "Assets", "_Project", "Features", "Shop", "ShopPanel.cs"),
    "public sealed class ShopPanel : UIPanel {}\n",
  );
  fs.writeFileSync(
    path.join(dir, "Assets", "_Project", "Features", "Shop", "ShopConfig.cs"),
    "public sealed class ShopConfig : ScriptableObject {}\n",
  );
  fs.writeFileSync(
    path.join(dir, "Assets", "_Project", "Features", "Shop", "PurchaseCompletedEvent.cs"),
    "public readonly struct PurchaseCompletedEvent {}\n",
  );
  return dir;
}

test("dreamy-kit index builds <2.5KB project architecture map with 0 LLM calls and surfaces SessionStart hint", (t) => {
  const dir = unityProject(t);
  const res = runCli(["index", "--target", dir]);
  assert.equal(res.status, "ok");
  assert.equal(res.modelCalls, 0);
  assert.ok(res.markdownBytes > 100 && res.markdownBytes <= 2500);
  assert.equal(res.symbolCounts.roots >= 1, true);
  assert.equal(res.symbolCounts.services >= 1, true);
  assert.equal(res.symbolCounts.ui >= 1, true);
  assert.equal(res.symbolCounts.data >= 1, true);
  assert.equal(res.symbolCounts.events >= 1, true);

  const md = fs.readFileSync(path.join(dir, ".dreamy", "project-map.md"), "utf8");
  assert.match(md, /GameInstaller/);
  assert.match(md, /ShopService/);
  assert.match(md, /ShopPanel/);
  assert.match(md, /com\.dreamy\.ui.*\[DRIFT\]/);

  // SessionStart emits a compact orientation hint (<220 bytes) when project-map exists
  const start = dispatch(
    { hookEventName: "SessionStart", conversationId: "map-session", cwd: dir },
    { root: dir, runtime: "antigravity", policy: { profile: "minimal" } },
  );
  assert.match(start.output.injectSteps[0].systemMessage.systemMessage, /project-map\.md/);
});

test("remember/decisions JSONL + 1-command fast learn + recurrence skills suggest + Claude PostToolUseFailure auto-recall", (t) => {
  const dir = unityProject(t);

  // 1-command ADR memory
  const adr = runCli([
    "remember",
    "--target",
    dir,
    "--kind",
    "adr",
    "--scope",
    "Assets/_Project/Features/Shop",
    "--summary",
    "ShopPresenter owns purchase lock; ShopPanel never mutates Datasave",
    "--rationale",
    "Prevents double-buy and keeps View pure",
    "--packages",
    "com.dreamy.ui,com.dreamy.datasave",
  ]);
  assert.equal(adr.kind, "adr");

  const decRecall = runCli([
    "decisions",
    "recall",
    "--target",
    dir,
    "--files",
    "Assets/_Project/Features/Shop/ShopPanel.cs",
  ]);
  assert.equal(decRecall.items.length, 1);
  assert.match(decRecall.items[0].summary, /ShopPresenter/);

  // 1-command fast learn with automatic static verification -> immediately verified-local
  const learned1 = runCli([
    "learn",
    "--target",
    dir,
    "--operation",
    "validate",
    "--signature",
    "ERR_ASSERTION manifest lock missing",
    "--trigger",
    "ERR_ASSERTION manifest lock missing",
    "--action",
    "Restore Packages/packages-lock.json and rerun validate",
    "--files",
    "Packages/manifest.json",
    "--verify",
    "validate",
  ]);
  assert.equal(learned1.status, "verified-local");
  assert.equal(learned1.recurrenceCount, 1);
  assert.equal(learned1.modelCalls, 0);

  // Recall combining lessons + decisions
  const combined = runCli([
    "lessons",
    "recall",
    "--target",
    dir,
    "--query",
    "ERR_ASSERTION manifest lock",
    "--files",
    "Assets/_Project/Features/Shop/ShopPanel.cs",
    "--session",
    "s-combined",
    "--include-decisions",
  ]);
  assert.equal(combined.items.length, 1);
  assert.equal(combined.decisions.length, 1);

  // Trigger a second failure via Claude PostToolUseFailure -> increments recurrence to 2 AND auto-recalls lesson <300 bytes!
  const fail = dispatch(
    {
      hook_event_name: "PostToolUseFailure",
      session_id: "claude-autorecall",
      cwd: dir,
      tool_name: "Bash",
      tool_use_id: "tu_repeat",
      tool_input: { command: "npm run validate" },
      error: "ERR_ASSERTION manifest lock missing",
    },
    { root: dir, runtime: "claude", policy: { profile: "minimal" } },
  );
  assert.equal(fail.metrics.diagnostics[0].recurrenceCount >= 1, true);
  assert.ok(fail.output?.hookSpecificOutput?.additionalContext);
  assert.ok(Buffer.byteLength(fail.output.hookSpecificOutput.additionalContext) <= 300);

  // Second learn increments exact signature recurrence -> skills suggest recommends drafting a skill
  runCli([
    "learn",
    "--target",
    dir,
    "--operation",
    "validate",
    "--signature",
    "ERR_ASSERTION manifest lock missing",
    "--trigger",
    "ERR_ASSERTION manifest lock missing",
    "--action",
    "Restore Packages/packages-lock.json and rerun validate",
  ]);
  const suggested = runCli(["skills", "suggest", "--target", dir, "--min-count", "2"]);
  assert.equal(suggested.modelCalls, 0);
  assert.ok(suggested.suggestions.length >= 1);
  assert.match(suggested.suggestions[0].nextCommand, /dreamy-kit skills draft/);
});

test("harness architecture-lint passes clean Senior Unity C# and flags ServiceLocator-in-Update/leaf, async void, and Unity 6 warnings", (t) => {
  const dir = unityProject(t);
  const clean = spawnSync(process.execPath, [harness, "architecture-lint", dir], { encoding: "utf8" });
  assert.equal(clean.status, 0, clean.stdout);
  assert.equal(JSON.parse(clean.stdout).status, "pass");

  // Add bad leaf + hot-loop + async void + Unity 6 deprecated API
  fs.writeFileSync(
    path.join(dir, "Assets", "_Project", "ArrowProjectile.cs"),
    [
      "public class ArrowProjectile : MonoBehaviour {",
      "  void Update() { var a = ServiceLocator.Get<AudioService>(); var c = Camera.main; }",
      "  async void LoadStuff() { await UniTask.Yield(); }",
      "  void Bad() { var x = FindObjectOfType<ShopPanel>(); AudioSource.PlayClipAtPoint(null, default); }",
      "}",
    ].join("\n"),
  );
  const bad = spawnSync(process.execPath, [harness, "architecture-lint", dir], { encoding: "utf8" });
  assert.equal(bad.status, 1);
  const out = JSON.parse(bad.stdout);
  assert.equal(out.status, "fail");
  assert.ok(out.errors.some((e) => /leaf class/.test(e)));
  assert.ok(out.errors.some((e) => /per-frame/.test(e)));
  assert.ok(out.errors.some((e) => /async void/.test(e)));
  assert.ok(out.warnings.some((w) => /FindObject/.test(w)));
  assert.ok(out.warnings.some((w) => /Camera\.main/.test(w)));
  assert.ok(out.warnings.some((w) => /PlayClipAtPoint/.test(w)));
});

test("static-unity combined harness check and task verify --command static-unity emit fresh receipts", (t) => {
  const dir = unityProject(t);
  // Add .meta files so static-unity passes cleanly
  const metas = [
    ["Assets/_Project.meta", "folderAsset: yes\n"],
    ["Assets/_Project/Features.meta", "folderAsset: yes\n"],
    ["Assets/_Project/Features/Shop.meta", "folderAsset: yes\n"],
    ["Assets/_Project/GameInstaller.cs.meta", ""],
    ["Assets/_Project/Features/Shop/ShopService.cs.meta", ""],
    ["Assets/_Project/Features/Shop/ShopPanel.cs.meta", ""],
    ["Assets/_Project/Features/Shop/ShopConfig.cs.meta", ""],
    ["Assets/_Project/Features/Shop/PurchaseCompletedEvent.cs.meta", ""],
  ];
  metas.forEach(([rel, extra], i) => {
    const guid = String(i + 1).padStart(32, "a");
    fs.writeFileSync(path.join(dir, rel), `fileFormatVersion: 2\nguid: ${guid}\n${extra}`);
  });

  const combined = spawnSync(process.execPath, [harness, "static-unity", dir], { encoding: "utf8" });
  assert.equal(combined.status, 0, combined.stdout);
  assert.equal(JSON.parse(combined.stdout).status, "pass");

  const taskFile = path.join(dir, "task.json");
  fs.writeFileSync(
    taskFile,
    JSON.stringify({
      schemaVersion: 1,
      taskId: "static-check",
      status: "active",
      files: ["Assets/_Project/GameInstaller.cs"],
      objective: "Verify static Unity safety",
      nextAction: "Review receipt",
    }),
  );
  const receipt = runCli(["task", "verify", "--target", dir, "--command", "static-unity", "--input", taskFile]);
  assert.equal(receipt.status, "pass");
  assert.equal(receipt.commandId, "static-unity");
});

test("dreamy-kit index scans live com.dreamy.* APIs from Packages/ and Library/PackageCache/ (installed source wins)", (t) => {
  const dir = unityProject(t);

  // Embedded local package: Packages/com.dreamy.core (newer version 1.4.0 than baseline 1.1.2)
  fs.mkdirSync(path.join(dir, "Packages", "com.dreamy.core", "Runtime"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, "Packages", "com.dreamy.core", "package.json"),
    JSON.stringify({ name: "com.dreamy.core", version: "1.4.0" }),
  );
  fs.writeFileSync(
    path.join(dir, "Packages", "com.dreamy.core", "Runtime", "ServiceLocator.cs"),
    "public static class ServiceLocator { public static void Register<T>(T instance) {} public static T Resolve<T>() => default; }\n",
  );

  // Cached Git package: Library/PackageCache/com.dreamy.ui@abc1234567 (newer version 0.3.0 than baseline 0.1.1)
  fs.mkdirSync(path.join(dir, "Library", "PackageCache", "com.dreamy.ui@abc1234567", "Runtime"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, "Library", "PackageCache", "com.dreamy.ui@abc1234567", "package.json"),
    JSON.stringify({ name: "com.dreamy.ui", version: "0.3.0" }),
  );
  fs.writeFileSync(
    path.join(dir, "Library", "PackageCache", "com.dreamy.ui@abc1234567", "Runtime", "PanelManager.cs"),
    "public sealed class PanelManager { public UniTask OpenAsync<T>(string id) => default; public void CloseAll() {} }\n",
  );

  const res = runCli(["index", "--target", dir]);
  assert.equal(res.scannedDreamyPackages, 2);
  assert.ok(res.apiSurfaceBytes > 100 && res.apiSurfaceBytes <= 3500);

  const apiMd = fs.readFileSync(path.join(dir, ".dreamy", "dreamy-api-surface.md"), "utf8");
  assert.match(apiMd, /com\.dreamy\.core \(1\.4\.0/);
  assert.match(apiMd, /different-from-baseline/);
  assert.match(apiMd, /ServiceLocator/);
  assert.match(apiMd, /Resolve<T>\(\)/);
  assert.match(apiMd, /com\.dreamy\.ui \(0\.3\.0/);
  assert.match(apiMd, /PanelManager/);
  assert.match(apiMd, /OpenAsync<T>/);

  const mapMd = fs.readFileSync(path.join(dir, ".dreamy", "project-map.md"), "utf8");
  assert.match(mapMd, /dreamy-api-surface\.md/);
});

test("dreamy-lean preset drastically reduces Tier-1 skill count and all 16 Dreamy skills are compact with C# idioms", (t) => {
  const dir = unityProject(t);
  const lean = runCli(["list", "--resolved", "--target", dir, "--preset", "dreamy-lean"]);
  const full = runCli(["list", "--resolved", "--target", dir, "--preset", "dreamy-full"]);
  assert.ok(lean.skills.length < full.skills.length / 2, `Expected dreamy-lean (${lean.skills.length}) < half of dreamy-full (${full.skills.length})`);
  assert.ok(lean.skills.includes("dreamy-core"));
  assert.ok(lean.skills.includes("dreamy-ui"));
  assert.equal(lean.skills.includes("dreamy-audio"), false, "Uninstalled com.dreamy.audio should be filtered out");

  const idx = JSON.parse(fs.readFileSync(path.join(root, "skills", "index.json"), "utf8"));
  const dreamySkills = idx.skills.filter((s) => s.category === "dreamy");
  assert.equal(dreamySkills.length, 16);
  for (const s of dreamySkills) {
    assert.equal(s.authoringProfile, "compact-workflow", `${s.name} should be compact-workflow`);
    const text = fs.readFileSync(path.join(root, s.file), "utf8");
    assert.ok(Buffer.byteLength(text, "utf8") < 3200, `${s.name} exceeded 3200 bytes`);
    assert.match(text, /```(?:csharp|json)/, `${s.name} missing concrete code example`);
  }
});
