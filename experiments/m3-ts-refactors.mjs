// Phase 3 step 5 in PLAN-modules.md: can TypeScript's own refactorings make
// Tier B edits fast enough when the language service holds one file? Phase 2
// found a whole-program rename never finished on sandbox-factory's web app.
//
//   node experiments/m3-ts-refactors.mjs <repo> <seams.json> [limit]
//
// For each giant function in `seams.findings` (up to `limit`, default 10) it
// asks for "Extract to function in module scope" over the largest statement
// of the function's body, applies the edits in memory, and compares the
// file's syntax and semantic diagnostics before and after, in the same
// one-file program. For each `split-file` part it asks for "Move to a new
// file" over the part's first unit. Nothing is written to the repository.
//
// The host: the one file, the default lib files read from the TypeScript
// install, and nothing else. Imports of other files do not resolve, so their
// names are `any` and an error about them is in both counts.

import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const [repoArg, seamsArg, limitArg] = process.argv.slice(2);
if (!repoArg || !seamsArg) {
  console.error("usage: m3-ts-refactors.mjs <repo> <seams.json> [limit]");
  process.exit(2);
}
const repo = path.resolve(repoArg);
const seams = JSON.parse(fs.readFileSync(seamsArg, "utf8"));
const limit = Number(limitArg ?? 10);
const libDir = path.dirname(ts.getDefaultLibFilePath({}));
// New files need `allowTextChangesInNewFiles`; reasons for a refusal need the other.
const PREFERENCES = {
  allowTextChangesInNewFiles: true,
  provideRefactorNotApplicableReason: true,
};

function serviceFor(file, text) {
  const files = new Map([[file, { text, version: 0 }]]);
  const options = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    jsx: ts.JsxEmit.ReactJSX,
    strict: true,
    skipLibCheck: true,
    allowJs: true,
    noEmit: true,
  };
  const host = {
    getCompilationSettings: () => options,
    getScriptFileNames: () => [...files.keys()],
    getScriptVersion: (name) => String(files.get(name)?.version ?? 0),
    getScriptSnapshot: (name) => {
      const held = files.get(name);
      if (held) return ts.ScriptSnapshot.fromString(held.text);
      if (name.startsWith(libDir) && fs.existsSync(name))
        return ts.ScriptSnapshot.fromString(fs.readFileSync(name, "utf8"));
      return undefined;
    },
    getCurrentDirectory: () => path.dirname(file),
    getDefaultLibFileName: (o) => ts.getDefaultLibFilePath(o),
    fileExists: (name) =>
      files.has(name) || (name.startsWith(libDir) && fs.existsSync(name)),
    readFile: (name) =>
      files.get(name)?.text ??
      (name.startsWith(libDir) ? fs.readFileSync(name, "utf8") : undefined),
    directoryExists: (dir) =>
      dir === libDir || path.dirname(file).startsWith(dir),
    getDirectories: () => [],
  };
  const service = ts.createLanguageService(host, ts.createDocumentRegistry());
  return {
    service,
    set(text2) {
      const held = files.get(file);
      files.set(file, { text: text2, version: held.version + 1 });
    },
  };
}

const diagnostics = (service, file) =>
  service.getSyntacticDiagnostics(file).length * 1000 +
  service.getSemanticDiagnostics(file).length;
const syntaxErrors = (service, file) =>
  service.getSyntacticDiagnostics(file).length;

function applyEdits(text, edits) {
  let out = text;
  for (const edit of [...edits].sort((a, b) => b.span.start - a.span.start))
    out =
      out.slice(0, edit.span.start) +
      edit.newText +
      out.slice(edit.span.start + edit.span.length);
  return out;
}

/** The largest statement of the function body that starts at `line`. */
function largestStatement(source, line) {
  let found;
  const visit = (node) => {
    if (found) return;
    const isFn =
      ts.isFunctionDeclaration(node) ||
      ts.isMethodDeclaration(node) ||
      ts.isArrowFunction(node) ||
      ts.isFunctionExpression(node) ||
      ts.isConstructorDeclaration(node);
    if (
      isFn &&
      node.body &&
      ts.isBlock(node.body) &&
      source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1 ===
        line
    )
      found = node;
    else ts.forEachChild(node, visit);
  };
  visit(source);
  if (!found) return undefined;
  const span = (s) =>
    source.getLineAndCharacterOfPosition(s.end).line -
    source.getLineAndCharacterOfPosition(s.getStart(source)).line;
  // Return statements cannot leave; the rest can.
  const candidates = found.body.statements.filter(
    (s) => !ts.isReturnStatement(s),
  );
  return candidates.sort((a, b) => span(b) - span(a))[0];
}

const results = [];
const giants = seams.findings
  .filter((f) => f.kind === "giant-function")
  .slice(0, limit);
for (const finding of giants) {
  const file = path.join(repo, finding.path);
  const text = fs.readFileSync(file, "utf8");
  const { service, set } = serviceFor(file, text);
  const t0 = performance.now();
  const before = diagnostics(service, file);
  const beforeMessages = service
    .getSemanticDiagnostics(file)
    .map((d) => ts.flattenDiagnosticMessageText(d.messageText, " "));
  const loadMs = performance.now() - t0;
  const source = service.getProgram().getSourceFile(file);
  const statement = largestStatement(source, finding.line);
  const row = {
    kind: "extract",
    where: `${finding.path}:${finding.line} ${finding.name}`,
    loadMs: Math.round(loadMs),
  };
  if (!statement) {
    results.push({ ...row, outcome: "no statement to extract" });
    continue;
  }
  const range = { pos: statement.getStart(source), end: statement.end };
  row.lines =
    source.getLineAndCharacterOfPosition(range.end).line -
    source.getLineAndCharacterOfPosition(range.pos).line +
    1;
  const t1 = performance.now();
  const refactors = service.getApplicableRefactors(
    file,
    range,
    PREFERENCES,
    undefined,
    undefined,
  );
  const extract = refactors.find((r) => r.name === "Extract Symbol");
  const action = extract?.actions
    .filter(
      (a) => a.name.startsWith("function_scope_") && !a.notApplicableReason,
    )
    .at(-1);
  if (!action) {
    const reasons =
      extract?.actions.map((a) => a.notApplicableReason).filter(Boolean) ?? [];
    results.push({
      ...row,
      outcome: `not offered${reasons.length ? `: ${reasons[0]}` : ""}`,
      askMs: Math.round(performance.now() - t1),
    });
    continue;
  }
  const edits = service.getEditsForRefactor(
    file,
    {},
    range,
    "Extract Symbol",
    action.name,
    PREFERENCES,
  );
  const askMs = Math.round(performance.now() - t1);
  const changes =
    edits?.edits
      .filter((e) => e.fileName === file)
      .flatMap((e) => e.textChanges) ?? [];
  const next = applyEdits(text, changes);
  set(next);
  const after = diagnostics(service, file);
  // Messages by count: an extract can repeat one that was there already.
  const left = new Map();
  for (const m of beforeMessages) left.set(m, (left.get(m) ?? 0) + 1);
  const added = [];
  for (const m of service
    .getSemanticDiagnostics(file)
    .map((d) => ts.flattenDiagnosticMessageText(d.messageText, " "))) {
    if ((left.get(m) ?? 0) > 0) left.set(m, left.get(m) - 1);
    else added.push(m);
  }
  results.push({
    ...row,
    added: added.slice(0, 3),
    outcome:
      syntaxErrors(service, file) > 0
        ? "syntax broken"
        : after <= before
          ? "clean"
          : `+${after - before} diagnostics`,
    action: action.description,
    askMs,
    diagnosticsBefore: before,
    diagnosticsAfter: after,
  });
}

for (const finding of seams.findings.filter((f) => f.kind === "split-file")) {
  const file = path.join(repo, finding.path);
  const text = fs.readFileSync(file, "utf8");
  const { service } = serviceFor(file, text);
  const source = service.getProgram().getSourceFile(file);
  for (const part of finding.parts) {
    const name = part.exports[0];
    const statement = source.statements.find((s) =>
      ts.isFunctionDeclaration(s) || ts.isClassDeclaration(s)
        ? s.name?.text === name
        : ts.isVariableStatement(s) &&
          s.declarationList.declarations.some(
            (d) => ts.isIdentifier(d.name) && d.name.text === name,
          ),
    );
    const row = { kind: "move", where: `${finding.path} ${name}` };
    if (!statement) {
      results.push({ ...row, outcome: "unit not found" });
      continue;
    }
    const range = { pos: statement.getStart(source), end: statement.end };
    const t1 = performance.now();
    const refactors = service.getApplicableRefactors(
      file,
      range,
      PREFERENCES,
      undefined,
      undefined,
    );
    const move = refactors.find((r) => r.name === "Move to a new file");
    if (!move) {
      results.push({
        ...row,
        outcome: "not offered",
        askMs: Math.round(performance.now() - t1),
      });
      continue;
    }
    const edits = service.getEditsForRefactor(
      file,
      {},
      range,
      move.name,
      move.actions[0].name,
      PREFERENCES,
    );
    const created =
      edits?.edits
        .filter((e) => e.isNewFile)
        .map((e) => path.relative(repo, e.fileName)) ?? [];
    results.push({
      ...row,
      outcome: created.length ? "edits given" : "no new file",
      newFiles: created,
      filesEdited: edits?.edits.length ?? 0,
      askMs: Math.round(performance.now() - t1),
    });
  }
}

console.log(JSON.stringify(results, null, 1));
