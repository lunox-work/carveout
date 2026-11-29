/**
 * A crowded folder: most of a package's source files loose in one folder,
 * as agent-written code often leaves them. The proposal groups the files
 * by the file that alone leads to them: in the folder's own import graph,
 * from every file nothing in the folder imports, a file X dominates Y when
 * each way to Y passes through X. X and what it dominates can become a
 * folder named for X; a file reached by several ways stays. So does an
 * entry (a file nothing in the folder imports, named from outside it), and
 * a file that alone leads to two groups or more, whose groups move apart.
 *
 * Moves only: no import changes meaning, so the engine can make them
 * (Tier A) and the folder names are placeholders to choose.
 */

import { basename, extname } from "node:path";
import type { SourceGraph } from "./model.js";

/** A folder holding this many source files directly, and this share of its package's, is crowded. */
export const CROWDED_FILES_MIN = 20;
const CROWDED_SHARE = 0.5;
/** A group needs this many files, or it is ravioli. */
const GROUP_FILES_MIN = 3;
/** A subtree over this share of the folder is not a group: its root stays and its children are tried. */
const GROUP_SHARE_MAX = 0.5;

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export interface FolderGroup {
  /** The new folder, beside the files it leaves; the name is a placeholder. */
  readonly folder: string;
  /** The file that alone leads to the others. */
  readonly lead: string;
  readonly files: readonly string[];
}

export interface CrowdedFolder {
  readonly folder: string;
  readonly files: number;
  /** Source files in the package that holds the folder. */
  readonly packageFiles: number;
  readonly groups: readonly FolderGroup[];
  /** Files left loose in the folder after the groups move. */
  readonly left: number;
}

const folderOfPath = (path: string) =>
  path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";

/**
 * Immediate dominators from node 0 (a root joined to every entry), by the
 * iterative algorithm of Cooper, Harvey and Kennedy. `next[n]` are the
 * nodes n leads to; a node 0 cannot reach has no dominator (-1).
 */
export function dominators(
  count: number,
  next: readonly (readonly number[])[],
): Int32Array {
  const order: number[] = [];
  const seen = new Uint8Array(count);
  const stack: [number, number][] = [[0, 0]];
  seen[0] = 1;
  while (stack.length > 0) {
    const top = stack[stack.length - 1] as [number, number];
    const [node, at] = top;
    const outs = next[node] ?? [];
    if (at < outs.length) {
      top[1] = at + 1;
      const to = outs[at] as number;
      if (seen[to] === 0) {
        seen[to] = 1;
        stack.push([to, 0]);
      }
    } else {
      order.push(node);
      stack.pop();
    }
  }
  const post = new Int32Array(count).fill(-1);
  order.forEach((node, at) => (post[node] = at));
  const preds: number[][] = Array.from({ length: count }, () => []);
  next.forEach((outs, from) => {
    for (const to of outs) (preds[to] as number[]).push(from);
  });
  const idom = new Int32Array(count).fill(-1);
  idom[0] = 0;
  const intersect = (a: number, b: number) => {
    let x = a;
    let y = b;
    while (x !== y) {
      while ((post[x] as number) < (post[y] as number)) x = idom[x] as number;
      while ((post[y] as number) < (post[x] as number)) y = idom[y] as number;
    }
    return x;
  };
  const reverse = [...order].reverse().filter((node) => node !== 0);
  for (let changed = true; changed;) {
    changed = false;
    for (const node of reverse) {
      let next_ = -1;
      for (const pred of preds[node] as number[]) {
        if (idom[pred] === -1) continue;
        next_ = next_ === -1 ? pred : intersect(pred, next_);
      }
      if (next_ !== -1 && idom[node] !== next_) {
        idom[node] = next_;
        changed = true;
      }
    }
  }
  return idom;
}

/** Crowded folders in the graph, each with the groups its files could move into. */
export function crowdedFolders(graph: SourceGraph): CrowdedFolder[] {
  const byFolder = new Map<string, number[]>();
  graph.files.forEach((file, at) =>
    byFolder.set(folderOfPath(file.path), [
      ...(byFolder.get(folderOfPath(file.path)) ?? []),
      at,
    ]),
  );
  const packageOf = (path: string) =>
    graph.packageRoots.find(
      (root) => root === "" || path.startsWith(`${root}/`),
    ) ?? "";
  const perPackage = new Map<string, number>();
  for (const file of graph.files)
    perPackage.set(
      packageOf(file.path),
      (perPackage.get(packageOf(file.path)) ?? 0) + 1,
    );
  const taken = new Set(graph.files.map((file) => folderOfPath(file.path)));

  const out: CrowdedFolder[] = [];
  for (const [folder, members] of [...byFolder].sort((a, b) =>
    compare(a[0], b[0]),
  )) {
    const packageFiles =
      perPackage.get(packageOf(folder === "" ? "x" : `${folder}/x`)) ?? 0;
    if (
      members.length < CROWDED_FILES_MIN ||
      members.length < packageFiles * CROWDED_SHARE
    )
      continue;
    // Node 0 is the root; member k is node k + 1.
    const node = new Map(members.map((at, k) => [at, k + 1]));
    const next: number[][] = Array.from(
      { length: members.length + 1 },
      () => [],
    );
    const imported = new Uint8Array(members.length + 1);
    for (const link of graph.links) {
      const from = node.get(link.from);
      const to = node.get(link.to);
      if (from === undefined || to === undefined) continue;
      (next[from] as number[]).push(to);
      imported[to] = 1;
    }
    for (let k = 1; k <= members.length; k++)
      if (imported[k] === 0) (next[0] as number[]).push(k);
    // A ring nothing outside it imports is reached from none of the entries: join its first file to the root.
    let idom = dominators(members.length + 1, next);
    for (let k = 1; k <= members.length; k++)
      if (idom[k] === -1) {
        (next[0] as number[]).push(k);
        idom = dominators(members.length + 1, next);
      }
    const children: number[][] = Array.from(
      { length: members.length + 1 },
      () => [],
    );
    for (let k = 1; k <= members.length; k++)
      (children[idom[k] as number] as number[]).push(k);
    const size = new Int32Array(members.length + 1);
    const sizeOf = (n: number): number => {
      if (size[n] !== 0) return size[n] as number;
      let total = 1;
      const stack = [...(children[n] as number[])];
      while (stack.length > 0) {
        const at = stack.pop() as number;
        total++;
        stack.push(...(children[at] as number[]));
      }
      size[n] = total;
      return total;
    };
    const subtree = (n: number): number[] => {
      const all = [n];
      for (let i = 0; i < all.length; i++)
        all.push(...(children[all[i] as number] as number[]));
      return all;
    };
    const pathOf = (k: number) =>
      (graph.files[members[k - 1] as number] as { path: string }).path;
    const groups: FolderGroup[] = [];
    const entries = new Set(next[0] as number[]);
    const visit = (n: number): void => {
      for (const child of children[n] as number[]) {
        const count = sizeOf(child);
        // An entry is named from outside the folder (package.json, a config): it stays.
        // A lead to two groups or more stays too, and the groups move.
        const forks =
          (children[child] as number[]).filter(
            (grand) => sizeOf(grand) >= GROUP_FILES_MIN,
          ).length >= 2;
        if (
          entries.has(child) ||
          count > members.length * GROUP_SHARE_MAX ||
          forks
        )
          visit(child);
        else if (count >= GROUP_FILES_MIN) {
          const lead = pathOf(child);
          const stem = basename(lead, extname(lead)).replace(
            /\.(?:tsx?|jsx?)$/,
            "",
          );
          let name = `${folder === "" ? "" : `${folder}/`}${stem === "index" ? "part" : stem}`;
          for (let n2 = 2; taken.has(name); n2++)
            name = `${folder === "" ? "" : `${folder}/`}${stem}-${n2}`;
          taken.add(name);
          groups.push({
            folder: name,
            lead,
            files: subtree(child).map(pathOf).sort(compare),
          });
        }
      }
    };
    visit(0);
    groups.sort(
      (a, b) => b.files.length - a.files.length || compare(a.folder, b.folder),
    );
    out.push({
      folder,
      files: members.length,
      packageFiles,
      groups,
      left:
        members.length -
        groups.reduce((sum, group) => sum + group.files.length, 0),
    });
  }
  return out;
}
