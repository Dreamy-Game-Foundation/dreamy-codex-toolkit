#!/usr/bin/env node
import { artifactDirectory } from "../scripts/lib/source-fingerprint.mjs";
import { evolutionCommand } from "./evolution-cli.mjs";
import { consumerDoctor } from "./consumer-doctor.mjs";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { validate as validateArtifacts } from "../scripts/validate.mjs";
import { buildCatalogValidationReport } from "./eval-catalog.js";
import {
  hasAnyManagedBlockMarker,
  hashManagedBlock,
} from "./core/managed-block.mjs";
import { resolveModules } from "./core/preset-resolver.mjs";
import {
  findInstallStatePath,
  installTargets,
  listInstalledRuntimesFor,
  profileForTarget,
  resolveTarget,
  runtimeHomes,
  uninstallTargets,
  updateTargets,
} from "./core/installer.mjs";
import {
  desiredForRuntime,
  parseRuntimes,
  resolveRuntimeLayout,
} from "./runtimes/registry.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function parseArgs(argv) {
  const [cmd = "setup", ...rest] = argv;
  const defaultTarget = cmd === "purge" ? "global" : ".";
  const args = {
    target: defaultTarget,
    preset: "dreamy-project",
    runtime: "codex",
    runtimeProvided: false,
    dryRun: false,
    force: false,
    backup: false,
    runner: "catalog",
    json: false,
    harnessArgs: [],
    extra: {},
  };
  const valueFlags = new Set([
    "--target",
    "--preset",
    "--runner",
    "--hooks",
    "--runtime",
    "--runtimes",
    "--out",
    "--server-name",
    "--command",
    "--url",
    "--args",
    "--install-mode",
  ]);
  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i];
    if (valueFlags.has(arg)) {
      if (!rest[i + 1] || rest[i + 1].startsWith("--")) throw Error(`Missing value for ${arg}`);
      if (arg === "--preset") args.presetProvided = true;
      if (arg === "--runtime" || arg === "--runtimes") {
        args.runtime = rest[++i];
        args.runtimeProvided = true;
      } else if (["--target", "--preset", "--runner", "--hooks"].includes(arg)) {
        args[arg.slice(2)] = rest[++i];
      } else {
        args.extra[arg.slice(2)] = rest[++i];
      }
    } else if (arg === "--dry-run") {
      args.dryRun = true;
    } else if (arg === "--resolved") {
      args.resolved = true;
    } else if (arg === "--force") {
      args.force = true;
    } else if (arg === "--backup") {
      args.backup = true;
    } else if (arg === "--fix") {
      args.fix = true;
    } else if (arg === "--native") {
      args.native = true;
    } else if (arg === "--with-unity-mcp") {
      args.extra.withUnityMcp = true;
    } else if (arg === "--json") {
      args.json = true;
    } else if (cmd === "harness" || cmd === "mcp" || cmd === "export-plugin" || cmd === "migrate") {
      args.harnessArgs.push(arg);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  if (args.hooks !== undefined && !["off", "minimal", "standard", "strict"].includes(args.hooks)) {
    throw Error("--hooks must be off, minimal, standard or strict");
  }
  return { cmd, args };
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

function harnessCapability() {
  const harnessPath = path.join(root, "harness", "dreamy-harness");
  const unityPath = process.env.DREAMY_UNITY_PATH || process.env.UNITY_PATH || null;
  let git = "unavailable";
  try {
    execFileSync("git", ["--version"], { encoding: "utf8" });
    git = "ok";
  } catch {
    git = "unavailable";
  }
  return {
    path: harnessPath,
    available: fs.existsSync(harnessPath),
    git,
    unity: unityPath && fs.existsSync(unityPath) ? "configured" : "degraded",
    unityExecutable: unityPath,
  };
}

function runHarnessCommand(args) {
  const harnessArgs = [...args.harnessArgs];
  if (harnessArgs.length === 0) harnessArgs.push("help");
  if (harnessArgs.filter((a) => !a.startsWith("--")).length === 1) harnessArgs.push(args.target);
  const result = spawnSync(process.execPath, [path.join(root, "harness", "dreamy-harness"), ...harnessArgs], {
    cwd: root,
    stdio: "inherit",
  });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}

async function runInteractiveSetup(args) {
  if (!process.stdin.isTTY || args.json || args.dryRun) {
    console.log(JSON.stringify(installTargets(root, args)));
    return;
  }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    console.log("\n========================================================");
    console.log("✨ Welcome to Dreamy Toolkit Multi-Runtime Installer");
    console.log("========================================================\n");

    const answerTarget = await rl.question(`📁 Enter Unity project folder (Press ENTER for current folder '.'): `);
    const targetPath = answerTarget.trim() || args.target || ".";

    console.log("\n🤖 Target AI Runtime(s):");
    console.log("   1) codex                     (OpenAI Codex — default)");
    console.log("   2) claude                    (Claude Code)");
    console.log("   3) antigravity               (Google Antigravity)");
    console.log("   4) all                       (Codex + Claude Code + Antigravity)");
    const answerRt = await rl.question("\nSelect runtime (1-4 or comma list, default: codex): ");
    const rChoice = answerRt.trim();
    let runtime = args.runtime || "codex";
    if (rChoice === "1") runtime = "codex";
    else if (rChoice === "2") runtime = "claude";
    else if (rChoice === "3") runtime = "antigravity";
    else if (rChoice === "4") runtime = "all";
    else if (rChoice) runtime = rChoice;

    const target = resolveTarget(targetPath, parseRuntimes(runtime)[0]);
    const profile = profileForTarget(root, target, args.preset);

    console.log(`\n🔍 Project engine detected: ${profile.engine.name}`);
    const detectedDreamyPackages = profile.dreamyPackages ?? profile.packages ?? [];
    if (detectedDreamyPackages.length > 0) {
      console.log(`📦 Found ${detectedDreamyPackages.length} com.dreamy.* packages:`);
      for (const pkg of detectedDreamyPackages) {
        console.log(`   - ${pkg.name} (${pkg.declaredVersion ?? pkg.resolvedVersion ?? "unknown"})`);
      }
    }

    console.log("\n🎯 Presets:");
    console.log("   1) dreamy-project    (Recommended for Dreamy Unity Game projects)");
    console.log("   2) dreamy-package    (Recommended for UPM package development)");
    console.log("   3) dreamy-full       (Install ALL available skills & agents)");
    console.log("   4) unity-production  (Standard Unity production setup)");
    console.log("   5) core              (Minimal core setup)");

    const answerPreset = await rl.question("\nSelect preset (1-5 or name, default: dreamy-project): ");
    let preset = args.preset || "dreamy-project";
    const pChoice = answerPreset.trim();
    if (pChoice === "1") preset = "dreamy-project";
    else if (pChoice === "2") preset = "dreamy-package";
    else if (pChoice === "3") preset = "dreamy-full";
    else if (pChoice === "4") preset = "unity-production";
    else if (pChoice === "5") preset = "core";
    else if (pChoice) preset = pChoice;

    const policyPath = path.join(target.stateDir, "hook-policy.json");
    let hooks = args.hooks ?? (fs.existsSync(policyPath) ? readJson(policyPath).profile : undefined);
    if (target.kind === "project") {
      const answer = await rl.question(`Hooks off/minimal/standard/strict (default: ${hooks ?? "off"}; native review required): `);
      hooks = answer.trim() || hooks || "off";
      if (!["off", "minimal", "standard", "strict"].includes(hooks)) throw Error("Invalid hook profile");
    }
    console.log(`\n🚀 Installing preset '${preset}' (${runtime}) to '${target.root}'...`);
    const result = installTargets(root, {
      ...args,
      target: targetPath,
      runtime,
      runtimeProvided: Boolean(rChoice) || args.runtimeProvided,
      preset,
      presetProvided: Boolean(pChoice) || args.presetProvided,
      hooks,
    });
    console.log(JSON.stringify({ runtimes: result.runtimes, workflow: result.workflow, hooks: result.hooks }));
    console.log(`\n✅ Success! Dreamy toolkit installed for: ${(result.runtimes || [runtime]).join(", ")}.\n`);
  } finally {
    rl.close();
  }
}

function printCommandBlock(title, commands) {
  if (!commands.length) return;
  console.log(`\n  ${title}:`);
  console.log("```bash");
  for (const command of commands) console.log(command);
  console.log("```");
}

function formatInstallOutput(result) {
  console.log("\n╭──────────────────────────────────────────────────────────╮");
  console.log("│ 🚀  DREAMY TOOLKIT - INSTALLATION                        │");
  console.log("╰──────────────────────────────────────────────────────────╯");
  console.log(`  ► Action  : ${result.action}`);
  console.log(`  ► Target  : ${result.target} [${result.targetKind}]`);
  console.log(`  ► Preset  : ${result.preset}`);
  console.log(`  ► Runtimes: ${(result.runtimes || ["codex"]).join(", ")}`);
  if (result.dryRun) {
    console.log("\n  🔍 [DRY RUN SUMMARY - No files were modified]");
    console.log(`     • Modules resolved : ${(result.resolvedModules || []).join(", ")}`);
    console.log(`     • Agents to write  : ${result.agents ?? 0}`);
    console.log(`     • Skills to copy   : ${result.skills ?? 0}`);
    console.log(`     • Rules to compile : ${result.rules ?? 0}\n`);
  } else {
    console.log("\n  ✨ INSTALLATION COMPLETED SUCCESSFULLY!");
    if (result.adoptedExistingBlock) console.log("     ✔ Adopted and refreshed existing Dreamy managed block");
    console.log("     ✔ Written managed instructions, agents, rules, and skills");
    console.log("     ✔ Generated project profile & install state\n");
    if (result.workflow) {
      console.log(`     Entry: ${result.workflow.entrypoint}; Windows: ${result.workflow.windowsEntrypoint}`);
    }
    if (result.hooks) {
      console.log(`     Hooks: ${result.hooks.profile ?? "off"}; trust: ${result.hooks.trust ?? "not-probed"}; operational: false`);
    }
  }
  const rtFlag = result.runtimes?.length && !(result.runtimes.length === 1 && result.runtimes[0] === "codex")
    ? ` --runtime ${result.runtimes.join(",")}`
    : "";
  printCommandBlock("Next commands", [
    `dreamy-kit doctor${result.targetKind === "global" ? " --target global" : ""}${rtFlag}`,
    `dreamy-kit update${result.targetKind === "global" ? " --target global" : ""}${rtFlag}`,
    `dreamy-kit uninstall${result.targetKind === "global" ? " --target global" : ""}${rtFlag}`,
  ]);
}

function formatUninstallOutput(result) {
  console.log("\n╭──────────────────────────────────────────────────────────╮");
  console.log("│ 🧹  DREAMY TOOLKIT - UNINSTALLATION                      │");
  console.log("╰──────────────────────────────────────────────────────────╯");
  console.log(`  ► Action : ${result.action}`);
  console.log(`  ► Target : ${result.target} [${result.targetKind}]`);
  if (result.dryRun) {
    console.log("\n  🔍 [DRY RUN SUMMARY - No files were deleted]\n");
  } else {
    console.log("\n  ✨ UNINSTALLATION COMPLETED!");
    console.log("     ✔ Removed owned Dreamy managed blocks, agents, rules, and skills");
    if (result.remainingRuntimes?.length) {
      console.log(`     ✔ Preserved shared assets still owned by: ${result.remainingRuntimes.join(", ")}`);
    }
    console.log("");
  }
  const installTarget = result.targetKind === "global" ? " --target global" : "";
  printCommandBlock(result.action === "purge" ? "Reinstall command" : "Install again", [
    `dreamy-kit install${installTarget}`,
  ]);
}

function formatUpdateOutput(result) {
  console.log("\n╭──────────────────────────────────────────────────────────╮");
  console.log("│ 🔄  DREAMY TOOLKIT - UPDATE                              │");
  console.log("╰──────────────────────────────────────────────────────────╯");
  console.log(`  ► Action  : ${result.action}`);
  console.log(`  ► Target  : ${result.target} [${result.targetKind}]`);
  console.log(`  ► Preset  : ${result.preset}`);
  console.log(`  ► Runtimes: ${(result.runtimes || ["codex"]).join(", ")}`);
  if (result.fromVersion) console.log(`  ► Version : ${result.fromVersion} ➔ latest`);
  if (result.dryRun) {
    console.log("\n  🔍 [DRY RUN SUMMARY - Managed files are up to date]\n");
  } else {
    console.log("\n  ✨ UPDATE COMPLETED SUCCESSFULLY!");
    if (result.adoptedExistingBlock) console.log("     ✔ Rebuilt missing install state from existing Dreamy block");
    console.log("     ✔ Refreshed managed runtime, workflow, agents, rules, and skills\n");
    if (result.hooks) {
      console.log(`     Hooks: ${result.hooks.profile ?? "off"}; trust: ${result.hooks.trust ?? "not-probed"}; operational: false`);
    }
  }
  printCommandBlock("Next commands", [
    `dreamy-kit doctor${result.targetKind === "global" ? " --target global" : ""}`,
    `dreamy-kit uninstall${result.targetKind === "global" ? " --target global" : ""}`,
  ]);
}

function suggestedDoctorCommands(doc) {
  const quote = (value) => (process.platform === "win32" ? `"${value}"` : `'${value.replaceAll("'", "'\\''")}'`);
  const localEntry = doc.capabilities.cli.entrypointStatus === "available";
  const entry = localEntry
    ? process.platform === "win32"
      ? quote(path.join(doc.target, "Tools/dreamy-kit.cmd"))
      : `bash ${quote(path.join(doc.target, "Tools/dreamy-kit"))}`
    : `${quote(process.execPath)} ${quote(path.join(root, "src/cli.js"))}`;
  const targetArg = doc.targetKind === "global" ? " --target global" : localEntry ? "" : ` --target ${quote(doc.target)}`;
  if (doc.status === "ok") {
    return [`${entry} doctor${targetArg} --json`, `${entry} update${targetArg} --dry-run --json`];
  }
  const hasStateProblem = doc.checks.some(
    (check) => ["install-state", "managed-block"].includes(check.id) && check.severity === "ERROR",
  );
  if (hasStateProblem) {
    return [`${entry} doctor${targetArg} --json`, `${entry} update${targetArg} --dry-run --json`];
  }
  const action = doc.checks.some((check) => check.id === "install-state" && check.message === "not installed")
    ? "install"
    : "update";
  return [`${entry} doctor${targetArg} --json`, `${entry} ${action}${targetArg} --dry-run --json`];
}

function formatDoctorOutput(doc) {
  console.log("\n╭──────────────────────────────────────────────────────────╮");
  console.log("│ 🩺  DREAMY TOOLKIT - DIAGNOSTICS                         │");
  console.log("╰──────────────────────────────────────────────────────────╯");
  const statusBadge =
    doc.status === "ok"
      ? "🟢 HEALTHY (OK)"
      : doc.status === "warn"
        ? "🟡 WARNINGS FOUND"
        : "🔴 ERRORS DETECTED";
  console.log(`  ► Overall Status : ${statusBadge}`);
  console.log(`  ► Runtimes       : ${(doc.runtimes || ["codex"]).join(", ")}`);
  console.log("\n  📋 Diagnostic Checks:");
  for (const check of doc.checks) {
    const symbol = check.severity === "INFO" ? "  ✔" : check.severity === "WARN" ? "  ⚠️" : "  ✖";
    console.log(`    ${symbol} [${check.id.padEnd(20)}] ${check.message}`);
  }
  console.log("\n  ⚙️ System Capabilities:");
  console.log(`     • Unity Engine Detected  : ${doc.capabilities.unity ? "Yes" : "No"}`);
  console.log(`     • Harness Git Status     : ${doc.capabilities.harness.git}`);
  console.log(`     • Harness Unity Execution: ${doc.capabilities.harness.unity}`);
  if (doc.recommendations && doc.recommendations.length > 0) {
    console.log("\n  💡 Recommendations:");
    for (const rec of doc.recommendations) {
      console.log(`     👉 ${rec}`);
    }
  }
  printCommandBlock("Copy commands", suggestedDoctorCommands(doc));
  console.log("");
}

function formatDetectOutput(profile) {
  console.log("\n╭──────────────────────────────────────────────────────────╮");
  console.log("│ 🔍  DREAMY TOOLKIT - PROJECT DETECTION                   │");
  console.log("╰──────────────────────────────────────────────────────────╯");
  console.log(`  ► Engine Detected   : ${profile.engine?.name ?? "unknown"}`);
  console.log(`  ► Recommended Preset: ${profile.preset ?? "dreamy-project"}`);
  const dreamyPackages = profile.dreamyPackages ?? profile.packages ?? [];
  if (dreamyPackages.length > 0) {
    console.log(`\n  📦 Detected ${dreamyPackages.length} com.dreamy.* packages:`);
    for (const pkg of dreamyPackages) {
      const version = pkg.declaredVersion ?? pkg.resolvedVersion ?? "unknown";
      console.log(`     • ${pkg.name.padEnd(28)} v${version.padEnd(8)} [status: ${pkg.compatibilityStatus}]`);
    }
  } else {
    console.log("\n  📦 No com.dreamy.* packages detected in Packages/manifest.json.");
  }
  console.log("");
}

async function main() {
  if (
    ["context", "hooks", "lessons", "skills", "task", "rollout", "index", "remember", "decisions", "learn"].includes(
      process.argv[2],
    )
  ) {
    return evolutionCommand(root, process.argv.slice(2));
  }
  const { cmd, args } = parseArgs(process.argv.slice(2));
  const wantsJson = Boolean(args.json);

  if (cmd === "setup" || cmd === "init") {
    await runInteractiveSetup(args);
  } else if (cmd === "validate") {
    await validateArtifacts();
    console.log("validate: OK");
  } else if (cmd === "harness") {
    runHarnessCommand(args);
  } else if (cmd === "detect") {
    const target = resolveTarget(args.target, parseRuntimes(args.runtime)[0]);
    const profile = profileForTarget(root, target, args.preset);
    if (wantsJson) console.log(JSON.stringify(profile));
    else formatDetectOutput(profile);
  } else if (cmd === "install") {
    const res = installTargets(root, args);
    if (wantsJson) console.log(JSON.stringify(res));
    else formatInstallOutput(res);
  } else if (cmd === "uninstall" || cmd === "purge") {
    args.purge = cmd === "purge";
    const res = uninstallTargets(root, args);
    if (wantsJson) console.log(JSON.stringify(res));
    else formatUninstallOutput(res);
  } else if (cmd === "update") {
    const res = updateTargets(root, args);
    if (wantsJson) console.log(JSON.stringify(res));
    else formatUpdateOutput(res);
  } else if (cmd === "export-plugin") {
    const { exportPlugin } = await import("./plugins/export-plugin.mjs");
    const runtimes = parseRuntimes(args.runtime);
    if (runtimes.length !== 1 || runtimes[0] === "codex") {
      throw new Error("export-plugin requires --runtime claude or --runtime antigravity");
    }
    const outDir = args.extra.out || args.harnessArgs[0];
    if (!outDir) throw new Error("export-plugin requires --out PATH");
    const res = exportPlugin(root, {
      runtime: runtimes[0],
      preset: args.preset,
      outDir: path.resolve(outDir),
      withUnityMcp: Boolean(args.extra.withUnityMcp),
      dryRun: args.dryRun,
    });
    console.log(JSON.stringify(res, null, wantsJson ? 0 : 2));
  } else if (cmd === "mcp") {
    const { configureMcp } = await import("./mcp/configure-mcp.mjs");
    const action = args.harnessArgs[0] || "status";
    const res = configureMcp({
      action,
      target: args.target,
      runtimes: parseRuntimes(args.runtime),
      serverName: args.extra["server-name"] || "unity-mcp",
      command: args.extra.command,
      args: args.extra.args ? JSON.parse(args.extra.args) : undefined,
      url: args.extra.url,
      dryRun: args.dryRun,
    });
    console.log(JSON.stringify(res, null, wantsJson ? 0 : 2));
  } else if (cmd === "migrate") {
    const { migrateBrandState } = await import("./core/brand-migration.mjs");
    const res = migrateBrandState(root, {
      target: args.target,
      dryRun: args.dryRun,
    });
    console.log(JSON.stringify(res, null, wantsJson ? 0 : 2));
  } else if (cmd === "doctor") {
    await validateArtifacts();
    const homes = runtimeHomes();
    const requestedRuntimes = args.runtimeProvided ? parseRuntimes(args.runtime) : null;
    const initialRuntime = requestedRuntimes ? requestedRuntimes[0] : "codex";
    let target = resolveTarget(args.target, initialRuntime);
    const existingStatePath = findInstallStatePath(target);
    const existingState = fs.existsSync(existingStatePath) ? readJson(existingStatePath) : null;
    if (existingState && !args.presetProvided) args.preset = existingState.preset || args.preset;
    const activeRuntimes = requestedRuntimes ?? (existingState?.installedRuntimes ?? ["codex"]);
    if (!requestedRuntimes && activeRuntimes[0] !== initialRuntime) {
      target = resolveTarget(args.target, activeRuntimes[0]);
    }
    const toolkit = readJson(path.join(root, "toolkit.json"));
    const pkg = readJson(path.join(root, "package.json"));
    const profile = profileForTarget(root, target, args.preset);
    const checks = [];
    const add = (id, severity, message) => checks.push({ id, severity, message });

    add("node", "INFO", `Node ${process.version}`);
    add("version-agreement", toolkit.version === pkg.version ? "INFO" : "ERROR", `toolkit=${toolkit.version} package=${pkg.version}`);
    add("codex-home", fs.existsSync(homes.codex) ? "INFO" : "WARN", homes.codex);
    add("claude-home", fs.existsSync(homes.claude) ? "INFO" : "WARN", homes.claude);
    add("antigravity-home", fs.existsSync(homes.antigravity) ? "INFO" : "WARN", homes.antigravity);
    add("user-skills", fs.existsSync(path.join(homes.agents, "skills")) ? "INFO" : "WARN", path.join(homes.agents, "skills"));
    add("project-agents", target.agentsDir && fs.existsSync(target.agentsDir) ? "INFO" : "WARN", target.agentsDir || "n/a");
    add("project-skills", fs.existsSync(target.skillsDir) ? "INFO" : "WARN", target.skillsDir);

    try {
      const modules = resolveModules(root, args.preset);
      add("preset-closure", "INFO", `${args.preset}: ${modules.join(", ")}`);
      const desired = desiredForRuntime(root, activeRuntimes[0], target, args.preset, profile);
      const skillBasenames = desired.skills.map((entry) => path.basename(entry.destination));
      const duplicateSkills = skillBasenames.filter((name, index) => skillBasenames.indexOf(name) !== index);
      add(
        "skill-destinations",
        duplicateSkills.length ? "ERROR" : "INFO",
        duplicateSkills.length
          ? `duplicate skill destinations: ${[...new Set(duplicateSkills)].join(", ")}`
          : `${skillBasenames.length} unique skill destinations`,
      );
    } catch (error) {
      add("preset-closure", "ERROR", error.message);
    }

    if (existingState) {
      try {
        add("install-state", existingState.schemaVersion === 2 || existingState.schemaVersion === 3 ? "INFO" : "WARN", `schemaVersion=${existingState.schemaVersion} runtimes=${activeRuntimes.join(",")}`);
        for (const rt of activeRuntimes) {
          const layout = resolveRuntimeLayout(rt, target.kind, target.root);
          const fileKey = path.basename(layout.instructionFile);
          const expectedHash =
            existingState.checksums?.[fileKey]?.managedBlockHash ??
            (fileKey === "AGENTS.md" ? existingState.managedBlockHash : null);
          if (fs.existsSync(layout.instructionFile)) {
            const content = fs.readFileSync(layout.instructionFile, "utf8");
            let match = false;
            try {
              match = Boolean(expectedHash && hashManagedBlock(content) === expectedHash);
            } catch {
              match = false;
            }
            add(
              rt === activeRuntimes[0] ? "managed-block" : `managed-block-${rt}`,
              match ? "INFO" : "ERROR",
              expectedHash ? `${fileKey} managed block ownership check` : `missing managed block hash for ${fileKey}`,
            );
          } else {
            add(
              rt === activeRuntimes[0] ? "managed-block" : `managed-block-${rt}`,
              "ERROR",
              `${fileKey} missing while install state exists`,
            );
          }
        }
        const staleAgents = (existingState.agents ?? existingState.agentFiles ?? []).filter((file) => !fs.existsSync(file));
        const staleSkills = (existingState.skills ?? existingState.skillDirs ?? []).filter((dir) => !fs.existsSync(dir));
        const staleRules = (existingState.rules ?? []).filter((file) => !fs.existsSync(file));
        const staleCount = staleAgents.length + staleSkills.length + staleRules.length;
        add("managed-files", staleCount ? "WARN" : "INFO", staleCount ? `missing owned paths: ${staleCount}` : "all recorded owned paths exist");
      } catch (error) {
        add("install-state", "ERROR", error.message);
      }
    } else {
      const content = fs.existsSync(target.agentsMd) ? fs.readFileSync(target.agentsMd, "utf8") : "";
      add(
        "install-state",
        hasAnyManagedBlockMarker(content) ? "ERROR" : "WARN",
        hasAnyManagedBlockMarker(content) ? "managed AGENTS block exists without install state" : "not installed",
      );
    }

    if (target.kind === "project") {
      add("unity-manifest", fs.existsSync(path.join(target.root, "Packages", "manifest.json")) ? "INFO" : "WARN", "Packages/manifest.json");
      add("unity-lock", fs.existsSync(path.join(target.root, "Packages", "packages-lock.json")) ? "INFO" : "WARN", "Packages/packages-lock.json");
      const unityPath = process.env.DREAMY_UNITY_PATH || process.env.UNITY_PATH;
      add("unity-executable", unityPath && fs.existsSync(unityPath) ? "INFO" : "WARN", unityPath || "Set DREAMY_UNITY_PATH or UNITY_PATH");
      for (const pkg of profile.dreamyPackages ?? []) {
        add(`dreamy-${pkg.name}`, pkg.compatibilityStatus === "drift" ? "WARN" : "INFO", `${pkg.declaredVersion ?? pkg.resolvedVersion ?? "unknown"} ${pkg.compatibilityStatus}`);
      }
    }

    const consumer = await consumerDoctor(target, { native: args.native, runtimes: activeRuntimes });
    for (const [id, value] of Object.entries(consumer)) {
      if (id === "hooksByRuntime") continue;
      add(id, value.status === "available" && value.entrypointStatus !== "missing" ? "INFO" : "WARN", JSON.stringify(value));
    }
    const harness = harnessCapability();
    add("harness", harness.available ? "INFO" : "ERROR", harness.path);
    add("harness-unity", harness.unity === "configured" ? "INFO" : "WARN", harness.unityExecutable || "Set DREAMY_UNITY_PATH or UNITY_PATH");

    const status = checks.some((check) => check.severity === "ERROR")
      ? "error"
      : checks.some((check) => check.severity === "WARN")
        ? "warn"
        : "ok";
    const docRes = {
      status,
      target: target.root,
      targetKind: target.kind,
      runtimes: activeRuntimes,
      checks,
      capabilities: {
        ...consumer,
        codexHome: homes.codex,
        claudeHome: homes.claude,
        antigravityHome: homes.antigravity,
        userSkills: path.join(homes.agents, "skills"),
        projectSkills: target.skillsDir,
        projectAgents: target.agentsDir,
        unity: profile.engine.name === "unity",
        harness: { git: harness.git, unity: harness.unity, path: harness.path, unityExecutable: harness.unityExecutable },
      },
      recommendations: checks.filter((check) => check.severity !== "INFO").map((check) => check.message),
      fixApplied: args.fix ? [] : undefined,
      profile,
    };
    if (wantsJson) console.log(JSON.stringify(docRes));
    else formatDoctorOutput(docRes);
  } else if (cmd === "list") {
    const kit = readJson(path.join(root, "toolkit.json"));
    if (args.resolved) {
      const rt = parseRuntimes(args.runtime)[0];
      const target = resolveTarget(args.target, rt);
      const profile = profileForTarget(root, target, args.preset);
      const desired = desiredForRuntime(root, rt, target, args.preset, profile);
      console.log(
        JSON.stringify({
          preset: args.preset,
          runtime: rt,
          target: target.root,
          targetKind: target.kind,
          resolvedModules: desired.resolvedModules,
          agents: desired.agents.map((entry) => path.basename(entry.destination)),
          skills: desired.skills.map((entry) => path.basename(entry.destination)),
          ...(desired.rules.length ? { rules: desired.rules.map((entry) => path.basename(entry.destination)) } : {}),
        }),
      );
    } else {
      console.log(JSON.stringify({ presets: kit.presets, modules: kit.modules, rules: kit.rules, skills: kit.skills, runtimes: ["codex", "claude", "antigravity"] }));
    }
  } else if (cmd === "eval") {
    if (args.runner !== "catalog") throw new Error("The eval command validates the catalog only. Use npm run benchmark for semantic runs.");
    const catalogPath = path.join(root, "evals", "catalog.json");
    const catalogText = fs.readFileSync(catalogPath, "utf8");
    const report = buildCatalogValidationReport(catalogText, path.join(root, "schemas"));
    fs.mkdirSync(artifactDirectory(root), { recursive: true });
    report.runId = process.env.DREAMY_RUN_ID || null;
    writeJson(path.join(artifactDirectory(root), "eval-report.json"), report);
    console.log(JSON.stringify(report));
  } else {
    console.log(`dreamy-kit commands:
  index [--target PATH] [--json]  (0-LLM static Unity/Dreamy architecture map -> .dreamy/project-map.md)
  remember --summary "..." [--kind adr|gotcha|convention|api] [--scope PATH] [--rationale "..."] [--files a,b]
  decisions list|recall|forget | learn --trigger "..." --action "..." [--files a,b] [--verify validate|unit|unity]
  context report | hooks configure/doctor/probe/smoke/recover [--runtime codex|claude|antigravity]
  lessons list/show/record/verify/recall/explain/forget/prune/export
  task checkpoint/verify | skills draft/propose/prepare-evaluation/revise/promote/suggest | rollout snapshot
  setup / init
  validate
  harness [operation] [target] [--out-dir PATH]
  detect [--target PATH] [--json]
  install [--target PATH|global] [--preset NAME] [--runtime codex|claude|antigravity|all] [--hooks off|minimal|standard|strict] [--dry-run] [--json]
  update [--target PATH|global] [--preset NAME] [--runtime codex|claude|antigravity|all] [--hooks off|minimal|standard|strict] [--dry-run] [--json]
  uninstall [--target PATH|global] [--runtime codex|claude|antigravity|all] [--dry-run] [--json]
  purge [--runtime codex|claude|antigravity|all] [--dry-run] [--json]
  doctor [--target PATH|global] [--runtime codex|claude|antigravity|all] [--json] [--native] [--fix]
  list [--resolved] [--target PATH|global] [--preset NAME] [--runtime codex|claude|antigravity]
  export-plugin --runtime claude|antigravity --out PATH [--preset NAME] [--with-unity-mcp] [--dry-run]
  mcp [status|configure|remove] --runtime codex|claude|antigravity [--target PATH|global] [--server-name NAME] [--command CMD|--url URL] [--dry-run]
  migrate [--target PATH] [--dry-run] [--json]
  eval [--runner catalog]
  benchmark (use npm run benchmark -- --manifest PATH --command PATH)`);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
