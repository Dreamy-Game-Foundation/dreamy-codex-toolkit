import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

const root = path.resolve(import.meta.dirname, "../..");
const source = path.join(root, "skills/production/afk-orchestrator");

function assertPortableSkill(installed) {
  function visit(relative = "") {
    for (const entry of fs.readdirSync(path.join(source, relative), { withFileTypes: true })) {
      const file = path.join(relative, entry.name);
      if (entry.isDirectory()) visit(file);
      else {
        const actual = path.join(installed, file);
        assert.deepEqual(fs.readFileSync(actual), fs.readFileSync(path.join(source, file)), file);
        if (!file.endsWith(".md")) continue;
        for (const [, link] of fs.readFileSync(actual, "utf8").matchAll(/\]\(([^)]+)\)/g)) {
          if (/^https?:/.test(link)) continue;
          const target = path.resolve(path.dirname(actual), link.split("#")[0]);
          assert.ok(target.startsWith(installed + path.sep), `skill link escapes installation: ${link}`);
          assert.ok(fs.existsSync(target), `missing installed reference: ${link}`);
        }
      }
    }
  }
  visit();
}

test("afk-orchestrator resolves only through production and survives isolated global install/update/uninstall", t => {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "dreamy-afk-global-"));
  t.after(() => fs.rmSync(temporary, { recursive: true, force: true }));
  const codex = path.join(temporary, "codex");
  const agents = path.join(temporary, "agents");
  const env = { ...process.env, DREAMY_CODEX_HOME: codex, DREAMY_AGENTS_HOME: agents };
  const run = (...args) => JSON.parse(execFileSync(process.execPath, [path.join(root, "src/cli.js"), ...args, "--json"], { cwd: root, env, encoding: "utf8" }));
  for (const preset of ["unity-production", "dreamy-production", "unity-full", "dreamy-full", "dreamy-package"]) {
    assert.ok(run("list", "--resolved", "--target", "global", "--preset", preset).skills.includes("afk-orchestrator"), preset);
  }
  for (const preset of ["core", "unity-minimal", "dreamy-project", "dreamy-template"]) {
    assert.equal(run("list", "--resolved", "--target", "global", "--preset", preset).skills.includes("afk-orchestrator"), false, preset);
  }
  run("install", "--target", "global", "--preset", "unity-production");
  const installed = path.join(agents, "skills/afk-orchestrator");
  assertPortableSkill(installed);
  run("update", "--target", "global", "--preset", "dreamy-production");
  assertPortableSkill(installed);
  run("uninstall", "--target", "global");
  assert.equal(fs.existsSync(installed), false);
});
