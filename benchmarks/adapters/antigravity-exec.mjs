import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const [promptFile, outputFile, model = "auto"] = process.argv.slice(2);
if (!promptFile || !outputFile) {
  console.error("Usage: antigravity-exec.mjs <prompt-file> <output-file> [model]");
  process.exit(2);
}

const executable = process.env.DREAMY_AGY_EXECUTABLE ?? "agy";
const eventsFile = path.join(path.dirname(outputFile), "antigravity-events.log");
const adapterStatusFile = path.join(path.dirname(outputFile), "adapter-status.json");

const probe = spawnSync(executable, ["--version"], { encoding: "utf8", windowsHide: true, timeout: 5000 });
if (probe.error || probe.status !== 0) {
  fs.writeFileSync(
    adapterStatusFile,
    `${JSON.stringify({ status: "not-run", reason: `Antigravity CLI executable unavailable: ${executable}` }, null, 2)}\n`,
    "utf8",
  );
  process.exit(2);
}

const prompt = fs.readFileSync(promptFile, "utf8");
const isolationBase = path.resolve(process.env.DREAMY_BENCH_TEMP_ROOT ?? os.tmpdir());
fs.mkdirSync(isolationBase, { recursive: true });
const isolatedWorkspace = fs.mkdtempSync(path.join(isolationBase, "dreamy-agy-benchmark-"));

let exitCode = 1;
try {
  const args = ["-p", prompt];
  if (model && model !== "auto") args.push("--model", model);
  const execution = spawnSync(executable, args, {
    cwd: isolatedWorkspace,
    encoding: "utf8",
    windowsHide: true,
    timeout: Number(process.env.DREAMY_AGY_TIMEOUT_MS ?? 300_000),
  });
  const raw = `${execution.stdout ?? ""}`;
  fs.writeFileSync(eventsFile, `${raw}${execution.stderr ?? ""}`, "utf8");
  if (execution.status === 0) {
    fs.writeFileSync(outputFile, raw, "utf8");
  }
  if (execution.error) console.error(execution.error.message);
  exitCode = execution.status ?? 1;
} finally {
  fs.rmSync(isolatedWorkspace, { recursive: true, force: true });
}
process.exit(exitCode);
