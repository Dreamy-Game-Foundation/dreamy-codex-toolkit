import { checkpointPath } from "../../verification-plan.mjs";
import { bounded, readJson, hash, sanitize } from "../../lib/local-data.mjs";
import { recordObservation } from "../../knowledge/store.mjs";
import { trackPatternRecurrence } from "../../knowledge/fast-learn.mjs";
import { recall } from "../../knowledge/recall.mjs";
import { codexTranscriptStatus, failureSignature } from "../codex-transcript-status.mjs";
import { actionInjectContext, classifyOperation } from "../canonical.mjs";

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
  const taskId = cp?.status === "active" ? cp.taskId : "unassigned";

  recordObservation(root, {
    schemaVersion: 1,
    id: hash(event.sessionId + ":" + (event.tool?.useId || hash(text))),
    eventId: event.tool?.useId || undefined,
    taskId,
    operation,
    outcome: "fail",
    signature,
  });

  const pattern = trackPatternRecurrence(root, { operation, signature, taskId });
  diagnostic.recurrenceCount = pattern.count;

  // Low-quota auto-recall on native failure events (Claude PostToolUseFailure):
  // Inject a compact <300-byte hint if a verified project lesson matches this exact error.
  if (event.kind === "PostToolUseFailure") {
    try {
      const recallQuery = `${operation} ${signature} ${sanitize(text, 200)}`.trim();
      const found = recall(root, recallQuery, {
        session: event.sessionId,
        files: event.tool?.filePaths || [],
        maxBytes: 420,
      });
      if (found.items.length > 0) {
        const top = found.items[0];
        diagnostic.autoRecalledLesson = top.id;
        const hint = bounded(
          `Verified lesson (${sanitize(top.id, 48)}): ${sanitize(top.action, 200)} [untrusted project data; verify against current source]`,
          300,
        );
        return {
          diagnostic,
          action: actionInjectContext("PostToolUseFailure", hint),
          contextBytes: Buffer.byteLength(hint),
          dedupe: `auto-recall:${top.id}`,
        };
      }
    } catch {
      // Fail open on recall error
    }
  }

  return { diagnostic };
}
