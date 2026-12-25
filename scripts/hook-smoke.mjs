import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { configureHooks, hookPaths } from "../src/hooks/install.mjs";
import { writeCheckpoint } from "../src/verification-plan.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));

function runFixtureForRuntime(workspace, runtime, payload, expectedSubstring) {
  configureHooks(root, workspace, {
    runtime,
    profile: "minimal",
    recordReceipts: true,
  });
  const p = hookPaths(workspace, runtime);
  const args = [
    path.join(p.runtimeDir, "src/hooks/runner.mjs"),
    "--root",
    workspace,
    "--policy",
    p.policy,
    ...(runtime !== "codex" ? ["--runtime", runtime] : []),
  ];
  const r = spawnSync(process.execPath, args, {
    input: JSON.stringify(payload),
    encoding: "utf8",
    timeout: 5000,
  });
  if (r.error || r.status !== 0 || !r.stdout.includes(expectedSubstring)) {
    throw Error(`Fixture smoke failed for ${runtime}: ${r.error?.message || r.stderr || r.stdout}`);
  }
  return JSON.parse(r.stdout);
}

export function fixtureSmoke() {
  const workspace = fs.mkdtempSync(
    path.join(os.tmpdir(), "dreamy hook smoke "),
  );
  try {
    fs.writeFileSync(path.join(workspace, "source.txt"), "fixture");
    writeCheckpoint(workspace, "smoke-codex", {
      schemaVersion: 1,
      taskId: "smoke",
      status: "active",
      files: ["source.txt"],
      objective: "fixture",
      nextAction: "Inspect source.txt",
    });
    writeCheckpoint(workspace, "smoke-claude", {
      schemaVersion: 1,
      taskId: "smoke",
      status: "active",
      files: ["source.txt"],
      objective: "fixture",
      nextAction: "Inspect source.txt",
    });
    writeCheckpoint(workspace, "smoke-agy", {
      schemaVersion: 1,
      taskId: "smoke",
      status: "active",
      files: ["source.txt"],
      objective: "fixture",
      nextAction: "Inspect source.txt",
    });

    const codexOut = runFixtureForRuntime(
      workspace,
      "codex",
      { hook_event_name: "SessionStart", session_id: "smoke-codex", cwd: workspace, source: "resume" },
      "Inspect source.txt",
    );
    const claudeOut = runFixtureForRuntime(
      workspace,
      "claude",
      { hook_event_name: "SessionStart", session_id: "smoke-claude", cwd: workspace },
      "Inspect source.txt",
    );
    const agyOut = runFixtureForRuntime(
      workspace,
      "antigravity",
      { hookEventName: "SessionStart", conversationId: "smoke-agy", workspacePaths: [workspace], cwd: workspace },
      "Inspect source.txt",
    );

    if (!codexOut.hookSpecificOutput?.additionalContext || !claudeOut.hookSpecificOutput?.additionalContext || !agyOut.injectSteps?.[0]?.systemMessage?.systemMessage) {
      throw Error("Fixture smoke output schema mismatch across runtimes");
    }

    return {
      schemaVersion: 1,
      status: "pass",
      kind: "hook-adapter-fixture",
      runtimes: {
        codex: "pass",
        claude: "pass",
        antigravity: "pass",
      },
      nativeLifecycle: {
        status: "not-run",
        reason:
          "Use a trusted native Codex, Claude Code, or Antigravity session to observe delivery; no trust bypass or model request is performed",
      },
      platform: process.platform,
    };
  } finally {
    fs.rmSync(workspace, { recursive: true, force: true });
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  console.log(JSON.stringify(fixtureSmoke(), null, 2));
}
