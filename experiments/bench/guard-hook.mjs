#!/usr/bin/env node
// Phase 9's guard (PLAN-benchmark.md): carveout as a coding agent's Stop
// hook. When the agent stops, its change is read twice:
//
// - `carveout gate --json`: weakened or deleted tests, protected paths,
//   check configuration, new suppressions;
// - `carveout seams --json` against the template's reading at B: a giant
//   function added or grown by 10 lines or more, a file newly at 400 lines
//   or more, more files in a cycle, more modules in a cycle or more imports
//   closing one, and a new crowded folder, giant class or re-export chain.
//
// Anything found goes back to the agent once per stop (exit 2), as
// `carveout gate --hook` does: a stop after a block is let through. Every
// call appends a line to the log the harness names, so the run records
// whether, and on what, the guard spoke.
//
//   node guard-hook.mjs <carveout cli.js> <seams-base.json> <guard.jsonl>   (stdin: the Stop event)

import { spawnSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";

const [cliBin, baselinePath, logPath] = process.argv.slice(2);
const event = JSON.parse(readFileSync(0, "utf8") || "{}");
// The agent's shell may stand in a package: read the whole workdir, its
// Git root, as the baseline was read.
const shell = event.cwd ?? process.cwd();
const top = spawnSync("git", ["-C", shell, "rev-parse", "--show-toplevel"], { encoding: "utf8" });
const cwd = top.status === 0 ? top.stdout.trim() : shell;
const record = (line) => appendFileSync(logPath, `${JSON.stringify({ at: new Date().toISOString(), ...line })}\n`);

if (event.stop_hook_active === true) {
  record({ held: false, reason: "second stop" });
  process.exit(0);
}

const run = (args) => spawnSync(process.execPath, [cliBin, ...args], { cwd, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });

/** What the change adds to the mess `seams` measures, against the reading at B. */
export function messAdded(before, after) {
  const out = [];
  const giants = (seams) => new Map(seams.findings.filter((f) => f.kind === "giant-function").map((f) => [`${f.path}#${f.name}`, f]));
  const was = giants(before);
  for (const [key, finding] of giants(after)) {
    const old = was.get(key);
    if (old === undefined) out.push(`new giant function \`${finding.name}\` in ${finding.path} (${finding.lines} lines, ${finding.branches} branches)`);
    else if (finding.lines - old.lines >= 10) out.push(`giant function \`${finding.name}\` in ${finding.path} grew from ${old.lines} to ${finding.lines} lines`);
  }
  const large = (seams) => new Set(seams.files.large.map((file) => file.path));
  const wasLarge = large(before);
  for (const file of after.files.large) if (!wasLarge.has(file.path)) out.push(`${file.path} is now ${file.lines} lines (400 or more)`);
  if (after.files.filesInCycles > before.files.filesInCycles)
    out.push(`files importing each other in a ring: ${before.files.filesInCycles} before, ${after.files.filesInCycles} now`);
  if (after.before.modulesInCycles > before.before.modulesInCycles)
    out.push(`folders (modules) in an import cycle: ${before.before.modulesInCycles} before, ${after.before.modulesInCycles} now`);
  if (after.before.backImports > before.before.backImports)
    out.push(`imports closing a cycle between folders: ${before.before.backImports} before, ${after.before.backImports} now`);
  const other = (seams) => new Set(seams.findings.filter((f) => ["crowded-folder", "giant-class", "reexport-chain"].includes(f.kind)).map((f) => `${f.kind} ${f.path}`));
  const wasOther = other(before);
  for (const key of other(after)) if (!wasOther.has(key)) out.push(`new ${key.replace(" ", " at ")}`);
  return out;
}

const found = [];
const gate = run(["gate", "--json"]);
let refused = [];
try {
  refused = JSON.parse(gate.stdout).refused ?? [];
} catch {
  record({ error: `gate: ${gate.stderr.slice(-500)}` });
}
for (const hold of refused) found.push(`gate: ${hold.path ?? ""} ${hold.reason ?? hold.kind ?? JSON.stringify(hold)}`.trim());

const seams = run(["seams", "--json", "--no-open"]);
let mess = [];
try {
  mess = messAdded(JSON.parse(readFileSync(baselinePath, "utf8")), JSON.parse(seams.stdout));
} catch (error) {
  record({ error: `seams: ${String(error?.message ?? error)} ${seams.stderr.slice(-500)}` });
}
found.push(...mess);

record({ held: found.length > 0, gate: refused.length, mess: mess.length, found });
if (found.length === 0) process.exit(0);
process.stderr.write(
  [
    "carveout read your change before you stop and found this:",
    "",
    ...found.map((line) => `- ${line}`),
    "",
    "Restructure your own change so it adds none of the structural items above: put new logic in small, well-named functions or a new file inside the paths you may edit, and keep imports one-way. Do not refactor code the task does not touch. Undo any gate item the task did not ask for, and name the rest in your reply. Keep the tests passing.",
  ].join("\n"),
);
process.exit(2);
