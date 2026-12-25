import fs from "node:fs";
import { hooksDoctor, hookPaths } from "./install.mjs";
import { probeNativeHooks } from "./native-probe.mjs";
import { readJson } from "../lib/local-data.mjs";

const ANTIGRAVITY_FLAT_EVENTS = new Set([
  "SessionStart",
  "PreInvocation",
  "PostInvocation",
  "Stop",
]);
const ANTIGRAVITY_GROUPED_EVENTS = new Set(["PreToolUse", "PostToolUse"]);

function validateAntigravitySpec(spec) {
  const issues = [];
  if (!spec || typeof spec !== "object") return ["Missing dreamy-toolkit spec"];
  for (const [key, value] of Object.entries(spec)) {
    if (key === "enabled") continue;
    if (ANTIGRAVITY_FLAT_EVENTS.has(key)) {
      if (!Array.isArray(value) || value.some((h) => typeof h?.command !== "string")) {
        issues.push(`${key} must be a flat array of command handler objects`);
      }
    } else if (ANTIGRAVITY_GROUPED_EVENTS.has(key)) {
      if (
        !Array.isArray(value) ||
        value.some((g) => typeof g?.matcher !== "string" || !Array.isArray(g?.hooks))
      ) {
        issues.push(`${key} must be a grouped array of { matcher, hooks } objects`);
      }
    } else {
      issues.push(`Unknown Antigravity hook event: ${key}`);
    }
  }
  return issues;
}

/**
 * Runtime-aware hook probe:
 * - codex: delegates to CodexAppServer probeNativeHooks
 * - claude: validates .claude/settings.json hook entries & detects foreign hooks
 * - antigravity: validates .agents/hooks.json flat/grouped contract & detects foreign named hooks
 * Never claims native delivery or operational status without an actual session smoke.
 */
export async function probeRuntimeHooks(root, { runtime = "codex", client } = {}) {
  if (runtime === "codex") {
    return probeNativeHooks(root, { client });
  }
  root = fs.realpathSync(root);
  const doctor = hooksDoctor(root, { runtime });
  const p = hookPaths(root, runtime);
  const state = readJson(p.state);
  const config = readJson(p.config);

  if (!state || !config) {
    return {
      ...doctor,
      probeStatus: "observed",
      discovery: "not-installed",
      trust: "not-discovered",
      foreignHooks: [],
      modelCalls: 0,
      operational: false,
      reason: `No managed ${runtime} hooks are installed in this project`,
    };
  }

  if (runtime === "claude") {
    const hooksObj = config.hooks && typeof config.hooks === "object" ? config.hooks : {};
    const expectedEvents = Object.keys(state.entries || {});
    const missing = expectedEvents.filter((event) => {
      const list = hooksObj[event] || [];
      return !list.some((g) => JSON.stringify(g) === JSON.stringify(state.entries[event]));
    });
    const foreignHooks = [];
    for (const [event, list] of Object.entries(hooksObj)) {
      if (!Array.isArray(list)) continue;
      for (const group of list) {
        if (JSON.stringify(group) !== JSON.stringify(state.entries?.[event])) {
          foreignHooks.push({ eventName: event, sourcePath: p.config });
        }
      }
    }
    return {
      ...doctor,
      probeStatus: "observed",
      discovery: missing.length === 0 ? "complete" : "incomplete",
      trust: "requires-runtime-verification",
      missingEvents: missing,
      foreignHooks,
      modelCalls: 0,
      operational: false,
      reason:
        missing.length === 0
          ? "Claude Code .claude/settings.json entries match managed state; verify live delivery in a Claude Code session"
          : `Missing Claude hook events in .claude/settings.json: ${missing.join(", ")}`,
    };
  }

  if (runtime === "antigravity") {
    const ownedSpec = config["dreamy-toolkit"];
    const schemaIssues = ownedSpec ? validateAntigravitySpec(ownedSpec) : ["Missing dreamy-toolkit key"];
    const foreignHooks = Object.keys(config)
      .filter((k) => k !== "dreamy-toolkit")
      .map((name) => ({ name, sourcePath: p.config }));
    const matches =
      ownedSpec && JSON.stringify(ownedSpec) === JSON.stringify(state.entries);
    return {
      ...doctor,
      probeStatus: "observed",
      discovery: matches && schemaIssues.length === 0 ? "complete" : "incomplete",
      trust: "requires-runtime-verification",
      schemaIssues,
      foreignHooks,
      modelCalls: 0,
      operational: false,
      reason:
        matches && schemaIssues.length === 0
          ? "Antigravity .agents/hooks.json matches strict Flat/Grouped contract; verify live delivery in an Antigravity session"
          : `Antigravity hook config mismatch: ${schemaIssues.join("; ") || "owned spec drifted"}`,
    };
  }

  throw Error(`Unsupported runtime: ${runtime}`);
}
