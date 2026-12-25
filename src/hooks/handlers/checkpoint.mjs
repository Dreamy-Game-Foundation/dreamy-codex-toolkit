import { checkpointPath } from "../../verification-plan.mjs";
import { readJson, atomicJson, sanitize } from "../../lib/local-data.mjs";

export function checkpoint({ root, event }) {
  const file = checkpointPath(root, event.sessionId),
    cp = readJson(file);
  if (!cp) return null;
  atomicJson(file, {
    ...cp,
    ...(event.kind === "Interrupt" ? { status: "cancelled" } : {}),
    lastLifecycleEvent: event.kind,
    updatedAt: new Date().toISOString(),
    nextAction: sanitize(cp.nextAction, 250),
  });
  return null;
}
