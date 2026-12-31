import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const cli = path.join(root, "src", "cli.js");

function makeDir(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function run(args, env = {}) {
  return JSON.parse(
    execFileSync(process.execPath, [cli, ...args, "--json"], {
      cwd: root,
      encoding: "utf8",
      env: { ...process.env, ...env },
    }),
  );
}

test("export-plugin builds valid Claude Code and Antigravity plugin bundles", (t) => {
  const claudeOut = makeDir(t, "dreamy-plugin-claude-");
  const cRes = run(["export-plugin", "--runtime", "claude", "--preset", "core", "--out", claudeOut, "--with-unity-mcp"]);
  assert.equal(cRes.status, "ok");
  assert.ok(fs.existsSync(path.join(claudeOut, ".claude-plugin", "plugin.json")));
  const cManifest = JSON.parse(fs.readFileSync(path.join(claudeOut, ".claude-plugin", "plugin.json"), "utf8"));
  assert.match(cManifest.repository, /^https:\/\//);
  assert.doesNotMatch(cManifest.repository, /\.git$/);
  assert.ok(fs.existsSync(path.join(claudeOut, "README.md")));
  assert.ok(fs.readFileSync(path.join(claudeOut, "README.md"), "utf8").split(/\s+/).length >= 40);
  assert.ok(fs.existsSync(path.join(claudeOut, "agents", "dreamy-project-analyst.md")));
  assert.ok(fs.existsSync(path.join(claudeOut, "rules", "dreamy-core.md")));
  assert.ok(fs.existsSync(path.join(claudeOut, "hooks", "hooks.json")));
  assert.ok(fs.existsSync(path.join(claudeOut, ".mcp.json")));

  const agyOut = makeDir(t, "dreamy-plugin-agy-");
  const aRes = run(["export-plugin", "--runtime", "antigravity", "--preset", "core", "--out", agyOut, "--with-unity-mcp"]);
  assert.equal(aRes.status, "ok");
  assert.ok(fs.existsSync(path.join(agyOut, "plugin.json")));
  // Antigravity requires hooks.json directly at plugin root
  const agyHooks = JSON.parse(fs.readFileSync(path.join(agyOut, "hooks.json"), "utf8"));
  assert.equal(agyHooks["dreamy-toolkit"].enabled, false);
  const agyRules = path.join(agyOut, "rules", "AGENTS.md");
  assert.ok(fs.existsSync(agyRules));
  assert.ok(fs.statSync(agyRules).size < 24_000);
  assert.ok(fs.existsSync(path.join(agyOut, "skills", "dreamy-specialists", "SKILL.md")));
  assert.ok(fs.existsSync(path.join(agyOut, "mcp_config.json")));
});

test("mcp configure preserves foreign servers and supports remove cleanly", (t) => {
  const project = makeDir(t, "dreamy-mcp-proj-");
  const agyHome = makeDir(t, "dreamy-mcp-agy-");
  fs.writeFileSync(
    path.join(project, ".mcp.json"),
    JSON.stringify({ mcpServers: { "existing-server": { url: "https://example.local/mcp" } } }, null, 2),
  );

  const cfg = run(
    ["mcp", "configure", "--target", project, "--runtime", "claude", "--server-name", "unity-mcp", "--url", "http://127.0.0.1:8080/mcp"],
    { DREAMY_ANTIGRAVITY_HOME: agyHome },
  );
  assert.equal(cfg.results.claude.status, "ok");
  const after = JSON.parse(fs.readFileSync(path.join(project, ".mcp.json"), "utf8"));
  assert.ok(after.mcpServers["existing-server"]);
  assert.equal(after.mcpServers["unity-mcp"].url, "http://127.0.0.1:8080/mcp");

  run(["mcp", "remove", "--target", project, "--runtime", "claude", "--server-name", "unity-mcp"]);
  const cleaned = JSON.parse(fs.readFileSync(path.join(project, ".mcp.json"), "utf8"));
  assert.ok(cleaned.mcpServers["existing-server"]);
  assert.equal(cleaned.mcpServers["unity-mcp"], undefined);

  const globalClaude = run(
    ["mcp", "configure", "--target", "global", "--runtime", "claude", "--server-name", "unity-mcp", "--url", "http://127.0.0.1:8080/mcp"],
    { DREAMY_CLAUDE_HOME: path.join(project, ".fake-claude") },
  );
  assert.equal(globalClaude.results.claude.status, "manual-required");
  assert.match(globalClaude.results.claude.recommendedCommand, /claude mcp add --scope user --transport http unity-mcp/);
});

test("Claude and Antigravity benchmark adapters report honest not-run when executable is absent", (t) => {
  const tmp = makeDir(t, "dreamy-bench-adapters-");
  const prompt = path.join(tmp, "prompt.txt");
  fs.writeFileSync(prompt, "hello");

  for (const [adapter, envVar] of [
    ["benchmarks/adapters/claude-exec.mjs", "DREAMY_CLAUDE_EXECUTABLE"],
    ["benchmarks/adapters/antigravity-exec.mjs", "DREAMY_AGY_EXECUTABLE"],
  ]) {
    const out = path.join(tmp, path.basename(adapter) + ".out.txt");
    const res = spawnSync(process.execPath, [path.join(root, adapter), prompt, out], {
      cwd: root,
      encoding: "utf8",
      env: { ...process.env, [envVar]: path.join(tmp, "nonexistent-cli-bin") },
    });
    assert.equal(res.status, 2);
    const status = JSON.parse(fs.readFileSync(path.join(tmp, "adapter-status.json"), "utf8"));
    assert.equal(status.status, "not-run");
  }
});
