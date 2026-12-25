import crypto from "node:crypto";

export const LEGACY_START = "<!-- DREAMY-CODEX:START schema=1 -->";
export const LEGACY_END = "<!-- DREAMY-CODEX:END -->";
export const NEUTRAL_START = "<!-- DREAMY-TOOLKIT:START schema=2 -->";
export const NEUTRAL_END = "<!-- DREAMY-TOOLKIT:END -->";

const MARKER_PAIRS = [
  { start: LEGACY_START, end: LEGACY_END, kind: "codex-v1" },
  { start: NEUTRAL_START, end: NEUTRAL_END, kind: "toolkit-v2" },
];

export function sha256(content) {
  return crypto.createHash("sha256").update(content).digest("hex");
}

export function detectLineEnding(text) {
  return text.includes("\r\n") ? "crlf" : "lf";
}

export function lineEndingValue(lineEnding) {
  return lineEnding === "crlf" ? "\r\n" : "\n";
}

export function normalizeLineEndings(text, lineEnding) {
  return text.replace(/\r\n|\n/g, lineEndingValue(lineEnding));
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function allIndexes(text, needle) {
  const out = [];
  let from = 0;
  while (true) {
    const idx = text.indexOf(needle, from);
    if (idx === -1) break;
    out.push(idx);
    from = idx + needle.length;
  }
  return out;
}

export function hasAnyManagedBlockMarker(text) {
  return MARKER_PAIRS.some(
    ({ start, end }) => text.includes(start) || text.includes(end),
  ) || /DREAMY-(?:CODEX|TOOLKIT):(?:START|END)/.test(text);
}

export function findManagedBlock(text) {
  const matches = [];
  for (const pair of MARKER_PAIRS) {
    const starts = allIndexes(text, pair.start);
    const ends = allIndexes(text, pair.end);
    if (starts.length === 0 && ends.length === 0) continue;
    if (starts.length !== 1 || ends.length !== 1 || ends[0] < starts[0]) {
      throw new Error("Malformed Dreamy managed block markers");
    }
    matches.push({
      start: starts[0],
      end: ends[0] + pair.end.length,
      kind: pair.kind,
    });
  }
  if (matches.length !== 1) {
    throw new Error("Malformed Dreamy managed block markers");
  }
  return matches[0];
}

export function extractManagedBlock(text) {
  const block = findManagedBlock(text);
  return text.slice(block.start, block.end);
}

export function hashManagedBlock(text) {
  return sha256(extractManagedBlock(text));
}

export function validateManagedBlock(text) {
  findManagedBlock(text);
  return true;
}

export function replaceManagedBlock(text, newBlock) {
  const block = findManagedBlock(text);
  const lineEnding = detectLineEnding(text);
  const normalizedBlock = normalizeLineEndings(newBlock, lineEnding);
  const value = lineEndingValue(lineEnding);
  let after = text.slice(block.end);
  if (normalizedBlock.endsWith(value) && after.startsWith(value)) {
    after = after.slice(value.length);
  }
  return `${text.slice(0, block.start)}${normalizedBlock}${after}`;
}

export function removeManagedBlock(text) {
  const block = findManagedBlock(text);
  let removeStart = block.start;
  let removeEnd = block.end;
  const before = text.slice(0, block.start);
  const after = text.slice(block.end);
  const lineEnding = lineEndingValue(detectLineEnding(text));
  if (before.endsWith(`${lineEnding}${lineEnding}`)) {
    removeStart -= lineEnding.length;
  } else if (!after && before.endsWith(lineEnding)) {
    removeStart -= lineEnding.length;
  }
  if (after.startsWith(lineEnding)) {
    removeEnd += lineEnding.length;
  }
  return `${text.slice(0, removeStart)}${text.slice(removeEnd)}`;
}

export function removeDreamyManagedFragments(text) {
  const lineEnding = lineEndingValue(detectLineEnding(text));
  let next = text;
  for (const { start, end } of MARKER_PAIRS) {
    next = next.replace(
      new RegExp(`\\n?${escapeRegExp(start)}[\\s\\S]*?${escapeRegExp(end)}\\r?\\n?`, "g"),
      lineEnding,
    );
  }
  next = next
    .split(/\r\n|\n/)
    .filter(
      (line) =>
        !line.includes("DREAMY-CODEX:START") &&
        !line.includes("DREAMY-CODEX:END") &&
        !line.includes("DREAMY-TOOLKIT:START") &&
        !line.includes("DREAMY-TOOLKIT:END"),
    )
    .join(lineEnding);
  return next.replace(
    new RegExp(`${escapeRegExp(lineEnding)}{3,}`, "g"),
    `${lineEnding}${lineEnding}`,
  );
}
