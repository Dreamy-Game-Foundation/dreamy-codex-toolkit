import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  agentFilesForInstall,
  listSkillDirs,
  resolveModules,
  skillDirsForInstall,
} from "../core/preset-resolver.mjs";
import {
  compileAntigravitySpecialistsSkill,
  compileClaudeAgent,
  loadDepthMap,
  parseCodexAgentToml,
} from "./agent-compiler.mjs";
import {
  compileAntigravityRules,
  compileClaudeRules,
} from "./rules-compiler.mjs";

export const SUPPORTED_RUNTIMES = ["codex", "claude", "antigravity"];

export function parseRuntimes(raw) {
  if (!raw) return ["codex"];
  const normalized = String(raw).trim().toLowerCase();
  if (normalized === "all") return [...SUPPORTED_RUNTIMES];
  const parts = [...new Set(normalized.split(",").map((s) => s.trim()).filter(Boolean))];
  if (!parts.length) throw new Error("--runtime must specify codex, claude, antigravity, or all");
  for (const rt of parts) {
    if (!SUPPORTED_RUNTIMES.includes(rt)) {
      throw new Error(`Unsupported runtime: ${rt}. Expected codex, claude, antigravity, or all`);
    }
  }
  return parts;
}

export function runtimeHomes() {
  return {
    codex: process.env.DREAMY_CODEX_HOME
      ? path.resolve(process.env.DREAMY_CODEX_HOME)
      : path.join(os.homedir(), ".codex"),
    agents: process.env.DREAMY_AGENTS_HOME
      ? path.resolve(process.env.DREAMY_AGENTS_HOME)
      : path.join(os.homedir(), ".agents"),
    claude: process.env.DREAMY_CLAUDE_HOME
      ? path.resolve(process.env.DREAMY_CLAUDE_HOME)
      : path.join(os.homedir(), ".claude"),
    antigravity: process.env.DREAMY_ANTIGRAVITY_HOME
      ? path.resolve(process.env.DREAMY_ANTIGRAVITY_HOME)
      : path.join(os.homedir(), ".gemini", "config"),
  };
}

export function resolveRuntimeLayout(runtime, targetKind, projectRoot) {
  const homes = runtimeHomes();
  if (targetKind === "global") {
    if (runtime === "codex") {
      return {
        runtime,
        root: homes.codex,
        instructionFile: path.join(homes.codex, "AGENTS.md"),
        instructionTemplate: "AGENTS.managed.md",
        agentsDir: path.join(homes.codex, "agents"),
        skillsDir: path.join(homes.agents, "skills"),
        rulesDir: null,
        hooksConfig: null,
        stateDir: path.join(homes.codex, ".dreamy-codex"),
      };
    }
    if (runtime === "claude") {
      return {
        runtime,
        root: homes.claude,
        instructionFile: path.join(homes.claude, "CLAUDE.md"),
        instructionTemplate: "CLAUDE.managed.md",
        agentsDir: path.join(homes.claude, "agents"),
        skillsDir: path.join(homes.claude, "skills"),
        rulesDir: path.join(homes.claude, "rules"),
        hooksConfig: null,
        stateDir: path.join(homes.claude, ".dreamy-codex"),
      };
    }
    if (runtime === "antigravity") {
      return {
        runtime,
        root: homes.antigravity,
        instructionFile: path.join(homes.antigravity, "AGENTS.md"),
        instructionTemplate: "AGENTS.managed.md",
        agentsDir: null,
        skillsDir: path.join(homes.antigravity, "skills"),
        rulesDir: path.join(homes.antigravity, "rules"),
        hooksConfig: null,
        stateDir: path.join(homes.antigravity, ".dreamy-codex"),
      };
    }
  }

  // Project-scoped layout
  if (runtime === "codex") {
    return {
      runtime,
      root: projectRoot,
      instructionFile: path.join(projectRoot, "AGENTS.md"),
      instructionTemplate: "AGENTS.managed.md",
      agentsDir: path.join(projectRoot, ".codex", "agents"),
      skillsDir: path.join(projectRoot, ".agents", "skills"),
      rulesDir: null,
      hooksConfig: path.join(projectRoot, ".codex", "hooks.json"),
      stateDir: path.join(projectRoot, ".dreamy-codex"),
    };
  }
  if (runtime === "claude") {
    return {
      runtime,
      root: projectRoot,
      instructionFile: path.join(projectRoot, "CLAUDE.md"),
      instructionTemplate: "CLAUDE.managed.md",
      agentsDir: path.join(projectRoot, ".claude", "agents"),
      skillsDir: path.join(projectRoot, ".claude", "skills"),
      rulesDir: path.join(projectRoot, ".claude", "rules"),
      hooksConfig: path.join(projectRoot, ".claude", "settings.json"),
      stateDir: path.join(projectRoot, ".dreamy-codex"),
    };
  }
  if (runtime === "antigravity") {
    return {
      runtime,
      root: projectRoot,
      instructionFile: path.join(projectRoot, "AGENTS.md"),
      instructionTemplate: "AGENTS.managed.md",
      agentsDir: null,
      skillsDir: path.join(projectRoot, ".agents", "skills"),
      rulesDir: path.join(projectRoot, ".agents", "rules"),
      hooksConfig: path.join(projectRoot, ".agents", "hooks.json"),
      stateDir: path.join(projectRoot, ".dreamy-codex"),
    };
  }
  throw new Error(`Unsupported runtime: ${runtime}`);
}

/**
 * Build the desired artifact plan for a single runtime.
 * Returns file/dir entries ready for ownership checks and materialization.
 */
export function desiredForRuntime(toolkitRoot, runtime, target, preset, profile) {
  const layout = resolveRuntimeLayout(runtime, target.kind, target.root);
  const resolvedModules = resolveModules(toolkitRoot, preset);
  const skillSources = skillDirsForInstall(toolkitRoot, target, preset, profile);
  const agentSources = agentFilesForInstall(toolkitRoot, preset);
  const depthMap = loadDepthMap(toolkitRoot);

  const skills = skillSources.map((source) => ({
    kind: "dir-copy",
    source,
    destination: path.join(layout.skillsDir, path.basename(source)),
  }));

  let agents = [];
  let rules = [];
  let generatedSkills = [];

  if (runtime === "codex") {
    agents = agentSources.map((source) => ({
      kind: "file-copy",
      source,
      destination: path.join(layout.agentsDir, path.basename(source)),
    }));
  } else if (runtime === "claude") {
    const rulesRef = target.kind === "global" ? "~/.claude/rules/dreamy-core.md" : ".claude/rules/dreamy-core.md";
    agents = agentSources.map((source) => {
      const spec = parseCodexAgentToml(source, depthMap);
      return {
        kind: "file-content",
        destination: path.join(layout.agentsDir, `${spec.id}.md`),
        content: compileClaudeAgent(spec, { rulesPath: rulesRef }),
      };
    });
    rules = compileClaudeRules(toolkitRoot, preset).map((entry) => ({
      kind: "file-content",
      destination: path.join(layout.rulesDir, entry.filename),
      content: entry.content,
    }));
  } else if (runtime === "antigravity") {
    const rulesRef = target.kind === "global" ? "~/.gemini/config/rules/dreamy-core.md" : ".agents/rules/dreamy-core.md";
    rules = compileAntigravityRules(toolkitRoot, preset).map((entry) => ({
      kind: "file-content",
      destination: path.join(layout.rulesDir, entry.filename),
      content: entry.content,
    }));
    const specs = agentSources.map((source) => parseCodexAgentToml(source, depthMap));
    if (specs.length) {
      const compiled = compileAntigravitySpecialistsSkill(specs, { rulesPath: rulesRef });
      generatedSkills.push({
        kind: "dir-content",
        destination: path.join(layout.skillsDir, "dreamy-specialists"),
        files: {
          "SKILL.md": compiled.skillMd,
          "references/roles.md": compiled.rolesMd,
        },
      });
    }
  }

  return {
    runtime,
    layout,
    resolvedModules,
    agents,
    skills: [...skills, ...generatedSkills],
    rules,
  };
}

export function knownManagedArtifactsForRuntime(toolkitRoot, runtime, targetKind, rootDir) {
  const layout = resolveRuntimeLayout(runtime, targetKind, rootDir);
  const codexAgentsDir = path.join(toolkitRoot, "agents", "codex");
  const agentFiles = fs.existsSync(codexAgentsDir)
    ? fs.readdirSync(codexAgentsDir).filter((f) => f.endsWith(".toml"))
    : [];
  const agents =
    runtime === "codex" && layout.agentsDir
      ? agentFiles.map((f) => path.join(layout.agentsDir, f))
      : runtime === "claude" && layout.agentsDir
        ? agentFiles.map((f) => path.join(layout.agentsDir, `${f.replace(/\.toml$/, "")}.md`))
        : [];
  const skills = listSkillDirs(toolkitRoot).map((dir) => path.join(layout.skillsDir, path.basename(dir)));
  if (runtime === "antigravity") {
    skills.push(path.join(layout.skillsDir, "dreamy-specialists"));
  }
  const rules = layout.rulesDir
    ? [
        "dreamy-core.md",
        "dreamy-csharp-unity.md",
        "dreamy-serialization-assets.md",
        "dreamy-packages.md",
        "dreamy-gameplay-mobile-production.md",
      ].map((f) => path.join(layout.rulesDir, f))
    : [];
  return { layout, agents, skills, rules };
}
