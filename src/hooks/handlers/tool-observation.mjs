import { checkpointPath } from "../../verification-plan.mjs";
import { readJson, hash } from "../../lib/local-data.mjs";
import { recordObservation } from "../../knowledge/store.mjs";
import { codexTranscriptStatus, failureSignature } from "../codex-transcript-status.mjs";
import { classifyOperation } from "../canonical.mjs";

const KNOWN_TOOLS = new Set([
  "Bash",
  "apply_patch",
  "Edit",
  "Write",
  "MultiEdit",
  "run_command",
  "write_file",
  "edit_file",
]);

export function toolObservation({ root, event, policy = {} }) {
  let status = event.outcome?.exitCode ?? null;
  let evidence = {
    source: Number.isInteger(status)
      ? event.kind === "PostToolUseFailure"
        ? "claude-failure-event"
        : event.runtime === "antigravity"
          ? "antigravity-error-field"
          : "tool-response"
      : "unavailable",
  };
  if (
    !Number.isInteger(status) &&
    event.runtime === "codex" &&
    policy.toolStatusSource === "codex-transcript-0.163"
  ) {
    evidence = codexTranscriptStatus(root, event.raw);
    status = evidence.exitCode;
  }

  const rawTool = event.tool?.rawName || "other";
  const diagnostic = {
    handler: "tool-observation",
    runtime: event.runtime,
    toolName: KNOWN_TOOLS.has(rawTool) ? rawTool : "other",
    responseKind: event.outcome?.responseKind ?? "unknown",
    outcome: !Number.isInteger(status)
      ? "missing-exit-code"
      : status === 0
        ? "success"
        : "failure-recorded",
    exitCode: Number.isInteger(status) ? status : null,
    statusSource: evidence.source,
    ...(evidence.reason ? { statusReason: evidence.reason } : {}),
  };
  if (!Number.isInteger(status) || status === 0) return { diagnostic };

  const text = event.outcome?.errorText || "";
  const signature = evidence.signature || failureSignature(text);
  const cp = readJson(checkpointPath(root, event.sessionId));
  const operation = classifyOperation(event.tool?.command, rawTool);

  recordObservation(root, {
    schemaVersion: 1,
    id: hash(event.sessionId + ":" + (event.tool?.useId || hash(text))),
    eventId: event.tool?.useId || undefined,
    taskId: cp?.status === "active" ? cp.taskId : "unassigned",
    operation,
    outcome: "fail",
    signature,
  });
  return { diagnostic };
}
