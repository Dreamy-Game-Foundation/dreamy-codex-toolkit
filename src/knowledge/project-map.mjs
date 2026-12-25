import fs from "node:fs";
import path from "node:path";
import { inspectProject } from "../project-profile.js";
import { atomicJson, atomicText, bounded, dataRoot, hash, inside } from "../lib/local-data.mjs";

const SKIP_DIRS = new Set([
  ".git",
  ".dreamy",
  ".dreamy-codex",
  ".agents",
  ".codex",
  ".claude",
  "Library",
  "Temp",
  "Logs",
  "Obj",
  "obj",
  "Build",
  "Builds",
  "UserSettings",
  "node_modules",
]);

function walkCs(rootDir, current, out = []) {
  if (!fs.existsSync(current)) return out;
  for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name) || entry.name.startsWith(".") || entry.name.endsWith("~")) continue;
    const full = path.join(current, entry.name);
    if (entry.isDirectory()) walkCs(rootDir, full, out);
    else if (entry.isFile() && entry.name.endsWith(".cs")) {
      out.push({
        full,
        rel: path.relative(rootDir, full).replaceAll("\\", "/"),
      });
    }
  }
  return out;
}

function extractSymbols(relPath, code) {
  const symbols = [];
  const typePattern = /\b(?:public|internal)\s+(?:sealed\s+|abstract\s+|partial\s+|static\s+|readonly\s+|ref\s+)*(class|struct|interface|record)\s+([A-Za-z_][A-Za-z0-9_]*)(?:\s*:\s*([^\n{]+))?/g;
  for (const m of code.matchAll(typePattern)) {
    const kind = m[1];
    const name = m[2];
    const bases = (m[3] || "").trim();
    symbols.push({ kind, name, bases, path: relPath });
  }
  const eventBusTypes = [];
  for (const m of code.matchAll(/\bMyEventBus\s*<\s*([A-Za-z_][A-Za-z0-9_.<>]*)\s*>/g)) {
    eventBusTypes.push(m[1]);
  }
  const registersService = /\bServiceLocator\.Register\b/.test(code);
  return { symbols, eventBusTypes, registersService };
}

function classifySymbols(files) {
  const buckets = {
    roots: [],
    services: [],
    ui: [],
    data: [],
    events: [],
  };
  const seen = new Set();
  const push = (bucket, item) => {
    const key = `${bucket}:${item.name}:${item.path}`;
    if (seen.has(key) || buckets[bucket].length >= 25) return;
    seen.add(key);
    buckets[bucket].push(item);
  };

  for (const { full, rel } of files) {
    let code;
    try {
      code = fs.readFileSync(full, "utf8");
    } catch {
      continue;
    }
    const { symbols, eventBusTypes, registersService } = extractSymbols(rel, code);
    for (const ev of eventBusTypes) {
      push("events", { name: ev, path: rel });
    }
    for (const sym of symbols) {
      const { name, bases } = sym;
      if (/(?:Installer|Bootstrap|EntryPoint|CompositionRoot)$/.test(name) || registersService) {
        push("roots", { name, path: rel });
      }
      if (/(?:Service|Manager|Controller)$/.test(name)) {
        push("services", { name, path: rel });
      }
      if (
        /(?:Panel|Popup|Screen|Presenter|Overlay|View|HUD)$/.test(name) ||
        /\bUIPanel\b/.test(bases)
      ) {
        push("ui", { name, path: rel });
      }
      if (
        /(?:Config|Table|Catalog|SaveData|SaveModel|Repository|Database)$/.test(name) ||
        /\bScriptableObject\b/.test(bases)
      ) {
        push("data", { name, path: rel });
      }
      if (/Event$/.test(name) && (sym.kind === "struct" || sym.kind === "record" || sym.kind === "class")) {
        push("events", { name, path: rel });
      }
    }
  }
  return buckets;
}

/**
 * Locate installed com.dreamy.* package directories in priority order:
 * 1. Embedded Packages/com.dreamy.*
 * 2. Local file: dependency declared in Packages/manifest.json
 * 3. Library/PackageCache/com.dreamy.*@* (Git / registry cache)
 */
function locateDreamyPackageSource(projectRoot, pkg) {
  const embedded = path.join(projectRoot, "Packages", pkg.name);
  if (fs.existsSync(embedded) && fs.statSync(embedded).isDirectory()) {
    return { dir: embedded, sourceKind: "embedded-packages" };
  }
  if (typeof pkg.declaredVersion === "string" && pkg.declaredVersion.startsWith("file:")) {
    const rawRel = pkg.declaredVersion.slice(5);
    const localPath = path.resolve(path.join(projectRoot, "Packages"), rawRel);
    if (fs.existsSync(localPath) && fs.statSync(localPath).isDirectory()) {
      return { dir: localPath, sourceKind: "local-file-package" };
    }
  }
  const cacheRoot = path.join(projectRoot, "Library", "PackageCache");
  if (fs.existsSync(cacheRoot) && fs.statSync(cacheRoot).isDirectory()) {
    const prefix = `${pkg.name}@`;
    const candidates = fs
      .readdirSync(cacheRoot, { withFileTypes: true })
      .filter((e) => e.isDirectory() && e.name.startsWith(prefix))
      .map((e) => e.name)
      .sort();
    if (candidates.length) {
      const exact = pkg.hash
        ? candidates.find((name) => name.includes(pkg.hash.slice(0, 10)))
        : null;
      const chosen = exact || candidates[candidates.length - 1];
      return { dir: path.join(cacheRoot, chosen), sourceKind: "package-cache" };
    }
  }
  return null;
}

function extractPublicApiFromPackage(pkgDir) {
  const pkgJsonPath = path.join(pkgDir, "package.json");
  let installedVersion = null;
  if (fs.existsSync(pkgJsonPath)) {
    try {
      installedVersion = JSON.parse(fs.readFileSync(pkgJsonPath, "utf8")).version ?? null;
    } catch {
      installedVersion = null;
    }
  }

  const csFiles = walkCs(pkgDir, pkgDir).filter(
    (f) => !/(^|\/)(Editor|Tests|Samples~?)(\/|$)/i.test(f.rel),
  );
  const types = [];
  const methodPattern = /\bpublic\s+(?:static\s+|virtual\s+|override\s+|async\s+|new\s+)*([A-Za-z0-9_<>,.\[\]?]+)\s+([A-Za-z_][A-Za-z0-9_]*(?:<[^>]+>)?)\s*\(([^)]{0,100})\)/g;
  const typePattern = /\bpublic\s+(?:sealed\s+|abstract\s+|partial\s+|static\s+|readonly\s+)*(class|struct|interface|enum)\s+([A-Za-z_][A-Za-z0-9_]*(?:<[^>]+>)?)/g;

  for (const { full, rel } of csFiles) {
    let code;
    try {
      code = fs.readFileSync(full, "utf8");
    } catch {
      continue;
    }
    const foundTypes = [...code.matchAll(typePattern)].map((m) => ({
      kind: m[1],
      name: m[2],
    }));
    if (!foundTypes.length) continue;

    const methods = [];
    for (const m of code.matchAll(methodPattern)) {
      const ret = m[1];
      const name = m[2];
      if (["class", "struct", "interface", "enum", "return", "new", "if", "for", "while"].includes(ret)) continue;
      const sig = `${name}(${m[3].replace(/\s+/g, " ").trim()})`;
      if (!methods.includes(sig) && methods.length < 8) methods.push(sig);
    }

    for (const t of foundTypes) {
      if (types.length >= 20) break;
      types.push({
        kind: t.kind,
        name: t.name,
        file: rel,
        methods: foundTypes.length === 1 ? methods : methods.slice(0, 4),
      });
    }
  }

  return { installedVersion, scannedFiles: csFiles.length, types };
}

function scanDreamyApiSurface(projectRoot, dreamyPackages, toolkitRoot) {
  let baseline = {};
  if (toolkitRoot) {
    const compatPath = path.join(toolkitRoot, "compatibility", "dreamy-packages.json");
    if (fs.existsSync(compatPath)) {
      try {
        baseline = JSON.parse(fs.readFileSync(compatPath, "utf8")).packages ?? {};
      } catch {
        baseline = {};
      }
    }
  }

  const packages = [];
  for (const pkg of dreamyPackages) {
    const located = locateDreamyPackageSource(projectRoot, pkg);
    const baseRec = baseline[pkg.name] ?? null;
    if (!located) {
      packages.push({
        name: pkg.name,
        declaredVersion: pkg.declaredVersion ?? null,
        resolvedVersion: pkg.resolvedVersion ?? null,
        baselineVersion: baseRec?.version ?? null,
        sourceStatus: "not-cached-locally",
        types: [],
      });
      continue;
    }
    const extracted = extractPublicApiFromPackage(located.dir);
    const activeVersion = extracted.installedVersion ?? pkg.resolvedVersion ?? pkg.declaredVersion ?? null;
    const relation = !baseRec
      ? "unregistered-local-package"
      : activeVersion && activeVersion !== baseRec.version
        ? "different-from-baseline"
        : "matches-baseline";

    packages.push({
      name: pkg.name,
      installedVersion: activeVersion,
      baselineVersion: baseRec?.version ?? null,
      versionRelation: relation,
      sourceStatus: "scanned",
      sourceKind: located.sourceKind,
      scannedFiles: extracted.scannedFiles,
      types: extracted.types,
    });
  }

  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    authorityRule:
      "Installed package source on disk wins over compatibility/dreamy-packages.json baseline when versions differ.",
    packages,
  };
}

function renderDreamyApiMarkdown(surface) {
  const lines = [
    "# Live Dreamy Package API Surface (Installed Source Wins)",
    "",
    "> Generated locally with 0 LLM calls from installed `Packages/com.dreamy.*` & `Library/PackageCache/com.dreamy.*`.",
    "> Use these exact observed types/methods for the project's current package versions (even if newer than toolkit baseline).",
  ];

  for (const pkg of surface.packages) {
    lines.push(
      "",
      `## ${pkg.name} (${pkg.installedVersion || pkg.resolvedVersion || pkg.declaredVersion || "unknown"} — ${pkg.sourceStatus}${pkg.versionRelation && pkg.versionRelation !== "matches-baseline" ? `, ${pkg.versionRelation} vs baseline ${pkg.baselineVersion || "none"}` : ""})`,
    );
    if (!pkg.types.length) {
      lines.push("- Source not cached locally yet (open Unity to populate `Library/PackageCache/` or embed package), fall back to `compatibility/dreamy-packages.json` baseline.");
      continue;
    }
    for (const t of pkg.types.slice(0, 12)) {
      const mList = t.methods.length ? `: ${t.methods.slice(0, 5).join(", ")}` : "";
      lines.push(`- \`${t.kind} ${t.name}\`${mList} (\`${t.file}\`)`);
    }
    if (pkg.types.length > 12) {
      lines.push(`- *(+${pkg.types.length - 12} more types in .dreamy/dreamy-api-surface.json)*`);
    }
  }

  return bounded(lines.join("\n") + "\n", 3450);
}

function renderMarkdownMap(map, hasApiSurface) {
  const lines = [
    "# Dreamy Project Architecture Map",
    "",
    `- **Unity:** ${map.unityVersion || "unknown"} | **Pipeline:** ${map.renderPipeline} | **Status:** ${map.status}`,
    `- **Scanned:** ${map.csFileCount} C# files, ${map.asmdefs.length} asmdefs`,
  ];

  if (map.dreamyPackages.length) {
    lines.push(
      `- **Dreamy Packages:** ${map.dreamyPackages.map((p) => `${p.name}@${p.version || "?"}${p.status === "drift" ? " [DRIFT]" : ""}`).join(", ")}`,
    );
  }
  if (hasApiSurface) {
    lines.push("- **Live Dreamy APIs:** `.dreamy/dreamy-api-surface.md` (installed source wins over static baseline)");
  }
  if (map.asmdefs.length) {
    lines.push(
      `- **Assemblies:** ${map.asmdefs.slice(0, 12).map((a) => `${a.name}(${a.kind})`).join(", ")}${map.asmdefs.length > 12 ? ` (+${map.asmdefs.length - 12})` : ""}`,
    );
  }

  const section = (title, items) => {
    if (!items.length) return;
    lines.push("", `## ${title}`);
    for (const it of items.slice(0, 12)) {
      lines.push(`- \`${it.name}\` — \`${it.path}\``);
    }
    if (items.length > 12) lines.push(`- *(+${items.length - 12} more in .dreamy/project-map.json)*`);
  };

  section("Composition Roots & Installers", map.symbols.roots);
  section("Services & Controllers", map.symbols.services);
  section("UI Panels & Presenters", map.symbols.ui);
  section("DataConfig, Datasave & ScriptableObjects", map.symbols.data);
  section("Events", map.symbols.events);

  if (map.driftWarnings.length) {
    lines.push("", "## Known Drift / Violations");
    for (const w of map.driftWarnings.slice(0, 6)) lines.push(`- ${w}`);
  }

  return bounded(lines.join("\n") + "\n", 2450);
}

/**
 * Zero-LLM-call static Unity & Dreamy architecture indexer.
 * Emits `.dreamy/project-map.json`, `.dreamy/project-map.md` (<2.5 KB),
 * and (when com.dreamy.* packages exist) `.dreamy/dreamy-api-surface.json` + `.dreamy/dreamy-api-surface.md` (<3.5 KB).
 */
export function buildProjectMap(projectRoot, { toolkitRoot, write = true } = {}) {
  const root = path.resolve(projectRoot);
  const compatibilityFile = toolkitRoot
    ? path.join(toolkitRoot, "compatibility", "dreamy-packages.json")
    : undefined;
  const profile = inspectProject(root, { compatibilityFile });
  const csFiles = walkCs(root, path.join(root, "Assets"));
  const symbols = classifySymbols(csFiles);
  const apiSurface = profile.dreamyPackages.length
    ? scanDreamyApiSurface(root, profile.dreamyPackages, toolkitRoot)
    : null;

  const driftWarnings = [
    ...profile.violations.map((v) => `${v.id}: ${v.subject}${v.reference ? ` -> ${v.reference}` : ""}`),
    ...profile.dreamyPackages
      .filter((p) => p.compatibilityStatus === "drift")
      .map((p) => `Package ${p.name} has known compatibility drift in registry`),
  ];

  const map = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    projectRoot: root,
    status: profile.status,
    unityVersion: profile.engine?.version ?? null,
    renderPipeline: profile.unity?.renderPipeline ?? "unknown",
    csFileCount: csFiles.length,
    dreamyPackages: profile.dreamyPackages.map((p) => ({
      name: p.name,
      version: p.resolvedVersion ?? p.declaredVersion ?? null,
      status: p.compatibilityStatus,
    })),
    asmdefs: (profile.asmdefs?.assemblies ?? []).map((a) => ({
      name: a.name,
      kind: a.kind,
      path: a.path,
      references: a.references,
    })),
    symbols,
    driftWarnings,
    fingerprint: hash(
      JSON.stringify({
        sources: profile.sourceHashes,
        cs: csFiles.map((f) => [f.rel, fs.statSync(f.full).mtimeMs]),
        dreamyApiCount: apiSurface?.packages.reduce((n, p) => n + p.types.length, 0) ?? 0,
      }),
    ),
  };

  const apiMarkdown = apiSurface ? renderDreamyApiMarkdown(apiSurface) : null;
  const markdown = renderMarkdownMap(map, Boolean(apiSurface));

  if (write) {
    const dir = dataRoot(root);
    fs.mkdirSync(dir, { recursive: true });
    atomicJson(inside(dir, "project-map.json"), map);
    atomicText(inside(dir, "project-map.md"), markdown);
    if (apiSurface && apiMarkdown) {
      atomicJson(inside(dir, "dreamy-api-surface.json"), apiSurface);
      atomicText(inside(dir, "dreamy-api-surface.md"), apiMarkdown);
    }
  }

  return {
    schemaVersion: 1,
    status: "ok",
    projectRoot: root,
    jsonPath: ".dreamy/project-map.json",
    markdownPath: ".dreamy/project-map.md",
    markdownBytes: Buffer.byteLength(markdown, "utf8"),
    ...(apiSurface
      ? {
          apiSurfacePath: ".dreamy/dreamy-api-surface.md",
          apiSurfaceBytes: Buffer.byteLength(apiMarkdown, "utf8"),
          scannedDreamyPackages: apiSurface.packages.filter((p) => p.sourceStatus === "scanned").length,
        }
      : {}),
    csFileCount: map.csFileCount,
    asmdefCount: map.asmdefs.length,
    dreamyPackageCount: map.dreamyPackages.length,
    symbolCounts: Object.fromEntries(
      Object.entries(symbols).map(([k, v]) => [k, v.length]),
    ),
    modelCalls: 0,
    map,
    ...(apiSurface ? { apiSurface } : {}),
  };
}
