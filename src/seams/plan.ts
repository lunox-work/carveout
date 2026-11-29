/**
 * The Tier A findings as ordered steps, each small enough to apply, test
 * and undo alone: the files it edits, moves or creates, and the tests that
 * cover them. Nothing here applies a step; the loop that does lives in the
 * new repository (`PLAN-modules.md`, Phase 4).
 *
 * Order: what removes code first (unused dependencies, then `export` on
 * names nothing imports), then what moves it (splits, then grouping a
 * crowded folder, then the module moves). A step that touches a file an
 * earlier step moves or splits is left for the next run, which reads the
 * repository as the earlier steps left it.
 */

import type { Finding } from "./findings.js";
import type { Move, SourceGraph } from "./model.js";

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
/** Names a step's line spells out before it counts the rest. */
const NAMES_SHOWN = 5;
const names = (list: readonly string[]) => {
  const sorted = [...list].sort(compare);
  return sorted.length <= NAMES_SHOWN
    ? sorted.join(", ")
    : `${sorted.slice(0, NAMES_SHOWN).join(", ")} and ${sorted.length - NAMES_SHOWN} more`;
};

export type StepKind =
  "remove-dependency" | "unexport" | "split-file" | "move-files";

export interface PlanStep {
  /** 1-based, in the order to apply. */
  readonly step: number;
  readonly kind: StepKind;
  /** What it does, in one line. */
  readonly does: string;
  /** Files it edits in place: the file itself, and importers whose paths change. Sorted. */
  readonly edits: readonly string[];
  /** Files it moves, as [from, to]. */
  readonly moves: readonly (readonly [string, string])[];
  /** Files it creates. */
  readonly creates: readonly string[];
  /** Test files that import an edited or moved file, directly or through other files. Sorted. */
  readonly tests: readonly string[];
}

export interface Plan {
  readonly steps: readonly PlanStep[];
  /** Tier A changes left for the next run: they touch a file an earlier step moves or splits. */
  readonly deferred: number;
}

/** For a set of source files, the tests that reach any of them through imports. */
function testsReaching(
  graph: SourceGraph,
): (paths: Iterable<string>) => string[] {
  const indexOf = new Map(graph.files.map((file, at) => [file.path, at]));
  const next: number[][] = graph.files.map(() => []);
  for (const link of graph.links) (next[link.from] as number[]).push(link.to);
  const reachOf = new Map<string, Set<number>>();
  const reach = (test: { path: string; imports: readonly number[] }) => {
    let seen = reachOf.get(test.path);
    if (seen !== undefined) return seen;
    seen = new Set<number>();
    const stack = [...test.imports];
    while (stack.length > 0) {
      const at = stack.pop() as number;
      if (seen.has(at)) continue;
      seen.add(at);
      stack.push(...(next[at] as number[]));
    }
    reachOf.set(test.path, seen);
    return seen;
  };
  return (paths) => {
    const wanted = [...paths]
      .map((path) => indexOf.get(path))
      .filter((at): at is number => at !== undefined);
    if (wanted.length === 0) return [];
    return graph.tests
      .filter((test) => wanted.some((at) => reach(test).has(at)))
      .map((test) => test.path);
  };
}

/** The steps for the Tier A findings and moves. `folderOf` gives a module's folder by its name. */
export function planOf(
  graph: SourceGraph,
  findings: readonly Finding[],
  moves: readonly Move[],
  folderOf: (module: string) => string,
): Plan {
  const tests = testsReaching(graph);
  const indexOf = new Map(graph.files.map((file, at) => [file.path, at]));
  const importersOf = (path: string): string[] => {
    const at = indexOf.get(path);
    if (at === undefined) return [];
    const paths = graph.links
      .filter((link) => link.to === at)
      .map((link) => (graph.files[link.from] as { path: string }).path);
    const testPaths = graph.tests
      .filter((test) => test.imports.includes(at))
      .map((test) => test.path);
    return [...paths, ...testPaths];
  };

  type Draft = Omit<PlanStep, "step" | "tests"> & {
    readonly reach: readonly string[];
  };
  const drafts: Draft[] = [];
  const changed = new Set<string>();
  let deferred = 0;
  const add = (draft: Draft, claims: readonly string[]) => {
    if (claims.some((path) => changed.has(path))) {
      deferred++;
      return;
    }
    drafts.push(draft);
  };
  const sorted = (paths: Iterable<string>) => [...new Set(paths)].sort(compare);

  const dependencies = new Map<string, string[]>();
  for (const finding of findings)
    if (finding.kind === "unused-dependency")
      dependencies.set(finding.path, [
        ...(dependencies.get(finding.path) ?? []),
        finding.name,
      ]);
  for (const [manifest, unused] of [...dependencies].sort((a, b) =>
    compare(a[0], b[0]),
  ))
    add(
      {
        kind: "remove-dependency",
        does: `Remove ${names(unused)} from ${manifest}`,
        edits: [manifest],
        moves: [],
        creates: [],
        reach: [],
      },
      [],
    );

  const unexports = new Map<string, string[]>();
  for (const finding of findings)
    if (finding.kind === "unused-export" && finding.tier === "A")
      unexports.set(finding.path, [
        ...(unexports.get(finding.path) ?? []),
        finding.name,
      ]);
  for (const [path, unused] of [...unexports].sort((a, b) =>
    compare(a[0], b[0]),
  ))
    add(
      {
        kind: "unexport",
        does: `Remove \`export\` from ${names(unused)} in ${path}`,
        edits: [path],
        moves: [],
        creates: [],
        reach: [path],
      },
      [path],
    );

  for (const finding of findings) {
    if (finding.kind !== "split-file") continue;
    const creates = finding.parts.map((part) => part.file);
    add(
      {
        kind: "split-file",
        does: `Split ${finding.path}: ${finding.parts.map((part) => `${part.exports.join(", ")} to ${part.file}`).join("; ")}`,
        edits: sorted([finding.path, ...importersOf(finding.path)]),
        moves: [],
        creates,
        reach: [finding.path],
      },
      [finding.path],
    );
    changed.add(finding.path);
  }

  for (const finding of findings) {
    if (finding.kind !== "crowded-folder" || finding.tier !== "A") continue;
    for (const group of finding.groups) {
      const pairs = group.files.map((path): [string, string] => [
        path,
        `${group.folder}/${path.split("/").pop()}`,
      ]);
      add(
        {
          kind: "move-files",
          does: `Move ${group.files.length} files led by ${group.lead} into ${group.folder}`,
          edits: sorted(
            group.files
              .flatMap(importersOf)
              .filter((path) => !group.files.includes(path)),
          ),
          moves: pairs,
          creates: [],
          reach: group.files,
        },
        group.files,
      );
      for (const path of group.files) changed.add(path);
    }
  }

  const byTarget = new Map<string, Move[]>();
  for (const move of moves)
    byTarget.set(move.to, [...(byTarget.get(move.to) ?? []), move]);
  for (const [target, group] of [...byTarget].sort((a, b) =>
    compare(a[0], b[0]),
  )) {
    const files = group.map((move) => move.file);
    const folder = folderOf(target);
    add(
      {
        kind: "move-files",
        does: `Move ${files.length === 1 ? files[0] : `${files.length} files`} into module ${target}`,
        edits: sorted(
          files.flatMap(importersOf).filter((path) => !files.includes(path)),
        ),
        moves: files.map((path): [string, string] => [
          path,
          `${folder === "" ? "" : `${folder}/`}${path.split("/").pop()}`,
        ]),
        creates: [],
        reach: files,
      },
      files,
    );
    for (const path of files) changed.add(path);
  }

  const steps = drafts.map(({ reach, ...draft }, at): PlanStep => ({
    step: at + 1,
    ...draft,
    tests: tests(reach),
  }));
  return { steps, deferred };
}
