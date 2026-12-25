import fs from "node:fs";
import os from "node:os";
import path from "node:path";

function rel(root, file) {
  return path.relative(root, file).replaceAll("\\", "/");
}

function isUnityIgnoredEntry(name) {
  return name.startsWith(".") || name.endsWith("~") || name === "cvs" || name === "CVS";
}

/**
 * Check Assets/ for missing .meta, orphan .meta, invalid .meta guid, and duplicate GUIDs.
 */
export function checkMetaIntegrity(projectRoot) {
  const assetsRoot = path.join(projectRoot, "Assets");
  if (!fs.existsSync(assetsRoot) || !fs.statSync(assetsRoot).isDirectory()) {
    return {
      status: "degraded",
      degradedReason: "Assets/ directory not found; meta-integrity requires a Unity project",
      scannedAssets: 0,
      scannedMetas: 0,
      issues: [],
      errors: [],
      diagnostics: ["Assets/ directory not found"],
    };
  }

  const issues = [];
  const guidOwners = new Map();
  let scannedAssets = 0;
  let scannedMetas = 0;

  function walk(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    const names = new Set(entries.map((e) => e.name));
    for (const entry of entries) {
      if (isUnityIgnoredEntry(entry.name)) continue;
      const full = path.join(dir, entry.name);
      const r = rel(projectRoot, full);

      if (entry.isFile() && entry.name.endsWith(".meta")) {
        scannedMetas += 1;
        const assetName = entry.name.slice(0, -5);
        if (!names.has(assetName)) {
          issues.push({ kind: "orphan-meta", path: r, message: `Orphan .meta without asset: ${r}` });
        }
        const text = fs.readFileSync(full, "utf8");
        const guid = text.match(/^guid:\s*([0-9a-f]{32})\b/im)?.[1]?.toLowerCase() ?? null;
        if (!guid) {
          issues.push({ kind: "invalid-meta", path: r, message: `Missing or invalid 32-hex guid in ${r}` });
        } else {
          if (!guidOwners.has(guid)) guidOwners.set(guid, []);
          guidOwners.get(guid).push(r);
        }
        continue;
      }

      if (entry.isFile() || entry.isDirectory()) {
        scannedAssets += 1;
        if (!names.has(`${entry.name}.meta`)) {
          issues.push({ kind: "missing-meta", path: r, message: `Asset/folder missing sibling .meta: ${r}` });
        }
        if (entry.isDirectory()) walk(full);
      }
    }
  }

  walk(assetsRoot);

  for (const [guid, owners] of guidOwners.entries()) {
    if (owners.length > 1) {
      issues.push({
        kind: "duplicate-guid",
        guid,
        paths: owners,
        message: `Duplicate Unity GUID ${guid} shared by: ${owners.join(", ")}`,
      });
    }
  }

  const errors = issues.map((i) => i.message);
  return {
    status: issues.length ? "fail" : "pass",
    scannedAssets,
    scannedMetas,
    issues,
    errors,
    diagnostics: issues.length
      ? errors.slice(0, 30)
      : [`Scanned ${scannedAssets} assets and ${scannedMetas} .meta files with 0 GUID/meta integrity issues`],
  };
}

/**
 * Inspect git status & diff for high-risk Unity serialized asset and .meta mutations.
 */
export function checkSerializedDiff(projectRoot, runGit) {
  const statusRes = runGit(["status", "--porcelain"]);
  if (statusRes.status !== 0) {
    return {
      status: "degraded",
      degradedReason: statusRes.stderr?.trim() || "git status unavailable for serialized-diff",
      errors: [],
      warnings: [],
      diagnostics: [statusRes.stderr?.trim() || "git status failed"],
    };
  }

  const diffRes = runGit(["diff", "--unified=0", "--", "*.meta", "*.prefab", "*.unity", "*.asset"]);
  const statusLines = statusRes.stdout.split(/\r?\n/).filter(Boolean);
  const errors = [];
  const warnings = [];
  const changedSerializedFiles = [];
  const changedPaths = new Set();

  for (const line of statusLines) {
    const code = line.slice(0, 2);
    const filePath = line.slice(3).trim().replace(/^"|"$/g, "");
    changedPaths.add(filePath);
    if (/\.(meta|prefab|unity|asset)$/i.test(filePath)) {
      changedSerializedFiles.push({ status: code.trim(), path: filePath });
    }
    if (code.includes("D") && filePath.endsWith(".meta")) {
      const assetPath = filePath.slice(0, -5);
      if (fs.existsSync(path.join(projectRoot, assetPath))) {
        errors.push(`Deleted .meta while asset still exists: ${filePath}`);
      } else {
        warnings.push(`Deleted .meta file (verify asset removal in Unity): ${filePath}`);
      }
    }
  }

  // Flag newly added Assets/ files missing a sibling .meta
  for (const line of statusLines) {
    const code = line.slice(0, 2);
    const filePath = line.slice(3).trim().replace(/^"|"$/g, "");
    if (
      (code.includes("?") || code.includes("A")) &&
      filePath.startsWith("Assets/") &&
      !filePath.endsWith(".meta") &&
      !filePath.endsWith("/")
    ) {
      if (!fs.existsSync(path.join(projectRoot, `${filePath}.meta`))) {
        errors.push(`New Unity asset missing .meta file: ${filePath}`);
      }
    }
  }

  // Inspect diff hunks for changed guid: lines in .meta or m_Script GUID changes
  const diffText = diffRes.stdout || "";
  let currentFile = null;
  for (const line of diffText.split(/\r?\n/)) {
    if (line.startsWith("+++ b/")) {
      currentFile = line.slice(6);
      continue;
    }
    if (!currentFile) continue;
    if (currentFile.endsWith(".meta") && /^[-+]guid:\s*[0-9a-f]{32}/i.test(line)) {
      errors.push(`Modified GUID inside .meta file: ${currentFile}`);
    }
    if (/\.(prefab|unity|asset)$/i.test(currentFile) && /^[-+]\s*m_Script:/.test(line)) {
      warnings.push(`Serialized m_Script reference changed in ${currentFile}; verify in Unity Editor`);
    }
  }

  const dedupErrors = [...new Set(errors)];
  const dedupWarnings = [...new Set(warnings)];
  return {
    status: dedupErrors.length ? "fail" : "pass",
    changedSerializedFiles,
    errors: dedupErrors,
    warnings: dedupWarnings,
    diagnostics: dedupErrors.length
      ? dedupErrors
      : dedupWarnings.length
        ? dedupWarnings
        : [`Inspected ${changedSerializedFiles.length} changed serialized/meta files; no GUID deletion or corruption detected`],
  };
}

function stripCommentsPreserveLines(code) {
  let out = "";
  let inBlock = false;
  let inLine = false;
  let inString = false;
  let verbatim = false;
  for (let i = 0; i < code.length; i += 1) {
    const ch = code[i];
    const next = code[i + 1];
    if (inLine) {
      if (ch === "\n") {
        inLine = false;
        out += "\n";
      }
      continue;
    }
    if (inBlock) {
      if (ch === "*" && next === "/") {
        inBlock = false;
        i += 1;
      } else if (ch === "\n") {
        out += "\n";
      }
      continue;
    }
    if (inString) {
      if (verbatim && ch === '"' && next === '"') {
        i += 1;
      } else if (!verbatim && ch === "\\") {
        i += 1;
      } else if (ch === '"') {
        inString = false;
        verbatim = false;
      } else if (ch === "\n") {
        out += "\n";
      }
      continue;
    }
    if (ch === "/" && next === "/") {
      inLine = true;
      i += 1;
      continue;
    }
    if (ch === "/" && next === "*") {
      inBlock = true;
      i += 1;
      continue;
    }
    if (ch === "@" && next === '"') {
      inString = true;
      verbatim = true;
      i += 1;
      continue;
    }
    if (ch === '"') {
      inString = true;
      verbatim = false;
      continue;
    }
    out += ch;
  }
  return out;
}

function findUnguardedEditorUsage(code) {
  const cleaned = stripCommentsPreserveLines(code);
  const lines = cleaned.split(/\r?\n/);
  const stack = []; // each item: { editorGuard: boolean, inverted: boolean }
  const hits = [];

  const isGuarded = () => stack.some((frame) => frame.editorGuard && !frame.inverted);

  for (let idx = 0; idx < lines.length; idx += 1) {
    const line = lines[idx];
    const trimmed = line.trim();
    const ifMatch = trimmed.match(/^#\s*if\s+(.+)$/);
    if (ifMatch) {
      const expr = ifMatch[1];
      const hasNegated = /!\s*UNITY_EDITOR\b/.test(expr);
      const hasPositive = /\bUNITY_EDITOR\b/.test(expr) && !hasNegated;
      stack.push({ editorGuard: hasPositive, inverted: false });
      continue;
    }
    const elifMatch = trimmed.match(/^#\s*elif\s+(.+)$/);
    if (elifMatch && stack.length) {
      const expr = elifMatch[1];
      const hasNegated = /!\s*UNITY_EDITOR\b/.test(expr);
      const hasPositive = /\bUNITY_EDITOR\b/.test(expr) && !hasNegated;
      stack[stack.length - 1] = { editorGuard: hasPositive, inverted: false };
      continue;
    }
    if (/^#\s*else\b/.test(trimmed) && stack.length) {
      stack[stack.length - 1].inverted = !stack[stack.length - 1].inverted;
      continue;
    }
    if (/^#\s*endif\b/.test(trimmed) && stack.length) {
      stack.pop();
      continue;
    }

    if (!isGuarded()) {
      if (/\busing\s+UnityEditor(?:\.[A-Za-z0-9_]+)*\s*;/.test(line) || /\bUnityEditor\.[A-Za-z0-9_]+/.test(line)) {
        hits.push({ line: idx + 1, snippet: trimmed.slice(0, 120) });
      }
    }
  }
  return hits;
}

function classifyAssemblyForCs(relPath, asmdefRecords) {
  const segments = relPath.split("/");
  if (segments.includes("Editor")) return "editor";
  const dir = path.posix.dirname(relPath);
  let best = null;
  for (const record of asmdefRecords) {
    const asmDir = path.posix.dirname(record.path);
    if (dir === asmDir || dir.startsWith(`${asmDir}/`)) {
      if (!best || asmDir.length > path.posix.dirname(best.path).length) {
        best = record;
      }
    }
  }
  return best ? best.kind : "runtime";
}

/**
 * Scan runtime .cs files for unguarded UnityEditor references outside #if UNITY_EDITOR.
 */
export function checkCsharpEditorLeak(projectRoot, asmdefRecords = []) {
  const assetsRoot = path.join(projectRoot, "Assets");
  if (!fs.existsSync(assetsRoot) || !fs.statSync(assetsRoot).isDirectory()) {
    return {
      status: "degraded",
      degradedReason: "Assets/ directory not found; csharp-editor-leak requires a Unity project",
      scannedFiles: 0,
      violations: [],
      errors: [],
      diagnostics: ["Assets/ directory not found"],
    };
  }

  const violations = [];
  let scannedFiles = 0;

  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (isUnityIgnoredEntry(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && entry.name.endsWith(".cs")) {
        const r = rel(projectRoot, full);
        const kind = classifyAssemblyForCs(r, asmdefRecords);
        if (kind !== "runtime") continue;
        scannedFiles += 1;
        const hits = findUnguardedEditorUsage(fs.readFileSync(full, "utf8"));
        for (const hit of hits) {
          violations.push({ path: r, line: hit.line, snippet: hit.snippet });
        }
      }
    }
  }

  walk(assetsRoot);

  const errors = violations.map(
    (v) => `Unguarded UnityEditor usage in runtime script ${v.path}:${v.line}: ${v.snippet}`,
  );
  return {
    status: violations.length ? "fail" : "pass",
    scannedFiles,
    violations,
    errors,
    diagnostics: violations.length
      ? errors.slice(0, 30)
      : [`Scanned ${scannedFiles} runtime .cs files with 0 unguarded UnityEditor references`],
  };
}

const LEAF_CLASS_PATTERN = /(?:Projectile|Bullet|Missile|ItemView|SlotView|CellView|Vfx|Particle|DamagePopup|FloatingText)/i;
const SAFE_ASYNC_VOID_CALLBACK = /\basync\s+void\s+(?:On[A-Z][A-Za-z0-9_]*|Handle[A-Z][A-Za-z0-9_]*|Start|Awake)\s*\(/;

function findMethodBlocks(code, methodNames) {
  const blocks = [];
  const pattern = new RegExp(`\\b(?:${methodNames.join("|")})\\s*\\([^)]*\\)\\s*\\{`, "g");
  for (const match of code.matchAll(pattern)) {
    const startIdx = match.index + match[0].length - 1;
    let depth = 0;
    let endIdx = startIdx;
    for (let i = startIdx; i < code.length; i += 1) {
      if (code[i] === "{") depth += 1;
      else if (code[i] === "}") {
        depth -= 1;
        if (depth === 0) {
          endIdx = i;
          break;
        }
      }
    }
    const startLine = code.slice(0, match.index).split(/\r?\n/).length;
    blocks.push({ startLine, body: code.slice(startIdx, endIdx + 1) });
  }
  return blocks;
}

/**
 * Static Senior Unity & Dreamy Architecture linter (<0.5s, 0 Unity license, 0 LLM calls).
 * Errors: ServiceLocator.Get in Update/FixedUpdate/LateUpdate, ServiceLocator.Get in leaf classes,
 *         async void outside event callbacks.
 * Warnings: deprecated Unity 6 FindObjectOfType(s), GetComponent/Camera.main in hot loops,
 *           AudioSource.PlayClipAtPoint allocations.
 */
export function checkArchitectureLint(projectRoot, asmdefRecords = []) {
  const assetsRoot = path.join(projectRoot, "Assets");
  if (!fs.existsSync(assetsRoot) || !fs.statSync(assetsRoot).isDirectory()) {
    return {
      status: "degraded",
      degradedReason: "Assets/ directory not found; architecture-lint requires a Unity project",
      scannedFiles: 0,
      errors: [],
      warnings: [],
      diagnostics: ["Assets/ directory not found"],
    };
  }

  const errors = [];
  const warnings = [];
  let scannedFiles = 0;

  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (isUnityIgnoredEntry(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && entry.name.endsWith(".cs")) {
        const r = rel(projectRoot, full);
        const kind = classifyAssemblyForCs(r, asmdefRecords);
        if (kind !== "runtime") continue;
        scannedFiles += 1;

        const cleaned = stripCommentsPreserveLines(fs.readFileSync(full, "utf8"));
        const lines = cleaned.split(/\r?\n/);
        const isLeafFile = LEAF_CLASS_PATTERN.test(path.basename(r, ".cs"));

        for (let i = 0; i < lines.length; i += 1) {
          const line = lines[i];
          const lineNo = i + 1;
          if (isLeafFile && /\bServiceLocator\.(?:Get|Resolve)\s*[<(]/.test(line)) {
            errors.push(`${r}:${lineNo}: ServiceLocator lookup inside leaf class (${path.basename(r)}); inject dependency explicitly from owner`);
          }
          if (/\basync\s+void\s+[A-Za-z_][A-Za-z0-9_]*\s*\(/.test(line) && !SAFE_ASYNC_VOID_CALLBACK.test(line)) {
            errors.push(`${r}:${lineNo}: async void method outside event callback; return UniTask/Awaitable/Task with CancellationToken`);
          }
          if (/\bFindObjects?OfType\s*[<(]/.test(line)) {
            warnings.push(`${r}:${lineNo}: deprecated Unity 6 API FindObject(s)OfType; prefer explicit DI or FindFirstObjectByType`);
          }
          if (/\bAudioSource\.PlayClipAtPoint\s*\(/.test(line)) {
            warnings.push(`${r}:${lineNo}: AudioSource.PlayClipAtPoint allocates a temporary GameObject; prefer pooled audio service`);
          }
        }

        for (const block of findMethodBlocks(cleaned, ["Update", "FixedUpdate", "LateUpdate"])) {
          if (/\bServiceLocator\.(?:Get|Resolve)\s*[<(]/.test(block.body)) {
            errors.push(`${r}:${block.startLine}: ServiceLocator lookup inside per-frame Update/FixedUpdate/LateUpdate loop`);
          }
          if (/\b(?:GetComponent|GetComponentsInChildren)\s*[<(]|\bCamera\.main\b/.test(block.body)) {
            warnings.push(`${r}:${block.startLine}: GetComponent/Camera.main inside per-frame loop; cache reference in Awake/Bind`);
          }
        }
      }
    }
  }

  walk(assetsRoot);

  return {
    status: errors.length ? "fail" : "pass",
    scannedFiles,
    errors: errors.slice(0, 30),
    warnings: warnings.slice(0, 30),
    diagnostics: errors.length
      ? errors.slice(0, 30)
      : warnings.length
        ? [`Scanned ${scannedFiles} runtime .cs files: 0 architecture errors, ${warnings.length} senior Unity warnings`]
        : [`Scanned ${scannedFiles} runtime .cs files: 0 architecture errors, 0 warnings`],
  };
}

export function defaultUnityEditorLogPath() {
  if (process.env.DREAMY_UNITY_EDITOR_LOG) {
    return path.resolve(process.env.DREAMY_UNITY_EDITOR_LOG);
  }
  if (process.platform === "darwin") {
    return path.join(os.homedir(), "Library", "Logs", "Unity", "Editor.log");
  }
  if (process.platform === "win32") {
    const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
    return path.join(localAppData, "Unity", "Editor", "Editor.log");
  }
  return path.join(os.homedir(), ".config", "unity3d", "Editor.log");
}

/**
 * Read-only inspection of the live Unity Editor.log with freshness and project-path binding.
 */
export function inspectLiveEditorLog(projectRoot, { logPath = defaultUnityEditorLogPath(), maxAgeMs = 15 * 60 * 1000 } = {}) {
  if (!fs.existsSync(logPath) || !fs.statSync(logPath).isFile()) {
    return {
      status: "degraded",
      degradedReason: `Unity Editor.log not found at ${logPath}`,
      logPath,
      errors: [],
      warnings: [],
      diagnostics: [`Set DREAMY_UNITY_EDITOR_LOG or open Unity Editor; missing ${logPath}`],
    };
  }
  const stat = fs.statSync(logPath);
  const ageMs = Date.now() - stat.mtimeMs;
  if (ageMs > maxAgeMs) {
    return {
      status: "degraded",
      degradedReason: `Unity Editor.log is stale (${Math.round(ageMs / 1000)}s old); refusing to claim live console evidence`,
      logPath,
      errors: [],
      warnings: [],
      diagnostics: [`Editor.log last modified ${new Date(stat.mtimeMs).toISOString()}`],
    };
  }

  const maxBytes = 512 * 1024;
  const fd = fs.openSync(logPath, "r");
  let content;
  try {
    const start = Math.max(0, stat.size - maxBytes);
    const len = stat.size - start;
    const buf = Buffer.alloc(len);
    fs.readSync(fd, buf, 0, len, start);
    content = buf.toString("utf8");
  } finally {
    fs.closeSync(fd);
  }

  const normalizedProject = path.resolve(projectRoot).replaceAll("\\", "/").toLowerCase();
  const normalizedLog = content.replaceAll("\\", "/").toLowerCase();
  if (!normalizedLog.includes(normalizedProject)) {
    return {
      status: "degraded",
      degradedReason: "Unity Editor.log tail does not reference this project path; log may belong to another project",
      logPath,
      errors: [],
      warnings: [],
      diagnostics: [`Expected project path ${projectRoot} in ${logPath}`],
    };
  }

  const lines = content.split(/\r?\n/);
  const errors = lines
    .filter((line) => /\berror\b|compilation failed|exception\b/i.test(line))
    .filter((line) => !/\b0 errors?\b|no errors?|error-free/i.test(line))
    .slice(-20);
  const warnings = lines
    .filter((line) => /\bwarning\b/i.test(line))
    .filter((line) => !/\b0 warnings?\b|no warnings?/i.test(line))
    .slice(-20);

  return {
    status: errors.length ? "fail" : "pass",
    logPath,
    errors,
    warnings,
    diagnostics: errors.length
      ? [`Observed ${errors.length} error/exception lines in fresh Editor.log`]
      : [`Fresh Editor.log matches project path with 0 observed error/exception lines`],
  };
}
