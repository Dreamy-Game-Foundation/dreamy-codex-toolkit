export const CANONICAL_EVENTS = [
  "SessionStart",
  "PreToolUse",
  "PostToolUse",
  "PostToolUseFailure",
  "PreCompact",
  "Interrupt",
  "Stop",
];

export function actionInjectContext(eventName, text) {
  return { kind: "inject-context", eventName, text };
}

export function actionDenyTool(reason) {
  return { kind: "deny-tool", reason };
}

export function actionBlockStop(reason) {
  return { kind: "block-stop", reason };
}

/**
 * Normalize an operation class from a shell command string (no secrets persisted).
 */
export function classifyOperation(command, fallbackName = "other") {
  const cmd = String(command || "");
  if (/(?:pack:smoke|scripts[\/\\]pack-smoke\.mjs)/.test(cmd)) return "pack";
  if (/(?:npm (?:run )?(?:test|test:node)|scripts[\/\\]test-unit\.mjs)/.test(cmd)) return "unit";
  if (/(?:npm run validate|cli\.js validate)/.test(cmd)) return "validate";
  if (/dreamy-harness.*(?:compile|test-editmode|test-playmode|meta-integrity|asmdef)/.test(cmd)) return "unity";
  return fallbackName;
}

/**
 * Cross-runtime Unity .meta / GUID deletion or corruption detector.
 * Returns a human-readable deny reason if unsafe, or null if allowed.
 */
export function detectSerializedMetaRisk(tool) {
  if (!tool) return null;

  // 1. Codex apply_patch deleting a .meta file
  if (typeof tool.patchText === "string" && /^\*\*\* Delete File: .*\.meta\s*$/m.test(tool.patchText)) {
    return "Direct .meta deletion requires a Unity-supported asset operation to preserve serialized references.";
  }

  // 2. Shell command deleting/removing/moving a .meta file (Codex Bash, Claude Bash, Antigravity run_command)
  if (tool.category === "shell" && typeof tool.command === "string") {
    const cmd = tool.command;
    if (
      /(?:^|[;&|]\s*)(?:git\s+rm|rm|unlink|del|erase|Remove-Item)\b[^\n;&|]*\.meta(?:\b|['"\s]|$)/i.test(cmd)
    ) {
      return "Direct shell deletion of Unity .meta files breaks serialized GUID references; use a Unity-supported asset operation.";
    }
  }

  // 3. Direct write/overwrite of a .meta file that drops the guid: line or blanks it
  const metaTargets = (tool.filePaths || []).filter((p) => typeof p === "string" && /\.meta$/i.test(p));
  if (metaTargets.length > 0) {
    if (tool.category === "write" && typeof tool.content === "string") {
      if (!/^guid:\s*[0-9a-f]{32}\b/im.test(tool.content)) {
        return "Overwriting a Unity .meta file without a valid 32-hex guid breaks serialized references.";
      }
    }
    if (tool.category === "edit" && typeof tool.oldContent === "string" && typeof tool.newContent === "string") {
      const oldGuid = tool.oldContent.match(/^guid:\s*([0-9a-f]{32})\b/im)?.[1];
      const newGuid = tool.newContent.match(/^guid:\s*([0-9a-f]{32})\b/im)?.[1];
      if (oldGuid && oldGuid !== newGuid) {
        return "Modifying or removing a Unity .meta guid breaks serialized references across scenes and prefabs.";
      }
    }
  }

  return null;
}
