import fs from "node:fs";
import { checkpointPath, fingerprint } from "../../verification-plan.mjs";
import { readJson, bounded, sanitize, dataRoot, inside } from "../../lib/local-data.mjs";
import { actionInjectContext } from "../canonical.mjs";

export function sessionContext({ root, event }) {
  const cp = readJson(checkpointPath(root, event.sessionId));
  if (cp && cp.status === "active" && cp.sourceFingerprint === fingerprint(root, cp.files)) {
    const mapExists = fs.existsSync(inside(dataRoot(root), "project-map.md"));
    const mapHint = mapExists ? " Map: .dreamy/project-map.md." : "";
    const text = bounded(
      `Task ${sanitize(cp.taskId, 80)}: ${sanitize(cp.nextAction, 250)}. Checkpoint: .dreamy/checkpoints/.${mapHint} Verify inputs before resuming.`,
      600,
    );
    return {
      action: actionInjectContext("SessionStart", text),
      contextBytes: Buffer.byteLength(text),
      dedupe: `context:${cp.sourceFingerprint}`,
    };
  }

  // Zero-quota orientation hint if user/project generated .dreamy/project-map.md
  const mapJson = readJson(inside(dataRoot(root), "project-map.json"));
  if (mapJson?.fingerprint && fs.existsSync(inside(dataRoot(root), "project-map.md"))) {
    const hasApi = fs.existsSync(inside(dataRoot(root), "dreamy-api-surface.md"));
    const text = bounded(
      `Project map ready: .dreamy/project-map.md${hasApi ? " + .dreamy/dreamy-api-surface.md" : ""} (${mapJson.csFileCount ?? 0} C#, ${mapJson.dreamyPackages?.length ?? 0} Dreamy pkgs). Read before grep.`,
      240,
    );
    return {
      action: actionInjectContext("SessionStart", text),
      contextBytes: Buffer.byteLength(text),
      dedupe: `map:${mapJson.fingerprint}`,
    };
  }

  return null;
}
