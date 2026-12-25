import { actionDenyTool, detectSerializedMetaRisk } from "../canonical.mjs";

export function serializedRisk({ event }) {
  const reason = detectSerializedMetaRisk(event.tool);
  if (!reason) return null;
  return {
    action: actionDenyTool(reason),
    contextBytes: 0,
  };
}
