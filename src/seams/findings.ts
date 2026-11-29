/**
 * The findings `seams` lists beside the modules: kinds of mess read from
 * each file's syntax and the import graph, each with where it is, the fix,
 * who may make the fix (its tier) and what the fix would change. Nothing is
 * changed here; a finding is a proposal that can be declined.
 *
 * Tiers, from `PLAN-modules.md`: A, the engine moves or deletes text
 * unchanged; B, a model picks the lines and TypeScript's own refactoring
 * makes the edit; C, a model writes the code.
 */

import { readFileSync } from "node:fs";
import { basename, dirname, extname, join } from "node:path";
import { readDetector, type DetectorFinding } from "./detector.js";
import { crowdedFolders, type FolderGroup } from "./folders.js";
import { LARGE_FILE_LINES, type SourceGraph } from "./model.js";
import {
  readSyntax,
  splitOf,
  type FileShape,
  type FileSyntax,
  type NoSplit,
  type SplitPart,
  type Taken,
  type Unit,
} from "./shape.js";

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
/** A file listed as separable could lose at least this many lines, in two pieces or more. */
const SEPARABLE_LINES_MIN = 120;

export type Tier = "A" | "B" | "C";

export interface SplitFinding {
  readonly kind: "split-file";
  readonly tier: "A";
  readonly path: string;
  readonly lines: number;
  /** Lines the file keeps. */
  readonly linesLeft: number;
  readonly parts: readonly {
    /** The new file beside it; the name is a placeholder to be chosen. */
    readonly file: string;
    readonly exports: readonly string[];
    readonly units: number;
    readonly lines: number;
    readonly importers: number;
    /** Names it would import back from the file it leaves. */
    readonly usesLeft: number;
    /** First and last line (1-based) of each unit it takes, in file order. */
    readonly spans: readonly (readonly [number, number])[];
  }[];
}

/** A large file whose exports could leave one by one, with no grouping its importers give. */
export interface SeparableFileFinding {
  readonly kind: "separable-file";
  readonly tier: "B";
  readonly path: string;
  readonly lines: number;
  /** Lines in pieces other than the largest: what the file could lose. */
  readonly movable: number;
  /** Why its importers do not give the parts. */
  readonly reason: NoSplit;
  readonly pieces: readonly {
    readonly exports: readonly string[];
    readonly units: number;
    readonly lines: number;
    readonly importers: number;
  }[];
}

export interface GiantFunctionFinding {
  readonly kind: "giant-function";
  readonly tier: "B";
  readonly path: string;
  readonly name: string;
  readonly line: number;
  readonly lines: number;
  readonly branches: number;
  /** Its lines inside nested functions: a function that mostly holds others is split by moving them out. */
  readonly nested: number;
}

export interface GiantClassFinding {
  readonly kind: "giant-class";
  readonly tier: "C";
  readonly path: string;
  readonly name: string;
  readonly line: number;
  readonly lines: number;
  readonly methods: number;
}

export interface ForwardingClassFinding {
  readonly kind: "forwarding-class";
  readonly tier: "B";
  readonly path: string;
  readonly name: string;
  readonly line: number;
  readonly methods: number;
  readonly forwarding: number;
  readonly field: string;
}

export interface ReexportChainFinding {
  readonly kind: "reexport-chain";
  readonly tier: "B";
  readonly path: string;
  /** The re-exporting files it forwards from. */
  readonly through: readonly string[];
}

/** Most of a package's source files loose in one folder. */
export interface CrowdedFolderFinding {
  readonly kind: "crowded-folder";
  /** A when the files group by the file that alone leads to them; B when no group is found and grouping is a person's or a model's. */
  readonly tier: "A" | "B";
  /** The folder. */
  readonly path: string;
  readonly files: number;
  readonly packageFiles: number;
  readonly groups: readonly FolderGroup[];
  /** Files still loose after the groups move. */
  readonly left: number;
}

export type Finding =
  | CrowdedFolderFinding
  | DetectorFinding
  | SplitFinding
  | SeparableFileFinding
  | GiantFunctionFinding
  | GiantClassFinding
  | ForwardingClassFinding
  | ReexportChainFinding;

/** The order findings are listed in: how common the kind is in agent-written code, then how safely it is fixed. */
export const FINDING_ORDER: readonly Finding["kind"][] = [
  "giant-function",
  "unused-export",
  "unused-dependency",
  "unused-file",
  "split-file",
  "separable-file",
  "giant-class",
  "crowded-folder",
  "copies",
  "forwarding-class",
  "reexport-chain",
];

/** The repository's mess as numbers, for the whole repository. */
export interface MessNumbers {
  /** Lines inside giant functions, each line counted once. */
  readonly giantFunctionLines: number;
  /** Lines in files of `LARGE_FILE_LINES` or more. */
  readonly largeFileLines: number;
  readonly largeFiles: number;
  /** From the detector's output; null when none was read. */
  readonly unusedExports: number | null;
  readonly unusedFiles: number | null;
  /** Lines past the first copy, in copies a model may merge (Tier B). */
  readonly copiedLines: number | null;
}

export interface Findings {
  readonly findings: readonly Finding[];
  readonly before: MessNumbers;
  /** After every Tier A finding is applied. */
  readonly after: MessNumbers;
  /** Shape of each large file, by path. */
  readonly shapes: ReadonlyMap<string, FileShape>;
  /** Why each large file of many units was not split. */
  readonly unsplit: ReadonlyMap<string, NoSplit>;
}

function kebab(name: string): string {
  return name
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1-$2")
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase();
}

/** The new file a part goes to, beside the old one, not clashing with a file that exists or another part. */
function partFile(
  path: string,
  exports: readonly string[],
  taken: Set<string>,
): string {
  const extension = extname(path);
  const stem = basename(path, extension);
  const first =
    kebab(exports.find((name) => name !== "default") ?? "") || "part";
  // A folder's index names the folder, so a part out of it is named for itself.
  const base = stem === "index" ? first : `${stem}-${first}`;
  let name = base;
  for (
    let n = 2;
    taken.has(join(dirname(path), `${name}${extension}`).split("\\").join("/"));
    n++
  )
    name = `${base}-${n}`;
  const file = join(dirname(path), `${name}${extension}`).split("\\").join("/");
  taken.add(file);
  return file;
}

/** Lines covered by a set of line ranges, each line once. */
function coveredLines(ranges: readonly (readonly [number, number])[]): number {
  const sorted = [...ranges].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let total = 0;
  let end = 0;
  for (const [from, to] of sorted) {
    if (to <= end) continue;
    total += to - Math.max(from - 1, end);
    end = to;
  }
  return total;
}

/** Reads each source file of the graph and lists what it finds, with a detector's output when given. */
export function findMess(
  root: string,
  graph: SourceGraph,
  detector?: unknown,
): Findings {
  const syntaxes: (FileSyntax | null)[] = graph.files.map((file) => {
    try {
      return readSyntax(file.path, readFileSync(join(root, file.path), "utf8"));
    } catch {
      return null;
    }
  });
  // What each importer takes. `export *` passes every name through, so the
  // barrel is not an importer the split reads; named re-exports take their
  // names. An importer whose names are all `import { type A }` is not
  // recorded by name, and is left out too.
  const importersOf: Taken[][] = graph.files.map(() => []);
  const importsOf: number[][] = graph.files.map(() => []);
  for (const link of graph.links) {
    (importsOf[link.from] as number[]).push(link.to);
    if (link.forwards === "*") continue;
    const names =
      link.names === null
        ? null
        : [...new Set([...link.names, ...(link.forwards ?? [])])].sort(compare);
    if (names !== null && names.length === 0) continue;
    (importersOf[link.to] as Taken[]).push(names);
  }
  const taken = new Set(graph.files.map((file) => file.path));

  const findings: Finding[] = [];
  const shapes = new Map<string, FileShape>();
  const unsplit = new Map<string, NoSplit>();
  let giantFunctionLines = 0;
  let largeLinesAfter = 0;
  let largeFilesAfter = 0;
  let largeLinesBefore = 0;
  let largeFilesBefore = 0;
  graph.files.forEach((file, at) => {
    const syntax = syntaxes[at];
    if (syntax === null || syntax === undefined) return;
    const fileRanges: [number, number][] = [];
    for (const fn of syntax.giantFunctions) {
      findings.push({
        kind: "giant-function",
        tier: "B",
        path: file.path,
        ...fn,
      });
      fileRanges.push([fn.line, fn.line + fn.lines - 1]);
    }
    giantFunctionLines += coveredLines(fileRanges);
    for (const cls of syntax.forwardingClasses)
      findings.push({
        kind: "forwarding-class",
        tier: "B",
        path: file.path,
        ...cls,
      });
    if (syntax.onlyReexports) {
      const through = (importsOf[at] as number[])
        .filter((target) => syntaxes[target]?.onlyReexports === true)
        .map((target) => (graph.files[target] as { path: string }).path);
      if (through.length > 0)
        findings.push({
          kind: "reexport-chain",
          tier: "B",
          path: file.path,
          through: through.sort(compare),
        });
    }
    if (syntax.lines < LARGE_FILE_LINES) return;
    largeFilesBefore++;
    largeLinesBefore += syntax.lines;
    shapes.set(file.path, syntax.shape);
    if (syntax.giantClass !== null)
      findings.push({
        kind: "giant-class",
        tier: "C",
        path: file.path,
        ...syntax.giantClass,
      });
    const split = splitOf(syntax, importersOf[at] as Taken[]);
    if (split.reason !== null) {
      if (split.reason !== "shape") unsplit.set(file.path, split.reason);
      largeFilesAfter++;
      largeLinesAfter += syntax.lines;
      const pieces = [...split.pieces].sort((a, b) => b.lines - a.lines);
      const movable = pieces
        .slice(1)
        .reduce((sum, piece) => sum + piece.lines, 0);
      if (pieces.length >= 2 && movable >= SEPARABLE_LINES_MIN)
        findings.push({
          kind: "separable-file",
          tier: "B",
          path: file.path,
          lines: syntax.lines,
          movable,
          reason: split.reason,
          pieces: pieces.map((piece: SplitPart) => ({
            exports: piece.exports,
            units: piece.units.length,
            lines: piece.lines,
            importers: piece.importers,
          })),
        });
      return;
    }
    const linesLeft =
      syntax.lines - split.parts.reduce((sum, part) => sum + part.lines, 0);
    findings.push({
      kind: "split-file",
      tier: "A",
      path: file.path,
      lines: syntax.lines,
      linesLeft,
      parts: split.parts.map((part) => ({
        file: partFile(file.path, part.exports, taken),
        exports: part.exports,
        units: part.units.length,
        lines: part.lines,
        importers: part.importers,
        usesLeft: part.usesLeft,
        spans: part.units.map((at): [number, number] => {
          const unit = syntax.units[at] as Unit;
          return [unit.start, unit.end];
        }),
      })),
    });
    for (const size of [linesLeft, ...split.parts.map((part) => part.lines)]) {
      if (size < LARGE_FILE_LINES) continue;
      largeFilesAfter++;
      largeLinesAfter += size;
    }
  });

  for (const crowded of crowdedFolders(graph))
    findings.push({
      kind: "crowded-folder",
      tier: crowded.groups.length > 0 ? "A" : "B",
      path: crowded.folder,
      files: crowded.files,
      packageFiles: crowded.packageFiles,
      groups: crowded.groups,
      left: crowded.left,
    });
  const read =
    detector === undefined ? null : readDetector(root, graph, detector);
  if (read !== null) findings.push(...read.findings);
  const unusedExports =
    read === null
      ? null
      : read.findings.filter((finding) => finding.kind === "unused-export")
          .length;
  const unusedFiles =
    read === null
      ? null
      : read.findings.filter((finding) => finding.kind === "unused-file")
          .length;
  const copiedLines = read === null ? null : read.copiedLines;
  const size = (finding: Finding) => ("lines" in finding ? finding.lines : 0);
  findings.sort(
    (a, b) =>
      FINDING_ORDER.indexOf(a.kind) - FINDING_ORDER.indexOf(b.kind) ||
      size(b) - size(a) ||
      compare(a.path, b.path) ||
      ("line" in a && "line" in b ? a.line - b.line : 0),
  );
  return {
    findings,
    before: {
      giantFunctionLines,
      largeFileLines: largeLinesBefore,
      largeFiles: largeFilesBefore,
      unusedExports,
      unusedFiles,
      copiedLines,
    },
    // Tier A: splits move whole units, so giant functions stay; confirmed unused exports lose `export`; files and copies are Tier B.
    after: {
      giantFunctionLines,
      largeFileLines: largeLinesAfter,
      largeFiles: largeFilesAfter,
      unusedExports:
        read === null
          ? null
          : read.findings.filter(
              (finding) =>
                finding.kind === "unused-export" && finding.tier !== "A",
            ).length,
      unusedFiles,
      copiedLines,
    },
    shapes,
    unsplit,
  };
}
