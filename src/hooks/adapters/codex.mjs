import { events } from "../policy.mjs";

export const runtimeName = "codex";

export function decode(input) {
  if (
    !input ||
    typeof input !== "object" ||
    !Object.hasOwn(events, input.hook_event_name) ||
    typeof input.session_id !== "string" ||
    !input.session_id ||
    typeof input.cwd !== "string"
  ) {
    throw Error("Invalid native hook event");
  }
  if (
    ["PreToolUse", "PostToolUse"].includes(input.hook_event_name) &&
    typeof input.tool_name !== "string"
  ) {
    throw Error("tool_name required");
  }
  if (
    input.hook_event_name === "Stop" &&
    typeof input.stop_hook_active !== "boolean"
  ) {
    throw Error("stop_hook_active required");
  }

  const rawName = input.tool_name || null;
  let tool = null;
  if (rawName) {
    const category =
      rawName === "Bash"
        ? "shell"
        : rawName === "apply_patch"
          ? "patch"
          : rawName === "Edit"
            ? "edit"
            : rawName === "Write"
              ? "write"
              : "other";
    const cmd = typeof input.tool_input?.command === "string" ? input.tool_input.command : null;
    const filePath = typeof input.tool_input?.file_path === "string" ? input.tool_input.file_path : null;
    tool = {
      rawName,
      category,
      command: category === "shell" ? cmd : null,
      patchText: category === "patch" ? cmd : null,
      filePaths: filePath ? [filePath] : [],
      content: typeof input.tool_input?.content === "string" ? input.tool_input.content : null,
      oldContent: null,
      newContent: null,
      useId: input.tool_use_id || null,
    };
  }

  const response = input.tool_response;
  const exitCode = response?.exit_code ?? response?.exitCode;
  const outcome =
    input.hook_event_name === "PostToolUse"
      ? {
          failed: Number.isInteger(exitCode) ? exitCode !== 0 : null,
          exitCode: Number.isInteger(exitCode) ? exitCode : null,
          errorText: Number.isInteger(exitCode) && exitCode !== 0 ? JSON.stringify(response).slice(0, 8192) : null,
          responseKind: response === null ? "null" : Array.isArray(response) ? "array" : typeof response,
        }
      : null;

  return {
    runtime: runtimeName,
    kind: input.hook_event_name,
    sessionId: input.session_id,
    cwd: input.cwd,
    tool,
    outcome,
    stop:
      input.hook_event_name === "Stop"
        ? { continuationActive: input.stop_hook_active, terminationReason: null }
        : null,
    raw: input,
  };
}

export function encode(action) {
  if (!action) return null;
  if (action.kind === "inject-context") {
    return {
      hookSpecificOutput: {
        hookEventName: action.eventName,
        additionalContext: action.text,
      },
    };
  }
  if (action.kind === "deny-tool") {
    return {
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: action.reason,
      },
    };
  }
  if (action.kind === "block-stop") {
    return { decision: "block", reason: action.reason };
  }
  return null;
}

const CODEX_EVENTS = new Set([
  "SessionStart",
  "PreToolUse",
  "PostToolUse",
  "PreCompact",
  "Interrupt",
  "Stop",
]);

export function buildConfigEntries({ profile, disabled, profiles, command }) {
  const entries = {};
  if (profile === "off") return entries;
  for (const [event, ids] of Object.entries(events)) {
    if (!CODEX_EVENTS.has(event)) continue;
    if (!ids.some((id) => profiles[profile].includes(id) && !disabled.includes(id))) continue;
    const group = {
      hooks: [
        {
          type: "command",
          command,
          timeout: event === "Interrupt" ? 1 : 5,
          ...(event === "SessionStart" ? { additionalContextLimit: 200 } : {}),
        },
      ],
    };
    if (["PostToolUse", "PreToolUse"].includes(event)) {
      group.matcher = event === "PreToolUse" ? "^apply_patch$" : "Bash|apply_patch";
    }
    entries[event] = group;
  }
  return entries;
}
