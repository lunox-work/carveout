// Applies the file moves from a `carveout seams --json` result to a checkout,
// for Phase 2 bar G5 in PLAN-modules.md. Throwaway: the real mover belongs in
// the new repository (Phase 4).
//
//   node experiments/m1-apply-moves.mjs <repo> <seams.json> [--dry]
//
// The language service's file-rename edits were tried first and took over
// ten minutes without finishing the first move on sandbox-factory's web app.
// This reads each file's module specifiers with `ts.preProcessFile` (exact
// positions for import, export-from, import() and require), plus string paths
// given to test mocks (`vi.mock("../src/auth")`), resolves each against where
// the file started, and rewrites the ones whose file or target moved. It keeps
// the specifier's style: relative or `@/` alias, and its ending (`.js`, none,
// or a folder's index). Files move with `git mv`.
//
// Not handled, and reported if met: aliases other than `@/*` -> `<package>/src/*`,
// and imports of a moved file from another package by relative path.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const [repoArg, seamsArg, ...rest] = process.argv.slice(2);
if (!repoArg || !seamsArg) {
  console.error("usage: m1-apply-moves.mjs <repo> <seams.json> [--dry]");
  process.exit(2);
}
const dry = rest.includes("--dry");
const repo = path.resolve(repoArg);
const seams = JSON.parse(fs.readFileSync(seamsArg, "utf8"));
const newPath = new Map(seams.moves.map((move) => [path.join(repo, move.file), path.join(repo, move.to, path.basename(move.file))]));

function packageOf(file) {
  for (let dir = path.dirname(file); dir.startsWith(repo); dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, "package.json"))) return dir;
  }
  return repo;
}

/** Files to scan: every tracked script file in the whole repository. */
const files = execFileSync("git", ["ls-files", "*.ts", "*.tsx", "*.mts", "*.cts", "*.js", "*.mjs", "*.cjs", "*.jsx"], { cwd: repo, encoding: "utf8" })
  .split("\n")
  .filter(Boolean)
  .map((file) => path.join(repo, file));

const SOURCE = /\.(?:tsx?|mts|cts|jsx?|mjs|cjs)$/;
const PROBES = [".ts", ".tsx", ".mts", ".js", ".jsx", ".mjs", "/index.ts", "/index.tsx", "/index.js"];
const isFile = (file) => newPath.has(file) || (fs.existsSync(file) && fs.statSync(file).isFile());

/** The file a specifier names, from the folder the importer started in. */
function resolve(fromFile, specifier) {
  let base;
  if (specifier.startsWith(".")) base = path.resolve(path.dirname(fromFile), specifier);
  else if (specifier.startsWith("@/")) base = path.join(packageOf(fromFile), "src", specifier.slice(2));
  else return undefined;
  if (SOURCE.test(base) && isFile(base)) return { target: base, ending: "exact" };
  const js = base.match(/^(.*)\.(js|jsx|mjs)$/);
  if (js) {
    for (const ext of js[2] === "mjs" ? [".mts"] : [".ts", ".tsx"]) if (isFile(js[1] + ext)) return { target: js[1] + ext, ending: "js" };
  }
  for (const probe of PROBES) {
    if (isFile(base + probe)) return { target: base + probe, ending: probe.startsWith("/index") ? "index" : "none" };
  }
  return undefined;
}

function specifierFor(fromFile, target, ending, original) {
  const alias = original.startsWith("@/");
  const root = alias ? path.join(packageOf(fromFile), "src") : path.dirname(fromFile);
  let to = target;
  if (ending === "index") to = path.dirname(target);
  let spec = path.relative(root, to).split(path.sep).join("/");
  if (ending === "none") spec = spec.replace(SOURCE, "");
  if (ending === "js") spec = spec.replace(/\.tsx?$/, ".js").replace(/\.mts$/, ".mjs");
  if (alias) return `@/${spec}`;
  return spec.startsWith(".") ? spec : `./${spec}`;
}

const MOCK = /\b(?:vi|jest)\.(?:mock|doMock|unmock|doUnmock|importActual|importMock|requireActual|requireMock)\(\s*(["'])([^"']+)\1|\bmock\.module\(\s*(["'])([^"']+)\3/g;

const written = new Map();
const report = { moves: newPath.size, filesEdited: 0, specifiersRewritten: 0, mocksRewritten: 0, unresolved: [] };
for (const file of files) {
  const text = fs.readFileSync(file, "utf8");
  const destination = newPath.get(file) ?? file;
  // `pos` is the opening quote's offset, so the path starts one later.
  const found = ts.preProcessFile(text, true, true).importedFiles.map((ref) => ({ spec: ref.fileName, pos: ref.pos + 1, end: ref.pos + 1 + ref.fileName.length, mock: false }));
  for (const match of text.matchAll(MOCK)) {
    const spec = match[2] ?? match[4];
    const pos = match.index + match[0].lastIndexOf(spec);
    found.push({ spec, pos, end: pos + spec.length, mock: true });
  }
  const edits = [];
  for (const ref of found) {
    if (!ref.spec.startsWith(".") && !ref.spec.startsWith("@/")) continue;
    if (text.slice(ref.pos, ref.end) !== ref.spec) throw new Error(`Position mismatch in ${file} for ${ref.spec}`);
    const resolved = resolve(file, ref.spec);
    if (!resolved) {
      const stem = path.basename(ref.spec).replace(SOURCE, "");
      if ([...newPath.keys()].some((moved) => path.basename(moved).replace(SOURCE, "") === stem)) report.unresolved.push(`${path.relative(repo, file)}: ${ref.spec}`);
      continue;
    }
    const target = newPath.get(resolved.target) ?? resolved.target;
    if (target === resolved.target && destination === file) continue;
    if (packageOf(file) !== packageOf(resolved.target) && newPath.has(resolved.target)) report.unresolved.push(`cross-package: ${path.relative(repo, file)} -> ${ref.spec}`);
    const replacement = specifierFor(destination, target, resolved.ending, ref.spec);
    if (replacement !== ref.spec) edits.push({ ...ref, replacement });
  }
  if (edits.length === 0) continue;
  let next = text;
  for (const edit of edits.sort((a, b) => b.pos - a.pos)) next = next.slice(0, edit.pos) + edit.replacement + next.slice(edit.end);
  written.set(file, next);
  report.filesEdited++;
  report.specifiersRewritten += edits.filter((edit) => !edit.mock).length;
  report.mocksRewritten += edits.filter((edit) => edit.mock).length;
}

console.log(JSON.stringify({ ...report, dry }, null, 1));
if (dry) {
  for (const [file, next] of written) {
    const before = fs.readFileSync(file, "utf8").split("\n");
    const after = next.split("\n");
    for (let i = 0; i < before.length; i++) if (before[i] !== after[i]) console.log(`${path.relative(repo, file)}:${i + 1}: ${after[i].trim()}`);
  }
  process.exit(0);
}
for (const [file, next] of written) fs.writeFileSync(file, next);
for (const [from, to] of newPath) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  execFileSync("git", ["mv", path.relative(repo, from), path.relative(repo, to)], { cwd: repo });
}
