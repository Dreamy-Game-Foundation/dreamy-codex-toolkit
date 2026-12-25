export const runtimeName = "claude";

const CLAUDE_EVENTS = new Set([
  "SessionStart",
  "PreToolUse",
  "PostToolUse",
  "PostToolUseFailure",
  "PreCompact",
  "Stop",
]);

export function decode(input) {
  if (
    !input ||
    typeof input !== "object" ||
    !CLAUDE_EVENTS.has(input.hook_event_name) ||
    typeof input.session_id !== "string" ||
    !input.session_id ||
    typeof input.cwd !== "string"
  ) {
    throw Error("Invalid Claude hook event");
  }
  if (
    ["PreToolUse", "PostToolUse", "PostToolUseFailure"].includes(input.hook_event_name) &&
    typeof input.tool_name !== "string"
  ) {
    throw Error("tool_name required");
  }

  const rawName = input.tool_name || null;
  let tool = null;
  if (rawName) {
    const category =
      rawName === "Bash"
        ? "shell"
        : rawName === "Write"
          ? "write"
          : rawName === "Edit" || rawName === "MultiEdit"
            ? "edit"
            : "other";
    const filePath =
      typeof input.tool_input?.file_path === "string"
        ? input.tool_input.file_path
        : typeof input.tool_input?.path === "string"
          ? input.tool_input.path
          : null;
    tool = {
      rawName,
      category,
      command: typeof input.tool_input?.command === "string" ? input.tool_input.command : null,
      patchText: null,
      filePaths: filePath ? [filePath] : [],
      content: typeof input.tool_input?.content === "string" ? input.tool_input.content : null,
      oldContent: typeof input.tool_input?.old_string === "string" ? input.tool_input.old_string : null,
      newContent: typeof input.tool_input?.new_string === "string" ? input.tool_input.new_string : null,
      useId: input.tool_use_id || null,
    };
  }

  let outcome = null;
  if (input.hook_event_name === "PostToolUseFailure") {
    const errorText =
      typeof input.error === "string"
        ? input.error
        : JSON.stringify(input.tool_response ?? input.error ?? "tool failure").slice(0, 8192);
    outcome = {
      failed: true,
      exitCode: Number.isInteger(input.tool_response?.exit_code)
        ? input.tool_response.exit_code
        : 1,
      errorText,
      responseKind: "failure-event",
    };
  } else if (input.hook_event_name === "PostToolUse") {
    const response = input.tool_response;
    const exitCode = response?.exit_code ?? response?.exitCode;
    outcome = {
      failed: Number.isInteger(exitCode) ? exitCode !== 0 : null,
      exitCode: Number.isInteger(exitCode) ? exitCode : null,
      errorText: Number.isInteger(exitCode) && exitCode !== 0 ? JSON.stringify(response).slice(0, 8192) : null,
      responseKind: response === null ? "null" : Array.isArray(response) ? "array" : typeof response,
    };
  }

  return {
    runtime: runtimeName,
    kind: input.hook_event_name,
    sessionId: input.session_id,
    cwd: input.cwd,
    tool,
    outcome,
    stop:
      input.hook_event_name === "Stop"
        ? { continuationActive: Boolean(input.stop_hook_active), terminationReason: null }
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

export function buildConfigEntries({ profile, disabled, profiles, command }) {
  const entries = {};
  if (profile === "off") return entries;
  const active = new Set(profiles[profile].filter((id) => !disabled.includes(id)));

  if (active.has("session-context")) {
    entries.SessionStart = {
      hooks: [{ type: "command", command, timeout: 5 }],
    };
  }
  if (active.has("tool-observation")) {
    entries.PostToolUse = {
      matcher: "Bash|Edit|Write|MultiEdit",
      hooks: [{ type: "command", command, timeout: 5 }],
    };
    entries.PostToolUseFailure = {
      matcher: "Bash|Edit|Write|MultiEdit",
      hooks: [{ type: "command", command, timeout: 5 }],
    };
  }
  if (active.has("checkpoint")) {
    entries.PreCompact = {
      hooks: [{ type: "command", command, timeout: 5 }],
    };
  }
  if (active.has("verify-stop")) {
    entries.Stop = {
      hooks: [{ type: "command", command, timeout: 5 }],
    };
  }
  if (active.has("serialized-risk")) {
    entries.PreToolUse = {
      matcher: "Bash|Edit|Write|MultiEdit",
      hooks: [{ type: "command", command, timeout: 5 }],
    };
  }
  return entries;
}
