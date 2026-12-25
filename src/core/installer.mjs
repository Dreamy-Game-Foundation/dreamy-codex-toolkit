import fs from "node:fs";
import path from "node:path";
import {
  contentHash,
  installWorkflow,
  removeWorkflow,
  checkWorkflowOwnership,
} from "../consumer-install.mjs";
import { inside as safeInside } from "../lib/local-data.mjs";
import { configureHooks, removeHooks, hookPaths } from "../hooks/install.mjs";
import { inspectProject } from "../project-profile.js";
import {
  detectLineEnding,
  hasAnyManagedBlockMarker,
  hashManagedBlock,
  lineEndingValue,
  normalizeLineEndings,
  removeDreamyManagedFragments,
  removeManagedBlock,
  replaceManagedBlock,
  sha256,
  validateManagedBlock,
} from "./managed-block.mjs";
import {
  desiredForRuntime,
  knownManagedArtifactsForRuntime,
  parseRuntimes,
  resolveRuntimeLayout,
  runtimeHomes,
  SUPPORTED_RUNTIMES,
} from "../runtimes/registry.mjs";

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

function sha256File(file) {
  return sha256(fs.readFileSync(file));
}

function copyDir(source, destination) {
  fs.mkdirSync(destination, { recursive: true });
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    const from = path.join(source, entry.name);
    const to = path.join(destination, entry.name);
    if (entry.isDirectory()) copyDir(from, to);
    else if (entry.isFile()) fs.copyFileSync(from, to);
  }
}

function writeMaterializedEntry(entry) {
  if (entry.kind === "file-copy") {
    fs.mkdirSync(path.dirname(entry.destination), { recursive: true });
    fs.copyFileSync(entry.source, entry.destination);
    return;
  }
  if (entry.kind === "file-content") {
    fs.mkdirSync(path.dirname(entry.destination), { recursive: true });
    fs.writeFileSync(entry.destination, entry.content, "utf8");
    return;
  }
  if (entry.kind === "dir-copy") {
    fs.rmSync(entry.destination, { recursive: true, force: true });
    copyDir(entry.source, entry.destination);
    return;
  }
  if (entry.kind === "dir-content") {
    fs.rmSync(entry.destination, { recursive: true, force: true });
    fs.mkdirSync(entry.destination, { recursive: true });
    for (const [rel, text] of Object.entries(entry.files)) {
      const full = path.join(entry.destination, rel);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, text, "utf8");
    }
    return;
  }
  throw new Error(`Unknown artifact entry kind: ${entry.kind}`);
}

export function projectHasUnityMarkers(rootDir) {
  return (
    fs.existsSync(path.join(rootDir, "Packages", "manifest.json")) ||
    fs.existsSync(path.join(rootDir, "ProjectSettings", "ProjectVersion.txt"))
  );
}

export function detectProject(toolkitRoot, targetDir) {
  return inspectProject(targetDir, {
    compatibilityFile: path.join(toolkitRoot, "compatibility", "dreamy-packages.json"),
  });
}

export function profileForTarget(toolkitRoot, target, preset) {
  if (target.kind === "global") {
    return { schemaVersion: 1, engine: { name: "global" }, preset, packages: [], dreamyPackages: [] };
  }
  if (!projectHasUnityMarkers(target.root)) {
    return {
      schemaVersion: 1,
      engine: { name: "unknown" },
      preset,
      packages: [],
      dreamyPackages: [],
      diagnostics: ["No Unity project markers found; skipped deep project scan."],
    };
  }
  return { ...detectProject(toolkitRoot, target.root), preset };
}

export function projectRoot(target) {
  const full = path.resolve(target);
  if (!fs.existsSync(full) || !fs.statSync(full).isDirectory()) {
    throw new Error(`Target does not exist: ${target}`);
  }
  return full;
}

export function resolveTarget(target, runtime = "codex") {
  if (target === "global") {
    const layout = resolveRuntimeLayout(runtime, "global", null);
    return {
      kind: "global",
      runtime,
      root: layout.root,
      agentsMd: layout.instructionFile,
      agentsDir: layout.agentsDir,
      skillsDir: layout.skillsDir,
      rulesDir: layout.rulesDir,
      stateDir: layout.stateDir,
    };
  }
  const rootDir = projectRoot(target);
  const layout = resolveRuntimeLayout(runtime, "project", rootDir);
  return {
    kind: "project",
    runtime,
    root: rootDir,
    agentsMd: layout.instructionFile,
    agentsDir: layout.agentsDir,
    skillsDir: layout.skillsDir,
    rulesDir: layout.rulesDir,
    stateDir: layout.stateDir,
  };
}

/**
 * Resolve install-state.json supporting both `.dreamy-codex` (legacy/current)
 * and `.dreamy-toolkit` (neutral brand migration).
 */
export function findInstallStatePath(target) {
  const primary = path.join(target.stateDir, "install-state.json");
  if (fs.existsSync(primary)) return primary;
  const altDir = path.join(target.root, ".dreamy-toolkit");
  const alt = path.join(altDir, "install-state.json");
  if (fs.existsSync(alt)) return alt;
  return primary;
}

function renderManagedBlock(toolkitRoot, templateName, lineEnding = "lf") {
  const template = fs.readFileSync(path.join(toolkitRoot, "templates", templateName), "utf8");
  return normalizeLineEndings(template, lineEnding);
}

function stateManagedBlockHash(state, fileKey = "AGENTS.md") {
  if (state.checksums?.[fileKey]?.managedBlockHash) return state.checksums[fileKey].managedBlockHash;
  if (fileKey === "AGENTS.md" && state.managedBlockHash) return state.managedBlockHash;
  return null;
}

function legacyWholeFileHash(state, fileKey = "AGENTS.md") {
  return state.schemaVersion === 1 ? state.checksums?.after : state.checksums?.[fileKey]?.after;
}

function isContained(base, file) {
  if (!base) return false;
  const rel = path.relative(base, file);
  return Boolean(rel && rel !== ".." && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel));
}

function checkOwnedArtifacts(managedRoots, state, desiredEntries = []) {
  const owned = new Set([
    ...(state?.agents ?? state?.agentFiles ?? []),
    ...(state?.skills ?? state?.skillDirs ?? []),
    ...(state?.rules ?? []),
  ]);
  const allPaths = new Set([...owned, ...desiredEntries.map((e) => e.destination)]);
  for (const file of allPaths) {
    const ownerRoot = managedRoots.find((base) => isContained(base, file));
    if (!ownerRoot) throw Error(`Artifact outside managed roots: ${file}`);
    safeInside(ownerRoot, path.relative(ownerRoot, file));
    if (!fs.existsSync(file)) continue;
    if (!owned.has(file)) throw Error(`Unowned artifact collision: ${file}`);
    if (state?.artifactHashes?.[file] && contentHash(file) !== state.artifactHashes[file]) {
      throw Error(`Owned artifact checksum drift: ${file}; preserve edits first`);
    }
  }
}

function managedRootsForRuntimes(targetKind, rootDir, runtimes) {
  const roots = [];
  for (const rt of runtimes) {
    const layout = resolveRuntimeLayout(rt, targetKind, rootDir);
    for (const dir of [layout.agentsDir, layout.skillsDir, layout.rulesDir]) {
      if (dir && !roots.includes(dir)) roots.push(dir);
    }
  }
  return roots;
}

function installHooksForRuntimes(toolkitRoot, args, target, runtimes, dryRun = false) {
  if (target.kind === "global") {
    if (args.hooks && args.hooks !== "off") {
      throw Error("Global install does not install hooks; configure --target PROJECT separately");
    }
    return {
      primary: { profile: "off", configuration: "project-only", trust: "not-probed", operational: false },
      byRuntime: Object.fromEntries(
        runtimes.map((rt) => [rt, { runtime: rt, profile: "off", configuration: "project-only", trust: "not-probed", operational: false }]),
      ),
    };
  }

  const byRuntime = {};
  for (const rt of runtimes) {
    const p = hookPaths(target.root, rt);
    const policy = fs.existsSync(p.policy) ? readJson(p.policy) : null;
    const profile = args.hooks ?? policy?.profile ?? "off";
    if (profile === "off" && !policy) {
      byRuntime[rt] = {
        runtime: rt,
        profile,
        configuration: "not-installed",
        trust: "not-probed",
        operational: false,
      };
    } else {
      const result = configureHooks(toolkitRoot, target.root, {
        ...policy,
        runtime: rt,
        profile,
        dryRun,
      });
      byRuntime[rt] = {
        ...result,
        configuration: profile === "off" ? "not-installed" : "detected",
        trust: profile === "off" ? "not-required" : result.trust,
      };
    }
  }
  return {
    primary: byRuntime[runtimes[0]],
    byRuntime,
  };
}

function applyInstructionFile(toolkitRoot, instructionFile, templateName, existingState, { force = false, backup = false } = {}) {
  const fileKey = path.basename(instructionFile);
  const existing = fs.existsSync(instructionFile) ? fs.readFileSync(instructionFile, "utf8") : "";
  const hasMarker = hasAnyManagedBlockMarker(existing);
  const expectedBlockHash = existingState ? stateManagedBlockHash(existingState, fileKey) : null;

  if (existingState && expectedBlockHash) {
    if (!fs.existsSync(instructionFile)) {
      if (!force) throw new Error(`${fileKey} missing while install state exists`);
    } else if (hashManagedBlock(existing) !== expectedBlockHash && !force) {
      throw new Error(
        "Dreamy managed block checksum drift; rerun with --force only after reviewing managed block changes",
      );
    }
  } else if (existingState && existingState.checksums?.[fileKey]) {
    const legacy = legacyWholeFileHash(existingState, fileKey);
    if (legacy && sha256(existing) !== legacy && !force) {
      throw new Error(`${fileKey} checksum drift; rerun with --force only after reviewing user changes`);
    }
    if (hasMarker) validateManagedBlock(existing);
  } else if (hasMarker) {
    validateManagedBlock(existing);
  }

  if (backup && fs.existsSync(instructionFile)) {
    fs.copyFileSync(instructionFile, `${instructionFile}.dreamy-backup`);
  }

  const lineEnding = detectLineEnding(existing || renderManagedBlock(toolkitRoot, templateName, existingState?.lineEnding ?? "lf"));
  const managedBlock = renderManagedBlock(toolkitRoot, templateName, lineEnding);
  const beforeHash =
    existingState?.checksums?.[fileKey]?.before ??
    (existingState?.schemaVersion === 1 ? existingState.checksums?.before : null) ??
    (fs.existsSync(instructionFile) ? sha256File(instructionFile) : "");

  let nextText;
  if (hasMarker) {
    nextText = replaceManagedBlock(existing, managedBlock);
  } else {
    const eol = lineEndingValue(lineEnding);
    const separator = existing ? (existing.endsWith(eol) ? eol : `${eol}${eol}`) : "";
    nextText = `${existing}${separator}${managedBlock}`;
  }
  fs.mkdirSync(path.dirname(instructionFile), { recursive: true });
  fs.writeFileSync(instructionFile, nextText, "utf8");
  const afterHash = sha256(nextText);
  const blockHash = hashManagedBlock(nextText);
  return {
    fileKey,
    instructionFile,
    adoptedExistingBlock: Boolean(!existingState && hasMarker),
    beforeHash,
    afterHash,
    managedBlockHash: blockHash,
    lineEnding,
  };
}

function removeInstructionBlock(instructionFile, state, { force = false, purge = false } = {}) {
  if (!fs.existsSync(instructionFile)) return;
  const fileKey = path.basename(instructionFile);
  const content = fs.readFileSync(instructionFile, "utf8");
  const expectedBlockHash = state ? stateManagedBlockHash(state, fileKey) : null;

  if (expectedBlockHash) {
    let blockHash = null;
    try {
      blockHash = hashManagedBlock(content);
    } catch (error) {
      if (!force && !purge) throw error;
    }
    if (blockHash && blockHash !== expectedBlockHash && !force && !purge) {
      throw new Error("Dreamy managed block checksum drift; refusing uninstall");
    }
  } else if (state) {
    const expected = legacyWholeFileHash(state, fileKey);
    if (expected && sha256(content) !== expected && !force && !purge) {
      throw new Error(`${fileKey} checksum drift; refusing uninstall`);
    }
    try {
      if (hasAnyManagedBlockMarker(content)) validateManagedBlock(content);
    } catch (error) {
      if (!force && !purge) throw error;
    }
  }

  let nextContent;
  try {
    nextContent = removeManagedBlock(content);
  } catch {
    nextContent = removeDreamyManagedFragments(content);
  }
  fs.writeFileSync(instructionFile, nextContent, "utf8");
}

function cleanupUninstallState(target, purge = false) {
  for (const dir of [target.stateDir, path.join(target.root, ".dreamy-toolkit")]) {
    if (!fs.existsSync(dir)) continue;
    if (purge) {
      fs.rmSync(dir, { recursive: true, force: true });
      continue;
    }
    for (const fileName of ["install-state.json", "project-profile.json"]) {
      const file = path.join(dir, fileName);
      if (fs.existsSync(file)) fs.rmSync(file, { force: true });
    }
    if (fs.existsSync(dir) && fs.readdirSync(dir).length === 0) {
      fs.rmdirSync(dir);
    }
  }
}

function writeCombinedState(toolkitRoot, target, preset, profile, runtimes, plansByRuntime, instructionResults, existingState) {
  const compatibility = readJson(path.join(toolkitRoot, "compatibility", "dreamy-packages.json")).packages ?? {};
  const allAgents = [];
  const allSkills = [];
  const allRules = [];
  const allResolvedModules = new Set();
  const artifactHashes = {};
  const runtimeStates = {};

  for (const rt of runtimes) {
    const plan = plansByRuntime[rt];
    const instr = instructionResults.get(plan.layout.instructionFile);
    for (const m of plan.resolvedModules) allResolvedModules.add(m);
    const rtAgents = plan.agents.map((e) => e.destination);
    const rtSkills = plan.skills.map((e) => e.destination);
    const rtRules = plan.rules.map((e) => e.destination);
    for (const p of rtAgents) if (!allAgents.includes(p)) allAgents.push(p);
    for (const p of rtSkills) if (!allSkills.includes(p)) allSkills.push(p);
    for (const p of rtRules) if (!allRules.includes(p)) allRules.push(p);
    for (const p of [...rtAgents, ...rtSkills, ...rtRules]) {
      artifactHashes[p] = contentHash(p);
    }
    runtimeStates[rt] = {
      preset: plan.preset ?? preset,
      resolvedModules: plan.resolvedModules,
      instructionFile: plan.layout.instructionFile,
      managedBlockHash: instr.managedBlockHash,
      lineEnding: instr.lineEnding,
      agents: rtAgents,
      skills: rtSkills,
      rules: rtRules,
    };
  }

  const managedFiles = [...instructionResults.keys()];
  const primaryInstr =
    instructionResults.get(path.join(target.root, "AGENTS.md")) ||
    instructionResults.values().next().value;
  const checksums = {};
  for (const instr of instructionResults.values()) {
    checksums[instr.fileKey] = {
      before: instr.beforeHash,
      after: instr.afterHash,
      managedBlockHash: instr.managedBlockHash,
    };
  }

  writeJson(path.join(target.stateDir, "install-state.json"), {
    schemaVersion: 2,
    toolkitVersion: readJson(path.join(toolkitRoot, "toolkit.json")).version,
    target: target.root,
    targetKind: target.kind,
    preset,
    installedRuntimes: runtimes,
    resolvedModules: [...allResolvedModules],
    skills: allSkills,
    agents: allAgents,
    ...(allRules.length ? { rules: allRules } : {}),
    managedFiles,
    artifactHashes,
    managedBlockHash: primaryInstr.managedBlockHash,
    managedTemplateVersion:
      primaryInstr.fileKey === "CLAUDE.md" ? "schema=2" : "schema=1",
    lineEnding: primaryInstr.lineEnding,
    checksums,
    runtimeStates,
    detectedPackages: profile.dreamyPackages ?? profile.packages ?? [],
    compatibilitySnapshot: Object.fromEntries(
      (profile.dreamyPackages ?? profile.packages ?? []).map((pkg) => [
        pkg.name,
        compatibility[pkg.name]?.status ?? "unknown",
      ]),
    ),
  });
}

function runProjectInstallOrUpdate(toolkitRoot, args, mode) {
  const requestedRuntimes = parseRuntimes(args.runtime);
  const target = resolveTarget(args.target, requestedRuntimes[0]);
  const presetPath = path.join(toolkitRoot, "presets", `${args.preset}.json`);
  if (!fs.existsSync(presetPath)) throw new Error(`Unknown preset: ${args.preset}`);

  const statePath = findInstallStatePath(target);
  const hasState = fs.existsSync(statePath);

  if (mode === "install" && hasState) {
    return { ...runProjectInstallOrUpdate(toolkitRoot, args, "update"), action: "install" };
  }

  if (mode === "update" && !hasState) {
    const content = fs.existsSync(target.agentsMd) ? fs.readFileSync(target.agentsMd, "utf8") : "";
    if (hasAnyManagedBlockMarker(content)) {
      return {
        ...runProjectInstallOrUpdate(toolkitRoot, args, "install"),
        action: "update",
        adoptedExistingBlock: true,
      };
    }
    throw new Error("Missing install state; run dreamy-kit install first");
  }

  const state = hasState ? readJson(statePath) : null;
  const existingRuntimes = state
    ? state.installedRuntimes ?? ["codex"]
    : [];
  const activeRuntimes =
    mode === "install"
      ? requestedRuntimes
      : args.runtimeProvided
        ? [...new Set([...existingRuntimes, ...requestedRuntimes])]
        : existingRuntimes.length
          ? existingRuntimes
          : requestedRuntimes;

  const preset = args.presetProvided ? args.preset : state?.preset ?? args.preset;
  const profile = profileForTarget(toolkitRoot, target, preset);

  const plansByRuntime = {};
  const allDesiredEntries = [];
  const allResolvedModules = new Set();
  for (const rt of activeRuntimes) {
    const rtPreset =
      args.presetProvided || !state?.runtimeStates?.[rt]?.preset
        ? preset
        : state.runtimeStates[rt].preset;
    const plan = desiredForRuntime(toolkitRoot, rt, target, rtPreset, profile);
    plan.preset = rtPreset;
    plansByRuntime[rt] = plan;
    for (const m of plan.resolvedModules) allResolvedModules.add(m);
    for (const entry of [...plan.agents, ...plan.skills, ...plan.rules]) {
      if (!allDesiredEntries.some((e) => e.destination === entry.destination)) {
        allDesiredEntries.push(entry);
      }
    }
  }

  checkWorkflowOwnership(target);
  const managedRoots = managedRootsForRuntimes(
    target.kind,
    target.root,
    [...new Set([...existingRuntimes, ...activeRuntimes])],
  );
  checkOwnedArtifacts(managedRoots, state, allDesiredEntries);

  const hookPlan = installHooksForRuntimes(toolkitRoot, args, target, activeRuntimes, true);
  if (args.dryRun) {
    const uniqueSkills = new Set(allDesiredEntries.filter((e) => e.kind === "dir-copy" || e.kind === "dir-content").map((e) => e.destination));
    const uniqueAgents = new Set(activeRuntimes.flatMap((rt) => plansByRuntime[rt].agents.map((e) => e.destination)));
    const uniqueRules = new Set(activeRuntimes.flatMap((rt) => plansByRuntime[rt].rules.map((e) => e.destination)));
    return {
      action: mode,
      target: target.root,
      targetKind: target.kind,
      ...(state ? { fromVersion: state.toolkitVersion, toVersion: readJson(path.join(toolkitRoot, "toolkit.json")).version } : {}),
      preset,
      runtimes: activeRuntimes,
      profile,
      resolvedModules: [...allResolvedModules],
      skills: uniqueSkills.size,
      agents: uniqueAgents.size,
      rules: uniqueRules.size,
      hooks: hookPlan.primary,
      ...(activeRuntimes.length > 1 ? { hooksByRuntime: hookPlan.byRuntime } : {}),
      entrypoint: "Tools/dreamy-kit",
      dryRun: true,
    };
  }

  fs.mkdirSync(target.root, { recursive: true });

  // Validate instruction files BEFORE mutating workflow/hooks/artifacts
  const uniqueInstructionFiles = new Map();
  for (const rt of activeRuntimes) {
    const { instructionFile, instructionTemplate } = plansByRuntime[rt].layout;
    if (!uniqueInstructionFiles.has(instructionFile)) {
      uniqueInstructionFiles.set(instructionFile, instructionTemplate);
    }
  }
  for (const [instructionFile] of uniqueInstructionFiles.entries()) {
    const existing = fs.existsSync(instructionFile) ? fs.readFileSync(instructionFile, "utf8") : "";
    const fileKey = path.basename(instructionFile);
    const expectedBlockHash = state ? stateManagedBlockHash(state, fileKey) : null;
    if (state && expectedBlockHash) {
      if (hashManagedBlock(existing) !== expectedBlockHash && !args.force) {
        throw new Error(
          "Dreamy managed block checksum drift; rerun with --force only after reviewing managed block changes",
        );
      }
    } else if (state && state.checksums?.[fileKey]) {
      const legacy = legacyWholeFileHash(state, fileKey);
      if (legacy && sha256(existing) !== legacy && !args.force) {
        throw new Error(`${fileKey} checksum drift; rerun with --force only after reviewing user changes`);
      }
      if (hasAnyManagedBlockMarker(existing)) validateManagedBlock(existing);
    } else if (hasAnyManagedBlockMarker(existing)) {
      validateManagedBlock(existing);
    }
  }

  const workflow = installWorkflow(toolkitRoot, target);
  const hooks = installHooksForRuntimes(toolkitRoot, args, target, activeRuntimes, false);
  fs.mkdirSync(target.stateDir, { recursive: true });
  writeJson(path.join(target.stateDir, "project-profile.json"), profile);

  const instructionResults = new Map();
  let adoptedExistingBlock = false;
  for (const [instructionFile, templateName] of uniqueInstructionFiles.entries()) {
    const res = applyInstructionFile(toolkitRoot, instructionFile, templateName, state, {
      force: args.force,
      backup: args.backup,
    });
    if (res.adoptedExistingBlock) adoptedExistingBlock = true;
    instructionResults.set(instructionFile, res);
  }

  // Remove previously owned artifacts no longer desired by ANY active runtime
  if (state) {
    const desiredDestinations = new Set(allDesiredEntries.map((e) => e.destination));
    for (const file of [...(state.agents ?? state.agentFiles ?? []), ...(state.rules ?? [])]) {
      if (!desiredDestinations.has(file) && fs.existsSync(file)) fs.rmSync(file, { force: true });
    }
    for (const dir of state.skills ?? state.skillDirs ?? []) {
      if (!desiredDestinations.has(dir) && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  for (const entry of allDesiredEntries) {
    writeMaterializedEntry(entry);
  }

  writeCombinedState(
    toolkitRoot,
    target,
    preset,
    profile,
    activeRuntimes,
    plansByRuntime,
    instructionResults,
    state,
  );

  return {
    action: mode,
    target: target.root,
    targetKind: target.kind,
    preset,
    runtimes: activeRuntimes,
    status: "ok",
    ...(mode === "update" && state ? { fromVersion: state.toolkitVersion } : {}),
    ...(adoptedExistingBlock ? { adoptedExistingBlock: true } : {}),
    workflow,
    hooks: hooks.primary,
    ...(activeRuntimes.length > 1 ? { hooksByRuntime: hooks.byRuntime } : {}),
  };
}

export function installTargets(toolkitRoot, args) {
  const runtimes = parseRuntimes(args.runtime);
  if (args.target === "global" && runtimes.length > 1) {
    const results = {};
    for (const rt of runtimes) {
      results[rt] = runProjectInstallOrUpdate(
        toolkitRoot,
        { ...args, runtime: rt, runtimeProvided: true },
        "install",
      );
    }
    return {
      action: "install",
      target: "global",
      targetKind: "global",
      preset: args.preset,
      runtimes,
      status: "ok",
      dryRun: Boolean(args.dryRun),
      results,
    };
  }
  return runProjectInstallOrUpdate(toolkitRoot, args, "install");
}

export function updateTargets(toolkitRoot, args) {
  const runtimes = parseRuntimes(args.runtime);
  if (args.target === "global" && runtimes.length > 1) {
    const results = {};
    for (const rt of runtimes) {
      results[rt] = runProjectInstallOrUpdate(
        toolkitRoot,
        { ...args, runtime: rt, runtimeProvided: true },
        "update",
      );
    }
    return {
      action: "update",
      target: "global",
      targetKind: "global",
      preset: args.preset,
      runtimes,
      status: "ok",
      dryRun: Boolean(args.dryRun),
      results,
    };
  }
  return runProjectInstallOrUpdate(toolkitRoot, args, "update");
}

function uninstallSingleTarget(toolkitRoot, args, runtimeOverride = null) {
  const action = args.purge ? "purge" : "uninstall";
  const requestedRuntimes = runtimeOverride
    ? [runtimeOverride]
    : args.runtimeProvided
      ? parseRuntimes(args.runtime)
      : null;

  const primaryRuntime = requestedRuntimes ? requestedRuntimes[0] : "codex";
  const target = resolveTarget(args.target, primaryRuntime);
  checkWorkflowOwnership(target);

  if (args.dryRun) {
    return {
      action,
      target: target.root,
      targetKind: target.kind,
      runtimes: requestedRuntimes ?? ["codex"],
      dryRun: true,
    };
  }

  const statePath = findInstallStatePath(target);
  if (!fs.existsSync(statePath)) {
    const fallbackRuntimes = requestedRuntimes ?? (args.purge ? [primaryRuntime] : [primaryRuntime]);
    for (const rt of fallbackRuntimes) {
      const layout = resolveRuntimeLayout(rt, target.kind, target.root);
      const content = fs.existsSync(layout.instructionFile)
        ? fs.readFileSync(layout.instructionFile, "utf8")
        : "";
      if (hasAnyManagedBlockMarker(content)) {
        if (!args.force && !args.purge) {
          throw new Error(
            `Missing install state; rerun with --force after reviewing ${path.basename(layout.instructionFile)}`,
          );
        }
        fs.writeFileSync(layout.instructionFile, removeDreamyManagedFragments(content), "utf8");
      }
      if (args.purge || args.force) {
        const fallback = knownManagedArtifactsForRuntime(toolkitRoot, rt, target.kind, target.root);
        for (const file of [...fallback.agents, ...fallback.rules]) {
          if (fs.existsSync(file)) fs.rmSync(file, { force: true });
        }
        for (const dir of fallback.skills) {
          if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
        }
      }
      if (target.kind === "project") removeHooks(target.root, { runtime: rt });
    }
    removeWorkflow(target);
    cleanupUninstallState(target, args.purge);
    return { action, target: target.root, targetKind: target.kind, status: "ok", alreadyRemoved: true };
  }

  const state = readJson(statePath);
  const installedRuntimes = state.installedRuntimes ?? ["codex"];
  const toRemove = requestedRuntimes
    ? installedRuntimes.filter((rt) => requestedRuntimes.includes(rt))
    : [...installedRuntimes];
  const remaining = installedRuntimes.filter((rt) => !toRemove.includes(rt));

  const managedRoots = managedRootsForRuntimes(target.kind, target.root, installedRuntimes);
  checkOwnedArtifacts(managedRoots, state);

  // Ref-counted removal: keep artifacts & instruction files still owned by remaining runtimes!
  const retainedPaths = new Set();
  const retainedInstructions = new Set();
  for (const rt of remaining) {
    const rs = state.runtimeStates?.[rt];
    if (!rs) continue;
    for (const p of [...(rs.agents || []), ...(rs.skills || []), ...(rs.rules || [])]) {
      retainedPaths.add(p);
    }
    if (rs.instructionFile) retainedInstructions.add(rs.instructionFile);
  }

  // Validate & remove instruction blocks no longer owned by any remaining runtime
  const instructionFilesToRemove = new Set();
  for (const rt of toRemove) {
    const instrFile =
      state.runtimeStates?.[rt]?.instructionFile ||
      resolveRuntimeLayout(rt, target.kind, target.root).instructionFile;
    if (!retainedInstructions.has(instrFile)) {
      instructionFilesToRemove.add(instrFile);
    }
  }
  for (const instrFile of instructionFilesToRemove) {
    removeInstructionBlock(instrFile, state, { force: args.force, purge: args.purge });
  }

  for (const rt of toRemove) {
    if (target.kind === "project") removeHooks(target.root, { runtime: rt });
    const rs = state.runtimeStates?.[rt];
    const rtAgents = rs ? rs.agents || [] : state.agents ?? state.agentFiles ?? [];
    const rtRules = rs ? rs.rules || [] : state.rules ?? [];
    const rtSkills = rs ? rs.skills || [] : state.skills ?? state.skillDirs ?? [];
    for (const file of [...rtAgents, ...rtRules]) {
      if (!retainedPaths.has(file) && fs.existsSync(file)) fs.rmSync(file, { force: true });
    }
    for (const dir of rtSkills) {
      if (!retainedPaths.has(dir) && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    }
    if (args.purge) {
      const fallback = knownManagedArtifactsForRuntime(toolkitRoot, rt, target.kind, target.root);
      for (const file of [...fallback.agents, ...fallback.rules]) {
        if (!retainedPaths.has(file) && fs.existsSync(file)) fs.rmSync(file, { force: true });
      }
      for (const dir of fallback.skills) {
        if (!retainedPaths.has(dir) && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  }

  if (remaining.length === 0) {
    removeWorkflow(target);
    cleanupUninstallState(target, args.purge);
    return { action, target: target.root, targetKind: target.kind, runtimes: toRemove, status: "ok" };
  }

  // Partial uninstall: rewrite install-state.json for remaining runtimes only
  const nextAgents = [];
  const nextSkills = [];
  const nextRules = [];
  const nextRuntimeStates = {};
  const nextChecksums = {};
  const nextArtifactHashes = {};
  for (const rt of remaining) {
    const rs = state.runtimeStates?.[rt];
    if (!rs) continue;
    nextRuntimeStates[rt] = rs;
    for (const p of rs.agents || []) if (!nextAgents.includes(p)) nextAgents.push(p);
    for (const p of rs.skills || []) if (!nextSkills.includes(p)) nextSkills.push(p);
    for (const p of rs.rules || []) if (!nextRules.includes(p)) nextRules.push(p);
    const key = path.basename(rs.instructionFile);
    if (state.checksums?.[key]) nextChecksums[key] = state.checksums[key];
  }
  for (const p of [...nextAgents, ...nextSkills, ...nextRules]) {
    if (state.artifactHashes?.[p]) nextArtifactHashes[p] = state.artifactHashes[p];
  }
  const primaryRemaining = nextRuntimeStates[remaining[0]];
  writeJson(statePath, {
    ...state,
    installedRuntimes: remaining,
    agents: nextAgents,
    skills: nextSkills,
    ...(nextRules.length ? { rules: nextRules } : {}),
    managedFiles: [...retainedInstructions],
    managedBlockHash: primaryRemaining?.managedBlockHash ?? state.managedBlockHash,
    checksums: nextChecksums,
    artifactHashes: nextArtifactHashes,
    runtimeStates: nextRuntimeStates,
  });

  return {
    action,
    target: target.root,
    targetKind: target.kind,
    runtimes: toRemove,
    remainingRuntimes: remaining,
    status: "ok",
  };
}

export function uninstallTargets(toolkitRoot, args) {
  if (args.target === "global" && args.runtimeProvided) {
    const runtimes = parseRuntimes(args.runtime);
    if (runtimes.length > 1) {
      const results = {};
      for (const rt of runtimes) {
        results[rt] = uninstallSingleTarget(toolkitRoot, args, rt);
      }
      return {
        action: args.purge ? "purge" : "uninstall",
        target: "global",
        targetKind: "global",
        runtimes,
        status: "ok",
        dryRun: Boolean(args.dryRun),
        results,
      };
    }
  }
  return uninstallSingleTarget(toolkitRoot, args);
}

export function listInstalledRuntimesFor(target) {
  const statePath = findInstallStatePath(target);
  if (!fs.existsSync(statePath)) return ["codex"];
  try {
    const state = readJson(statePath);
    return state.installedRuntimes?.length ? state.installedRuntimes : ["codex"];
  } catch {
    return ["codex"];
  }
}

export { SUPPORTED_RUNTIMES, runtimeHomes };
