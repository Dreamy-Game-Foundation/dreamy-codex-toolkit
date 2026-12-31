import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseFrontmatter } from "../../src/core/frontmatter.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const cli = path.join(root, "src", "cli.js");

function run(args, env = {}) {
  const finalArgs = args.includes("--json") ? args : [...args, "--json"];
  return JSON.parse(
    execFileSync(process.execPath, [cli, ...finalArgs], {
      cwd: root,
      encoding: "utf8",
      env: { ...process.env, ...env },
    }),
  );
}

function makeTempDir(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test("YAML frontmatter parser handles multiline block scalars, lists, and inline JSON", () => {
  const parsed = parseFrontmatter(
    [
      "---",
      "name: sample-skill",
      "description: >-",
      "  First line of folded description",
      "  second line continues here.",
      'requires.packages: ["com.dreamy.core", "com.dreamy.ui"]',
      "paths:",
      '  - "Assets/**/*.cs"',
      '  - "Packages/**/*.cs"',
      "---",
      "# Body",
      "",
    ].join("\r\n"),
  );
  assert.equal(parsed.data.name, "sample-skill");
  assert.equal(parsed.data.description, "First line of folded description second line continues here.");
  assert.deepEqual(parsed.data["requires.packages"], ["com.dreamy.core", "com.dreamy.ui"]);
  assert.deepEqual(parsed.data.paths, ["Assets/**/*.cs", "Packages/**/*.cs"]);
  assert.match(parsed.body, /# Body/);
});

test("Claude Code project install emits agents with writePolicy tools, path-scoped rules, skills, and CLAUDE.md", (t) => {
  const target = makeTempDir(t, "dreamy-claude-proj-");
  fs.writeFileSync(path.join(target, "CLAUDE.md"), "# Existing Claude Notes\n\nPreserve me.\n");

  const install = run(["install", "--target", target, "--preset", "unity-minimal", "--runtime", "claude"]);
  assert.equal(install.status, "ok");
  assert.deepEqual(install.runtimes, ["claude"]);

  const claudeMd = fs.readFileSync(path.join(target, "CLAUDE.md"), "utf8");
  assert.match(claudeMd, /# Existing Claude Notes/);
  assert.match(claudeMd, /DREAMY-TOOLKIT:START schema=2/);

  // Compiled subagent with writePolicy-derived tools and resolved rule references (no broken repo-root paths)
  const analyst = fs.readFileSync(path.join(target, ".claude", "agents", "dreamy-project-analyst.md"), "utf8");
  const analystFront = parseFrontmatter(analyst);
  assert.equal(analystFront.data.name, "dreamy-project-analyst");
  assert.deepEqual(analystFront.data.tools, ["Read", "Grep", "Glob"]);
  assert.doesNotMatch(analyst, /`docs\/agent-kernel\.md`/);

  const dev = fs.readFileSync(path.join(target, ".claude", "agents", "dreamy-unity-developer.md"), "utf8");
  const devFront = parseFrontmatter(dev);
  assert.ok(devFront.data.tools.includes("Edit"));
  assert.ok(devFront.data.tools.includes("Bash"));
  assert.doesNotMatch(dev, /`rules\/core\/senior-core\.md`/);
  assert.match(dev, /\.claude\/rules\/dreamy-core\.md/);

  // Path-scoped rules
  assert.ok(fs.existsSync(path.join(target, ".claude", "rules", "dreamy-core.md")));
  const serRules = fs.readFileSync(path.join(target, ".claude", "rules", "dreamy-serialization-assets.md"), "utf8");
  const serFront = parseFrontmatter(serRules);
  assert.ok(serFront.data.paths.includes("**/*.meta"));
  assert.ok(serFront.data.paths.includes("**/*.asmdef"));

  // Skills installed under .claude/skills/
  assert.ok(fs.existsSync(path.join(target, ".claude", "skills", "unity-foundations", "SKILL.md")));

  // Clean uninstall restores CLAUDE.md byte-for-byte
  const uninstall = run(["uninstall", "--target", target, "--runtime", "claude"]);
  assert.equal(uninstall.status, "ok");
  assert.equal(fs.readFileSync(path.join(target, "CLAUDE.md"), "utf8"), "# Existing Claude Notes\n\nPreserve me.\n");
  assert.equal(fs.existsSync(path.join(target, ".claude", "agents", "dreamy-project-analyst.md")), false);
  assert.equal(fs.existsSync(path.join(target, ".claude", "rules", "dreamy-core.md")), false);
});

test("Antigravity project install emits rules under 24KB cap, specialists skill, skills, and AGENTS.md", (t) => {
  const target = makeTempDir(t, "dreamy-agy-proj-");
  const install = run(["install", "--target", target, "--preset", "dreamy-full", "--runtime", "antigravity"]);
  assert.equal(install.status, "ok");
  assert.deepEqual(install.runtimes, ["antigravity"]);

  const rulesFile = path.join(target, ".agents", "rules", "dreamy-core.md");
  assert.ok(fs.existsSync(rulesFile));
  assert.ok(fs.statSync(rulesFile).size < 24_000, "Antigravity rule file must remain strictly under 24 KB");

  const specSkill = path.join(target, ".agents", "skills", "dreamy-specialists", "SKILL.md");
  const specRoles = path.join(target, ".agents", "skills", "dreamy-specialists", "references", "roles.md");
  assert.ok(fs.existsSync(specSkill));
  assert.ok(fs.existsSync(specRoles));
  assert.equal(parseFrontmatter(fs.readFileSync(specSkill, "utf8")).data.name, "dreamy-specialists");
  assert.match(fs.readFileSync(specRoles, "utf8"), /\.agents\/rules\/dreamy-core\.md/);
});

test("multi-runtime coexistence shares AGENTS.md and .agents/skills with ref-counted partial uninstall", (t) => {
  const target = makeTempDir(t, "dreamy-all-runtimes-");
  fs.writeFileSync(path.join(target, "AGENTS.md"), "# Shared User Header\n");
  fs.writeFileSync(path.join(target, "CLAUDE.md"), "# Claude User Header\n");

  const install = run(["install", "--target", target, "--preset", "core", "--runtime", "all"]);
  assert.equal(install.status, "ok");
  assert.deepEqual(install.runtimes, ["codex", "claude", "antigravity"]);

  // Single managed block in AGENTS.md shared between Codex and Antigravity
  const agentsText = fs.readFileSync(path.join(target, "AGENTS.md"), "utf8");
  assert.equal((agentsText.match(/DREAMY-CODEX:START/g) || []).length, 1);
  assert.ok(fs.existsSync(path.join(target, ".codex", "agents", "dreamy-project-analyst.toml")));
  assert.ok(fs.existsSync(path.join(target, ".claude", "agents", "dreamy-project-analyst.md")));
  assert.ok(fs.existsSync(path.join(target, ".agents", "rules", "dreamy-core.md")));
  assert.ok(fs.existsSync(path.join(target, ".agents", "skills", "dreamy-specialists", "SKILL.md")));

  // Seed user data in .dreamy/ to confirm preservation across all uninstalls
  fs.mkdirSync(path.join(target, ".dreamy", "knowledge"), { recursive: true });
  fs.writeFileSync(path.join(target, ".dreamy", "knowledge", "keep.json"), '{"keep":true}');

  // 1. Uninstall codex ONLY -> .codex/agents removed, but shared .agents/skills & AGENTS.md stay for Antigravity!
  const rmCodex = run(["uninstall", "--target", target, "--runtime", "codex"]);
  assert.equal(rmCodex.status, "ok");
  assert.deepEqual(rmCodex.remainingRuntimes, ["claude", "antigravity"]);
  assert.equal(fs.existsSync(path.join(target, ".codex", "agents", "dreamy-project-analyst.toml")), false);
  assert.ok(fs.existsSync(path.join(target, ".agents", "skills", "dreamy-specialists", "SKILL.md")));
  assert.match(fs.readFileSync(path.join(target, "AGENTS.md"), "utf8"), /DREAMY-CODEX:START/);
  assert.ok(fs.existsSync(path.join(target, "Tools", "dreamy-kit")));

  // 2. Uninstall antigravity -> AGENTS.md block & .agents/* cleaned, Claude stays intact!
  const rmAgy = run(["uninstall", "--target", target, "--runtime", "antigravity"]);
  assert.equal(rmAgy.status, "ok");
  assert.deepEqual(rmAgy.remainingRuntimes, ["claude"]);
  assert.equal(fs.readFileSync(path.join(target, "AGENTS.md"), "utf8"), "# Shared User Header\n");
  assert.equal(fs.existsSync(path.join(target, ".agents", "rules", "dreamy-core.md")), false);
  assert.ok(fs.existsSync(path.join(target, ".claude", "agents", "dreamy-project-analyst.md")));

  // 3. Uninstall claude -> full cleanup, user headers & .dreamy/ data preserved
  const rmClaude = run(["uninstall", "--target", target, "--runtime", "claude"]);
  assert.equal(rmClaude.status, "ok");
  assert.equal(fs.readFileSync(path.join(target, "CLAUDE.md"), "utf8"), "# Claude User Header\n");
  assert.equal(fs.existsSync(path.join(target, "Tools", "dreamy-kit")), false);
  assert.ok(fs.existsSync(path.join(target, ".dreamy", "knowledge", "keep.json")));
});

test("global multi-runtime install isolates Claude and Antigravity homes cleanly", (t) => {
  const codexHome = makeTempDir(t, "dreamy-g-codex-");
  const agentsHome = makeTempDir(t, "dreamy-g-agents-");
  const claudeHome = makeTempDir(t, "dreamy-g-claude-");
  const agyHome = makeTempDir(t, "dreamy-g-agy-");
  const env = {
    DREAMY_CODEX_HOME: codexHome,
    DREAMY_AGENTS_HOME: agentsHome,
    DREAMY_CLAUDE_HOME: claudeHome,
    DREAMY_ANTIGRAVITY_HOME: agyHome,
  };

  const install = run(["install", "--target", "global", "--preset", "core", "--runtime", "all"], env);
  assert.equal(install.status, "ok");
  assert.ok(fs.existsSync(path.join(claudeHome, "CLAUDE.md")));
  assert.ok(fs.existsSync(path.join(claudeHome, "agents", "dreamy-project-analyst.md")));
  assert.ok(fs.existsSync(path.join(claudeHome, "rules", "dreamy-core.md")));
  assert.ok(fs.existsSync(path.join(agyHome, "AGENTS.md")));
  assert.ok(fs.existsSync(path.join(agyHome, "rules", "dreamy-core.md")));
  assert.ok(fs.existsSync(path.join(agyHome, "skills", "dreamy-specialists", "SKILL.md")));

  const uninstall = run(["uninstall", "--target", "global", "--runtime", "all"], env);
  assert.equal(uninstall.status, "ok");
  assert.equal(fs.existsSync(path.join(claudeHome, "agents", "dreamy-project-analyst.md")), false);
  assert.equal(fs.existsSync(path.join(agyHome, "rules", "dreamy-core.md")), false);
});

test("brand migration upgrades legacy DREAMY-CODEX markers to neutral DREAMY-TOOLKIT without drift", (t) => {
  const target = makeTempDir(t, "dreamy-brand-migrate-");
  const userText = "# Project Notes\n\nKeep exact bytes.\n";
  fs.writeFileSync(path.join(target, "AGENTS.md"), userText);

  run(["install", "--target", target, "--preset", "core"]);
  assert.match(fs.readFileSync(path.join(target, "AGENTS.md"), "utf8"), /DREAMY-CODEX:START schema=1/);

  const dry = run(["migrate", "--target", target, "--dry-run"]);
  assert.equal(dry.status, "planned");
  assert.equal(dry.needsMarkerUpgrade, true);

  const migrated = run(["migrate", "--target", target]);
  assert.equal(migrated.status, "migrated");
  assert.equal(migrated.markerKind, "toolkit-v2");
  assert.match(fs.readFileSync(path.join(target, "AGENTS.md"), "utf8"), /DREAMY-TOOLKIT:START schema=2/);

  // Doctor, update, and uninstall continue working smoothly after migration
  const doc = run(["doctor", "--target", target]);
  const blockCheck = doc.checks.find((c) => c.id === "managed-block");
  assert.equal(blockCheck.severity, "INFO");

  const uninstall = run(["uninstall", "--target", target]);
  assert.equal(uninstall.status, "ok");
  assert.equal(fs.readFileSync(path.join(target, "AGENTS.md"), "utf8"), userText);
});

test("E2E acceptance: Claude-only doctor resolution + all-runtime hooks + portable bundled CLI index/remember/lint + partial uninstall", (t) => {
  // 1. Claude-only doctor auto-resolves .claude/agents and .claude/skills without --runtime flag
  const claudeOnly = makeTempDir(t, "dreamy-e2e-claude-doc-");
  run(["install", "--target", claudeOnly, "--preset", "dreamy-lean", "--runtime", "claude"]);
  const cDoc = run(["doctor", "--target", claudeOnly]);
  assert.deepEqual(cDoc.runtimes, ["claude"]);
  assert.equal(cDoc.checks.find((c) => c.id === "project-agents").severity, "INFO");
  assert.equal(cDoc.checks.find((c) => c.id === "project-skills").severity, "INFO");
  assert.equal(cDoc.checks.find((c) => c.id === "managed-block").severity, "INFO");
  // dreamy-lean includes path-scoped dreamy-packages.md rule and dreamy-unity-developer specialist
  const pkgRules = fs.readFileSync(path.join(claudeOnly, ".claude", "rules", "dreamy-packages.md"), "utf8");
  assert.ok(parseFrontmatter(pkgRules).data.paths.includes("Packages/com.dreamy.*/**"));
  assert.ok(fs.existsSync(path.join(claudeOnly, ".claude", "agents", "dreamy-unity-developer.md")));

  // 2. All-runtime install with hooks + Unity project + bundled portable CLI execution
  const proj = makeTempDir(t, "dreamy-e2e-all-");
  fs.mkdirSync(path.join(proj, "Packages", "com.dreamy.core", "Runtime"), { recursive: true });
  fs.mkdirSync(path.join(proj, "ProjectSettings"), { recursive: true });
  fs.mkdirSync(path.join(proj, "Assets", "_Project"), { recursive: true });
  fs.writeFileSync(path.join(proj, "Packages", "manifest.json"), '{"dependencies":{"com.dreamy.core":"1.2.0"}}');
  fs.writeFileSync(path.join(proj, "Packages", "packages-lock.json"), '{"dependencies":{"com.dreamy.core":{"version":"1.2.0"}}}');
  fs.writeFileSync(path.join(proj, "ProjectSettings", "ProjectVersion.txt"), "m_EditorVersion: 6000.0.23f1\n");
  fs.writeFileSync(path.join(proj, "Packages", "com.dreamy.core", "package.json"), '{"name":"com.dreamy.core","version":"1.2.0"}');
  fs.writeFileSync(path.join(proj, "Packages", "com.dreamy.core", "Runtime", "ServiceLocator.cs"), "public static class ServiceLocator { public static T Get<T>() => default; }\n");
  fs.writeFileSync(path.join(proj, "Assets", "_Project.meta"), "fileFormatVersion: 2\nguid: 11111111111111111111111111111111\nfolderAsset: yes\n");
  fs.writeFileSync(path.join(proj, "Assets", "_Project", "GameInstaller.cs"), "public sealed class GameInstaller {}\n");
  fs.writeFileSync(path.join(proj, "Assets", "_Project", "GameInstaller.cs.meta"), "fileFormatVersion: 2\nguid: 22222222222222222222222222222222\n");

  const inst = run(["install", "--target", proj, "--preset", "dreamy-lean", "--runtime", "all", "--hooks", "minimal"]);
  assert.equal(inst.status, "ok");
  assert.ok(fs.existsSync(path.join(proj, ".codex", "hooks.json")));
  assert.ok(fs.existsSync(path.join(proj, ".claude", "settings.json")));
  assert.ok(fs.existsSync(path.join(proj, ".agents", "hooks.json")));

  // Run bundled portable runtime directly (simulating consumer project without source checkout)
  const portableEntry = path.join(proj, ".dreamy-codex", "cli-runtime", "src", "project-entry.mjs");
  const runPortable = (args) =>
    JSON.parse(execFileSync(process.execPath, [portableEntry, ...args], { cwd: os.tmpdir(), encoding: "utf8" }));

  const indexed = runPortable(["index", "--json"]);
  assert.equal(indexed.status, "ok");
  assert.equal(indexed.scannedDreamyPackages, 1);

  const remembered = runPortable(["remember", "--kind", "adr", "--scope", "Assets/_Project", "--summary", "GameInstaller is sole root", "--json"]);
  assert.equal(remembered.kind, "adr");

  assert.equal(runPortable(["harness", "meta-integrity"]).status, "pass");
  assert.equal(runPortable(["harness", "architecture-lint"]).status, "pass");
  assert.equal(runPortable(["harness", "csharp-editor-leak"]).status, "pass");

  // Partial uninstall of codex removes codex hooks/agents, preserves claude & antigravity hooks + shared skills
  run(["uninstall", "--target", proj, "--runtime", "codex"]);
  assert.equal(fs.existsSync(path.join(proj, ".codex", "hooks.json")), false);
  assert.ok(fs.existsSync(path.join(proj, ".claude", "settings.json")));
  assert.ok(fs.existsSync(path.join(proj, ".agents", "hooks.json")));
  assert.ok(fs.existsSync(path.join(proj, ".agents", "skills", "dreamy-core", "SKILL.md")));

  // Full uninstall cleans managed hooks/files while preserving .dreamy/ user data
  run(["uninstall", "--target", proj]);
  assert.equal(fs.existsSync(path.join(proj, ".claude", "settings.json")), false);
  assert.equal(fs.existsSync(path.join(proj, ".agents", "hooks.json")), false);
  assert.ok(fs.existsSync(path.join(proj, ".dreamy", "project-map.md")));
  assert.ok(fs.existsSync(path.join(proj, ".dreamy", "dreamy-api-surface.md")));
  assert.ok(fs.existsSync(path.join(proj, ".dreamy", "decisions.jsonl")));
});

test("dreamy-all preset resolves 100% of catalog skills with zero orphaned skills", () => {
  const index = JSON.parse(fs.readFileSync(path.join(root, "skills", "index.json"), "utf8"));
  const catalogNames = index.skills.map((s) => s.name).sort();
  const resolved = run(["list", "--resolved", "--target", "global", "--preset", "dreamy-all", "--runtime", "claude"]);
  const resolvedNames = [...resolved.skills].sort();
  assert.deepEqual(resolvedNames, catalogNames);
  assert.equal(resolved.agents.length, 15);
  assert.equal(resolved.rules.length, 5);
});
