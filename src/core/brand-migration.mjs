import fs from "node:fs";
import path from "node:path";
import {
  detectLineEnding,
  findManagedBlock,
  hashManagedBlock,
  LEGACY_END,
  LEGACY_START,
  NEUTRAL_END,
  NEUTRAL_START,
  normalizeLineEndings,
  replaceManagedBlock,
  sha256,
} from "./managed-block.mjs";
import { atomicJson, readJson } from "../lib/local-data.mjs";

export const LEGACY_SCHEMA_PREFIX = "https://dreamy.tools/codex/schemas/";
export const NEUTRAL_SCHEMA_PREFIX = "https://dreamy.tools/toolkit/schemas/";

export function canonicalSchemaId(id) {
  if (typeof id === "string" && id.startsWith(NEUTRAL_SCHEMA_PREFIX)) {
    return `${LEGACY_SCHEMA_PREFIX}${id.slice(NEUTRAL_SCHEMA_PREFIX.length)}`;
  }
  return id;
}

/**
 * Non-destructive brand migration helper for upgrading consumer installs from
 * legacy Codex-branded managed markers (`DREAMY-CODEX`) to neutral multi-runtime
 * markers (`DREAMY-TOOLKIT`) while preserving exact user bytes, ownership hashes,
 * and `.dreamy/` user data.
 */
export function migrateBrandState(toolkitRoot, { target = ".", dryRun = false } = {}) {
  const rootDir = path.resolve(target);
  const statePath = path.join(rootDir, ".dreamy-codex", "install-state.json");
  const state = readJson(statePath);
  if (!state) {
    return {
      action: "migrate",
      status: "not-installed",
      target: rootDir,
      dryRun,
      reason: "No install-state.json found under .dreamy-codex/",
    };
  }

  const agentsMd = path.join(rootDir, "AGENTS.md");
  const hasAgentsMd = fs.existsSync(agentsMd);
  const currentText = hasAgentsMd ? fs.readFileSync(agentsMd, "utf8") : "";
  let blockKind = null;
  if (hasAgentsMd) {
    const found = findManagedBlock(currentText);
    blockKind = found.kind;
    const expectedHash = state.checksums?.["AGENTS.md"]?.managedBlockHash ?? state.managedBlockHash;
    if (expectedHash && hashManagedBlock(currentText) !== expectedHash) {
      throw new Error("Dreamy managed block checksum drift; resolve drift before migrating markers");
    }
  }

  const needsMarkerUpgrade = blockKind === "codex-v1";
  const plan = {
    action: "migrate",
    target: rootDir,
    dryRun,
    currentBrand: {
      packageName: readJson(path.join(toolkitRoot, "package.json"))?.name,
      bin: "dreamy-kit",
      stateDir: ".dreamy-codex",
      markerKind: blockKind,
    },
    targetBrand: {
      proposedPackageName: "dreamy-agent-toolkit",
      bin: "dreamy-kit",
      markerKind: "toolkit-v2",
      schemaPrefixAlias: [LEGACY_SCHEMA_PREFIX, NEUTRAL_SCHEMA_PREFIX],
    },
    needsMarkerUpgrade,
    preservesUserData: [".dreamy/knowledge", ".dreamy/checkpoints", ".dreamy/evidence"],
  };

  if (dryRun || !needsMarkerUpgrade) {
    return { ...plan, status: needsMarkerUpgrade ? "planned" : "up-to-date" };
  }

  const lineEnding = detectLineEnding(currentText);
  const existingBlock = currentText.slice(
    findManagedBlock(currentText).start,
    findManagedBlock(currentText).end,
  );
  const upgradedBlock = existingBlock
    .replace(LEGACY_START, NEUTRAL_START)
    .replace(LEGACY_END, NEUTRAL_END)
    .replace("## Dreamy Codex Toolkit", "## Dreamy Toolkit");
  const nextText = replaceManagedBlock(currentText, normalizeLineEndings(upgradedBlock, lineEnding));
  fs.writeFileSync(agentsMd, nextText, "utf8");

  const nextBlockHash = hashManagedBlock(nextText);
  const nextAfterHash = sha256(nextText);
  const nextState = {
    ...state,
    managedBlockHash: nextBlockHash,
    managedTemplateVersion: "schema=2",
    checksums: {
      ...state.checksums,
      "AGENTS.md": {
        ...(state.checksums?.["AGENTS.md"] || {}),
        after: nextAfterHash,
        managedBlockHash: nextBlockHash,
      },
    },
  };
  if (nextState.runtimeStates) {
    for (const rs of Object.values(nextState.runtimeStates)) {
      if (rs.instructionFile === agentsMd) rs.managedBlockHash = nextBlockHash;
    }
  }
  atomicJson(statePath, nextState);

  return {
    ...plan,
    status: "migrated",
    markerKind: "toolkit-v2",
    managedBlockHash: nextBlockHash,
  };
}
