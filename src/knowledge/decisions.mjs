import fs from "node:fs";
import {
  atomicText,
  dataRoot,
  hash,
  inside,
  sanitize,
  withLock,
} from "../lib/local-data.mjs";

const ALLOWED_KINDS = new Set(["adr", "gotcha", "convention", "api"]);

function decisionsFile(root) {
  return inside(dataRoot(root), "decisions.jsonl");
}

function tokenize(text) {
  return new Set(
    String(text || "")
      .normalize("NFKC")
      .toLowerCase()
      .match(/[\p{L}\p{N}_-]{3,}/gu) || [],
  );
}

/**
 * Read active decisions from append-only git-friendly `.dreamy/decisions.jsonl`.
 */
export function listDecisions(root, { includeInactive = false } = {}) {
  const file = decisionsFile(root);
  if (!fs.existsSync(file)) return [];
  const lines = fs
    .readFileSync(file, "utf8")
    .split(/\r?\n/)
    .filter((l) => l.trim());
  const byId = new Map();
  for (const line of lines) {
    try {
      const rec = JSON.parse(line);
      if (rec && rec.id) byId.set(rec.id, rec);
    } catch {
      // Skip corrupted lines without crashing session memory
    }
  }
  const list = [...byId.values()];
  return includeInactive ? list : list.filter((d) => d.active !== false);
}

/**
 * Append a compact architectural decision / gotcha / convention in 1 command (0 LLM calls).
 */
export function rememberDecision(
  root,
  {
    id,
    kind = "adr",
    scope = ".",
    summary,
    rationale = "",
    files = [],
    packages = [],
  } = {},
) {
  if (!ALLOWED_KINDS.has(kind)) {
    throw Error(`Invalid decision kind: ${kind}. Use adr, gotcha, convention, or api`);
  }
  if (typeof summary !== "string" || !summary.trim()) {
    throw Error("--summary is required");
  }
  const cleanSummary = sanitize(summary.trim(), 280);
  const cleanScope = sanitize(String(scope || ".").replaceAll("\\", "/"), 160);
  const recordId =
    id && /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/.test(id)
      ? id
      : `${kind}-${hash(`${kind}:${cleanScope}:${cleanSummary}`).slice(0, 10)}`;

  const record = {
    schemaVersion: 1,
    id: recordId,
    kind,
    scope: cleanScope,
    summary: cleanSummary,
    ...(rationale ? { rationale: sanitize(String(rationale).trim(), 320) } : {}),
    files: (Array.isArray(files) ? files : []).map((f) => sanitize(String(f).replaceAll("\\", "/"), 160)).slice(0, 8),
    packages: (Array.isArray(packages) ? packages : []).map((p) => sanitize(String(p), 80)).slice(0, 8),
    createdAt: new Date().toISOString(),
    active: true,
  };

  const file = decisionsFile(root);
  fs.mkdirSync(dataRoot(root), { recursive: true });
  return withLock(`${file}.lock`, () => {
    const existing = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
    const prefix = existing && !existing.endsWith("\n") ? `${existing}\n` : existing;
    atomicText(file, `${prefix}${JSON.stringify(record)}\n`);
    return record;
  });
}

export function forgetDecision(root, id) {
  const existing = listDecisions(root, { includeInactive: true }).find((d) => d.id === id);
  if (!existing) throw Error(`Decision not found: ${id}`);
  const file = decisionsFile(root);
  return withLock(`${file}.lock`, () => {
    const raw = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
    const tombstone = { ...existing, active: false, forgottenAt: new Date().toISOString() };
    const prefix = raw && !raw.endsWith("\n") ? `${raw}\n` : raw;
    atomicText(file, `${prefix}${JSON.stringify(tombstone)}\n`);
    return tombstone;
  });
}

/**
 * Bounded, zero-LLM-call recall over `.dreamy/decisions.jsonl` using path scope,
 * Dreamy package affinity, and lexical terms.
 */
export function recallDecisions(
  root,
  { query = "", files = [], packages = [], maxBytes = 600, limit = 3 } = {},
) {
  const decisions = listDecisions(root);
  if (!decisions.length) return { items: [], bytes: 0, tokens: null, measurement: "bytes-only" };

  const qTerms = tokenize(query);
  const normFiles = files.map((f) => String(f).replaceAll("\\", "/"));
  const pkgSet = new Set(packages);

  const scored = decisions
    .map((d) => {
      let score = 0;
      const dTerms = tokenize(`${d.summary} ${d.rationale || ""} ${d.scope} ${d.kind}`);
      for (const t of qTerms) if (dTerms.has(t)) score += 2;
      for (const f of normFiles) {
        if (d.scope && d.scope !== "." && (f === d.scope || f.startsWith(`${d.scope}/`) || f.includes(d.scope))) {
          score += 4;
        }
        if ((d.files || []).some((df) => f === df || f.endsWith(df))) {
          score += 5;
        }
      }
      for (const p of d.packages || []) {
        if (pkgSet.has(p)) score += 3;
      }
      return { decision: d, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || b.decision.createdAt.localeCompare(a.decision.createdAt));

  const items = [];
  for (const { decision: d } of scored) {
    if (items.length >= limit) break;
    const item = {
      id: d.id,
      kind: d.kind,
      scope: d.scope,
      summary: d.summary,
      ...(d.rationale ? { rationale: d.rationale } : {}),
      untrustedData: true,
    };
    const projected = { items: [...items, item] };
    if (Buffer.byteLength(JSON.stringify(projected), "utf8") > maxBytes) continue;
    items.push(item);
  }
  const report = { items, bytes: 0, tokens: null, measurement: "bytes-only" };
  report.bytes = Buffer.byteLength(JSON.stringify(report), "utf8");
  return report;
}
