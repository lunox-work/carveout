/**
 * What is inside a file, from its syntax alone: its top-level units, which
 * of them use which, and the findings that follow from that. A unit is one
 * top-level statement that is not an import: a function, a class, a value,
 * a type, a re-export or a bare statement.
 *
 * The split of a large file is computed here and applied nowhere. Groups
 * come from importers: names that some importer takes together stay
 * together. Each group takes the units its exports reach inside the file.
 * A unit reached from two groups is shared and stays where it is, so a part
 * that moves out is used by nothing that stays, and the new file imports
 * from the old one, never the reverse.
 */

import ts from "typescript";
import { LARGE_FILE_LINES } from "./model.js";

/** A function this long, outside a function that is itself this long, is a giant. */
export const GIANT_FUNCTION_LINES = 200;
/** A function this branchy on its own, whatever its length, is a giant. */
export const GIANT_FUNCTION_BRANCHES = 50;
/**
 * A part moved out needs this many units and lines, or this many lines
 * alone, and an importer: smaller, and the split makes ravioli.
 */
const PART_UNITS_MIN = 3;
const PART_LINES_MIN = 60;
const PART_ALONE_LINES_MIN = 150;
const PART_IMPORTERS_MIN = 1;
/** A file whose types and data hold this share of its unit lines is data, whatever its largest unit. */
const DATA_SHARE = 0.8;
/** A function whose string literals and templates hold this share of its lines is data. */
const LITERAL_SHARE = 0.5;
/** A class with this many methods, at least half of them passing to one field, only forwards. */
const FORWARDING_METHODS_MIN = 3;

export type UnitKind =
  | "function"
  | "class"
  | "value"
  | "data"
  | "type"
  | "namespace"
  | "reexport"
  | "statement";

export interface Unit {
  /** Top-level names it declares. */
  readonly names: readonly string[];
  readonly kind: UnitKind;
  /** First and last line, 1-based. */
  readonly start: number;
  readonly end: number;
  /** Indexes of the other units it names. */
  readonly uses: readonly number[];
}

/** The largest unit's kind when it is half the file or more; `units` otherwise. */
export type FileShape = "units" | "function" | "class" | "data" | "other";

export interface GiantFunction {
  readonly name: string;
  readonly line: number;
  readonly lines: number;
  /** One plus each branch in its own body, nested functions left out. */
  readonly branches: number;
  /** Its lines inside functions nested in it, each line once. */
  readonly nested: number;
}

export interface ForwardingClass {
  readonly name: string;
  readonly line: number;
  readonly methods: number;
  /** Methods that only pass their parameters, in order, to a method of `field`. */
  readonly forwarding: number;
  readonly field: string;
}

export interface GiantClass {
  readonly name: string;
  readonly line: number;
  readonly lines: number;
  readonly methods: number;
}

export interface FileSyntax {
  readonly lines: number;
  readonly units: readonly Unit[];
  /** Exported name to the unit that holds it; a name re-exported from elsewhere maps to its re-export unit. */
  readonly exports: ReadonlyMap<string, number>;
  /** `export *` from another module: the names it exports are not all known. */
  readonly exportsAll: boolean;
  readonly shape: FileShape;
  readonly giantFunctions: readonly GiantFunction[];
  readonly forwardingClasses: readonly ForwardingClass[];
  /** The class that is half of a large file, when it is one. */
  readonly giantClass: GiantClass | null;
  /** Every statement is an import or a re-export. */
  readonly onlyReexports: boolean;
}

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

function scriptKind(path: string): ts.ScriptKind {
  if (/\.[cm]?tsx$/.test(path)) return ts.ScriptKind.TSX;
  if (/\.[cm]?jsx$/.test(path)) return ts.ScriptKind.JSX;
  if (/\.[cm]?js$/.test(path)) return ts.ScriptKind.JS;
  return ts.ScriptKind.TS;
}

const hasModifier = (node: ts.Node, kind: ts.SyntaxKind) =>
  ts.canHaveModifiers(node) &&
  (ts.getModifiers(node) ?? []).some((modifier) => modifier.kind === kind);

function bindingNames(name: ts.BindingName, into: string[]): void {
  if (ts.isIdentifier(name)) into.push(name.text);
  else
    for (const element of name.elements)
      if (!ts.isOmittedExpression(element)) bindingNames(element.name, into);
}

/** Looks through `x as T`, `x satisfies T`, parentheses and wrapping calls such as `memo(() => ...)`. */
function unwrap(node: ts.Expression): ts.Expression {
  let at = node;
  for (;;) {
    if (
      ts.isAsExpression(at) ||
      ts.isSatisfiesExpression(at) ||
      ts.isParenthesizedExpression(at) ||
      ts.isNonNullExpression(at)
    )
      at = at.expression;
    else if (ts.isCallExpression(at)) {
      const inner = at.arguments.find(
        (arg) =>
          ts.isArrowFunction(arg) ||
          ts.isFunctionExpression(arg) ||
          ts.isClassExpression(arg) ||
          ts.isObjectLiteralExpression(arg),
      );
      if (inner === undefined) return at;
      at = inner;
    } else return at;
  }
}

function expressionKind(expression: ts.Expression | undefined): UnitKind {
  if (expression === undefined) return "value";
  const inner = unwrap(expression);
  if (ts.isArrowFunction(inner) || ts.isFunctionExpression(inner))
    return "function";
  if (ts.isClassExpression(inner)) return "class";
  if (
    ts.isObjectLiteralExpression(inner) ||
    ts.isArrayLiteralExpression(inner) ||
    ts.isStringLiteralLike(inner) ||
    ts.isTemplateExpression(inner) ||
    ts.isNumericLiteral(inner)
  )
    return "data";
  return "value";
}

/** Identifiers a node names, leaving out property names, member declarations and labels. */
function namesUsed(node: ts.Node, into: Set<string>): void {
  const visit = (at: ts.Node): void => {
    if (ts.isIdentifier(at)) {
      const parent = at.parent;
      const isMemberName =
        parent !== undefined &&
        (((ts.isPropertyAccessExpression(parent) ||
          ts.isQualifiedName(parent)) &&
          (ts.isPropertyAccessExpression(parent)
            ? parent.name === at
            : parent.right === at)) ||
          ((ts.isPropertyAssignment(parent) ||
            ts.isPropertyDeclaration(parent) ||
            ts.isMethodDeclaration(parent) ||
            ts.isPropertySignature(parent) ||
            ts.isMethodSignature(parent) ||
            ts.isGetAccessor(parent) ||
            ts.isSetAccessor(parent) ||
            ts.isEnumMember(parent)) &&
            parent.name === at) ||
          (ts.isLabeledStatement(parent) && parent.label === at) ||
          ((ts.isBreakStatement(parent) || ts.isContinueStatement(parent)) &&
            parent.label === at) ||
          (ts.isJsxAttribute(parent) && parent.name === at));
      if (!isMemberName) into.add(at.text);
      return;
    }
    if (ts.isShorthandPropertyAssignment(at)) into.add(at.name.text);
    ts.forEachChild(at, visit);
  };
  visit(node);
}

const isFunctionLike = (node: ts.Node): node is ts.FunctionLikeDeclaration =>
  ts.isFunctionDeclaration(node) ||
  ts.isMethodDeclaration(node) ||
  ts.isArrowFunction(node) ||
  ts.isFunctionExpression(node) ||
  ts.isConstructorDeclaration(node) ||
  ts.isGetAccessor(node) ||
  ts.isSetAccessor(node);

/** One plus each branch in a function's own body. */
function branchesOf(fn: ts.FunctionLikeDeclaration): number {
  let count = 1;
  const visit = (node: ts.Node): void => {
    if (node !== fn && isFunctionLike(node)) return;
    switch (node.kind) {
      case ts.SyntaxKind.IfStatement:
      case ts.SyntaxKind.ForStatement:
      case ts.SyntaxKind.ForInStatement:
      case ts.SyntaxKind.ForOfStatement:
      case ts.SyntaxKind.WhileStatement:
      case ts.SyntaxKind.DoStatement:
      case ts.SyntaxKind.CaseClause:
      case ts.SyntaxKind.CatchClause:
      case ts.SyntaxKind.ConditionalExpression:
        count++;
        break;
      case ts.SyntaxKind.BinaryExpression: {
        const operator = (node as ts.BinaryExpression).operatorToken.kind;
        if (
          operator === ts.SyntaxKind.AmpersandAmpersandToken ||
          operator === ts.SyntaxKind.BarBarToken ||
          operator === ts.SyntaxKind.QuestionQuestionToken
        )
          count++;
        break;
      }
    }
    ts.forEachChild(node, visit);
  };
  if (fn.body !== undefined) visit(fn.body);
  return count;
}

function functionName(fn: ts.FunctionLikeDeclaration): string {
  const owner = (node: ts.Node): string | null => {
    for (let at = node.parent; at !== undefined; at = at.parent)
      if (
        (ts.isClassDeclaration(at) || ts.isClassExpression(at)) &&
        at.name !== undefined
      )
        return at.name.text;
    return null;
  };
  if (ts.isConstructorDeclaration(fn))
    return `${owner(fn) ?? "<class>"}.constructor`;
  if (
    ts.isMethodDeclaration(fn) ||
    ts.isGetAccessor(fn) ||
    ts.isSetAccessor(fn)
  ) {
    const name =
      ts.isIdentifier(fn.name) || ts.isPrivateIdentifier(fn.name)
        ? fn.name.text
        : fn.name.getText();
    const cls = owner(fn);
    return cls === null ? name : `${cls}.${name}`;
  }
  if (fn.name !== undefined && ts.isIdentifier(fn.name)) return fn.name.text;
  const parent = fn.parent;
  if (ts.isVariableDeclaration(parent) && ts.isIdentifier(parent.name))
    return parent.name.text;
  if (
    (ts.isPropertyAssignment(parent) || ts.isPropertyDeclaration(parent)) &&
    ts.isIdentifier(parent.name)
  )
    return parent.name.text;
  if (ts.isCallExpression(parent)) {
    const callee = parent.expression;
    const called = ts.isIdentifier(callee)
      ? callee.text
      : ts.isPropertyAccessExpression(callee)
        ? callee.name.text
        : "call";
    // `const X = memo(() => ...)` is X.
    const holder = parent.parent;
    if (ts.isVariableDeclaration(holder) && ts.isIdentifier(holder.name))
      return holder.name.text;
    return `${called}(…)`;
  }
  if (ts.isExportAssignment(parent)) return "default";
  return "<anonymous>";
}

/** The field a method passes all its parameters to, in order, doing nothing else. */
function forwardsTo(method: ts.MethodDeclaration): string | null {
  const body = method.body;
  if (
    method.parameters.length === 0 ||
    body === undefined ||
    body.statements.length !== 1
  )
    return null;
  const only = body.statements[0] as ts.Statement;
  let call: ts.Expression | undefined =
    ts.isReturnStatement(only) || ts.isExpressionStatement(only)
      ? only.expression
      : undefined;
  while (
    call !== undefined &&
    (ts.isAwaitExpression(call) || ts.isParenthesizedExpression(call))
  )
    call = call.expression;
  if (
    call === undefined ||
    !ts.isCallExpression(call) ||
    call.arguments.length !== method.parameters.length
  )
    return null;
  const args = call.arguments;
  const same = method.parameters.every((param, i) => {
    const arg = args[i];
    return (
      ts.isIdentifier(param.name) &&
      arg !== undefined &&
      ts.isIdentifier(arg) &&
      arg.text === param.name.text
    );
  });
  const callee = call.expression;
  if (
    !same ||
    !ts.isPropertyAccessExpression(callee) ||
    !ts.isPropertyAccessExpression(callee.expression)
  )
    return null;
  return callee.expression.expression.kind === ts.SyntaxKind.ThisKeyword
    ? callee.expression.name.text
    : null;
}

/** Reads one file's syntax. Pure: no file system, no program. */
export function readSyntax(path: string, text: string): FileSyntax {
  const source = ts.createSourceFile(
    path,
    text,
    ts.ScriptTarget.Latest,
    true,
    scriptKind(path),
  );
  const lineOf = (pos: number) =>
    source.getLineAndCharacterOfPosition(pos).line + 1;
  const lines =
    text.length === 0
      ? 0
      : text.split("\n").length - (text.endsWith("\n") ? 1 : 0);

  const raw: {
    node: ts.Statement;
    names: string[];
    kind: UnitKind;
    exported: string[];
  }[] = [];
  const localExports: [string, string][] = [];
  let exportsAll = false;
  let onlyReexports = source.statements.length > 0;
  for (const statement of source.statements) {
    if (
      ts.isImportDeclaration(statement) ||
      ts.isImportEqualsDeclaration(statement)
    )
      continue;
    if (
      ts.isExportDeclaration(statement) &&
      statement.moduleSpecifier === undefined
    ) {
      // `export { a, b as c }`: names for units declared elsewhere in the file.
      onlyReexports = false;
      const clause = statement.exportClause;
      if (clause !== undefined && ts.isNamedExports(clause))
        for (const element of clause.elements)
          localExports.push([
            element.name.text,
            (element.propertyName ?? element.name).text,
          ]);
      continue;
    }
    if (
      ts.isExportAssignment(statement) &&
      ts.isIdentifier(statement.expression)
    ) {
      onlyReexports = false;
      localExports.push([
        statement.isExportEquals ? "export=" : "default",
        statement.expression.text,
      ]);
      continue;
    }
    if (ts.isExportDeclaration(statement)) {
      const clause = statement.exportClause;
      const exported: string[] = [];
      if (clause === undefined) exportsAll = true;
      else if (ts.isNamespaceExport(clause)) exported.push(clause.name.text);
      else
        for (const element of clause.elements) exported.push(element.name.text);
      raw.push({ node: statement, names: [], kind: "reexport", exported });
      continue;
    }
    onlyReexports = false;
    const isExported = hasModifier(statement, ts.SyntaxKind.ExportKeyword);
    const isDefault = hasModifier(statement, ts.SyntaxKind.DefaultKeyword);
    const names: string[] = [];
    let kind: UnitKind = "statement";
    if (ts.isFunctionDeclaration(statement)) {
      kind = "function";
      if (statement.name !== undefined) names.push(statement.name.text);
    } else if (ts.isClassDeclaration(statement)) {
      kind = "class";
      if (statement.name !== undefined) names.push(statement.name.text);
    } else if (
      ts.isInterfaceDeclaration(statement) ||
      ts.isTypeAliasDeclaration(statement)
    ) {
      kind = "type";
      names.push(statement.name.text);
    } else if (ts.isEnumDeclaration(statement)) {
      kind = "data";
      names.push(statement.name.text);
    } else if (ts.isModuleDeclaration(statement)) {
      kind = "namespace";
      if (ts.isIdentifier(statement.name)) names.push(statement.name.text);
    } else if (ts.isVariableStatement(statement)) {
      const declarations = statement.declarationList.declarations;
      for (const declaration of declarations)
        bindingNames(declaration.name, names);
      kind =
        declarations.length === 1
          ? expressionKind(
              (declarations[0] as ts.VariableDeclaration).initializer,
            )
          : "value";
    } else if (ts.isExportAssignment(statement)) {
      kind = expressionKind(statement.expression);
      raw.push({
        node: statement,
        names: [],
        kind,
        exported: [statement.isExportEquals ? "export=" : "default"],
      });
      continue;
    }
    const exported = !isExported ? [] : isDefault ? ["default"] : [...names];
    raw.push({ node: statement, names, kind, exported });
  }

  const unitOfName = new Map<string, number>();
  raw.forEach((unit, at) => {
    for (const name of unit.names)
      if (!unitOfName.has(name)) unitOfName.set(name, at);
  });
  const units: Unit[] = raw.map((unit, at) => {
    const used = new Set<string>();
    namesUsed(unit.node, used);
    const uses = new Set<number>();
    for (const name of used) {
      const target = unitOfName.get(name);
      if (target !== undefined && target !== at && !unit.names.includes(name))
        uses.add(target);
    }
    return {
      names: unit.names,
      kind: unit.kind,
      start: lineOf(unit.node.getStart(source)),
      end: lineOf(unit.node.end),
      uses: [...uses].sort((a, b) => a - b),
    };
  });
  const exports = new Map<string, number>();
  raw.forEach((unit, at) => {
    for (const name of unit.exported) exports.set(name, at);
  });
  for (const [exported, local] of localExports) {
    const at = unitOfName.get(local);
    if (at !== undefined) exports.set(exported, at);
  }

  const span = (unit: Unit) => unit.end - unit.start + 1;
  let largest: number | null = null;
  units.forEach((unit, at) => {
    if (largest === null || span(unit) > span(units[largest] as Unit))
      largest = at;
  });
  let shape: FileShape = "units";
  let giantClass: GiantClass | null = null;
  const unitLines = units.reduce((sum, unit) => sum + span(unit), 0);
  const dataLines = units
    .filter((unit) => unit.kind === "type" || unit.kind === "data")
    .reduce((sum, unit) => sum + span(unit), 0);
  if (unitLines > 0 && dataLines >= unitLines * DATA_SHARE) shape = "data";
  else if (largest !== null && span(units[largest] as Unit) * 2 >= lines) {
    const kind = (units[largest] as Unit).kind;
    shape =
      kind === "function"
        ? "function"
        : kind === "class"
          ? "class"
          : kind === "data" || kind === "type"
            ? "data"
            : "other";
    if (kind === "class" && lines >= LARGE_FILE_LINES) {
      const node = raw[largest]?.node as ts.Node;
      let cls: ts.ClassLikeDeclaration | undefined;
      const find = (at: ts.Node): void => {
        if (
          cls === undefined &&
          (ts.isClassDeclaration(at) || ts.isClassExpression(at))
        )
          cls = at;
        else if (cls === undefined) ts.forEachChild(at, find);
      };
      find(node);
      if (cls !== undefined)
        giantClass = {
          name:
            cls.name?.text ?? (units[largest] as Unit).names[0] ?? "default",
          line: lineOf(cls.getStart(source)),
          lines: lineOf(cls.end) - lineOf(cls.getStart(source)) + 1,
          methods: cls.members.filter(
            (member) => isFunctionLike(member) && member.body !== undefined,
          ).length,
        };
    }
  }

  const giantFunctions: GiantFunction[] = [];
  const forwardingClasses: ForwardingClass[] = [];
  const visit = (node: ts.Node, insideLong: boolean): void => {
    let long = insideLong;
    if (isFunctionLike(node) && node.body !== undefined) {
      const start = lineOf(node.getStart(source));
      const length = lineOf(node.end) - start + 1;
      const branches = branchesOf(node);
      const isLong = length >= GIANT_FUNCTION_LINES;
      const isData = literalLines(node) >= length * LITERAL_SHARE;
      if (
        !isData &&
        ((isLong && !insideLong) || branches >= GIANT_FUNCTION_BRANCHES)
      )
        giantFunctions.push({
          name: functionName(node),
          line: start,
          lines: length,
          branches,
          nested: nestedLines(node),
        });
      long ||= isLong && !isData;
    }
    if (ts.isClassDeclaration(node) || ts.isClassExpression(node)) {
      const methods = node.members.filter(
        (member): member is ts.MethodDeclaration =>
          ts.isMethodDeclaration(member) && member.body !== undefined,
      );
      const counts = new Map<string, number>();
      for (const method of methods) {
        const field = forwardsTo(method);
        if (field !== null) counts.set(field, (counts.get(field) ?? 0) + 1);
      }
      const top = [...counts].sort(
        (a, b) => b[1] - a[1] || compare(a[0], b[0]),
      )[0];
      if (
        methods.length >= FORWARDING_METHODS_MIN &&
        top !== undefined &&
        top[1] * 2 >= methods.length
      )
        forwardingClasses.push({
          name: node.name?.text ?? "<class>",
          line: lineOf(node.getStart(source)),
          methods: methods.length,
          forwarding: top[1],
          field: top[0],
        });
    }
    ts.forEachChild(node, (child) => visit(child, long));
  };
  /** Lines a function spends in string literals and templates. */
  function literalLines(fn: ts.FunctionLikeDeclaration): number {
    let total = 0;
    const walk = (node: ts.Node): void => {
      if (ts.isStringLiteralLike(node) || ts.isTemplateExpression(node)) {
        total += lineOf(node.end) - lineOf(node.getStart(source)) + 1;
        return;
      }
      ts.forEachChild(node, walk);
    };
    if (fn.body !== undefined) walk(fn.body);
    return total;
  }
  /** Lines of a function inside the functions nested in it, outermost nested ones only. */
  function nestedLines(fn: ts.FunctionLikeDeclaration): number {
    let total = 0;
    const walk = (node: ts.Node): void => {
      if (node !== fn && isFunctionLike(node)) {
        total += lineOf(node.end) - lineOf(node.getStart(source)) + 1;
        return;
      }
      ts.forEachChild(node, walk);
    };
    if (fn.body !== undefined) walk(fn.body);
    return total;
  }

  visit(source, false);

  return {
    lines,
    units,
    exports,
    exportsAll,
    shape,
    giantFunctions,
    forwardingClasses,
    giantClass,
    onlyReexports,
  };
}

/** Units that can leave the file together, for a new one beside it. */
export interface SplitPart {
  /** The exported names it takes, sorted. */
  readonly exports: readonly string[];
  /** Indexes into the file's units, in file order. */
  readonly units: readonly number[];
  readonly lines: number;
  /** Importers that take some of its names, so change to the new file for them. */
  readonly importers: number;
  /** Units that stay and that it uses, so it imports them from the old file. */
  readonly usesLeft: number;
}

/** What a large file of many units can lose. */
export interface SplitOf {
  /**
   * The parts its importers separate (Tier A): names no importer takes
   * together, each part big enough and used enough for a file. Empty when
   * the importers do not separate it.
   */
  readonly parts: readonly SplitPart[];
  /**
   * Each export that could leave alone, with the units only it uses
   * (Tier B): which go together is for a model to say, and the result is
   * checked with `checkSplit`.
   */
  readonly pieces: readonly SplitPart[];
  /** Why there are no parts, when there are none. */
  readonly reason: NoSplit | null;
}

/** Why a file has no parts, when it was considered. */
export type NoSplit =
  | "shape"
  | "whole-module importer"
  | "export *"
  | "one group"
  | "no part big enough";

/** An importer as the split reads it: the names it takes, or null for the whole module. */
export type Taken = readonly string[] | null;

function closureOf(
  units: readonly Unit[],
  roots: Iterable<number>,
): Set<number> {
  const seen = new Set<number>();
  const stack = [...roots];
  while (stack.length > 0) {
    const at = stack.pop() as number;
    if (seen.has(at)) continue;
    seen.add(at);
    for (const next of (units[at] as Unit).uses) stack.push(next);
  }
  return seen;
}

/**
 * Units each group of exports could take with it. A unit reached from two
 * groups, or from what stays (bare statements, re-exports, units no export
 * reaches, and the `stay` group), is not taken.
 */
function partsOf(
  syntax: FileSyntax,
  groups: readonly (readonly string[])[],
  stayGroups: readonly number[],
  importers: readonly Taken[],
): (SplitPart | null)[] {
  const { units } = syntax;
  const span = (at: number) =>
    (units[at] as Unit).end - (units[at] as Unit).start + 1;
  const rootsOf = (names: readonly string[]) =>
    names.map((name) => syntax.exports.get(name) as number);
  const reach = groups.map((names) => closureOf(units, rootsOf(names)));
  const owners = units.map((_, at) =>
    reach.reduce((n, set) => n + (set.has(at) ? 1 : 0), 0),
  );
  const stayRoots = stayGroups.flatMap((group) =>
    rootsOf(groups[group] as string[]),
  );
  units.forEach((unit, at) => {
    if (
      owners[at] === 0 ||
      unit.kind === "reexport" ||
      unit.kind === "statement"
    )
      stayRoots.push(at);
  });
  const stays = closureOf(units, stayRoots);
  return groups.map((names, group) => {
    if (stayGroups.includes(group)) return null;
    const own = [...(reach[group] as Set<number>)]
      .filter(
        (at) =>
          !stays.has(at) &&
          owners[at] === 1 &&
          (units[at] as Unit).kind !== "reexport",
      )
      .sort((a, b) => a - b);
    const exports = names.filter((name) =>
      own.includes(syntax.exports.get(name) as number),
    );
    if (exports.length === 0) return null;
    const usesLeft = new Set(
      own
        .flatMap((at) => (units[at] as Unit).uses)
        .filter((at) => !own.includes(at)),
    ).size;
    const taking = importers.filter(
      (taken) => taken !== null && taken.some((name) => exports.includes(name)),
    ).length;
    return {
      exports,
      units: own,
      lines: own.reduce((sum, at) => sum + span(at), 0),
      importers: taking,
      usesLeft,
    };
  });
}

const bigEnough = (part: SplitPart) =>
  part.importers >= PART_IMPORTERS_MIN &&
  ((part.units.length >= PART_UNITS_MIN && part.lines >= PART_LINES_MIN) ||
    part.lines >= PART_ALONE_LINES_MIN);

/**
 * What a file can lose, from the names its importers take. Importers that
 * take the whole module (a side-effect import, `import()`, a namespace used
 * as a value) rule out every part: they would lose names that leave.
 */
export function splitOf(
  syntax: FileSyntax,
  importers: readonly Taken[],
): SplitOf {
  const none = (
    reason: NoSplit,
    pieces: readonly SplitPart[] = [],
  ): SplitOf => ({ parts: [], pieces, reason });
  if (syntax.shape !== "units") return none("shape");
  if (syntax.exportsAll) return none("export *");
  if (importers.some((names) => names === null))
    return none("whole-module importer");

  // Each exported unit alone: the pieces a model may group.
  const byUnit = new Map<number, string[]>();
  for (const [name, at] of syntax.exports)
    if ((syntax.units[at] as Unit).kind !== "reexport")
      byUnit.set(at, [...(byUnit.get(at) ?? []), name]);
  const single = [...byUnit.values()]
    .map((names) => names.sort(compare))
    .sort((a, b) => compare(a[0] as string, b[0] as string));
  const pieces = partsOf(syntax, single, [], importers).filter(
    (part): part is SplitPart => part !== null,
  );

  // Names taken together by one importer are one group, by union-find.
  const parent = new Map<string, string>();
  const find = (name: string): string => {
    let at = name;
    while (parent.get(at) !== at) at = parent.get(at) as string;
    parent.set(name, at);
    return at;
  };
  for (const names of importers as readonly (readonly string[])[]) {
    const known = names.filter((name) => syntax.exports.has(name));
    for (const name of known) if (!parent.has(name)) parent.set(name, name);
    const first = known[0];
    if (first !== undefined)
      for (const name of known) parent.set(find(name), find(first));
  }
  const byRoot = new Map<string, string[]>();
  for (const name of parent.keys())
    byRoot.set(find(name), [...(byRoot.get(find(name)) ?? []), name]);
  const groups = [...byRoot.values()]
    .map((names) => names.sort(compare))
    .sort((a, b) => compare(a[0] as string, b[0] as string));
  if (groups.length < 2) return none("one group", pieces);

  // The group that reaches the most lines stays.
  const units = syntax.units;
  const reachLines = groups.map((names) =>
    [
      ...closureOf(
        units,
        names.map((name) => syntax.exports.get(name) as number),
      ),
    ].reduce(
      (sum, at) =>
        sum + (units[at] as Unit).end - (units[at] as Unit).start + 1,
      0,
    ),
  );
  const kept = reachLines.indexOf(Math.max(...reachLines));
  const parts = partsOf(syntax, groups, [kept], importers).filter(
    (part): part is SplitPart => part !== null && bigEnough(part),
  );
  if (parts.length === 0) return none("no part big enough", pieces);
  return { parts, pieces, reason: null };
}

/**
 * Checks a grouping a model proposes: each group of exported names leaves
 * together, and what the groups reach that something staying also reaches
 * stays. Returns the parts, with an empty list of units for a group that
 * could take nothing.
 */
export function checkSplit(
  syntax: FileSyntax,
  groups: readonly (readonly string[])[],
  importers: readonly Taken[],
): SplitPart[] {
  const known = groups.map((names) =>
    names.filter((name) => syntax.exports.has(name)),
  );
  return partsOf(syntax, known, [], importers).map(
    (part, at) =>
      part ?? {
        exports: known[at] as string[],
        units: [],
        lines: 0,
        importers: 0,
        usesLeft: 0,
      },
  );
}
