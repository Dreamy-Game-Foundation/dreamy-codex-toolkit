import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import {
  hash,
  inside,
  readJson,
  atomicJson,
  atomicText,
  withLock,
} from "../lib/local-data.mjs";
import { resolvePolicy, profiles } from "./policy.mjs";
import * as codexAdapter from "./adapters/codex.mjs";
import * as claudeAdapter from "./adapters/claude.mjs";
import * as antigravityAdapter from "./adapters/antigravity.mjs";

const ANTIGRAVITY_HOOK_KEY = "dreamy-toolkit";

export function hookPaths(root, runtime = "codex") {
  if (runtime === "codex") {
    return {
      runtime: "codex",
      journal: inside(root, ".dreamy-codex/hooks-transaction.json"),
      backup: inside(root, ".dreamy-codex/hooks-runtime-backup"),
      config: inside(root, ".codex/hooks.json"),
      state: inside(root, ".dreamy-codex/hooks-state.json"),
      runtimeDir: inside(root, ".dreamy-codex/hooks-runtime"),
      policy: inside(root, ".dreamy-codex/hook-policy.json"),
    };
  }
  if (runtime === "claude") {
    return {
      runtime: "claude",
      journal: inside(root, ".dreamy-codex/hooks-transaction-claude.json"),
      backup: inside(root, ".dreamy-codex/hooks-runtime-claude-backup"),
      config: inside(root, ".claude/settings.json"),
      state: inside(root, ".dreamy-codex/hooks-state-claude.json"),
      runtimeDir: inside(root, ".dreamy-codex/hooks-runtime-claude"),
      policy: inside(root, ".dreamy-codex/hook-policy-claude.json"),
    };
  }
  if (runtime === "antigravity") {
    return {
      runtime: "antigravity",
      journal: inside(root, ".dreamy-codex/hooks-transaction-antigravity.json"),
      backup: inside(root, ".dreamy-codex/hooks-runtime-antigravity-backup"),
      config: inside(root, ".agents/hooks.json"),
      state: inside(root, ".dreamy-codex/hooks-state-antigravity.json"),
      runtimeDir: inside(root, ".dreamy-codex/hooks-runtime-antigravity"),
      policy: inside(root, ".dreamy-codex/hook-policy-antigravity.json"),
    };
  }
  throw Error(`Unsupported hook runtime: ${runtime}`);
}

const runtimeSources = [
  "hooks",
  "src/hooks",
  "src/knowledge",
  "src/lib",
  "src/verification-plan.mjs",
  "src/project-profile.js",
  "src/schema-validation.js",
  "harness/dreamy-harness",
  "schemas/evidence.schema.json",
  "schemas/project-profile.schema.json",
  "schemas/verification-receipt.schema.json",
  "compatibility/dreamy-packages.json",
  "package.json",
];

function treeHash(root, sources = [""]) {
  const parts = [];
  function walk(dir) {
    for (const f of fs.readdirSync(dir).sort()) {
      const full = inside(root, path.relative(root, path.join(dir, f)));
      visit(full);
    }
  }
  function visit(full) {
    if (fs.statSync(full).isDirectory()) walk(full);
    else
      parts.push([
        path.relative(root, full).replaceAll("\\", "/"),
        hash(fs.readFileSync(full)),
      ]);
  }
  for (const relative of sources) visit(inside(root, relative));
  parts.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return hash(JSON.stringify(parts));
}

function quotePosix(s) {
  return `'${s.replaceAll("'", "'\\''")}'`;
}

function quoteWindows(s) {
  if (/["%\r\n]/.test(s))
    throw Error("Unsupported character in Windows hook command path");
  return `"${s}"`;
}

function nativeCommand(root, p, revision, policyRevision) {
  const q = process.platform === "win32" ? quoteWindows : quotePosix;
  const argv = [
    process.execPath,
    path.join(p.runtimeDir, "src/hooks/runner.mjs"),
    "--root",
    root,
    "--policy",
    p.policy,
    ...(p.runtime !== "codex" ? ["--runtime", p.runtime] : []),
    "--runtime-revision",
    revision,
    "--policy-revision",
    policyRevision,
  ];
  return argv.map(q).join(" ");
}

function subtractOwned(config, state, runtime = "codex") {
  const result = structuredClone(config);
  if (runtime === "antigravity") {
    if (!state?.entries) return result;
    const current = result[ANTIGRAVITY_HOOK_KEY];
    if (JSON.stringify(current) !== JSON.stringify(state.entries)) {
      throw Error(
        `Owned hook drift: ${ANTIGRAVITY_HOOK_KEY}; inspect config before removing or updating`,
      );
    }
    delete result[ANTIGRAVITY_HOOK_KEY];
    return result;
  }

  result.hooks ??= {};
  for (const [event, group] of Object.entries(state?.entries || {})) {
    const list = result.hooks[event] || [];
    const found = list.findIndex(
      (v) => JSON.stringify(v) === JSON.stringify(group),
    );
    if (found < 0)
      throw Error(
        `Owned hook drift: ${event}; inspect config before removing or updating`,
      );
    list.splice(found, 1);
    if (!list.length) delete result.hooks[event];
  }
  if (runtime === "claude" && Object.keys(result.hooks).length === 0 && !config.hooks) {
    delete result.hooks;
  }
  return result;
}

function isEmptyHooksConfig(next, runtime) {
  if (!next || typeof next !== "object") return true;
  if (runtime === "antigravity") return Object.keys(next).length === 0;
  const keys = Object.keys(next);
  if (keys.length === 0) return true;
  if (keys.length === 1 && keys[0] === "hooks") {
    return Object.keys(next.hooks || {}).length === 0;
  }
  return false;
}

function defaultConfigFor(runtime) {
  if (runtime === "antigravity") return {};
  if (runtime === "claude") return {};
  return { hooks: {} };
}

function validateExistingConfig(config, runtime) {
  if (!config || typeof config !== "object" || Array.isArray(config)) {
    throw Error(`Invalid existing ${runtime} hooks config`);
  }
  if (runtime !== "antigravity" && config.hooks) {
    if (
      typeof config.hooks !== "object" ||
      Array.isArray(config.hooks) ||
      Object.values(config.hooks).some((v) => !Array.isArray(v))
    ) {
      throw Error("Invalid existing native hooks config");
    }
  }
}

export function configureHooks(
  toolkitRoot,
  root,
  {
    runtime = "codex",
    profile = "minimal",
    disabled = [],
    dryRun = false,
    recordReceipts = false,
    ...limits
  } = {},
) {
  root = fs.realpathSync(root);
  const p = hookPaths(root, runtime),
    policy = {
      ...resolvePolicy({
        ...limits,
        profile,
        disabled,
        recordReceipts,
        ...(runtime !== "codex" ? { runtime } : {}),
      }),
      root,
      recordReceipts,
    },
    old = readJson(p.state),
    config = readJson(p.config, defaultConfigFor(runtime));
  if (old && old.schemaVersion !== 1)
    throw Error("Unsupported hook install state version");
  validateExistingConfig(config, runtime);
  if (
    old &&
    fs.existsSync(p.runtimeDir) &&
    treeHash(p.runtimeDir) !== old.runtimeHash
  )
    throw Error(
      "Installed hook runtime drift; preserve edits before reconfiguring",
    );
  if (fs.existsSync(p.journal))
    throw Error("Interrupted hook transaction; run hooks recover first");

  const next = subtractOwned(config, old, runtime);
  const revision = profile === "off" ? null : treeHash(toolkitRoot, runtimeSources);
  const policyRevision = hash(JSON.stringify(policy));
  const cmd = revision ? nativeCommand(root, p, revision, policyRevision) : null;
  let entries = {};

  if (profile !== "off") {
    if (runtime === "antigravity") {
      if (Object.hasOwn(next, ANTIGRAVITY_HOOK_KEY)) {
        throw Error(
          `Unowned hook key collision: ${ANTIGRAVITY_HOOK_KEY} in .agents/hooks.json`,
        );
      }
      const spec = antigravityAdapter.buildNamedHookSpec({
        profile,
        disabled,
        profiles,
        command: cmd,
      });
      if (spec) {
        next[ANTIGRAVITY_HOOK_KEY] = spec;
        entries = spec;
      }
    } else {
      const adapter = runtime === "claude" ? claudeAdapter : codexAdapter;
      const built = adapter.buildConfigEntries({
        profile,
        disabled,
        profiles,
        command: cmd,
      });
      next.hooks ??= {};
      for (const [event, group] of Object.entries(built)) {
        next.hooks[event] ??= [];
        next.hooks[event].push(group);
        entries[event] = group;
      }
    }
  }

  const trustStatus =
    runtime === "codex"
      ? "requires-native-review"
      : "requires-runtime-verification";

  if (dryRun)
    return {
      status: "planned",
      runtime,
      profile,
      before: config,
      after: next,
      trust: trustStatus,
      operational: false,
    };

  return withLock(`${p.state}.lock`, () => {
    if (
      JSON.stringify(readJson(p.config, defaultConfigFor(runtime))) !==
      JSON.stringify(config)
    )
      throw Error("Hook config changed concurrently");
    if (fs.existsSync(p.config) && !fs.existsSync(`${p.config}.dreamy-backup`))
      fs.copyFileSync(p.config, `${p.config}.dreamy-backup`);
    const originalText =
      old && Object.hasOwn(old, "originalText")
        ? old.originalText
        : fs.existsSync(p.config)
          ? fs.readFileSync(p.config, "utf8")
          : null;
    if (profile === "off") {
      if (
        originalText &&
        JSON.stringify(JSON.parse(originalText)) === JSON.stringify(next)
      ) {
        atomicText(p.config, originalText);
      } else if (originalText === null && isEmptyHooksConfig(next, runtime)) {
        fs.rmSync(p.config, { force: true });
      } else {
        atomicJson(p.config, next);
      }
      fs.rmSync(p.runtimeDir, { recursive: true, force: true });
      fs.rmSync(p.state, { force: true });
      fs.rmSync(p.policy, { force: true });
    } else {
      const stage = inside(
        root,
        `.dreamy-codex/hooks-stage-${runtime}-${process.pid}`,
      );
      fs.rmSync(stage, { recursive: true, force: true });
      for (const relative of runtimeSources) {
        const dest = inside(stage, relative);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.cpSync(path.join(toolkitRoot, relative), dest, { recursive: true });
      }
      if (treeHash(stage) !== revision) {
        fs.rmSync(stage, { recursive: true, force: true });
        throw Error(
          "Hook runtime source changed while staging; retry configuration",
        );
      }
      atomicJson(p.journal, {
        schemaVersion: 1,
        runtime,
        oldConfig: config,
        nextConfig: next,
        oldText: fs.existsSync(p.config)
          ? fs.readFileSync(p.config, "utf8")
          : null,
        oldState: old,
        oldPolicy: readJson(p.policy),
        hadRuntime: fs.existsSync(p.runtimeDir),
      });
      try {
        if (fs.existsSync(p.runtimeDir)) fs.renameSync(p.runtimeDir, p.backup);
        fs.renameSync(stage, p.runtimeDir);
        atomicJson(p.policy, policy);
        atomicJson(p.config, next);
        atomicJson(p.state, {
          schemaVersion: 1,
          runtime,
          entries,
          runtimeHash: treeHash(p.runtimeDir),
          profile,
          configPath: p.config,
          originalText,
        });
        atomicJson(p.journal, { ...readJson(p.journal), committed: true });
        fs.rmSync(p.backup, { recursive: true, force: true });
        fs.rmSync(p.journal, { force: true });
      } catch (error) {
        recoverHooks(root, { runtime });
        throw error;
      }
    }
    return {
      status: "configured",
      runtime,
      profile,
      trust: trustStatus,
      operational: false,
    };
  });
}

export function removeHooks(root, { runtime = "codex" } = {}) {
  const p = hookPaths(root, runtime);
  if (fs.existsSync(p.journal))
    throw Error(
      `Interrupted ${runtime} hook transaction; run hooks recover before uninstall`,
    );
  if (!fs.existsSync(p.state)) return;
  configureHooks("", root, { runtime, profile: "off" });
}

function runtimeBinaryVersion(runtime) {
  const bin = runtime === "codex" ? "codex" : runtime === "claude" ? "claude" : "agy";
  const version = spawnSync(bin, ["--version"], {
    encoding: "utf8",
    timeout: 3000,
  });
  return version.status === 0 ? version.stdout.trim() : null;
}

export function hooksDoctor(root, { runtime = "codex" } = {}) {
  const p = hookPaths(root, runtime),
    state = readJson(p.state);
  const errors = [];
  if (fs.existsSync(p.journal)) errors.push("interrupted-transaction");
  if (state) {
    try {
      subtractOwned(readJson(p.config, defaultConfigFor(runtime)), state, runtime);
      if (
        !fs.existsSync(p.runtimeDir) ||
        treeHash(p.runtimeDir) !== state.runtimeHash
      )
        errors.push("runtime-drift");
    } catch (e) {
      errors.push(e.message);
    }
  }
  const eventKeys =
    runtime === "antigravity"
      ? Object.keys(state?.entries || {}).filter((k) => k !== "enabled")
      : Object.keys(state?.entries || {});
  return {
    schemaVersion: 1,
    runtime,
    version: runtimeBinaryVersion(runtime),
    surface: "cli",
    configuration: state ? "detected" : "not-installed",
    profile: state?.profile || "off",
    trust: "unknown",
    operational: false,
    events: Object.fromEntries(eventKeys.map((e) => [e, "not-probed"])),
    fallback: "explicit-cli",
    errors,
    reason:
      "Native trust and actual event delivery require runtime review; fixture invocation is not a native smoke result",
  };
}

export function recoverHooks(root, { runtime = "codex" } = {}) {
  const p = hookPaths(root, runtime),
    j = readJson(p.journal);
  if (!j) return { status: "ok", runtime, alreadyRecovered: true };
  if (j.committed) {
    fs.rmSync(p.backup, { recursive: true, force: true });
    fs.rmSync(p.journal, { force: true });
    return { status: "recovered-committed", runtime };
  }
  const current = readJson(p.config, defaultConfigFor(runtime));
  if (
    JSON.stringify(current) !== JSON.stringify(j.oldConfig) &&
    JSON.stringify(current) !== JSON.stringify(j.nextConfig)
  )
    throw Error(
      "Hook config changed after interruption; manual recovery required",
    );
  if (j.hadRuntime && fs.existsSync(p.backup)) {
    fs.rmSync(p.runtimeDir, { recursive: true, force: true });
    fs.renameSync(p.backup, p.runtimeDir);
  } else if (!j.hadRuntime)
    fs.rmSync(p.runtimeDir, { recursive: true, force: true });
  if (j.oldText !== null) atomicText(p.config, j.oldText);
  else fs.rmSync(p.config, { force: true });
  for (const [file, value] of [
    [p.state, j.oldState],
    [p.policy, j.oldPolicy],
  ]) {
    if (value) atomicJson(file, value);
    else fs.rmSync(file, { force: true });
  }
  fs.rmSync(p.journal, { force: true });
  return { status: "recovered", runtime };
}
