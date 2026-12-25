import fs from "node:fs";
import path from "node:path";
import {
  atomicJson,
  dataRoot,
  hash,
  inside,
  readJson,
  sanitize,
  withLock,
} from "../lib/local-data.mjs";
import { listRecords, recordObservation, saveLesson } from "./store.mjs";
import { eligible, verifyLesson } from "./eligibility.mjs";
import { runVerification } from "../verification-plan.mjs";

function patternsFile(root) {
  return inside(dataRoot(root), "knowledge/patterns.json");
}

function normalizeSignatureKey(operation, signature) {
  const cleanOp = String(operation || "other").toLowerCase().trim();
  const cleanSig = String(signature || "")
    .toLowerCase()
    .replace(/[0-9a-f]{8,}/g, "<hex>")
    .replace(/\b\d+\b/g, "<n>")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
  return `${cleanOp}::${cleanSig || "unspecified"}`;
}

/**
 * Deterministic 0-LLM-call recurrence counter (inspired by ECC instincts, without background LLM).
 */
export function trackPatternRecurrence(
  root,
  { operation = "other", signature = "", taskId = "unassigned", lessonId = null } = {},
) {
  const file = patternsFile(root);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  return withLock(`${file}.lock`, () => {
    const store = readJson(file, { schemaVersion: 1, patterns: {} });
    const key = normalizeSignatureKey(operation, signature);
    const id = hash(key).slice(0, 16);
    const prev = store.patterns[id] || {
      id,
      key,
      operation: sanitize(operation, 60),
      signature: sanitize(signature, 200),
      count: 0,
      firstSeenAt: new Date().toISOString(),
      tasks: [],
      lessonIds: [],
    };
    prev.count += 1;
    prev.lastSeenAt = new Date().toISOString();
    if (taskId && !prev.tasks.includes(taskId) && prev.tasks.length < 10) {
      prev.tasks.push(sanitize(taskId, 80));
    }
    if (lessonId && !prev.lessonIds.includes(lessonId) && prev.lessonIds.length < 5) {
      prev.lessonIds.push(lessonId);
    }
    store.patterns[id] = prev;
    atomicJson(file, store);
    return prev;
  });
}

/**
 * Suggest project skills when verified lessons or error signatures recur >= minCount times.
 * 0 LLM calls.
 */
export function suggestSkills(root, { minCount = 2 } = {}) {
  const store = readJson(patternsFile(root), { schemaVersion: 1, patterns: {} });
  const lessons = listRecords(root, "lessons");
  const installedSkillsDir = path.join(root, ".agents", "skills");
  const candidatesDir = inside(dataRoot(root), "knowledge/skill-candidates");
  const existingNames = new Set([
    ...(fs.existsSync(installedSkillsDir) ? fs.readdirSync(installedSkillsDir) : []),
    ...(fs.existsSync(candidatesDir) ? fs.readdirSync(candidatesDir) : []),
  ]);

  const suggestions = [];
  for (const pat of Object.values(store.patterns || {})) {
    if (pat.count < minCount) continue;
    const matchedLesson = lessons.find(
      (l) =>
        (pat.lessonIds.includes(l.id) ||
          l.trigger.toLowerCase().includes(pat.signature.toLowerCase().slice(0, 24))) &&
        eligible(root, l),
    );
    const slug = `project-${pat.operation}-${pat.id.slice(0, 6)}`
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "");
    if (existingNames.has(slug)) continue;
    suggestions.push({
      patternId: pat.id,
      operation: pat.operation,
      signature: pat.signature,
      recurrenceCount: pat.count,
      eligibleLessonId: matchedLesson?.id || null,
      suggestedSkillName: slug,
      nextCommand: matchedLesson
        ? `dreamy-kit skills draft ${matchedLesson.id} --name ${slug}`
        : `dreamy-kit learn --trigger ${JSON.stringify(pat.signature || pat.operation)} --action "<verified fix>" --files <path> --verify validate`,
    });
  }

  suggestions.sort((a, b) => b.recurrenceCount - a.recurrenceCount || a.patternId.localeCompare(b.patternId));
  return {
    schemaVersion: 1,
    minCount,
    modelCalls: 0,
    suggestions,
  };
}

/**
 * Single-command fast learning workflow (replaces 4-5 manual JSON/CLI steps):
 * 1. Records observed failure + tracks recurrence pattern
 * 2. Saves candidate lesson linked to that observation
 * 3. Optionally runs fixed verification (`--verify validate|unit|unity`) and upgrades lesson to `verified-local` if it passes.
 */
export function fastLearn(
  toolkitRoot,
  projectRoot,
  {
    taskId,
    operation = "validate",
    signature,
    trigger,
    action,
    rootCause = "",
    nonApplicability = [],
    files = [],
    verifyCommand = null,
    id = null,
  } = {},
) {
  if (!trigger || !action) {
    throw Error("fastLearn requires --trigger and --action");
  }
  const effectiveTask = taskId || `learn-${hash(`${trigger}:${action}`).slice(0, 8)}`;
  const effectiveSig = signature || trigger;
  const obsId = `obs-${hash(`${effectiveTask}:${operation}:${effectiveSig}`).slice(0, 12)}`;
  const observation = recordObservation(projectRoot, {
    schemaVersion: 1,
    id: obsId,
    taskId: effectiveTask,
    operation,
    outcome: "fail",
    signature: effectiveSig,
  });

  const lessonId =
    id && /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/.test(id)
      ? id
      : `lesson-${hash(`${trigger}:${action}`).slice(0, 10)}`;

  let lesson;
  try {
    lesson = saveLesson(projectRoot, {
      schemaVersion: 1,
      id: lessonId,
      scope: "project",
      status: "candidate",
      trigger,
      action,
      rootCause,
      nonApplicability,
      evidenceRefs: [observation.id],
      applicability: { platforms: [process.platform], packages: {} },
    });
  } catch (err) {
    if (!/already exists/i.test(err.message)) throw err;
    lesson = listRecords(projectRoot, "lessons").find((l) => l.id === lessonId);
  }

  const pattern = trackPatternRecurrence(projectRoot, {
    operation,
    signature: effectiveSig,
    taskId: effectiveTask,
    lessonId: lesson.id,
  });

  let verification = null;
  if (verifyCommand && files.length > 0) {
    const receipt = runVerification(toolkitRoot, projectRoot, {
      id: verifyCommand,
      files,
      taskId: effectiveTask,
    });
    verification = { receiptId: receipt.id, status: receipt.status, commandId: receipt.commandId };
    if (receipt.status === "pass" && lesson.status === "candidate") {
      lesson = verifyLesson(projectRoot, lesson.id, receipt.id);
    }
  }

  return {
    schemaVersion: 1,
    status: lesson.status,
    observationId: observation.id,
    lessonId: lesson.id,
    recurrenceCount: pattern.count,
    verification,
    suggestSkillDraft: pattern.count >= 2 && lesson.status === "verified-local",
    modelCalls: 0,
  };
}
