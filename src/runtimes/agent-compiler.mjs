import fs from "node:fs";
import path from "node:path";

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

/**
 * Parse a Codex agent .toml file into a canonical agent specification.
 */
export function parseCodexAgentToml(filePath, depthByName = new Map()) {
  const text = fs.readFileSync(filePath, "utf8");
  const name = text.match(/^name\s*=\s*"([^"]+)"/m)?.[1];
  const description = text.match(/^description\s*=\s*"([^"]+)"/m)?.[1];
  const instrMatch = text.match(/^developer_instructions\s*=\s*"""\r?\n([\s\S]*?)\r?\n"""/m);
  if (!name || !description || !instrMatch) {
    throw new Error(`Invalid Codex agent TOML: ${filePath}`);
  }
  const id = path.basename(filePath, ".toml");
  const depth = depthByName.get(name) ?? {};
  return {
    id,
    name,
    description,
    instructions: instrMatch[1],
    writePolicy: depth.writePolicy ?? "read-only",
    depth: depth.depth ?? "D4",
    primarySkills: depth.primarySkills ?? [],
    handoffTo: depth.handoffTo ?? [],
    sourcePath: filePath,
  };
}

export function loadDepthMap(toolkitRoot) {
  const depthPath = path.join(toolkitRoot, "agents", "depth.json");
  if (!fs.existsSync(depthPath)) return new Map();
  const data = readJson(depthPath);
  return new Map((data.agents ?? []).map((agent) => [agent.name, agent]));
}

export function toolsForWritePolicy(writePolicy) {
  if (writePolicy === "read-only" || writePolicy === "planning-only") {
    return ["Read", "Grep", "Glob"];
  }
  if (writePolicy === "docs-only" || writePolicy === "architecture-docs-only") {
    return ["Read", "Grep", "Glob", "Edit", "Write"];
  }
  return ["Read", "Grep", "Glob", "Edit", "Write", "Bash"];
}

function resolveConsumerReferences(instructions, { kernelRef, seniorCoreRef }) {
  return instructions
    .replaceAll("`docs/agent-kernel.md`", `\`${kernelRef}\``)
    .replaceAll("`rules/core/senior-core.md`", `\`${seniorCoreRef}\``);
}

function yamlQuote(value) {
  return JSON.stringify(String(value));
}

/**
 * Compile a canonical agent spec into a Claude Code subagent Markdown file (.claude/agents/<id>.md).
 */
export function compileClaudeAgent(spec, { rulesPath = ".claude/rules/dreamy-core.md" } = {}) {
  const tools = toolsForWritePolicy(spec.writePolicy);
  const resolvedInstructions = resolveConsumerReferences(spec.instructions, {
    kernelRef: rulesPath,
    seniorCoreRef: rulesPath,
  });
  const lines = [
    "---",
    `name: ${spec.id}`,
    `description: ${yamlQuote(spec.description)}`,
    "tools:",
    ...tools.map((tool) => `  - ${tool}`),
    "---",
    "",
    resolvedInstructions.trimEnd(),
    "",
  ];
  return lines.join("\n");
}

/**
 * Compile an Antigravity specialists routing skill so Antigravity can delegate
 * via define_subagent / invoke_subagent without bloating AGENTS.md.
 */
export function compileAntigravitySpecialistsSkill(specs, { rulesPath = ".agents/rules/dreamy-core.md" } = {}) {
  const rows = specs.map(
    (s) => `| \`${s.id}\` | ${s.writePolicy} | ${s.description.replaceAll("|", "\\|")} |`,
  );
  const skillMd = [
    "---",
    "name: dreamy-specialists",
    "description: >-",
    "  Route complex Dreamy Unity tasks to specialized subagent playbooks",
    "  (architect, debugger, tester, reviewer, Unity editor, build/release).",
    "  Activate when delegating specialized work with define_subagent or invoke_subagent.",
    "---",
    "",
    "# Dreamy Specialist Playbooks",
    "",
    `All specialists follow the shared operating kernel in \`${rulesPath}\`.`,
    "Use `define_subagent` / `invoke_subagent` only when delegation is requested or clearly reduces risk.",
    "",
    "## Available Roles",
    "",
    "| Role ID | Write Policy | Responsibility |",
    "| :--- | :--- | :--- |",
    ...rows,
    "",
    "Read `references/roles.md` for the full role instructions before defining a specialist subagent.",
    "",
  ].join("\n");

  const rolesMd = [
    "# Dreamy Specialist Role Prompts",
    "",
    ...specs.flatMap((s) => {
      const body = resolveConsumerReferences(s.instructions, {
        kernelRef: rulesPath,
        seniorCoreRef: rulesPath,
      });
      return [
        `## ${s.id} (\`${s.name}\`)`,
        "",
        `- **Description:** ${s.description}`,
        `- **Write Policy:** \`${s.writePolicy}\``,
        `- **Primary Skills:** ${s.primarySkills.map((k) => `\`${k}\``).join(", ") || "none"}`,
        "",
        body.trimEnd(),
        "",
        "---",
        "",
      ];
    }),
  ].join("\n");

  return { skillMd, rolesMd };
}
