/**
 * Findings carveout does not compute itself: unused code and copies, read
 * from a detector's JSON. carveout runs no detector; the owner runs one and
 * passes the file. The reader knows fallow's output (`fallow --format json`,
 * the combined document, or `fallow dead-code --format json` alone).
 *
 * Each finding is checked against carveout's own graph where it can be. An
 * unused export no source importer takes, and an unused file no source
 * file imports, are `confirmed`. An unconfirmed export is often public
 * API: an `export *` barrel passes it to the package's entry, and users
 * outside the repository import it. A confirmed file is still Tier B: a
 * file loaded by name (a plugin folder, a route convention) has no importer
 * either, and its tests may not notice it gone. Only source files count:
 * tests, fixtures, docs and scripts are left out.
 */

import { existsSync, readFileSync, statSync } from "node:fs";
import { join, posix } from "node:path";
import { workspaceModuleResolver } from "../extract/compiler-config.js";
import { isSource, type SourceGraph } from "./model.js";

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
/** Copies are merged by a model only when this many are exact and in one package. */
const COPIES_MIN = 3;
/** Folders a bundler writes to, read back as `src` when no `outDir` says otherwise. */
const BUILD_FOLDER = /^(?:dist|lib|build|out|esm|cjs)(?=\/)/;
const SOURCE_EXTENSIONS = [
  ".ts",
  ".tsx",
  ".mts",
  ".cts",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
];
/** A generated file is written again from its source: an edit to it does not last. */
const GENERATED = /(?:^|[./_-])(?:gen|generated)(?:[./_-]|$)/;

export interface UnusedExportFinding {
  readonly kind: "unused-export";
  /** A when confirmed; B when an importer could take it, such as an `export *` barrel that makes it public API. */
  readonly tier: "A" | "B";
  readonly path: string;
  readonly name: string;
  readonly line: number;
  readonly typeOnly: boolean;
  /**
   * The file is no published package's entry and not generated, has a source importer, and
   * none takes the name, the whole module, or every name through
   * `export *`.
   */
  readonly confirmed: boolean;
  /** The detector's own id for it. */
  readonly id: string;
}

export interface UnusedFileFinding {
  readonly kind: "unused-file";
  readonly tier: "B";
  readonly path: string;
  /** No source file imports it in carveout's graph. */
  readonly confirmed: boolean;
  readonly id: string;
}

export interface UnusedDependencyFinding {
  readonly kind: "unused-dependency";
  readonly tier: "A";
  /** The `package.json` that lists it. */
  readonly path: string;
  readonly name: string;
  readonly location: string;
  readonly id: string;
}

export interface CopiesFinding {
  readonly kind: "copies";
  /** B when exact, in one package and at least `COPIES_MIN` times; C otherwise. */
  readonly tier: "B" | "C";
  /** The first instance's file, for sorting and display. */
  readonly path: string;
  readonly lines: number;
  readonly instances: readonly {
    readonly path: string;
    readonly start: number;
    readonly end: number;
  }[];
  /** Every instance is the same text once spaces are ignored. */
  readonly exact: boolean;
  readonly onePackage: boolean;
  readonly id: string;
}

export type DetectorFinding =
  | UnusedExportFinding
  | UnusedFileFinding
  | UnusedDependencyFinding
  | CopiesFinding;

export interface DetectorRead {
  readonly findings: readonly DetectorFinding[];
  /** Lines a merge of every Tier B copy would remove: each copy's lines past the first. */
  readonly copiedLines: number;
}

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const list = (value: unknown): Json[] =>
  Array.isArray(value) ? value.filter(isObject) : [];
const text = (value: unknown, fallback = ""): string =>
  typeof value === "string" ? value : fallback;
const number = (value: unknown, fallback = 0): number =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;

/** Whether a parsed document looks like fallow's output. */
export function isDetectorOutput(value: unknown): boolean {
  if (!isObject(value)) return false;
  return (
    isObject(value["check"]) ||
    isObject(value["dupes"]) ||
    Array.isArray(value["unused_exports"]) ||
    Array.isArray(value["clone_groups"])
  );
}

function packageOf(path: string, packageRoots: readonly string[]): string {
  return (
    packageRoots.find(
      (root) => root === "" || path === root || path.startsWith(`${root}/`),
    ) ?? ""
  );
}

/** Every path an `exports` entry (or a `main`) names for a subpath, under any condition. */
function targetsOf(exported: unknown, subpath: string): string[] {
  const out: string[] = [];
  const walk = (value: unknown): void => {
    if (typeof value === "string") out.push(value);
    else if (Array.isArray(value)) value.forEach(walk);
    else if (isObject(value)) Object.values(value).forEach(walk);
  };
  const key = subpath === "" ? "." : `./${subpath}`;
  if (
    isObject(exported) &&
    Object.keys(exported).some((name) => name.startsWith("."))
  )
    walk(exported[key]);
  else if (key === ".") walk(exported);
  return out;
}

/**
 * Source files that are a published package's way in: each `exports`
 * subpath (patterns left out), or `module`, `main` or `types` when there
 * is no `exports`, of every `package.json` not marked private. Their
 * exports are public API, whoever imports them inside the repository.
 */
export function publicEntries(root: string, graph: SourceGraph): Set<string> {
  const packages = new Map<string, string>();
  const published: [string, string, unknown, string[]][] = [];
  for (const folder of graph.packageRoots) {
    let manifest: unknown;
    try {
      manifest = JSON.parse(
        readFileSync(join(root, folder, "package.json"), "utf8"),
      );
    } catch {
      continue;
    }
    if (!isObject(manifest) || typeof manifest["name"] !== "string") continue;
    const name = manifest["name"];
    packages.set(name, join(root, folder));
    if (manifest["private"] === true) continue;
    const exported = manifest["exports"];
    const subpaths =
      isObject(exported) &&
      Object.keys(exported).some((key) => key.startsWith("."))
        ? Object.keys(exported).filter(
            (key) => key.startsWith(".") && !key.includes("*"),
          )
        : ["."];
    published.push([
      name,
      folder,
      manifest["exports"] ??
        manifest["module"] ??
        manifest["main"] ??
        manifest["types"],
      subpaths,
    ]);
  }
  const resolveSpecifier = workspaceModuleResolver(root, () => packages);
  const entries = new Set<string>();
  const isFile = (path: string) =>
    existsSync(join(root, path)) && statSync(join(root, path)).isFile();
  // A bundler's output named in `exports` has no `outDir` to read it back
  // by: drop the build folder and up to two folders under it (`dist/types`,
  // `dist/cjs`), with and without `src` in front.
  const fromBuild = (folder: string, target: string): string | null => {
    const base = posix
      .normalize(target)
      .replace(/^\.\//, "")
      .replace(/(\.d)?\.[cm]?[jt]sx?$/, "");
    const candidates = [base];
    if (BUILD_FOLDER.test(base)) {
      const rest = base.split("/").slice(1);
      for (let drop = 0; drop <= 2 && drop < rest.length; drop++) {
        const tail = rest.slice(drop).join("/");
        candidates.push(`src/${tail}`, tail);
      }
    }
    for (const candidate of candidates)
      for (const extension of SOURCE_EXTENSIONS)
        for (const path of [
          `${candidate}${extension}`,
          `${candidate}/index${extension}`,
        ]) {
          const full = folder === "" ? path : `${folder}/${path}`;
          if (isFile(full)) return full;
        }
    return null;
  };
  for (const [name, folder, exported, subpaths] of published)
    for (const subpath of subpaths) {
      const bare = subpath.replace(/^\.\/?/, "");
      let file = resolveSpecifier(bare === "" ? name : `${name}/${bare}`);
      for (const target of file === null ? targetsOf(exported, bare) : []) {
        file = fromBuild(folder, target);
        if (file !== null) break;
      }
      if (file !== null) entries.add(file);
    }
  return entries;
}

/** Reads a detector's output against the graph. Lines of copies are read from the checkout to tell exact from near. */
export function readDetector(
  root: string,
  graph: SourceGraph,
  output: unknown,
): DetectorRead {
  if (!isDetectorOutput(output))
    throw new Error(
      "Not a detector output carveout reads: expected fallow's JSON (`fallow --format json`).",
    );
  const document = output as Json;
  const check = isObject(document["check"]) ? document["check"] : document;
  const dupes = isObject(document["dupes"]) ? document["dupes"] : document;

  const indexOf = new Map(graph.files.map((file, at) => [file.path, at]));
  const entries = publicEntries(root, graph);
  const linksTo = new Map<number, (typeof graph.links)[number][]>();
  for (const link of graph.links)
    linksTo.set(link.to, [...(linksTo.get(link.to) ?? []), link]);
  const takes = (at: number, name: string) =>
    (linksTo.get(at) ?? []).some(
      (link) =>
        link.names === null ||
        link.names.includes(name) ||
        link.forwards === "*" ||
        (link.forwards !== null && link.forwards.includes(name)),
    );

  const findings: DetectorFinding[] = [];
  for (const entry of [
    ...list(check["unused_exports"]),
    ...list(check["unused_types"]),
  ]) {
    if (entry["is_re_export"] === true) continue;
    const path = text(entry["path"]);
    const name = text(entry["export_name"]);
    if (path === "" || name === "" || !isSource(path)) continue;
    const at = indexOf.get(path);
    // A file nothing imports is loaded some other way (by name, by a framework's convention), and may be read for this name.
    // A published entry's exports are public API.
    const confirmed =
      at !== undefined &&
      !entries.has(path) &&
      !GENERATED.test(path) &&
      (linksTo.get(at) ?? []).length > 0 &&
      !takes(at, name);
    findings.push({
      kind: "unused-export",
      tier: confirmed ? "A" : "B",
      path,
      name,
      line: number(entry["line"]),
      typeOnly: entry["is_type_only"] === true,
      confirmed,
      id: text(entry["finding_id"]),
    });
  }
  for (const entry of list(check["unused_files"])) {
    const path = text(entry["path"]);
    if (path === "" || !isSource(path)) continue;
    const at = indexOf.get(path);
    findings.push({
      kind: "unused-file",
      tier: "B",
      path,
      confirmed: at !== undefined && (linksTo.get(at) ?? []).length === 0,
      id: text(entry["finding_id"]),
    });
  }
  for (const entry of [
    ...list(check["unused_dependencies"]),
    ...list(check["unused_dev_dependencies"]),
  ]) {
    const name = text(entry["package_name"]);
    if (name === "") continue;
    findings.push({
      kind: "unused-dependency",
      tier: "A",
      path: text(entry["path"], "package.json"),
      name,
      location: text(entry["location"], "dependencies"),
      id: text(entry["finding_id"]),
    });
  }

  const fileLines = new Map<string, string[] | null>();
  const linesOf = (path: string) => {
    if (!fileLines.has(path)) {
      try {
        fileLines.set(path, readFileSync(join(root, path), "utf8").split("\n"));
      } catch {
        fileLines.set(path, null);
      }
    }
    return fileLines.get(path) ?? null;
  };
  let copiedLines = 0;
  for (const group of list(dupes["clone_groups"])) {
    const instances = list(group["instances"])
      .map((instance) => ({
        path: text(instance["file"]),
        start: number(instance["start_line"]),
        end: number(instance["end_line"]),
      }))
      .filter(
        (instance) =>
          instance.path !== "" &&
          isSource(instance.path) &&
          instance.start > 0 &&
          instance.end >= instance.start,
      )
      .sort((a, b) => compare(a.path, b.path) || a.start - b.start);
    const first = instances[0];
    if (first === undefined || instances.length < 2) continue;
    const bodies = instances.map(
      (instance) =>
        linesOf(instance.path)
          ?.slice(instance.start - 1, instance.end)
          .join("\n")
          .replace(/\s+/g, "") ?? null,
    );
    const exact = bodies.every((body) => body !== null && body === bodies[0]);
    const onePackage =
      new Set(
        instances.map((instance) =>
          packageOf(instance.path, graph.packageRoots),
        ),
      ).size === 1;
    const lines = first.end - first.start + 1;
    const tier =
      exact && onePackage && instances.length >= COPIES_MIN ? "B" : "C";
    if (tier === "B") copiedLines += lines * (instances.length - 1);
    findings.push({
      kind: "copies",
      tier,
      path: first.path,
      lines,
      instances,
      exact,
      onePackage,
      id: text(group["fingerprint"]),
    });
  }
  return { findings, copiedLines };
}
