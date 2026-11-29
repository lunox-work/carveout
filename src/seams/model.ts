/**
 * `carveout seams`: the repository's source files as modules, and what the
 * imports between them say. A module is a folder of source files; a
 * proposal names the modules and may assign a file to a module it does not
 * sit in, which is a move. Everything here is counted from the import
 * graph: no file is run, written or changed, and no model is asked.
 *
 * Moving a file between folders changes no import, so the numbers that a
 * proposal can change are the ones between modules: imports that cross,
 * modules in a cycle, and the imports that close those cycles. The numbers
 * between files (cycles, reach) are reported once, as the repository is.
 */

import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { isTestPath, isTestSupportPath } from "../core.js";
import { buildGraph, listFiles } from "../graph.js";
import { countLines } from "../map/model.js";
import type { FileShape } from "./shape.js";

const SCRIPT = /\.(?:[cm]?[jt]sx?)$/;
const DECLARATION = /\.d\.[cm]?ts$/;
/** A file past this size is generated, not source anyone splits. */
const FILE_BYTES_MAX = 1024 * 1024;
/** Past this many source files, file reach is measured on an even sample of this size. */
const REACH_EXACT_MAX = 6000;
const REACH_SAMPLE = 2000;
/** A file at or past this many lines is listed as large. */
export const LARGE_FILE_LINES = 400;
const LARGE_FILES_SHOWN = 20;
/** A proposal's own moves stop here: past it the folders are not the repository's modules. */
const MOVES_MAX = 40;
/** Candidates measured before the search for moves stops. */
const MOVE_TRIALS_MAX = 400;
/** A file needs this many importers in another module before it is said to belong there. */
const MOVE_LINKS_MIN = 2;
/** Files that are a folder's way in: never proposed for a move. */
const ENTRY_NAME = /(?:^|\/)(?:index|main|cli|mod)\.[cm]?[jt]sx?$/;

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export interface SeamFile {
  /** Repository-relative, `/`-separated. */
  readonly path: string;
  readonly lines: number;
  /** Names the file exports itself; null when not known. */
  readonly exports: number | null;
}

/** One file importing another, every statement between the two merged. */
export interface SeamLink {
  /** Indexes into `SourceGraph.files`. */
  readonly from: number;
  readonly to: number;
  /** Every statement is `import type` or the like: erased at runtime. */
  readonly typeOnly: boolean;
  /** The names taken, sorted; null for the whole module. */
  readonly names: readonly string[] | null;
  /** The first line it is written on. */
  readonly line: number | null;
  /** Names it re-exports from the imported file, sorted; `*` for `export *`; null when it re-exports nothing. */
  readonly forwards: readonly string[] | "*" | null;
}

export interface SourceGraph {
  readonly files: readonly SeamFile[];
  /** Sorted by importer, then imported. */
  readonly links: readonly SeamLink[];
  /** Folders that hold a `package.json`, longest first; `""` is the root. */
  readonly packageRoots: readonly string[];
  /** Test files and the source files each imports directly (indexes into `files`), sorted by test. */
  readonly tests: readonly { readonly path: string; readonly imports: readonly number[] }[];
}

/** Whether a path is source a module holds: a script that is no test, test support or declaration. */
export function isSource(path: string): boolean {
  return SCRIPT.test(path) && !DECLARATION.test(path) && !isTestPath(path) && !isTestSupportPath(path);
}

/**
 * The repository's source files and the imports between them. Imports of
 * the repository's own packages are followed to their source, so a link
 * between two workspaces is a link here.
 */
export function sourceGraph(root: string, listed: readonly string[] = listFiles(root)): SourceGraph {
  const { graph } = buildGraph(root, listed, { followWorkspaces: true });
  const files: SeamFile[] = [];
  const indexOfNode = new Map<string, number>();
  const nodes = graph.nodes
    .filter((node) => node.kind === "file" && isSource(node.sourceFile))
    .sort((a, b) => compare(a.sourceFile, b.sourceFile));
  for (const node of nodes) {
    let buffer: Buffer;
    try {
      if (statSync(join(root, node.sourceFile)).size > FILE_BYTES_MAX) continue;
      buffer = readFileSync(join(root, node.sourceFile));
    } catch {
      continue;
    }
    indexOfNode.set(node.id, files.length);
    files.push({
      path: node.sourceFile,
      lines: countLines(buffer),
      exports: node.exports === null ? null : node.exports.values.length + node.exports.types.length,
    });
  }
  const merged = new Map<string, { from: number; to: number; typeOnly: boolean; names: Set<string> | null; line: number | null; forwards: Set<string> | "*" | null }>();
  const testNodes = new Map(graph.nodes.filter((node) => node.kind === "file" && SCRIPT.test(node.sourceFile) && isTestPath(node.sourceFile)).map((node) => [node.id, node.sourceFile]));
  const testImports = new Map<string, Set<number>>();
  for (const link of graph.links) {
    if (link.relation !== "imports") continue;
    const test = testNodes.get(link.source);
    const target = indexOfNode.get(link.target);
    if (test !== undefined && target !== undefined) testImports.set(test, (testImports.get(test) ?? new Set()).add(target));
    const from = indexOfNode.get(link.source);
    const to = indexOfNode.get(link.target);
    if (from === undefined || to === undefined || from === to) continue;
    const line = link.location === null ? null : Number(link.location.slice(1));
    const key = `${from} ${to}`;
    const forwards = link.forwards === null ? null : link.forwards === "*" ? ("*" as const) : new Set(link.forwards.map(([name]) => name));
    const held = merged.get(key);
    if (held === undefined) {
      merged.set(key, { from, to, typeOnly: link.typeOnly, names: link.names === null ? null : new Set(link.names), line: Number.isFinite(line) ? line : null, forwards });
      continue;
    }
    if (forwards === "*" || held.forwards === "*") held.forwards = held.forwards === null && forwards === null ? null : "*";
    else if (forwards !== null) held.forwards = new Set([...(held.forwards ?? []), ...forwards]);
    held.typeOnly &&= link.typeOnly;
    if (link.names === null) held.names = null;
    else if (held.names !== null) for (const name of link.names) held.names.add(name);
    if (line !== null && Number.isFinite(line) && (held.line === null || line < held.line)) held.line = line;
  }
  const links = [...merged.values()]
    .map((link) => ({ ...link, names: link.names === null ? null : [...link.names].sort(compare), forwards: link.forwards === null || link.forwards === "*" ? link.forwards : [...link.forwards].sort(compare) }))
    .sort((a, b) => a.from - b.from || a.to - b.to);
  const packageRoots = listed
    .filter((path) => path === "package.json" || path.endsWith("/package.json"))
    .map((path) => path.slice(0, Math.max(0, path.length - "/package.json".length)))
    .sort((a, b) => b.length - a.length || compare(a, b));
  const tests = [...testImports]
    .map(([path, imports]) => ({ path, imports: [...imports].sort((a, b) => a - b) }))
    .sort((a, b) => compare(a.path, b.path));
  return { files, links, packageRoots: packageRoots.includes("") ? packageRoots : [...packageRoots, ""], tests };
}

/** A module of a proposal. */
export interface ModuleSpec {
  readonly name: string;
  /** The folder the module is: every source file under it that no deeper module holds. `""` is the root. */
  readonly folder: string;
  /** Source files that sit elsewhere and belong here: the moves. */
  readonly files?: readonly string[];
}

/** `modules.json`: the modules of a repository, as a person or an agent may edit them. */
export interface Proposal {
  readonly version: 1;
  readonly modules: readonly ModuleSpec[];
}

/**
 * The folder a file is a module of, with no proposal: the first `depth`
 * folders under its package's source root (`src` when the file is in it,
 * else the package's own folder). A file with no folder that deep is of
 * the root it sits in.
 */
export function folderOf(path: string, packageRoots: readonly string[], depth: number): string {
  const root = packageRoots.find((candidate) => candidate === "" || path.startsWith(`${candidate}/`)) ?? "";
  const parts = (root === "" ? path : path.slice(root.length + 1)).split("/");
  parts.pop();
  const kept = parts.slice(0, (parts[0] === "src" ? 1 : 0) + depth);
  return [root, ...kept].filter((part) => part !== "").join("/");
}

/** The name a folder's module goes by. */
export const moduleName = (folder: string) => (folder === "" ? "." : folder);

/** The repository's folders as its modules, moving nothing. */
export function folderProposal(graph: SourceGraph, depth: number): Proposal {
  const folders = new Set(graph.files.map((file) => folderOf(file.path, graph.packageRoots, depth)));
  return { version: 1, modules: [...folders].sort(compare).map((folder) => ({ name: moduleName(folder), folder })) };
}

/** A proposal as read from a file, or the reason it is none. */
export function parseProposal(text: string): Proposal {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(`The modules file is not JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
  const modules = (parsed as { modules?: unknown } | null)?.modules;
  if (!Array.isArray(modules) || modules.length === 0) throw new Error('The modules file must hold {"modules": [{"name", "folder", "files"?}, ...]}.');
  const names = new Set<string>();
  const claimed = new Map<string, string>();
  const out: ModuleSpec[] = [];
  for (const entry of modules as unknown[]) {
    const { name, folder, files } = (entry ?? {}) as { name?: unknown; folder?: unknown; files?: unknown };
    if (typeof name !== "string" || name === "") throw new Error("Every module in the modules file needs a name.");
    if (typeof folder !== "string") throw new Error(`Module ${name} needs a folder ("" for the repository's root).`);
    if (names.has(name)) throw new Error(`Two modules are named ${name}.`);
    names.add(name);
    if (files !== undefined && (!Array.isArray(files) || files.some((file) => typeof file !== "string"))) throw new Error(`Module ${name}: files must be a list of paths.`);
    const listed = ((files ?? []) as string[]).map((file) => file.replaceAll("\\", "/").replace(/^\.\//, ""));
    for (const file of listed) {
      const other = claimed.get(file);
      if (other !== undefined) throw new Error(`${file} is listed in two modules: ${other} and ${name}.`);
      claimed.set(file, name);
    }
    out.push({ name, folder: folder.replaceAll("\\", "/").replace(/^\.\//, "").replace(/\/+$/, ""), ...(listed.length === 0 ? {} : { files: listed }) });
  }
  return { version: 1, modules: out };
}

/** The module's name for files no module's folder holds. */
export const UNASSIGNED = "(unassigned)";

export interface Assignment {
  /** The proposal's modules, and `(unassigned)` last when a file needs it. */
  readonly modules: readonly ModuleSpec[];
  /** Per file, the index of the module whose folder holds it. */
  readonly before: Int32Array;
  /** Per file, the index of the module the proposal gives it to. */
  readonly after: Int32Array;
  /** Paths the proposal lists that are no source file of the repository. */
  readonly unknown: readonly string[];
}

/** Which module each file is of, by its folder and by the proposal. */
export function assign(graph: SourceGraph, proposal: Proposal): Assignment {
  const modules: ModuleSpec[] = [...proposal.modules];
  const byFolder = modules.map((module, index) => ({ folder: module.folder, index })).sort((a, b) => b.folder.length - a.folder.length || a.index - b.index);
  const before = new Int32Array(graph.files.length);
  let unassigned = -1;
  graph.files.forEach((file, at) => {
    const found = byFolder.find(({ folder }) => folder === "" || file.path.startsWith(`${folder}/`));
    if (found === undefined && unassigned === -1) unassigned = modules.push({ name: UNASSIGNED, folder: "" }) - 1;
    before[at] = found?.index ?? unassigned;
  });
  const after = Int32Array.from(before);
  const indexOf = new Map(graph.files.map((file, at) => [file.path, at]));
  const unknown: string[] = [];
  proposal.modules.forEach((module, index) => {
    for (const path of module.files ?? []) {
      const at = indexOf.get(path);
      if (at === undefined) unknown.push(path);
      else after[at] = index;
    }
  });
  return { modules, before, after, unknown: unknown.sort(compare) };
}

/** Strongly connected components of more than one node, each sorted, in the order of their first node. */
export function cyclesOf(count: number, next: readonly (readonly number[])[]): number[][] {
  const index = new Int32Array(count).fill(-1);
  const low = new Int32Array(count);
  const onStack = new Uint8Array(count);
  const stack: number[] = [];
  const found: number[][] = [];
  let counter = 0;
  for (let start = 0; start < count; start++) {
    if (index[start] !== -1) continue;
    // An explicit stack: a chain of imports as long as the repository must not overflow the call stack.
    const work: [number, number][] = [[start, 0]];
    index[start] = low[start] = counter++;
    stack.push(start);
    onStack[start] = 1;
    while (work.length > 0) {
      const frame = work[work.length - 1] as [number, number];
      const [node, edge] = frame;
      const targets = next[node] ?? [];
      if (edge < targets.length) {
        frame[1] = edge + 1;
        const target = targets[edge] as number;
        if (index[target] === -1) {
          index[target] = low[target] = counter++;
          stack.push(target);
          onStack[target] = 1;
          work.push([target, 0]);
        } else if (onStack[target] === 1) low[node] = Math.min(low[node] as number, index[target] as number);
        continue;
      }
      work.pop();
      const parent = work[work.length - 1];
      if (parent !== undefined) low[parent[0]] = Math.min(low[parent[0]] as number, low[node] as number);
      if (low[node] !== index[node]) continue;
      const component: number[] = [];
      for (;;) {
        const member = stack.pop() as number;
        onStack[member] = 0;
        component.push(member);
        if (member === node) break;
      }
      if (component.length > 1) found.push(component.sort((a, b) => a - b));
    }
  }
  return found.sort((a, b) => (a[0] as number) - (b[0] as number));
}

/** How many nodes each of `from` reaches, itself included. */
function reachOf(count: number, next: readonly (readonly number[])[], from: readonly number[]): number[] {
  const seen = new Int32Array(count).fill(-1);
  return from.map((start, stamp) => {
    const queue = [start];
    seen[start] = stamp;
    let reached = 0;
    while (queue.length > 0) {
      const node = queue.pop() as number;
      reached++;
      for (const target of next[node] ?? [])
        if (seen[target] !== stamp) {
          seen[target] = stamp;
          queue.push(target);
        }
    }
    return reached;
  });
}

export interface Spread {
  readonly median: number;
  readonly p90: number;
  readonly max: number;
}

function spreadOf(values: readonly number[]): Spread {
  if (values.length === 0) return { median: 0, p90: 0, max: 0 };
  const sorted = [...values].sort((a, b) => a - b);
  const at = (share: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))] as number;
  return { median: at(0.5), p90: at(0.9), max: sorted[sorted.length - 1] as number };
}

export interface LargeFile {
  readonly path: string;
  readonly lines: number;
  readonly exports: number | null;
  /** Source files that import it. */
  readonly importers: number;
  /** Modules, by folder, those importers are in. */
  readonly importerModules: number;
  /**
   * Groups of its imported names that no importer takes together. More
   * than one says importers use it as separate things; one says nothing.
   */
  readonly groups: number;
  /** What its largest unit is when that is half the file; `units` when no unit is. Null when not read. */
  readonly shape: FileShape | null;
}

/** The repository between files, whatever the modules: a proposal that only moves files changes none of it. */
export interface FileNumbers {
  readonly files: number;
  readonly lines: number;
  /** Pairs of files where one imports the other at runtime. */
  readonly imports: number;
  /** Pairs where every import is of types alone. */
  readonly typeImports: number;
  readonly cycles: number;
  readonly filesInCycles: number;
  readonly largestCycle: number;
  /** Files a file loads at runtime, itself included. */
  readonly reach: Spread;
  /** Files the reach was measured on, when not all of them. */
  readonly reachSampled: number | null;
  readonly large: readonly LargeFile[];
}

function runtimeNext(count: number, links: readonly SeamLink[]): number[][] {
  const next: number[][] = Array.from({ length: count }, () => []);
  for (const link of links) if (!link.typeOnly) (next[link.from] as number[]).push(link.to);
  return next;
}

/** Groups of names no importer takes together, by union-find over the names. */
function nameGroups(taken: readonly (readonly string[] | null)[]): number {
  if (taken.length === 0) return 0;
  if (taken.some((names) => names === null)) return 1;
  const parent = new Map<string, string>();
  const find = (name: string): string => {
    let at = name;
    while (parent.get(at) !== at) at = parent.get(at) as string;
    parent.set(name, at);
    return at;
  };
  for (const names of taken as readonly (readonly string[])[]) {
    for (const name of names) if (!parent.has(name)) parent.set(name, name);
    const first = names[0];
    if (first !== undefined) for (const name of names) parent.set(find(name), find(first));
  }
  return new Set([...parent.keys()].map(find)).size;
}

export function fileNumbers(graph: SourceGraph, moduleOf: Int32Array): FileNumbers {
  const count = graph.files.length;
  const next = runtimeNext(count, graph.links);
  const cycles = cyclesOf(count, next);
  const all = Array.from({ length: count }, (_, at) => at);
  const sampled = count > REACH_EXACT_MAX;
  const from = sampled ? Array.from({ length: REACH_SAMPLE }, (_, k) => Math.floor((k * count) / REACH_SAMPLE)) : all;
  const importersOf = new Map<number, SeamLink[]>();
  for (const link of graph.links) importersOf.set(link.to, [...(importersOf.get(link.to) ?? []), link]);
  const large = all
    .filter((at) => (graph.files[at] as SeamFile).lines >= LARGE_FILE_LINES)
    .sort((a, b) => (graph.files[b] as SeamFile).lines - (graph.files[a] as SeamFile).lines || a - b)
    .slice(0, LARGE_FILES_SHOWN)
    .map((at): LargeFile => {
      const file = graph.files[at] as SeamFile;
      const importers = importersOf.get(at) ?? [];
      return {
        path: file.path,
        lines: file.lines,
        exports: file.exports,
        importers: importers.length,
        importerModules: new Set(importers.map((link) => moduleOf[link.from])).size,
        groups: nameGroups(importers.map((link) => link.names)),
        shape: null,
      };
    });
  return {
    files: count,
    lines: graph.files.reduce((sum, file) => sum + file.lines, 0),
    imports: graph.links.filter((link) => !link.typeOnly).length,
    typeImports: graph.links.filter((link) => link.typeOnly).length,
    cycles: cycles.length,
    filesInCycles: cycles.reduce((sum, cycle) => sum + cycle.length, 0),
    largestCycle: Math.max(0, ...cycles.map((cycle) => cycle.length)),
    reach: spreadOf(reachOf(count, next, from)),
    reachSampled: sampled ? from.length : null,
    large,
  };
}

export interface ModuleRow {
  readonly name: string;
  readonly folder: string;
  readonly files: number;
  readonly lines: number;
  /** Runtime imports from its files to other modules' files, and the other way. */
  readonly importsOut: number;
  readonly importsIn: number;
  /** Runtime imports between its own files. */
  readonly importsWithin: number;
  /** Modules it imports at runtime, sorted. */
  readonly dependsOn: readonly string[];
  /** Modules that import it at runtime. */
  readonly usedBy: number;
  /** Modules it loads at runtime through any number of hops, itself left out. */
  readonly reach: number;
  /** Its files that another module imports, types included: the surface as it is used. */
  readonly surfaceFiles: number;
  readonly inCycle: boolean;
}

/** Imports between two modules, one way. */
export interface ModuleEdge {
  readonly from: string;
  readonly to: string;
  /** Runtime imports between their files. */
  readonly imports: number;
  /** It points against the order of its cycle: one of the imports to remove to break it. */
  readonly back: boolean;
}

/** One import that closes a cycle between modules. */
export interface BackImport {
  readonly from: string;
  readonly to: string;
  readonly fromModule: string;
  readonly toModule: string;
  readonly names: readonly string[] | null;
  readonly line: number | null;
}

/** The repository between modules, under one assignment of files to them. */
export interface Score {
  /** Modules that hold a file. */
  readonly modules: number;
  /** Runtime imports between files of different modules, and their share of all runtime imports. */
  readonly crossImports: number;
  readonly crossPercent: number;
  /** Groups of modules that import each other in a ring. */
  readonly cycles: readonly (readonly string[])[];
  readonly modulesInCycles: number;
  /** Imports that close those cycles. */
  readonly backImports: readonly BackImport[];
  /** Modules a module loads at runtime, itself left out. */
  readonly reach: Spread;
  readonly rows: readonly ModuleRow[];
  readonly edges: readonly ModuleEdge[];
}

/**
 * The edges of one cycle that point backward in an order of its modules:
 * sinks go last and sources first, and of the rest the module that imports
 * the most beyond what imports it goes first (Eades, Lin and Smyth's
 * heuristic). Removing those edges leaves no cycle; it is not always the
 * fewest that would.
 */
function backEdges(members: readonly number[], weight: ReadonlyMap<string, number>, names: readonly string[]): Set<string> {
  const left: number[] = [];
  const right: number[] = [];
  const rest = new Set(members);
  const degree = (node: number) => {
    let out = 0;
    let into = 0;
    for (const other of rest) {
      if (other === node) continue;
      out += weight.get(`${node} ${other}`) ?? 0;
      into += weight.get(`${other} ${node}`) ?? 0;
    }
    return { out, into };
  };
  const byName = (a: number, b: number) => compare(names[a] as string, names[b] as string);
  while (rest.size > 0) {
    const ordered = [...rest].sort(byName);
    const sink = ordered.find((node) => degree(node).out === 0);
    if (sink !== undefined) {
      right.unshift(sink);
      rest.delete(sink);
      continue;
    }
    const source = ordered.find((node) => degree(node).into === 0);
    const first =
      source ??
      ordered.reduce((best, node) => {
        const a = degree(node);
        const b = degree(best);
        return a.out - a.into > b.out - b.into ? node : best;
      });
    left.push(first);
    rest.delete(first);
  }
  const place = new Map([...left, ...right].map((node, at) => [node, at]));
  const back = new Set<string>();
  for (const from of members)
    for (const to of members)
      if (from !== to && weight.has(`${from} ${to}`) && (place.get(from) as number) > (place.get(to) as number)) back.add(`${from} ${to}`);
  return back;
}

/** The numbers between modules when each file is of the module `moduleOf` gives it. */
export function score(graph: SourceGraph, modules: readonly ModuleSpec[], moduleOf: Int32Array): Score {
  const count = modules.length;
  const names = modules.map((module) => module.name);
  const files = new Int32Array(count);
  const lines = new Int32Array(count);
  graph.files.forEach((file, at) => {
    const of = moduleOf[at] as number;
    files[of] = (files[of] as number) + 1;
    lines[of] = (lines[of] as number) + file.lines;
  });
  const weight = new Map<string, number>();
  const within = new Int32Array(count);
  const surface = Array.from({ length: count }, () => new Set<number>());
  let runtime = 0;
  let cross = 0;
  for (const link of graph.links) {
    const from = moduleOf[link.from] as number;
    const to = moduleOf[link.to] as number;
    if (from !== to) (surface[to] as Set<number>).add(link.to);
    if (link.typeOnly) continue;
    runtime++;
    if (from === to) {
      within[from] = (within[from] as number) + 1;
      continue;
    }
    cross++;
    weight.set(`${from} ${to}`, (weight.get(`${from} ${to}`) ?? 0) + 1);
  }
  const next: number[][] = Array.from({ length: count }, () => []);
  const usedBy = new Int32Array(count);
  const out = new Int32Array(count);
  const into = new Int32Array(count);
  for (const [key, imports] of weight) {
    const [from, to] = key.split(" ").map(Number) as [number, number];
    (next[from] as number[]).push(to);
    usedBy[to] = (usedBy[to] as number) + 1;
    out[from] = (out[from] as number) + imports;
    into[to] = (into[to] as number) + imports;
  }
  for (const targets of next) targets.sort((a, b) => a - b);
  const cycles = cyclesOf(count, next);
  const inCycle = new Uint8Array(count);
  const back = new Set<string>();
  for (const cycle of cycles) {
    for (const member of cycle) inCycle[member] = 1;
    for (const edge of backEdges(cycle, weight, names)) back.add(edge);
  }
  const held = Array.from({ length: count }, (_, at) => at).filter((at) => (files[at] as number) > 0);
  const reach = reachOf(count, next, held).map((reached) => reached - 1);
  const rows = held
    .map((at, k): ModuleRow => ({
      name: names[at] as string,
      folder: (modules[at] as ModuleSpec).folder,
      files: files[at] as number,
      lines: lines[at] as number,
      importsOut: out[at] as number,
      importsIn: into[at] as number,
      importsWithin: within[at] as number,
      dependsOn: (next[at] as number[]).map((to) => names[to] as string).sort(compare),
      usedBy: usedBy[at] as number,
      reach: reach[k] as number,
      surfaceFiles: (surface[at] as Set<number>).size,
      inCycle: inCycle[at] === 1,
    }))
    .sort((a, b) => compare(a.name, b.name));
  const edges = [...weight]
    .map(([key, imports]): ModuleEdge => {
      const [from, to] = key.split(" ").map(Number) as [number, number];
      return { from: names[from] as string, to: names[to] as string, imports, back: back.has(key) };
    })
    .sort((a, b) => compare(a.from, b.from) || compare(a.to, b.to));
  const backImports = graph.links
    .filter((link) => !link.typeOnly && back.has(`${moduleOf[link.from]} ${moduleOf[link.to]}`))
    .map((link): BackImport => ({
      from: (graph.files[link.from] as SeamFile).path,
      to: (graph.files[link.to] as SeamFile).path,
      fromModule: names[moduleOf[link.from] as number] as string,
      toModule: names[moduleOf[link.to] as number] as string,
      names: link.names,
      line: link.line,
    }));
  return {
    modules: held.length,
    crossImports: cross,
    crossPercent: runtime === 0 ? 0 : Math.round((1000 * cross) / runtime) / 10,
    cycles: cycles.map((cycle) => cycle.map((member) => names[member] as string).sort(compare)),
    modulesInCycles: cycles.reduce((sum, cycle) => sum + cycle.length, 0),
    backImports,
    reach: spreadOf(reach),
    rows,
    edges,
  };
}

/** A file a proposal gives to a module it does not sit in. */
export interface Move {
  readonly file: string;
  readonly from: string;
  readonly to: string;
  /** Source files that import it, types included. */
  readonly importers: number;
  /** Of those, the ones in the module it goes to, once every move is made. */
  readonly importersThere: number;
  /** Modules, as the folders give them, those importers are in. */
  readonly importerModules: number;
}

/** What a move must not make worse, and must make better. */
const tangleOf = (measured: Score) => ({ back: measured.backImports.length, cycled: measured.modulesInCycles });

/**
 * Files that sit in one module and are another's: every file that imports
 * it, and at least `MOVE_LINKS_MIN` do, is in that one other module. What
 * a file imports is no evidence of where it belongs, and a file two
 * modules use is shared, so only a single user counts. A move is kept
 * only when it leaves fewer imports closing a cycle or fewer modules in
 * one, and no more of either, measured with the moves before it in place:
 * a repository with no cycle gets no move. The strongest case is tried
 * first and each file once. Two kinds of file never move: a folder's entry
 * file, and any file into a root's loose files (a module whose folder
 * holds other modules), which would only grow the pile.
 */
export function proposeMoves(graph: SourceGraph, modules: readonly ModuleSpec[], from: Int32Array): Int32Array {
  const of = Int32Array.from(from);
  const importers: number[][] = graph.files.map(() => []);
  for (const link of graph.links) (importers[link.to] as number[]).push(link.from);
  const pile = modules.map((module) => modules.some((other) => other !== module && (module.folder === "" || other.folder.startsWith(`${module.folder}/`))));
  const tried = new Uint8Array(graph.files.length);
  graph.files.forEach((file, at) => {
    if (ENTRY_NAME.test(file.path)) tried[at] = 1;
  });
  let tangle = tangleOf(score(graph, modules, of));
  for (let kept = 0, trials = 0; kept < MOVES_MAX && trials < MOVE_TRIALS_MAX; trials++) {
    let best: { at: number; to: number; gain: number } | null = null;
    for (let at = 0; at < graph.files.length; at++) {
      if (tried[at] === 1) continue;
      const counts = new Map<number, number>();
      for (const other of importers[at] as number[]) counts.set(of[other] as number, (counts.get(of[other] as number) ?? 0) + 1);
      if (counts.size !== 1) continue;
      const [[to, links]] = [...counts] as [[number, number]];
      if (to === of[at] || pile[to] === true || links < MOVE_LINKS_MIN) continue;
      if (best === null || links > best.gain) best = { at, to, gain: links };
    }
    if (best === null) break;
    tried[best.at] = 1;
    const home = of[best.at] as number;
    of[best.at] = best.to;
    const moved = tangleOf(score(graph, modules, of));
    if (moved.back <= tangle.back && moved.cycled <= tangle.cycled && (moved.back < tangle.back || moved.cycled < tangle.cycled)) {
      tangle = moved;
      kept++;
    } else of[best.at] = home;
  }
  return of;
}

/** Names tried, in order, for the folder a root's shared files are given. */
const BASE_NAMES = ["shared", "base", "common", "kernel"] as const;
/** A base of fewer files is not worth a folder. */
const BASE_FILES_MIN = 2;

/**
 * A root's loose files often hold two things at once: what its folders all
 * build on, and what ties those folders together. Its folders import the
 * first and the second imports them, so the root and every folder under it
 * sit in one cycle. For each such root, this gives the first kind a module
 * of its own: the loose files a module of the cycle imports, with what
 * they import among the loose files, none of which loads any other module
 * of the cycle. The module is proposed only when it leaves fewer imports
 * closing a cycle and no more modules in one.
 */
export function proposeBases(graph: SourceGraph, modules: readonly ModuleSpec[], before: Int32Array): { modules: ModuleSpec[]; of: Int32Array } {
  const out: ModuleSpec[] = [...modules];
  const of = Int32Array.from(before);
  const next = runtimeNext(graph.files.length, graph.links);
  const previous: number[][] = graph.files.map(() => []);
  next.forEach((targets, from) => {
    for (const to of targets) (previous[to] as number[]).push(from);
  });
  const names = new Set(modules.map((module) => module.name));
  const folders = new Set(modules.map((module) => module.folder));
  let measured = score(graph, out, of);
  modules.forEach((root, rootAt) => {
    if (!modules.some((other) => other !== root && (root.folder === "" || other.folder.startsWith(`${root.folder}/`)))) return;
    const cycle = measured.cycles.find((members) => members.includes(root.name));
    if (cycle === undefined) return;
    const mates = new Set(cycle.filter((name) => name !== root.name));
    // Files that load a file of another module of the cycle, through any number of imports.
    const loads = new Uint8Array(graph.files.length);
    const queue: number[] = [];
    graph.files.forEach((_, at) => {
      if (mates.has((out[of[at] as number] as ModuleSpec).name)) {
        loads[at] = 1;
        queue.push(at);
      }
    });
    while (queue.length > 0)
      for (const from of previous[queue.pop() as number] as number[])
        if (loads[from] === 0) {
          loads[from] = 1;
          queue.push(from);
        }
    const base = new Set<number>();
    const grow: number[] = [];
    graph.files.forEach((_, at) => {
      if (of[at] !== rootAt || loads[at] === 1) return;
      if ((previous[at] as number[]).some((from) => mates.has((out[of[from] as number] as ModuleSpec).name))) {
        base.add(at);
        grow.push(at);
      }
    });
    while (grow.length > 0)
      for (const to of next[grow.pop() as number] as number[])
        if (of[to] === rootAt && !base.has(to)) {
          base.add(to);
          grow.push(to);
        }
    if (base.size < BASE_FILES_MIN) return;
    const folder = BASE_NAMES.map((name) => (root.folder === "" ? name : `${root.folder}/${name}`)).find((candidate) => !folders.has(candidate) && !names.has(candidate));
    if (folder === undefined) return;
    const at = out.push({ name: folder, folder }) - 1;
    for (const file of base) of[file] = at;
    const split = score(graph, out, of);
    if (split.backImports.length < measured.backImports.length && split.modulesInCycles <= measured.modulesInCycles) {
      measured = split;
      names.add(folder);
      folders.add(folder);
      return;
    }
    for (const file of base) of[file] = rootAt;
    out.pop();
  });
  return { modules: out, of };
}

/** The moves between two assignments, with who imports each file. */
export function movesOf(graph: SourceGraph, modules: readonly ModuleSpec[], before: Int32Array, after: Int32Array): Move[] {
  const importers = new Map<number, number[]>();
  after.forEach((to, at) => {
    if (to !== before[at]) importers.set(at, []);
  });
  for (const link of graph.links) importers.get(link.to)?.push(link.from);
  return [...importers]
    .sort(([a], [b]) => a - b)
    .map(([at, from]): Move => ({
      file: (graph.files[at] as SeamFile).path,
      from: (modules[before[at] as number] as ModuleSpec).name,
      to: (modules[after[at] as number] as ModuleSpec).name,
      importers: from.length,
      importersThere: from.filter((other) => after[other] === after[at]).length,
      importerModules: new Set(from.map((other) => before[other])).size,
    }));
}

/** A proposal with the files an assignment moves written into it. */
export function withMoves(graph: SourceGraph, proposal: Proposal, before: Int32Array, after: Int32Array): Proposal {
  const moved = new Map<number, string[]>();
  after.forEach((to, at) => {
    if (to !== before[at]) moved.set(to, [...(moved.get(to) ?? []), (graph.files[at] as SeamFile).path]);
  });
  return {
    version: 1,
    modules: proposal.modules.map((module, index) => {
      const files = moved.get(index);
      return files === undefined ? { name: module.name, folder: module.folder } : { name: module.name, folder: module.folder, files: files.sort(compare) };
    }),
  };
}
