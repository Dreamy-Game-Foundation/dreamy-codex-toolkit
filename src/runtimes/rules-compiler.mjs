import fs from "node:fs";
import path from "node:path";
import { ruleCategoriesForPreset } from "../core/preset-resolver.mjs";

const ANTIGRAVITY_RULE_SOFT_CAP_BYTES = 16_000;
const ANTIGRAVITY_RULE_HARD_CAP_BYTES = 24_000;

const DOMAIN_BUNDLES = [
  {
    id: "dreamy-csharp-unity",
    title: "Dreamy C# & Unity Runtime Rules",
    categories: ["csharp", "unity"],
    excludeIds: ["unity.serialization-safety", "unity.scene-prefab-safe-mutation"],
    paths: ["Assets/**/*.cs", "Packages/**/*.cs"],
  },
  {
    id: "dreamy-serialization-assets",
    title: "Dreamy Serialization, Prefab, Scene & Asmdef Safety",
    categories: ["unity"],
    includeIds: ["unity.serialization-safety", "unity.scene-prefab-safe-mutation"],
    paths: [
      "**/*.meta",
      "**/*.prefab",
      "**/*.unity",
      "**/*.asset",
      "**/*.asmdef",
      "**/*.asmref",
    ],
  },
  {
    id: "dreamy-packages",
    title: "Dreamy Ecosystem & Package Ownership Rules",
    categories: ["dreamy"],
    paths: [
      "Packages/manifest.json",
      "Packages/packages-lock.json",
      "Packages/com.dreamy.*/**",
      "Assets/_Project/**/*.cs",
    ],
  },
  {
    id: "dreamy-gameplay-mobile-production",
    title: "Dreamy Gameplay, Mobile & Production Release Rules",
    categories: ["gameplay", "mobile", "production"],
    paths: [
      "ProjectSettings/**",
      "**/*Gradle*",
      "**/Podfile*",
      "Assets/**/Android/**",
      "Assets/**/iOS/**",
      "Assets/_Project/**/*.cs",
    ],
  },
];

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function summarizeRuleFile(toolkitRoot, rule) {
  const full = path.join(toolkitRoot, rule.file);
  if (!fs.existsSync(full)) return null;
  const text = fs.readFileSync(full, "utf8").trim();
  // Extract concise key directives (Invariant / Required / Forbidden or first paragraph)
  const lines = text.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith("# "));
  const condensed = lines.slice(0, 6).join(" ").replace(/\s+/g, " ").trim();
  return `- **${rule.id}** (${rule.priority}): ${rule.purpose}${condensed ? ` — ${condensed.slice(0, 260)}` : ""}`;
}

export function compileCoreRuleContent(toolkitRoot) {
  const kernelPath = path.join(toolkitRoot, "docs", "agent-kernel.md");
  const seniorCorePath = path.join(toolkitRoot, "rules", "core", "senior-core.md");
  const kernel = fs.existsSync(kernelPath) ? fs.readFileSync(kernelPath, "utf8").trim() : "";
  const senior = fs.existsSync(seniorCorePath) ? fs.readFileSync(seniorCorePath, "utf8").trim() : "";

  const rulesIndex = readJson(path.join(toolkitRoot, "rules", "index.json"));
  const coreRules = (rulesIndex.rules ?? []).filter(
    (r) => r.category === "core" && r.file !== "rules/core/senior-core.md",
  );
  const coreBullets = coreRules.map((r) => `- **${r.id}**: ${r.purpose}`);

  return [
    "# Dreamy Core Operating Rules",
    "",
    kernel,
    "",
    senior,
    "",
    ...(coreBullets.length ? ["## Core Guardrails", "", ...coreBullets, ""] : []),
  ]
    .join("\n")
    .trimEnd() + "\n";
}

/**
 * Compile path-scoped rule files for Claude Code (.claude/rules/dreamy-*.md).
 */
export function compileClaudeRules(toolkitRoot, preset) {
  const categories = new Set(ruleCategoriesForPreset(toolkitRoot, preset));
  const rulesIndex = readJson(path.join(toolkitRoot, "rules", "index.json")).rules ?? [];
  const files = [
    {
      filename: "dreamy-core.md",
      content: compileCoreRuleContent(toolkitRoot),
    },
  ];

  for (const bundle of DOMAIN_BUNDLES) {
    const activeCats = bundle.categories.filter((c) => categories.has(c));
    if (!activeCats.length) continue;

    const matched = rulesIndex.filter((rule) => {
      if (!activeCats.includes(rule.category)) return false;
      if (bundle.includeIds && !bundle.includeIds.includes(rule.id)) return false;
      if (bundle.excludeIds && bundle.excludeIds.includes(rule.id)) return false;
      return true;
    });
    if (!matched.length) continue;

    const bullets = matched.map((r) => summarizeRuleFile(toolkitRoot, r)).filter(Boolean);
    const frontmatter = [
      "---",
      "paths:",
      ...bundle.paths.map((p) => `  - ${JSON.stringify(p)}`),
      "---",
      "",
      `# ${bundle.title}`,
      "",
      ...bullets,
      "",
    ].join("\n");

    files.push({
      filename: `${bundle.id}.md`,
      content: frontmatter,
    });
  }

  return files;
}

/**
 * Compile consolidated rule file for Antigravity (.agents/rules/dreamy-core.md or plugin rules/AGENTS.md).
 * Strictly enforces Antigravity's 24 KB per-file cap with a 16 KB safety ceiling.
 */
export function compileAntigravityRules(toolkitRoot, preset) {
  const categories = new Set(ruleCategoriesForPreset(toolkitRoot, preset));
  const rulesIndex = readJson(path.join(toolkitRoot, "rules", "index.json")).rules ?? [];
  const parts = [compileCoreRuleContent(toolkitRoot).trimEnd()];

  const extra = rulesIndex.filter(
    (r) => r.category !== "core" && categories.has(r.category) && (r.priority === "P0" || r.priority === "P1"),
  );
  if (extra.length) {
    parts.push("", "## Active Preset Domain Rules", "");
    for (const rule of extra) {
      const line = `- **${rule.id}** (${rule.category}/${rule.priority}): ${rule.purpose}`;
      const candidate = [...parts, line].join("\n") + "\n";
      if (Buffer.byteLength(candidate, "utf8") > ANTIGRAVITY_RULE_SOFT_CAP_BYTES) break;
      parts.push(line);
    }
  }

  const content = parts.join("\n").trimEnd() + "\n";
  if (Buffer.byteLength(content, "utf8") >= ANTIGRAVITY_RULE_HARD_CAP_BYTES) {
    throw new Error("Antigravity rules output exceeded 24 KB hard limit");
  }
  return [
    {
      filename: "dreamy-core.md",
      content,
    },
  ];
}
