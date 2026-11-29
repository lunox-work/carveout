// The exploratory survey behind "The wider aim: survey of the ten" in
// PLAN-modules.md: which kinds of mess each repository has. Not a registered
// run. Throwaway: the shape rule and the forwarding rule move into
// `src/seams/` in Phase 3.
//
//   node experiments/m2-mess-survey.mjs <clones> <fallow-json> <seams-json>
//
// <clones> holds one checkout per repository. The other two folders hold one
// `<same name>.json` per checkout: `fallow --format json --quiet` (3.43.0, no
// configuration) and `carveout seams --json`.
//
// Source files only. A unit is a top-level statement that is not an import.
// A large file is "one unit" when its largest unit is half its lines or more.
// A forwarding class has three or more methods and at least half of them only
// pass their own parameters, in order, to a method of one field.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const [clones, fallowDir, seamsDir] = process.argv.slice(2);
if (!clones || !fallowDir || !seamsDir) {
  console.error(
    "usage: m2-mess-survey.mjs <clones> <fallow-json> <seams-json>",
  );
  process.exit(2);
}

const NOT_SOURCE =
  /(^|\/)(tests?|__tests__|__mocks__|e2e|fixtures?|benchmarks?|examples?|docs?|scripts)\/|\.(test|spec|bench|stories)\.[cm]?[jt]sx?$|\.d\.[cm]?ts$/;
const isSource = (file) => !NOT_SOURCE.test(file);
const LARGE = 400;

/** The field a method forwards to, when it does nothing else. */
function forwardsTo(method) {
  if (
    method.parameters.length === 0 ||
    !method.body ||
    method.body.statements.length !== 1
  )
    return undefined;
  const only = method.body.statements[0];
  let call =
    ts.isReturnStatement(only) || ts.isExpressionStatement(only)
      ? only.expression
      : undefined;
  while (
    call &&
    (ts.isAwaitExpression(call) || ts.isParenthesizedExpression(call))
  )
    call = call.expression;
  if (
    !call ||
    !ts.isCallExpression(call) ||
    call.arguments.length !== method.parameters.length
  )
    return undefined;
  const same = method.parameters.every(
    (param, i) =>
      ts.isIdentifier(param.name) &&
      ts.isIdentifier(call.arguments[i]) &&
      call.arguments[i].text === param.name.text,
  );
  const callee = call.expression;
  const onField =
    ts.isPropertyAccessExpression(callee) &&
    ts.isPropertyAccessExpression(callee.expression) &&
    callee.expression.expression.kind === ts.SyntaxKind.ThisKeyword;
  return same && onField ? callee.expression.name.text : undefined;
}

/** What the largest unit of a large file is. */
function kindOf(unit) {
  let node = unit;
  if (ts.isExportAssignment(node)) node = node.expression;
  if (ts.isVariableStatement(node))
    node = node.declarationList.declarations[0].initializer ?? node;
  // Look through wrappers such as `defineComponent(() => ...)` and `x as T`.
  while (
    node &&
    (ts.isCallExpression(node) ||
      ts.isAsExpression(node) ||
      ts.isSatisfiesExpression(node) ||
      ts.isParenthesizedExpression(node))
  ) {
    if (!ts.isCallExpression(node)) node = node.expression;
    else
      node =
        node.arguments.find(
          (arg) =>
            ts.isArrowFunction(arg) ||
            ts.isFunctionExpression(arg) ||
            ts.isObjectLiteralExpression(arg) ||
            ts.isClassExpression(arg),
        ) ?? node.expression;
  }
  if (ts.isClassDeclaration(node) || ts.isClassExpression(node)) return "class";
  if (
    ts.isFunctionDeclaration(node) ||
    ts.isArrowFunction(node) ||
    ts.isFunctionExpression(node)
  )
    return "function";
  const data =
    ts.isObjectLiteralExpression(node) ||
    ts.isArrayLiteralExpression(node) ||
    ts.isStringLiteralLike(node) ||
    ts.isTemplateExpression(node);
  if (
    data ||
    ts.isInterfaceDeclaration(node) ||
    ts.isTypeAliasDeclaration(node) ||
    ts.isEnumDeclaration(node)
  )
    return "data";
  return "other";
}

const rows = [];
for (const name of fs.readdirSync(clones).sort()) {
  const repo = path.join(clones, name);
  const files = execFileSync(
    "git",
    ["ls-files", "*.ts", "*.tsx", "*.mts", "*.cts"],
    { cwd: repo, encoding: "utf8" },
  )
    .split("\n")
    .filter((file) => file && isSource(file));
  const row = {
    repository: name,
    lines: 0,
    largeFiles: 0,
    largeLines: 0,
    oneUnit: 0,
    oneFunction: 0,
    oneClass: 0,
    data: 0,
    other: 0,
    forwardingClasses: 0,
  };
  for (const file of files) {
    const text = fs.readFileSync(path.join(repo, file), "utf8");
    const source = ts.createSourceFile(
      file,
      text,
      ts.ScriptTarget.Latest,
      true,
    );
    const lineOf = (pos) => source.getLineAndCharacterOfPosition(pos).line;
    const span = (node) => lineOf(node.end) - lineOf(node.getStart()) + 1;
    const total = text.split("\n").length;
    row.lines += total;
    if (total >= LARGE) {
      row.largeFiles++;
      row.largeLines += total;
      let largest;
      for (const unit of source.statements)
        if (
          !ts.isImportDeclaration(unit) &&
          (!largest || span(unit) > span(largest))
        )
          largest = unit;
      if (largest && span(largest) * 2 >= total) {
        row.oneUnit++;
        const kind = kindOf(largest);
        row[
          kind === "function"
            ? "oneFunction"
            : kind === "class"
              ? "oneClass"
              : kind
        ]++;
      }
    }
    const visit = (node) => {
      if (ts.isClassDeclaration(node)) {
        const methods = node.members.filter(
          (member) => ts.isMethodDeclaration(member) && member.body,
        );
        const counts = new Map();
        for (const field of methods.map(forwardsTo))
          if (field) counts.set(field, (counts.get(field) ?? 0) + 1);
        if (
          methods.length >= 3 &&
          Math.max(0, ...counts.values()) * 2 >= methods.length
        )
          row.forwardingClasses++;
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }

  const fallow = JSON.parse(
    fs.readFileSync(path.join(fallowDir, `${name}.json`), "utf8"),
  );
  const seams = JSON.parse(
    fs.readFileSync(path.join(seamsDir, `${name}.json`), "utf8"),
  );
  const copies = fallow.dupes.clone_groups
    .map((group) =>
      group.instances.filter((instance) => isSource(instance.file)),
    )
    .filter((instances) => instances.length >= 2);
  const copiedLines = copies.reduce(
    (sum, instances) =>
      sum +
      (instances.length - 1) *
        (instances[0].end_line - instances[0].start_line + 1),
    0,
  );
  rows.push({
    ...row,
    largeLinesPercent: Math.round((100 * row.largeLines) / row.lines),
    functionsCyclomatic50: fallow.health.findings.filter(
      (finding) => isSource(finding.path) && finding.cyclomatic >= 50,
    ).length,
    copyGroups: copies.length,
    copiedPercent: +((100 * copiedLines) / row.lines).toFixed(1),
    unusedExports: [
      ...fallow.check.unused_exports,
      ...fallow.check.unused_types,
    ].filter((finding) => isSource(finding.path)).length,
    unusedFiles: fallow.check.unused_files.filter((finding) =>
      isSource(finding.path),
    ).length,
    fileCycles: fallow.check.summary.circular_dependencies,
    importsClosingACycle: seams.before.backImports.length,
  });
}
console.log(JSON.stringify(rows, null, 1));
