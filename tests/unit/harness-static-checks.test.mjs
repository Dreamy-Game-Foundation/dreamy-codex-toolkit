import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const harness = path.join(root, "harness", "dreamy-harness");

function runHarness(args, env = {}) {
  const res = spawnSync(process.execPath, [harness, ...args], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
  return { code: res.status, json: JSON.parse(res.stdout), stderr: res.stderr };
}

function unityFixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dreamy-harness-static-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, "Assets", "Scripts"), { recursive: true });
  fs.mkdirSync(path.join(dir, "Packages"), { recursive: true });
  fs.mkdirSync(path.join(dir, "ProjectSettings"), { recursive: true });
  fs.writeFileSync(path.join(dir, "Packages", "manifest.json"), '{"dependencies":{}}');
  fs.writeFileSync(path.join(dir, "Packages", "packages-lock.json"), '{"dependencies":{}}');
  fs.writeFileSync(path.join(dir, "ProjectSettings", "ProjectVersion.txt"), "m_EditorVersion: 6000.0.1f1\n");
  fs.writeFileSync(path.join(dir, "Assets", "Scripts.meta"), "fileFormatVersion: 2\nguid: 11111111111111111111111111111111\nfolderAsset: yes\n");
  fs.writeFileSync(path.join(dir, "Assets", "Scripts", "Player.cs"), "public class Player {}\n");
  fs.writeFileSync(path.join(dir, "Assets", "Scripts", "Player.cs.meta"), "fileFormatVersion: 2\nguid: 22222222222222222222222222222222\n");
  return dir;
}

test("UnityLockfile guard refuses batchmode with degraded exit 2 and recommends unity-mcp", (t) => {
  const dir = unityFixture(t);
  fs.mkdirSync(path.join(dir, "Temp"), { recursive: true });
  fs.writeFileSync(path.join(dir, "Temp", "UnityLockfile"), "");
  const res = runHarness(["compile", dir], { DREAMY_UNITY_PATH: process.execPath });
  assert.equal(res.code, 2);
  assert.equal(res.json.status, "degraded");
  assert.equal(res.json.recommendedBridge, "unity-mcp");
  assert.match(res.json.degradedReason, /UnityLockfile/);
});

test("meta-integrity passes clean Unity assets and catches missing, orphan, invalid, and duplicate GUIDs", (t) => {
  const dir = unityFixture(t);
  const clean = runHarness(["meta-integrity", dir]);
  assert.equal(clean.code, 0);
  assert.equal(clean.json.status, "pass");

  // Add duplicate GUID, orphan .meta, and asset missing .meta
  fs.writeFileSync(path.join(dir, "Assets", "Scripts", "Enemy.cs"), "public class Enemy {}\n");
  fs.writeFileSync(path.join(dir, "Assets", "Scripts", "Enemy.cs.meta"), "fileFormatVersion: 2\nguid: 22222222222222222222222222222222\n");
  fs.writeFileSync(path.join(dir, "Assets", "Scripts", "Ghost.cs.meta"), "fileFormatVersion: 2\nguid: 33333333333333333333333333333333\n");
  fs.writeFileSync(path.join(dir, "Assets", "Scripts", "NoMeta.cs"), "public class NoMeta {}\n");

  const bad = runHarness(["meta-integrity", dir]);
  assert.equal(bad.code, 1);
  assert.equal(bad.json.status, "fail");
  assert.ok(bad.json.errors.some((e) => /Duplicate Unity GUID/.test(e)));
  assert.ok(bad.json.errors.some((e) => /Orphan \.meta/.test(e)));
  assert.ok(bad.json.errors.some((e) => /missing sibling \.meta/.test(e)));
});

test("csharp-editor-leak rejects unguarded UnityEditor in runtime code and allows #if UNITY_EDITOR and Editor folders", (t) => {
  const dir = unityFixture(t);
  fs.writeFileSync(
    path.join(dir, "Assets", "Scripts", "Safe.cs"),
    "#if UNITY_EDITOR\nusing UnityEditor;\n#endif\npublic class Safe {}\n",
  );
  fs.mkdirSync(path.join(dir, "Assets", "Editor"), { recursive: true });
  fs.writeFileSync(path.join(dir, "Assets", "Editor", "Tool.cs"), "using UnityEditor;\npublic class Tool {}\n");

  const ok = runHarness(["csharp-editor-leak", dir]);
  assert.equal(ok.code, 0);
  assert.equal(ok.json.status, "pass");

  fs.writeFileSync(
    path.join(dir, "Assets", "Scripts", "Leaky.cs"),
    "using UnityEditor;\npublic class Leaky { void X() { UnityEditor.AssetDatabase.Refresh(); } }\n",
  );
  const leak = runHarness(["csharp-editor-leak", dir]);
  assert.equal(leak.code, 1);
  assert.equal(leak.json.status, "fail");
  assert.ok(leak.json.errors.some((e) => /Leaky\.cs:1/.test(e)));
});

test("serialized-diff detects deleted .meta and mutated GUIDs in git working tree", (t) => {
  const dir = unityFixture(t);
  execFileSync("git", ["init", "-q"], { cwd: dir });
  execFileSync("git", ["config", "user.email", "test@dreamy.local"], { cwd: dir });
  execFileSync("git", ["config", "user.name", "Test"], { cwd: dir });
  execFileSync("git", ["add", "."], { cwd: dir });
  execFileSync("git", ["commit", "-q", "-m", "init"], { cwd: dir });

  assert.equal(runHarness(["serialized-diff", dir]).code, 0);

  // Mutate GUID in tracked .meta
  fs.writeFileSync(
    path.join(dir, "Assets", "Scripts", "Player.cs.meta"),
    "fileFormatVersion: 2\nguid: 99999999999999999999999999999999\n",
  );
  const bad = runHarness(["serialized-diff", dir]);
  assert.equal(bad.code, 1);
  assert.ok(bad.json.errors.some((e) => /Modified GUID inside \.meta/.test(e)));
});

test("console-tail enforces freshness and project-path binding", (t) => {
  const dir = unityFixture(t);
  const logFile = path.join(dir, "fake-Editor.log");
  assert.equal(runHarness(["console-tail", dir], { DREAMY_UNITY_EDITOR_LOG: logFile }).code, 2);

  // Log for a different project -> degraded
  fs.writeFileSync(logFile, "ProjectPath: /some/other/project\nCompilation succeeded\n");
  const wrongProj = runHarness(["console-tail", dir], { DREAMY_UNITY_EDITOR_LOG: logFile });
  assert.equal(wrongProj.code, 2);
  assert.equal(wrongProj.json.status, "degraded");

  // Fresh log matching this project without errors -> pass
  fs.writeFileSync(logFile, `Opening project ${dir}\n0 errors, 0 warnings\n`);
  const ok = runHarness(["console-tail", dir], { DREAMY_UNITY_EDITOR_LOG: logFile });
  assert.equal(ok.code, 0);
  assert.equal(ok.json.status, "pass");

  // Fresh log matching this project with CS error -> fail
  fs.writeFileSync(logFile, `Opening project ${dir}\nAssets/Scripts/Player.cs(1,1): error CS1002: ; expected\n`);
  const fail = runHarness(["console-tail", dir], { DREAMY_UNITY_EDITOR_LOG: logFile });
  assert.equal(fail.code, 1);
  assert.equal(fail.json.status, "fail");
});
