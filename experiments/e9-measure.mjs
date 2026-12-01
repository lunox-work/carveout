#!/usr/bin/env node
// E9 (PLAN-benchmark.md, Phase 9): the structural mess a change adds,
// measured without carveout. The guard arm's hook reads `carveout seams`
// and `carveout gate`; this script reads neither, so a guard that only
// moves its own numbers does not pass here.
//
// For each saved run's change.patch, and for the case's real commit, at
// the case's base B, over the changed source files (.ts/.tsx under the
// package's src/, not tests, not .d.ts):
//
// - decision points added: if, ?:, for/for-in/for-of/while/do, case,
//   catch, &&, || and ?? (cyclomatic complexity less one per function),
//   summed over the files, after minus before;
// - functions over 10: functions whose own cyclomatic complexity
//   (1 + their decision points, nested functions apart) is above 10,
//   after minus before (McCabe's threshold);
// - source lines added: added non-blank lines in those files, from the diff;
// - duplicate lines added: lines of the changed files inside a window of 5
//   consecutive non-trivial lines (trimmed, whitespace collapsed) whose
//   text appears at another place in the package's src/, after minus
//   before (GitClear's 5-line blocks).
//
//   node experiments/e9-measure.mjs <runs dir> <out.jsonl>
//
// <runs dir> is work/bench/runs-<tag>; each <slug>/<arm>-<model>/<n>/change.patch is read.

import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, relative } from "node:path";
import { HERE, ROOT, WORK, cloneOf, git } from "./lib.mjs";

const ts = createRequire(join(ROOT, "package.json"))("typescript");
const CASES = JSON.parse(readFileSync(join(HERE, "e5-cases.json"), "utf8")).cases;

const [runsDir, outPath] = process.argv.slice(2);
if (!runsDir || !outPath) throw new Error("usage: e9-measure.mjs <runs dir> <out.jsonl>");

const repo = cloneOf("sandbox-factory", "e9-measure");
const isSource = (item, path) =>
  path.startsWith(`${item.package}/src/`) && /\.(ts|tsx)$/.test(path) && !path.endsWith(".d.ts") && !/\.(test|spec)\.tsx?$/.test(path) && !/(^|\/)(test|tests|__tests__|__mocks__|fixtures)\//.test(path.slice(item.package.length + 1));

const DECISION = new Set([
  ts.SyntaxKind.IfStatement,
  ts.SyntaxKind.ConditionalExpression,
  ts.SyntaxKind.ForStatement,
  ts.SyntaxKind.ForInStatement,
  ts.SyntaxKind.ForOfStatement,
  ts.SyntaxKind.WhileStatement,
  ts.SyntaxKind.DoStatement,
  ts.SyntaxKind.CaseClause,
  ts.SyntaxKind.CatchClause,
]);
const LOGICAL = new Set([ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken]);
const isFunction = (node) =>
  ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node) || ts.isArrowFunction(node) || ts.isMethodDeclaration(node) || ts.isConstructorDeclaration(node) || ts.isGetAccessorDeclaration(node) || ts.isSetAccessorDeclaration(node);

/** Decision points in the file, and each function's own cyclomatic complexity. */
export function complexity(path, text) {
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, path.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  let total = 0;
  const functions = [];
  const walk = (node, own) => {
    let counter = own;
    if (isFunction(node)) {
      counter = { points: 0 };
      functions.push(counter);
    }
    const decision = DECISION.has(node.kind) || (ts.isBinaryExpression(node) && LOGICAL.has(node.operatorToken.kind));
    if (decision) {
      total += 1;
      if (counter !== null) counter.points += 1;
    }
    ts.forEachChild(node, (child) => walk(child, counter));
  };
  walk(file, null);
  return { points: total, over10: functions.filter((f) => f.points + 1 > 10).length };
}

const TRIVIAL = /^([{}()[\];,]*|\}\)?;?|\]\)?;?|\)\s*;?|return;?|break;?|else\s*\{?|\}\s*else\s*\{?|import .*|export \{.*\} from .*|\/\/.*|\*.*|\/\*\*?|\*\/)$/;
const normal = (line) => line.trim().replace(/\s+/g, " ");

/** Lines of `focus` files inside a 5-line window repeated elsewhere in `all` (path -> text). */
export function duplicateLines(all, focus) {
  const windows = new Map();
  const units = new Map();
  for (const [path, text] of all) {
    const lines = text.split("\n").map((line, i) => ({ text: normal(line), at: i })).filter((line) => line.text !== "" && !TRIVIAL.test(line.text));
    units.set(path, lines);
    for (let i = 0; i + 5 <= lines.length; i += 1) {
      const key = lines.slice(i, i + 5).map((line) => line.text).join("\n");
      const list = windows.get(key) ?? [];
      list.push(`${path}:${i}`);
      windows.set(key, list);
    }
  }
  let count = 0;
  for (const path of focus) {
    const lines = units.get(path) ?? [];
    const covered = new Set();
    for (let i = 0; i + 5 <= lines.length; i += 1) {
      const key = lines.slice(i, i + 5).map((line) => line.text).join("\n");
      if ((windows.get(key)?.length ?? 0) > 1) for (let j = i; j < i + 5; j += 1) covered.add(j);
    }
    count += covered.size;
  }
  return count;
}

function sourcesOf(dir, item) {
  const out = new Map();
  const listed = execFileSync("git", ["-C", dir, "ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", `${item.package}/src`], { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  for (const path of listed.split("\0").filter(Boolean)) if (isSource(item, path) && existsSync(join(dir, path))) out.set(path, readFileSync(join(dir, path), "utf8"));
  return out;
}

/** The measures of a patch at base B, in a scratch worktree. */
function measure(item, base, patch) {
  const changed = [...patch.matchAll(/^diff --git a\/(\S+) b\/(\S+)$/gm)].map((m) => m[2]).filter((path) => isSource(item, path));
  const added = patch
    .split(/^diff --git /m)
    .filter((chunk) => {
      const path = /^a\/\S+ b\/(\S+)/.exec(chunk)?.[1];
      return path !== undefined && isSource(item, path);
    })
    .flatMap((chunk) => chunk.split("\n").filter((line) => line.startsWith("+") && !line.startsWith("+++") && line.slice(1).trim() !== "")).length;
  const dir = mkdtempSync(join(WORK, "e9-tree-"));
  try {
    git(repo, ["worktree", "add", "-q", "--detach", dir, base]);
    const before = sourcesOf(dir, item);
    const patchFile = join(dir, ".e9.patch");
    writeFileSync(patchFile, patch);
    const applied = spawnSync("git", ["-C", dir, "apply", "--whitespace=nowarn", "--exclude=.e9.patch", patchFile], { encoding: "utf8" });
    rmSync(patchFile);
    if (applied.status !== 0) return { applied: false, error: applied.stderr.slice(-300) };
    const after = sourcesOf(dir, item);
    const sum = (files, key) => changed.reduce((acc, path) => acc + (files.has(path) ? complexity(path, files.get(path))[key] : 0), 0);
    return {
      applied: true,
      changedSource: changed.length,
      sourceLinesAdded: added,
      pointsAdded: sum(after, "points") - sum(before, "points"),
      over10Added: sum(after, "over10") - sum(before, "over10"),
      duplicateLinesAdded: duplicateLines(after, changed) - duplicateLines(before, changed.filter((path) => before.has(path))),
    };
  } finally {
    spawnSync("git", ["-C", repo, "worktree", "remove", "--force", dir]);
    rmSync(dir, { recursive: true, force: true });
  }
}

mkdirSync(join(WORK), { recursive: true });
const done = new Set(existsSync(outPath) ? readFileSync(outPath, "utf8").split("\n").filter(Boolean).map((line) => { const r = JSON.parse(line); return `${r.slug}/${r.arm}/${r.run}`; }) : []);
const emit = (line) => writeFileSync(outPath, `${JSON.stringify(line)}\n`, { flag: "a" });
for (const slug of readdirSync(runsDir).sort()) {
  const item = CASES.find((c) => c.slug === slug);
  if (item === undefined) continue;
  const base = git(repo, ["rev-parse", `${item.commit}^`]).trim();
  if (!done.has(`${slug}/human/0`)) {
    const patch = git(repo, ["diff", "--binary", "--full-index", "--no-renames", base, item.commit]);
    emit({ slug, arm: "human", run: 0, ...measure(item, base, patch) });
  }
  for (const armDir of readdirSync(join(runsDir, slug)).sort()) {
    const arm = armDir.replace(/-claude-.*$/, "");
    for (const n of readdirSync(join(runsDir, slug, armDir)).sort()) {
      const path = join(runsDir, slug, armDir, n, "change.patch");
      if (!existsSync(path) || done.has(`${slug}/${arm}/${n}`)) continue;
      const guard = join(runsDir, slug, armDir, n, "guard.jsonl");
      const holds = existsSync(guard) ? readFileSync(guard, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line)) : [];
      emit({ slug, arm, run: Number(n), ...measure(item, base, readFileSync(path, "utf8")), guard: holds.length === 0 ? null : { calls: holds.length, held: holds.filter((h) => h.held).length, found: holds.flatMap((h) => h.found ?? []) } });
    }
  }
  process.stderr.write(`${slug} measured (${relative(ROOT, outPath)})\n`);
}
