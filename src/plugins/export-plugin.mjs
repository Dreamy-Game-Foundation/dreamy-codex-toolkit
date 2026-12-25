import fs from "node:fs";
import path from "node:path";
import {
  agentFilesForInstall,
  resolveModules,
  skillDirsForInstall,
} from "../core/preset-resolver.mjs";
import {
  compileAntigravitySpecialistsSkill,
  compileClaudeAgent,
  loadDepthMap,
  parseCodexAgentToml,
} from "../runtimes/agent-compiler.mjs";
import {
  compileAntigravityRules,
  compileClaudeRules,
} from "../runtimes/rules-compiler.mjs";

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

function copyDir(source, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    const from = path.join(source, entry.name);
    const to = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(from, to);
    else if (entry.isFile()) fs.copyFileSync(from, to);
  }
}

/**
 * Export a self-contained native plugin bundle for Claude Code or Antigravity.
 * - Claude Code: .claude-plugin/plugin.json + skills/ + agents/ + rules/ + hooks/hooks.json (+ optional .mcp.json)
 * - Antigravity: plugin.json + rules/AGENTS.md (<24KB) + skills/ + hooks.json at plugin root (+ optional mcp_config.json)
 */
export function exportPlugin(
  toolkitRoot,
  {
    runtime,
    preset = "dreamy-project",
    outDir,
    withUnityMcp = false,
    dryRun = false,
  },
) {
  if (!["claude", "antigravity"].includes(runtime)) {
    throw new Error(`exportPlugin supports only claude or antigravity; got ${runtime}`);
  }
  const toolkit = readJson(path.join(toolkitRoot, "toolkit.json"));
  const pkg = readJson(path.join(toolkitRoot, "package.json"));
  const resolvedModules = resolveModules(toolkitRoot, preset);
  const globalProfile = { schemaVersion: 1, engine: { name: "global" }, preset, packages: [], dreamyPackages: [] };
  const pseudoTarget = { kind: "global", root: outDir };
  const skillDirs = skillDirsForInstall(toolkitRoot, pseudoTarget, preset, globalProfile);
  const agentFiles = agentFilesForInstall(toolkitRoot, preset);
  const depthMap = loadDepthMap(toolkitRoot);
  const specs = agentFiles.map((f) => parseCodexAgentToml(f, depthMap));

  if (dryRun) {
    return {
      action: "export-plugin",
      runtime,
      preset,
      outDir,
      resolvedModules,
      skills: skillDirs.length + (runtime === "antigravity" && specs.length ? 1 : 0),
      agents: runtime === "claude" ? specs.length : 0,
      withUnityMcp,
      dryRun: true,
    };
  }

  fs.mkdirSync(outDir, { recursive: true });

  if (runtime === "claude") {
    writeJson(path.join(outDir, ".claude-plugin", "plugin.json"), {
      name: "dreamy-toolkit",
      version: toolkit.version,
      description: "Dreamy Unity multi-runtime skills, path-scoped rules, specialist agents, and opt-in safety hooks.",
      author: { name: "Dreamy Game Foundation" },
      repository: pkg.repository?.url || "https://github.com/Dreamy-Game-Foundation/dreamy-codex-toolkit",
      license: pkg.license || "MIT",
      keywords: ["unity", "dreamy", "game-development", "claude-code"],
    });

    for (const dir of skillDirs) {
      copyDir(dir, path.join(outDir, "skills", path.basename(dir)));
    }
    for (const spec of specs) {
      const dest = path.join(outDir, "agents", `${spec.id}.md`);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, compileClaudeAgent(spec, { rulesPath: "rules/dreamy-core.md" }), "utf8");
    }
    for (const rule of compileClaudeRules(toolkitRoot, preset)) {
      const dest = path.join(outDir, "rules", rule.filename);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, rule.content, "utf8");
    }
    // Opt-in empty hook scaffold ready for project-configured dreamy-kit hooks
    writeJson(path.join(outDir, "hooks", "hooks.json"), {
      description: "Configure project-scoped hooks via `dreamy-kit hooks configure --runtime claude --profile minimal|standard|strict`.",
      hooks: {},
    });
    if (withUnityMcp) {
      writeJson(path.join(outDir, ".mcp.json"), {
        mcpServers: {
          "unity-mcp": {
            type: "http",
            url: "http://127.0.0.1:8080/mcp",
          },
        },
      });
    }

    return {
      action: "export-plugin",
      status: "ok",
      runtime,
      preset,
      outDir,
      manifest: path.join(outDir, ".claude-plugin", "plugin.json"),
      resolvedModules,
      skills: skillDirs.length,
      agents: specs.length,
      withUnityMcp,
    };
  }

  // Antigravity native plugin format (plugins/<name>/plugin.json, hooks.json at plugin root, rules/AGENTS.md < 24 KB)
  writeJson(path.join(outDir, "plugin.json"), {
    name: "dreamy-toolkit",
    author: { name: "Dreamy Game Foundation" },
    homepage: pkg.homepage || "https://github.com/Dreamy-Game-Foundation/dreamy-codex-toolkit#readme",
    repository: pkg.repository || "https://github.com/Dreamy-Game-Foundation/dreamy-codex-toolkit",
  });

  const agyRules = compileAntigravityRules(toolkitRoot, preset);
  const rulesText = agyRules[0].content;
  if (Buffer.byteLength(rulesText, "utf8") >= 24_000) {
    throw new Error("Exported Antigravity rules/AGENTS.md exceeds 24 KB limit");
  }
  fs.mkdirSync(path.join(outDir, "rules"), { recursive: true });
  fs.writeFileSync(path.join(outDir, "rules", "AGENTS.md"), rulesText, "utf8");

  for (const dir of skillDirs) {
    copyDir(dir, path.join(outDir, "skills", path.basename(dir)));
  }
  if (specs.length) {
    const specialists = compileAntigravitySpecialistsSkill(specs, { rulesPath: "rules/AGENTS.md" });
    const specDir = path.join(outDir, "skills", "dreamy-specialists");
    fs.mkdirSync(path.join(specDir, "references"), { recursive: true });
    fs.writeFileSync(path.join(specDir, "SKILL.md"), specialists.skillMd, "utf8");
    fs.writeFileSync(path.join(specDir, "references", "roles.md"), specialists.rolesMd, "utf8");
  }

  // Per Antigravity plugins.md: native plugins MUST place hooks.json directly at plugin root.
  // Ships disabled by default until user opts in via dreamy-kit hooks configure --runtime antigravity.
  writeJson(path.join(outDir, "hooks.json"), {
    "dreamy-toolkit": {
      enabled: false,
    },
  });

  if (withUnityMcp) {
    writeJson(path.join(outDir, "mcp_config.json"), {
      mcpServers: {
        "unity-mcp": {
          url: "http://127.0.0.1:8080/mcp",
        },
      },
    });
  }

  return {
    action: "export-plugin",
    status: "ok",
    runtime,
    preset,
    outDir,
    manifest: path.join(outDir, "plugin.json"),
    rulesBytes: Buffer.byteLength(rulesText, "utf8"),
    resolvedModules,
    skills: skillDirs.length + (specs.length ? 1 : 0),
    withUnityMcp,
  };
}
