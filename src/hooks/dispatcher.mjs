import { performance } from "node:perf_hooks";
import { resolvePolicy, profiles, events } from "./policy.mjs";
import { getHookAdapter } from "./adapters/index.mjs";
import {
  inside,
  dataRoot,
  sessionKey,
  readJson,
  atomicJson,
  withLock,
} from "../lib/local-data.mjs";
import { sessionContext } from "./handlers/session-context.mjs";
import { toolObservation } from "./handlers/tool-observation.mjs";
import { checkpoint } from "./handlers/checkpoint.mjs";
import { verifyStop } from "./handlers/verify-stop.mjs";
import { serializedRisk } from "./handlers/serialized-risk.mjs";

const handlers = {
  "session-context": sessionContext,
  "tool-observation": toolObservation,
  checkpoint,
  "verify-stop": verifyStop,
  "serialized-risk": serializedRisk,
};

function measureOutputContextBytes(output) {
  if (!output) return 0;
  if (output.hookSpecificOutput?.additionalContext) {
    return Buffer.byteLength(output.hookSpecificOutput.additionalContext);
  }
  if (Array.isArray(output.injectSteps)) {
    return output.injectSteps.reduce(
      (sum, step) => sum + Buffer.byteLength(step?.systemMessage?.systemMessage || ""),
      0,
    );
  }
  return Buffer.byteLength(output.reason || "");
}

export function dispatch(
  input,
  { root, policy: rawPolicy = {}, runtime, registry = handlers } = {},
) {
  const start = performance.now(),
    policy = resolvePolicy(rawPolicy),
    adapter = getHookAdapter(runtime || policy.runtime, input),
    event = adapter.decode(input);
  if (!root) throw Error("Resolved workspace root required");
  const eventHandlers = events[event.kind] || [];
  const selected = eventHandlers.filter(
    (id) =>
      profiles[policy.profile].includes(id) && !policy.disabled.includes(id),
  );
  if (!selected.length)
    return {
      output: null,
      metrics: {
        runtime: adapter.runtimeName,
        durationMs: performance.now() - start,
        contextBytes: 0,
        handlers: 0,
      },
    };
  const file = inside(
    dataRoot(root),
    `hook-state/${sessionKey(event.sessionId)}.json`,
  );
  return withLock(`${file}.lock`, () => {
    const state = readJson(file, { seen: {}, contextBytes: 0, epoch: 0 }),
      results = [],
      errors = [],
      diagnostics = [];
    if (event.kind === "PreCompact") {
      state.epoch++;
      state.contextBytes = 0;
      state.seen = Object.fromEntries(
        Object.entries(state.seen).filter(([key]) => key.startsWith("stop:")),
      );
    }
    for (const id of selected) {
      if (performance.now() - start > policy.deadlineMs) {
        errors.push(`${id}: deadline exceeded`);
        break;
      }
      try {
        const r = registry[id]({ root, event, state, policy });
        if (r?.diagnostic) diagnostics.push(r.diagnostic);
        const encoded = r?.action ? adapter.encode(r.action, event.raw) : r?.output;
        if (!encoded) continue;
        if (r.dedupe && state.seen[r.dedupe]) continue;
        const context = r.contextBytes || 0;
        if (context && state.contextBytes + context > policy.taskContextBytes)
          continue;
        if (Buffer.byteLength(JSON.stringify(encoded)) > policy.maxOutputBytes)
          continue;
        results.push(encoded);
        state.contextBytes += context;
        if (r.dedupe) state.seen[r.dedupe] = true;
      } catch (e) {
        errors.push(`${id}: ${e.code || "handler error"}`);
      }
    }
    const output = results[0] || null;
    if (output || event.kind === "PreCompact") atomicJson(file, state);
    return {
      output,
      metrics: {
        runtime: adapter.runtimeName,
        durationMs: performance.now() - start,
        contextBytes: measureOutputContextBytes(output),
        handlers: selected.length,
        errors,
        ...(diagnostics.length ? { diagnostics } : {}),
      },
    };
  });
}
