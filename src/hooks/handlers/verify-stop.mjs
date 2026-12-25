import {
  checkpointPath,
  evidenceFor,
  fingerprint,
} from "../../verification-plan.mjs";
import { readJson, bounded } from "../../lib/local-data.mjs";
import { actionBlockStop } from "../canonical.mjs";

export function verifyStop({ root, event, state }) {
  if (event.stop?.continuationActive) return null;
  if (event.stop?.terminationReason === "USER_CANCELED") return null;
  const cp = readJson(checkpointPath(root, event.sessionId));
  if (!cp || cp.status !== "active") return null;
  const current = fingerprint(root, cp.files),
    key = `stop:${cp.taskId}:${current}`;
  if (state.seen[key]) return null;
  const receipts = evidenceFor(root, cp.taskId, cp.files),
    missing = cp.requiredCommands.filter(
      (id) => !receipts.some((r) => r.commandId === id),
    );
  if (!missing.length) return null;
  const reason = bounded(
    `Task ${cp.taskId} lacks fresh verification: ${missing.join(", ")}. Run relevant checks once, or report the exact unavailable command and reason. Respect interruption and scope.`,
    480,
  );
  return {
    action: actionBlockStop(reason),
    contextBytes: Buffer.byteLength(reason),
    dedupe: key,
  };
}
