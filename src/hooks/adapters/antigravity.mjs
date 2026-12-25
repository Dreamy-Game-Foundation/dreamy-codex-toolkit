export const runtimeName = "antigravity";

const ANTIGRAVITY_EVENTS = new Set([
  "SessionStart",
  "PreToolUse",
  "PostToolUse",
  "PreInvocation",
  "PostInvocation",
  "Stop",
]);

/**
 * Decode an Antigravity camelCase protojson hook payload into a CanonicalEvent.
 */
export function decode(input) {
  if (
    !input ||
    typeof input !== "object" ||
    !ANTIGRAVITY_EVENTS.has(input.hookEventName) ||
    typeof input.conversationId !== "string" ||
    !input.conversationId
  ) {
    throw Error("Invalid Antigravity hook event");
  }
  const cwd =
    typeof input.cwd === "string" && input.cwd
      ? input.cwd
      : Array.isArray(input.workspacePaths) && typeof input.workspacePaths[0] === "string"
        ? input.workspacePaths[0]
        : null;
  if (!cwd) throw Error("Antigravity hook event missing cwd/workspacePaths");

  const toolCall = input.toolCall;
  if (["PreToolUse", "PostToolUse"].includes(input.hookEventName) && typeof toolCall?.name !== "string") {
    throw Error("toolCall.name required");
  }

  let tool = null;
  if (toolCall?.name) {
    const rawName = toolCall.name;
    const args = toolCall.args && typeof toolCall.args === "object" ? toolCall.args : {};
    const category =
      rawName === "run_command"
        ? "shell"
        : rawName === "write_file"
          ? "write"
          : rawName === "edit_file"
            ? "edit"
            : "other";
    const filePath = typeof args.Path === "string" ? args.Path : typeof args.path === "string" ? args.path : null;
    tool = {
      rawName,
      category,
      command: typeof args.CommandLine === "string" ? args.CommandLine : null,
      patchText: null,
      filePaths: filePath ? [filePath] : [],
      content: typeof args.Content === "string" ? args.Content : null,
      oldContent: typeof args.Target === "string" ? args.Target : null,
      newContent: typeof args.Replacement === "string" ? args.Replacement : null,
      useId: typeof toolCall.id === "string" ? toolCall.id : null,
    };
  }

  let outcome = null;
  if (input.hookEventName === "PostToolUse") {
    const hasError = typeof input.error === "string" && input.error.length > 0;
    const exitMatch = hasError ? input.error.match(/exit(?:\s+status|\s+code)?\s+(\d+)/i) : null;
    outcome = {
      failed: hasError,
      exitCode: hasError ? (exitMatch ? Number(exitMatch[1]) : 1) : 0,
      errorText: hasError ? input.error.slice(0, 8192) : null,
      responseKind: hasError ? "antigravity-error" : "antigravity-ok",
    };
  }

  return {
    runtime: runtimeName,
    kind: input.hookEventName,
    sessionId: input.conversationId,
    cwd,
    tool,
    outcome,
    stop:
      input.hookEventName === "Stop"
        ? {
            continuationActive: Boolean(input.continuationActive),
            terminationReason: typeof input.terminationReason === "string" ? input.terminationReason : null,
          }
        : null,
    raw: input,
  };
}

/**
 * Encode a CanonicalAction into strict Antigravity protojson output.
 * Unknown top-level keys cause Antigravity to fail open; emit ONLY documented keys.
 */
export function encode(action) {
  if (!action) return null;
  if (action.kind === "inject-context") {
    return {
      injectSteps: [
        {
          systemMessage: {
            systemMessage: action.text,
          },
        },
      ],
    };
  }
  if (action.kind === "deny-tool") {
    return {
      decision: "deny",
      reason: action.reason,
    };
  }
  if (action.kind === "block-stop") {
    return {
      decision: "continue",
      reason: action.reason,
    };
  }
  return null;
}

/**
 * Build the named hook spec under `.agents/hooks.json -> { "dreamy-toolkit": ... }`.
 * Per Antigravity hooks.md:
 * - SessionStart, PreInvocation, PostInvocation, Stop use FLAT handler arrays.
 * - PreToolUse, PostToolUse use GROUPED { matcher, hooks: [...] } arrays.
 */
export function buildNamedHookSpec({ profile, disabled, profiles, command }) {
  if (profile === "off") return null;
  const active = new Set(profiles[profile].filter((id) => !disabled.includes(id)));
  const spec = { enabled: true };
  let count = 0;

  if (active.has("session-context")) {
    spec.SessionStart = [{ type: "command", command, timeout: 5 }];
    count += 1;
  }
  if (active.has("tool-observation")) {
    spec.PostToolUse = [
      {
        matcher: "run_command|write_file|edit_file",
        hooks: [{ type: "command", command, timeout: 5 }],
      },
    ];
    count += 1;
  }
  if (active.has("verify-stop")) {
    spec.Stop = [{ type: "command", command, timeout: 5 }];
    count += 1;
  }
  if (active.has("serialized-risk")) {
    spec.PreToolUse = [
      {
        matcher: "run_command|write_file|edit_file",
        hooks: [{ type: "command", command, timeout: 5 }],
      },
    ];
    count += 1;
  }

  return count > 0 ? spec : null;
}
