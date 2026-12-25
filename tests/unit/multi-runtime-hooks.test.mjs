import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { dispatch } from "../../src/hooks/dispatcher.mjs";
import { configureHooks, removeHooks, hooksDoctor } from "../../src/hooks/install.mjs";
import { probeRuntimeHooks } from "../../src/hooks/multi-probe.mjs";
import { writeCheckpoint } from "../../src/verification-plan.mjs";
import { listRecords } from "../../src/knowledge/store.mjs";
import { readJson } from "../../src/lib/local-data.mjs";

const toolkit = fileURLToPath(new URL("../../", import.meta.url));

function workspace(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "dreamy-multi-hooks-"));
  fs.writeFileSync(path.join(root, "source.txt"), "original");
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

test("Claude hook adapter: SessionStart, PostToolUseFailure, PreToolUse .meta guards, and Stop", (t) => {
  const root = workspace(t);
  writeCheckpoint(root, "claude-s1", {
    schemaVersion: 1,
    taskId: "claude-task",
    status: "active",
    files: ["source.txt"],
    nextAction: "Verify Claude hook flow",
  });

  // SessionStart injects additionalContext
  const start = dispatch(
    { hook_event_name: "SessionStart", session_id: "claude-s1", cwd: root },
    { root, runtime: "claude", policy: { profile: "minimal" } },
  );
  assert.match(start.output.hookSpecificOutput.additionalContext, /Verify Claude hook flow/);

  // PostToolUseFailure records sanitized observation
  const fail = dispatch(
    {
      hook_event_name: "PostToolUseFailure",
      session_id: "claude-s1",
      cwd: root,
      tool_name: "Bash",
      tool_use_id: "toolu_fail_1",
      tool_input: { command: "npm run test --token=secret999" },
      error: "ERR_ASSERTION failed token=secret999",
    },
    { root, runtime: "claude", policy: { profile: "minimal" } },
  );
  assert.equal(fail.output, null);
  assert.equal(fail.metrics.diagnostics[0].outcome, "failure-recorded");
  const obs = listRecords(root, "observations");
  assert.equal(obs.length, 1);
  assert.equal(obs[0].operation, "unit");
  assert.equal(JSON.stringify(obs).includes("secret999"), false);

  // PreToolUse strict guard blocks shell rm *.meta AND Write without guid: AND Edit mutating guid:
  const rmMeta = dispatch(
    {
      hook_event_name: "PreToolUse",
      session_id: "claude-s1",
      cwd: root,
      tool_name: "Bash",
      tool_input: { command: "rm Assets/Hero.prefab.meta" },
    },
    { root, runtime: "claude", policy: { profile: "strict" } },
  );
  assert.equal(rmMeta.output.hookSpecificOutput.permissionDecision, "deny");

  const corruptWrite = dispatch(
    {
      hook_event_name: "PreToolUse",
      session_id: "claude-s1",
      cwd: root,
      tool_name: "Write",
      tool_input: { file_path: "Assets/Hero.cs.meta", content: "fileFormatVersion: 2\n" },
    },
    { root, runtime: "claude", policy: { profile: "strict" } },
  );
  assert.equal(corruptWrite.output.hookSpecificOutput.permissionDecision, "deny");

  const validWrite = dispatch(
    {
      hook_event_name: "PreToolUse",
      session_id: "claude-s1",
      cwd: root,
      tool_name: "Write",
      tool_input: {
        file_path: "Assets/Hero.cs.meta",
        content: "fileFormatVersion: 2\nguid: 0123456789abcdef0123456789abcdef\n",
      },
    },
    { root, runtime: "claude", policy: { profile: "strict" } },
  );
  assert.equal(validWrite.output, null);

  // Stop blocks once then respects stop_hook_active
  const stop1 = dispatch(
    { hook_event_name: "Stop", session_id: "claude-s1", cwd: root, stop_hook_active: false },
    { root, runtime: "claude", policy: { profile: "standard" } },
  );
  assert.equal(stop1.output.decision, "block");
  const stopActive = dispatch(
    { hook_event_name: "Stop", session_id: "claude-s1", cwd: root, stop_hook_active: true },
    { root, runtime: "claude", policy: { profile: "standard" } },
  );
  assert.equal(stopActive.output, null);
});

test("Antigravity hook adapter emits strict protojson outputs and respects continuationActive/USER_CANCELED", (t) => {
  const root = workspace(t);
  writeCheckpoint(root, "conv-agy-1", {
    schemaVersion: 1,
    taskId: "agy-task",
    status: "active",
    files: ["source.txt"],
    nextAction: "Check Antigravity strict protojson",
  });

  // SessionStart -> ONLY { injectSteps: [{ systemMessage: { systemMessage } }] }
  const start = dispatch(
    {
      hookEventName: "SessionStart",
      conversationId: "conv-agy-1",
      workspacePaths: [root],
      cwd: root,
    },
    { root, runtime: "antigravity", policy: { profile: "minimal" } },
  );
  assert.deepEqual(Object.keys(start.output), ["injectSteps"]);
  assert.match(start.output.injectSteps[0].systemMessage.systemMessage, /Check Antigravity strict protojson/);

  // PreToolUse -> ONLY { decision: "deny", reason }
  const denyShell = dispatch(
    {
      hookEventName: "PreToolUse",
      conversationId: "conv-agy-1",
      cwd: root,
      toolCall: { id: "tc1", name: "run_command", args: { CommandLine: "git rm Assets/A.meta" } },
    },
    { root, runtime: "antigravity", policy: { profile: "strict" } },
  );
  assert.deepEqual(Object.keys(denyShell.output).sort(), ["decision", "reason"]);
  assert.equal(denyShell.output.decision, "deny");

  const denyEditGuid = dispatch(
    {
      hookEventName: "PreToolUse",
      conversationId: "conv-agy-1",
      cwd: root,
      toolCall: {
        id: "tc2",
        name: "edit_file",
        args: {
          Path: "Assets/A.cs.meta",
          Target: "guid: 11111111111111111111111111111111",
          Replacement: "guid: 22222222222222222222222222222222",
        },
      },
    },
    { root, runtime: "antigravity", policy: { profile: "strict" } },
  );
  assert.equal(denyEditGuid.output.decision, "deny");

  // PostToolUse with camelCase error records failure
  const postFail = dispatch(
    {
      hookEventName: "PostToolUse",
      conversationId: "conv-agy-1",
      cwd: root,
      toolCall: { id: "tc3", name: "run_command", args: { CommandLine: "npm run validate" } },
      error: "exit status 1: EACCES",
    },
    { root, runtime: "antigravity", policy: { profile: "minimal" } },
  );
  assert.equal(postFail.output, null);
  assert.equal(listRecords(root, "observations").length, 1);

  // Stop respects USER_CANCELED and continuationActive; otherwise emits { decision: "continue", reason }
  const canceled = dispatch(
    {
      hookEventName: "Stop",
      conversationId: "conv-agy-1",
      cwd: root,
      terminationReason: "USER_CANCELED",
      continuationActive: false,
    },
    { root, runtime: "antigravity", policy: { profile: "standard" } },
  );
  assert.equal(canceled.output, null);

  const stopContinue = dispatch(
    {
      hookEventName: "Stop",
      conversationId: "conv-agy-1",
      cwd: root,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
    },
    { root, runtime: "antigravity", policy: { profile: "standard" } },
  );
  assert.deepEqual(Object.keys(stopContinue.output).sort(), ["decision", "reason"]);
  assert.equal(stopContinue.output.decision, "continue");
});

test("Claude and Antigravity hook installers preserve foreign config and pass multi-probe", async (t) => {
  const root = workspace(t);

  // Seed foreign Claude settings.json
  fs.mkdirSync(path.join(root, ".claude"), { recursive: true });
  const origClaude = {
    permissions: { allow: ["Read"] },
    hooks: {
      SessionStart: [{ hooks: [{ type: "command", command: "echo user-claude" }] }],
    },
  };
  fs.writeFileSync(path.join(root, ".claude", "settings.json"), JSON.stringify(origClaude, null, 2));

  configureHooks(toolkit, root, { runtime: "claude", profile: "strict" });
  const claudeCfg = readJson(path.join(root, ".claude", "settings.json"));
  assert.deepEqual(claudeCfg.permissions, { allow: ["Read"] });
  assert.equal(claudeCfg.hooks.SessionStart.length, 2);
  assert.ok(claudeCfg.hooks.PostToolUseFailure?.length === 1);
  assert.ok(claudeCfg.hooks.PreToolUse?.length === 1);

  // Verify Codex hooks never leak Claude-only PostToolUseFailure
  configureHooks(toolkit, root, { runtime: "codex", profile: "strict" });
  const codexCfg = readJson(path.join(root, ".codex", "hooks.json"));
  assert.equal(codexCfg.hooks.PostToolUseFailure, undefined);
  removeHooks(root, { runtime: "codex" });

  const claudeProbe = await probeRuntimeHooks(root, { runtime: "claude" });
  assert.equal(claudeProbe.discovery, "complete");
  assert.equal(claudeProbe.operational, false);
  assert.equal(claudeProbe.foreignHooks.length, 1);

  removeHooks(root, { runtime: "claude" });
  assert.deepEqual(readJson(path.join(root, ".claude", "settings.json")), origClaude);

  // Seed foreign Antigravity .agents/hooks.json
  fs.mkdirSync(path.join(root, ".agents"), { recursive: true });
  const origAgy = {
    "user-lint": {
      PostToolUse: [{ matcher: "run_command", hooks: [{ type: "command", command: "echo lint" }] }],
    },
  };
  fs.writeFileSync(path.join(root, ".agents", "hooks.json"), JSON.stringify(origAgy, null, 2));

  configureHooks(toolkit, root, { runtime: "antigravity", profile: "strict" });
  const agyCfg = readJson(path.join(root, ".agents", "hooks.json"));
  assert.deepEqual(agyCfg["user-lint"], origAgy["user-lint"]);
  // Verify Flat vs Grouped Antigravity structure
  assert.equal(typeof agyCfg["dreamy-toolkit"].SessionStart[0].command, "string");
  assert.equal(typeof agyCfg["dreamy-toolkit"].Stop[0].command, "string");
  assert.equal(typeof agyCfg["dreamy-toolkit"].PreToolUse[0].matcher, "string");
  assert.ok(Array.isArray(agyCfg["dreamy-toolkit"].PostToolUse[0].hooks));

  const agyProbe = await probeRuntimeHooks(root, { runtime: "antigravity" });
  assert.equal(agyProbe.discovery, "complete");
  assert.deepEqual(agyProbe.schemaIssues, []);
  assert.equal(agyProbe.foreignHooks.length, 1);
  assert.equal(hooksDoctor(root, { runtime: "antigravity" }).configuration, "detected");

  removeHooks(root, { runtime: "antigravity" });
  assert.deepEqual(readJson(path.join(root, ".agents", "hooks.json")), origAgy);
});
