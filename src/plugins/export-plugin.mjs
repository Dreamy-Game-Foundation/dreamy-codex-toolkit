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

function normalizeHttpsUrl(raw, fallback) {
  const candidate = typeof raw === "string" ? raw : raw?.url;
  if (!candidate || typeof candidate !== "string") return fallback;
  const cleaned = candidate.trim().replace(/^git\+/, "").replace(/\.git$/, "");
  return cleaned.startsWith("https://") ? cleaned : fallback;
}

function buildClaudePluginReadme({ version, preset, skillCount, agentCount, ruleFiles }) {
  const ruleList = ruleFiles.map((r) => `- \`rules/${r.filename}\``).join("\n");
  return [
    `# Dreamy Unity Toolkit (Claude Code Plugin)`,
    "",
    `Dreamy Unity Toolkit v${version} (\`${preset}\` preset) equips Claude Code with Senior Unity 6 architecture guidance, verified \`com.dreamy.*\` package contracts, path-scoped rules, and specialized read/write subagents without background LLM calls.`,
    "",
    "## Included Components",
    "",
    `- **Skills (${skillCount})**: Invocable automatically or via \`/dreamy-toolkit:<skill-name>\` (for example \`/dreamy-toolkit:dreamy-core\` or \`/dreamy-toolkit:unity-foundations\`).`,
    `- **Specialist Agents (${agentCount})**: Isolated subagents in \`agents/\` with write-policy-scoped tool lists.`,
    `- **Path-Scoped Rules (${ruleFiles.length})**:`,
    ruleList,
    "- **Hooks Scaffold**: Disabled by default in `hooks/hooks.json` so no scripts run without explicit opt-in.",
    "",
    "## Setup & Usage",
    "",
    "1. Load locally with `claude --plugin-dir <this-folder>` or install via your marketplace.",
    "2. Validate the plugin bundle at any time with `claude plugin validate <this-folder>`.",
    "3. For project-scoped zero-LLM indexing, architecture lint, and opt-in safety hooks, install the CLI into your Unity project and run `dreamy-kit index` and `dreamy-kit hooks configure --runtime claude --profile minimal`.",
    "",
  ].join("\n");
}

/**
 * Export a self-contained native plugin bundle for Claude Code or Antigravity.
 * - Claude Code: .claude-plugin/plugin.json + README.md + skills/ + agents/ + rules/ + hooks/hooks.json (+ optional .mcp.json)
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
    const repoUrl = normalizeHttpsUrl(
      pkg.repository,
      "https://github.com/Dreamy-Game-Foundation/dreamy-codex-toolkit",
    );
    const homepageUrl = normalizeHttpsUrl(pkg.homepage, `${repoUrl}#readme`);
    const ruleFiles = compileClaudeRules(toolkitRoot, preset);

    writeJson(path.join(outDir, ".claude-plugin", "plugin.json"), {
      name: "dreamy-toolkit",
      version: toolkit.version,
      description: "Dreamy Unity multi-runtime skills, path-scoped rules, specialist agents, and opt-in safety hooks.",
      author: { name: "Dreamy Game Foundation" },
      homepage: homepageUrl,
      repository: repoUrl,
      license: pkg.license || "MIT",
      keywords: ["unity", "dreamy", "game-development", "claude-code"],
    });

    fs.writeFileSync(
      path.join(outDir, "README.md"),
      buildClaudePluginReadme({
        version: toolkit.version,
        preset,
        skillCount: skillDirs.length,
        agentCount: specs.length,
        ruleFiles,
      }),
      "utf8",
    );

    for (const dir of skillDirs) {
      copyDir(dir, path.join(outDir, "skills", path.basename(dir)));
    }
    for (const spec of specs) {
      const dest = path.join(outDir, "agents", `${spec.id}.md`);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, compileClaudeAgent(spec, { rulesPath: "rules/dreamy-core.md" }), "utf8");
    }
    for (const rule of ruleFiles) {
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
