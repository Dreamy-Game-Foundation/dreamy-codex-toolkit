import fs from "node:fs";
import path from "node:path";
import { parseFrontmatter } from "./frontmatter.mjs";

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

export function listSkillDirs(root) {
  const dirs = [];
  function walk(dir) {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (!entry.isDirectory()) continue;
      if (fs.existsSync(path.join(full, "SKILL.md"))) dirs.push(full);
      else walk(full);
    }
  }
  walk(path.join(root, "skills"));
  return dirs.sort();
}

export function skillMetadata(root, skillDir) {
  const file = path.join(skillDir, "SKILL.md");
  if (!fs.existsSync(file)) return {};
  const text = fs.readFileSync(file, "utf8");
  const parsed = parseFrontmatter(text);
  if (!parsed) return {};
  const metadata = {
    name: typeof parsed.data.name === "string" ? parsed.data.name : undefined,
    description: typeof parsed.data.description === "string" ? parsed.data.description : undefined,
  };
  const req = parsed.data["requires.packages"];
  if (req !== undefined) {
    if (Array.isArray(req) && req.every((item) => typeof item === "string")) {
      metadata.requiredPackages = req;
    } else {
      throw new Error(`Invalid requires.packages metadata in ${path.relative(root, file)}`);
    }
  }
  return metadata;
}

export function skillAllowedForProfile(root, target, skillDir, detectedPackages) {
  const requiredPackages = skillMetadata(root, skillDir).requiredPackages ?? [];
  if (target.kind === "global" || requiredPackages.length === 0) return true;
  return requiredPackages.some((pkg) => detectedPackages.has(pkg));
}

export function resolveModules(root, preset) {
  const presetPath = path.join(root, "presets", `${preset}.json`);
  if (!fs.existsSync(presetPath)) throw new Error(`Unknown preset: ${preset}`);
  const moduleIds = readJson(presetPath).modules ?? [];
  const resolved = [];
  const visiting = new Set();
  const visited = new Set();
  function visit(id) {
    if (visited.has(id)) return;
    if (visiting.has(id)) {
      throw new Error(`Module dependency cycle: ${[...visiting, id].join(" -> ")}`);
    }
    const modulePath = path.join(root, "modules", id, "module.json");
    if (!fs.existsSync(modulePath)) throw new Error(`Missing module: ${id}`);
    visiting.add(id);
    for (const dependency of readJson(modulePath).dependencies ?? []) visit(dependency);
    visiting.delete(id);
    visited.add(id);
    resolved.push(id);
  }
  for (const id of moduleIds) visit(id);
  return resolved;
}

export function skillDirsForInstall(root, target, preset, profile) {
  const selected = new Set();
  const detected = new Set((profile.dreamyPackages ?? profile.packages ?? []).map((pkg) => pkg.name));
  for (const moduleId of resolveModules(root, preset)) {
    const modulePath = path.join(root, "modules", moduleId, "module.json");
    if (!fs.existsSync(modulePath)) continue;
    for (const item of readJson(modulePath).content ?? []) {
      if (!item.startsWith("skills/")) continue;
      const skillDir = path.join(root, item);
      if (
        fs.existsSync(path.join(skillDir, "SKILL.md")) &&
        skillAllowedForProfile(root, target, skillDir, detected)
      ) {
        selected.add(skillDir);
      }
    }
  }
  return [...selected];
}

export function agentFilesForInstall(root, preset) {
  const selected = new Set();
  for (const moduleId of resolveModules(root, preset)) {
    const modulePath = path.join(root, "modules", moduleId, "module.json");
    if (!fs.existsSync(modulePath)) continue;
    for (const agent of readJson(modulePath).agents ?? []) {
      const file = agent.endsWith(".toml") ? agent : `${agent}.toml`;
      const source = path.join(root, "agents", "codex", file);
      if (!fs.existsSync(source)) {
        throw new Error(`Module ${moduleId} references missing agent: ${agent}`);
      }
      selected.add(source);
    }
  }
  return [...selected].sort();
}

export function ruleCategoriesForPreset(root, preset) {
  const categories = new Set();
  for (const moduleId of resolveModules(root, preset)) {
    const modulePath = path.join(root, "modules", moduleId, "module.json");
    if (!fs.existsSync(modulePath)) continue;
    for (const item of readJson(modulePath).content ?? []) {
      if (item.startsWith("rules/")) {
        categories.add(item.replace(/^rules\//, "").replace(/\/.*$/, ""));
      }
    }
  }
  return [...categories].sort();
}
