import * as codex from "./codex.mjs";
import * as claude from "./claude.mjs";
import * as antigravity from "./antigravity.mjs";

const ADAPTERS = { codex, claude, antigravity };

export function getHookAdapter(runtime, rawInput = null) {
  if (runtime) {
    const adapter = ADAPTERS[runtime];
    if (!adapter) throw Error(`Unsupported hook runtime: ${runtime}`);
    return adapter;
  }
  if (rawInput && typeof rawInput === "object" && typeof rawInput.hookEventName === "string") {
    return antigravity;
  }
  if (rawInput && typeof rawInput === "object" && rawInput.hook_event_name === "PostToolUseFailure") {
    return claude;
  }
  return codex;
}
