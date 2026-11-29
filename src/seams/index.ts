/**
 * `carveout seams`: the modules of a repository as its folders give them,
 * or as a modules file does, with the numbers between them as they are and
 * as they would be after the file's moves. Reads the repository; runs
 * nothing and changes nothing.
 */

import { basename, resolve } from "node:path";
import { listFiles } from "../graph.js";
import { findMess, type Finding, type MessNumbers } from "./findings.js";
import { planOf, type Plan } from "./plan.js";
import {
  assign,
  fileNumbers,
  folderProposal,
  movesOf,
  proposeBases,
  proposeMoves,
  score,
  sourceGraph,
  withMoves,
  type FileNumbers,
  type Move,
  type Proposal,
  type Score,
  type SourceGraph,
} from "./model.js";

export { headline, renderSeamsHtml } from "./html.js";
export { publicEntries } from "./detector.js";
export { parseProposal } from "./model.js";
export type { CopiesFinding, DetectorFinding, UnusedDependencyFinding, UnusedExportFinding, UnusedFileFinding } from "./detector.js";
export type { CrowdedFolder, FolderGroup } from "./folders.js";
export type { Plan, PlanStep, StepKind } from "./plan.js";
export type { CrowdedFolderFinding, Finding, GiantClassFinding, GiantFunctionFinding, ForwardingClassFinding, MessNumbers, ReexportChainFinding, SeparableFileFinding, SplitFinding, Tier } from "./findings.js";
export type { BackImport, FileNumbers, LargeFile, ModuleEdge, ModuleRow, ModuleSpec, Move, Proposal, Score, Spread } from "./model.js";

export interface SeamsOptions {
  readonly root: string;
  /** Folders under a package's source root that make a module (default 1); unused with `proposal`. */
  readonly depth?: number;
  /** The modules to score, as `modules.json` holds them; by default the folders, and the moves they suggest. */
  readonly proposal?: Proposal;
  /** The checkout's files, as the caller lists them; by default what Git tracks and does not ignore. */
  readonly files?: readonly string[];
  /** A detector's parsed JSON output (fallow's), for unused code and copies. */
  readonly detector?: unknown;
}

export interface Seams {
  readonly repo: string;
  /** Where the modules came from. */
  readonly source: "folders" | "file";
  readonly depth: number | null;
  readonly files: FileNumbers;
  /** Each file in the module whose folder holds it. */
  readonly before: Score;
  /** Each file in the module the proposal gives it to; the same numbers when it moves nothing. */
  readonly after: Score;
  readonly moves: readonly Move[];
  /** The modules and the moves, as `--modules` reads them back. */
  readonly proposal: Proposal;
  /** Paths the modules file lists that are no source file here. */
  readonly unknown: readonly string[];
  /** Kinds of mess inside files, in the order to work on them. */
  readonly findings: readonly Finding[];
  /** The mess as numbers, now and after every Tier A finding. */
  readonly mess: { readonly before: MessNumbers; readonly after: MessNumbers };
  /** The Tier A findings and the moves as ordered steps, each with the tests that cover it. */
  readonly plan: Plan;
}

export interface SeamsResult {
  readonly seams: Seams;
  readonly graph: SourceGraph;
  readonly timings: { readonly graphMs: number; readonly scoreMs: number; readonly findingsMs: number };
}

export const SEAMS_DEPTH_DEFAULT = 1;

/** `carveout/seams`: what `carveout seams --json` prints, as a value. */
export function buildSeams(options: SeamsOptions): SeamsResult {
  const root = resolve(options.root);
  const began = performance.now();
  const graph = sourceGraph(root, options.files ?? listFiles(root));
  const graphMs = performance.now() - began;
  const depth = options.depth ?? SEAMS_DEPTH_DEFAULT;
  const given = options.proposal;
  const assigned = assign(graph, given ?? folderProposal(graph, depth));
  // With no modules file, the proposal is the folders, a base for each root in a cycle, and the files that sit in the wrong one.
  const based = given === undefined ? proposeBases(graph, assigned.modules, assigned.before) : { modules: [...assigned.modules], of: assigned.after };
  const modules = based.modules;
  const before = assigned.before;
  const after = given === undefined ? proposeMoves(graph, modules, based.of) : based.of;
  const proposal = withMoves(graph, { version: 1, modules }, before, after);
  const scoreMs = performance.now() - began - graphMs;
  const moves = movesOf(graph, modules, before, after);
  const mess = findMess(root, graph, options.detector);
  const numbers = fileNumbers(graph, before);
  const seams: Seams = {
    repo: basename(root),
    source: given === undefined ? "folders" : "file",
    depth: given === undefined ? depth : null,
    files: { ...numbers, large: numbers.large.map((file) => ({ ...file, shape: mess.shapes.get(file.path) ?? null })) },
    before: score(graph, modules, before),
    after: score(graph, modules, after),
    moves,
    proposal,
    unknown: assigned.unknown,
    findings: mess.findings,
    mess: { before: mess.before, after: mess.after },
    plan: planOf(graph, mess.findings, moves, (name) => modules.find((module) => module.name === name)?.folder ?? name),
  };
  return { seams, graph, timings: { graphMs, scoreMs, findingsMs: performance.now() - began - graphMs - scoreMs } };
}
