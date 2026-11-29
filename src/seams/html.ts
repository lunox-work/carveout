/**
 * The page `carveout seams` writes: the numbers between modules as they are
 * and under the proposal, one drawing of the modules for each, and the
 * lists behind them. One file, no script, nothing fetched.
 */

import { fontFaces } from "../map/html.js";
import type { Finding } from "./findings.js";
import type { Seams } from "./index.js";
import type { ModuleEdge, Score } from "./model.js";
import { GIANT_FUNCTION_BRANCHES, GIANT_FUNCTION_LINES } from "./shape.js";

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const escapeHtml = (text: string) => text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);
const fmt = (n: number) => Math.round(n).toLocaleString("en-GB");
const plural = (n: number, one: string, many = `${one}s`) => `${fmt(n)} ${n === 1 ? one : many}`;

/** Modules drawn before the drawing leaves the least connected out. */
const DRAWN_MAX = 60;
/** Modules side by side in one row of the drawing. */
const ROW_MAX = 7;
const BOX = { width: 168, height: 40, gapX: 18, gapY: 46 } as const;
/** Rows a list shows before it points at `--json`. */
const LIST_MAX = 200;

export interface Place {
  readonly name: string;
  readonly x: number;
  readonly y: number;
}

export interface Layout {
  readonly width: number;
  readonly height: number;
  readonly places: readonly Place[];
  /** Modules that import or are imported and are not drawn. */
  readonly left: number;
  /** Modules with no import to or from another, never drawn. */
  readonly alone: number;
}

/**
 * Where each module is drawn, the same for both states so that only the
 * edges change between them: importers above what they import, by the
 * longest chain of imports under each module once the proposal's cycle
 * edges are left out, and a wide layer wrapped into rows. Within a row,
 * modules sit under the average of what imports them.
 */
export function layoutOf(before: Score, after: Score): Layout {
  const weight = new Map<string, number>();
  const names = new Set<string>();
  for (const edge of [...before.edges, ...after.edges]) {
    names.add(edge.from);
    names.add(edge.to);
    weight.set(edge.from, (weight.get(edge.from) ?? 0) + edge.imports);
    weight.set(edge.to, (weight.get(edge.to) ?? 0) + edge.imports);
  }
  const cycled = new Set([...before.cycles.flat(), ...after.cycles.flat()]);
  const ranked = [...names].sort((a, b) => Number(cycled.has(b)) - Number(cycled.has(a)) || (weight.get(b) ?? 0) - (weight.get(a) ?? 0) || compare(a, b));
  const drawn = new Set(ranked.slice(0, DRAWN_MAX));
  const all = new Set([...before.rows, ...after.rows].map((row) => row.name));
  const down = new Map<string, string[]>();
  const up = new Map<string, string[]>();
  for (const edge of after.edges) {
    if (edge.back || !drawn.has(edge.from) || !drawn.has(edge.to)) continue;
    down.set(edge.from, [...(down.get(edge.from) ?? []), edge.to]);
    up.set(edge.to, [...(up.get(edge.to) ?? []), edge.from]);
  }
  // The longest chain of imports under a module; the edges kept have no cycle, so this ends.
  const depth = new Map<string, number>();
  const depthOf = (name: string): number => {
    const known = depth.get(name);
    if (known !== undefined) return known;
    depth.set(name, 0);
    const value = Math.max(0, ...(down.get(name) ?? []).map((to) => depthOf(to) + 1));
    depth.set(name, value);
    return value;
  };
  for (const name of drawn) depthOf(name);
  const top = Math.max(0, ...depth.values());
  const layers: string[][] = Array.from({ length: top + 1 }, () => []);
  for (const name of [...drawn].sort(compare)) (layers[top - (depth.get(name) ?? 0)] as string[]).push(name);
  const column = new Map<string, number>();
  const rows: string[][] = [];
  for (const layer of layers) {
    const mean = (name: string) => {
      const above = (up.get(name) ?? []).map((from) => column.get(from)).filter((at): at is number => at !== undefined);
      return above.length === 0 ? Number.POSITIVE_INFINITY : above.reduce((sum, at) => sum + at, 0) / above.length;
    };
    const ordered = [...layer].sort((a, b) => mean(a) - mean(b) || compare(a, b));
    for (let at = 0; at < ordered.length; at += ROW_MAX) {
      const row = ordered.slice(at, at + ROW_MAX);
      row.forEach((name, k) => column.set(name, k + (ROW_MAX - row.length) / 2));
      rows.push(row);
    }
  }
  const width = ROW_MAX * BOX.width + (ROW_MAX - 1) * BOX.gapX;
  const places = rows.flatMap((row, r) =>
    row.map((name) => ({ name, x: Math.round((column.get(name) ?? 0) * (BOX.width + BOX.gapX)), y: r * (BOX.height + BOX.gapY) })),
  );
  return {
    width,
    height: Math.max(BOX.height, rows.length * (BOX.height + BOX.gapY) - BOX.gapY),
    places,
    left: names.size - drawn.size,
    alone: [...all].filter((name) => !names.has(name)).length,
  };
}

/** A module's name cut to its last folders when the whole does not fit. */
function shortName(name: string, max = 21): string {
  if (name.length <= max) return name;
  const parts = name.split("/");
  let kept = parts.pop() ?? name;
  while (parts.length > 0 && `…/${parts[parts.length - 1]}/${kept}`.length <= max) kept = `${parts.pop()}/${kept}`;
  return kept.length + 2 > max ? `…${kept.slice(-(max - 1))}` : `…/${kept}`;
}

function edgePath(from: Place, to: Place): string {
  const fx = from.x + BOX.width / 2;
  const tx = to.x + BOX.width / 2;
  if (from.y === to.y) {
    // Side by side: an arc over the row.
    const lift = 18 + Math.min(22, Math.abs(tx - fx) / 24);
    return `M${fx} ${from.y}C${fx} ${from.y - lift},${tx} ${to.y - lift},${tx} ${to.y}`;
  }
  const downward = to.y > from.y;
  const fy = downward ? from.y + BOX.height : from.y;
  const ty = downward ? to.y : to.y + BOX.height;
  const bend = Math.max(18, Math.abs(ty - fy) / 2);
  return `M${fx} ${fy}C${fx} ${fy + (downward ? bend : -bend)},${tx} ${ty + (downward ? -bend : bend)},${tx} ${ty}`;
}

/** One state's drawing. */
export function renderGraph(layout: Layout, state: Score, other: Score, id: string): string {
  const at = new Map(layout.places.map((place) => [place.name, place]));
  const rows = new Map(state.rows.map((row) => [row.name, row]));
  const elsewhere = new Set(other.rows.map((row) => row.name));
  const drawn = (edge: ModuleEdge) => at.has(edge.from) && at.has(edge.to);
  const stroke = (edge: ModuleEdge) => (1 + Math.min(3, Math.log2(edge.imports))).toFixed(1);
  const line = (edge: ModuleEdge) =>
    `<path class="${edge.back ? "back" : "fwd"}" d="${edgePath(at.get(edge.from) as Place, at.get(edge.to) as Place)}" stroke-width="${stroke(edge)}" marker-end="url(#${id}-${edge.back ? "b" : "f"})"><title>${escapeHtml(`${edge.from} imports ${edge.to}: ${plural(edge.imports, "import")}${edge.back ? ", closing a cycle" : ""}`)}</title></path>`;
  const edges = state.edges.filter(drawn);
  const boxes = layout.places
    .map((place) => {
      const row = rows.get(place.name);
      const kind = row === undefined ? "gone" : row.inCycle ? "cycle" : elsewhere.has(place.name) ? "" : "new";
      const sub = row === undefined ? "no files" : `${plural(row.files, "file")} · ${fmt(row.lines)} lines`;
      return `<g class="box ${kind}" transform="translate(${place.x} ${place.y})"><title>${escapeHtml(place.name)}</title><rect width="${BOX.width}" height="${BOX.height}" rx="6"/><text x="10" y="17" class="nm">${escapeHtml(shortName(place.name))}</text><text x="10" y="31" class="sb">${escapeHtml(sub)}</text></g>`;
    })
    .join("");
  const marker = (suffix: string, cls: string) =>
    `<marker id="${id}-${suffix}" viewBox="0 0 8 8" refX="7" refY="4" markerUnits="userSpaceOnUse" markerWidth="9" markerHeight="9" orient="auto-start-reverse"><path class="${cls}" d="M0 0L8 4L0 8z"/></marker>`;
  const pad = 26;
  return `<svg viewBox="${-pad} ${-pad - 14} ${layout.width + 2 * pad} ${layout.height + 2 * pad + 14}" role="img" aria-label="${escapeHtml(`${plural(layout.places.length, "module")} and the imports between them`)}"><defs>${marker("f", "fa")}${marker("b", "ba")}</defs>${edges
    .filter((edge) => !edge.back)
    .map(line)
    .join("")}${edges
    .filter((edge) => edge.back)
    .map(line)
    .join("")}${boxes}</svg>`;
}

const numbersOf = (state: Score) => ({ cycled: state.modulesInCycles, modules: state.modules, back: state.backImports.length, cross: state.crossImports, percent: state.crossPercent });

/** The command's summary, as its first lines print it and the page's heading says it. */
export function headline(seams: Seams): string[] {
  const { files } = seams;
  const before = numbersOf(seams.before);
  const after = numbersOf(seams.after);
  const lines = [
    before.cycled === 0
      ? `No cycle between ${plural(before.modules, "module")}.`
      : `${fmt(before.cycled)} of ${plural(before.modules, "module")} import each other in a cycle; ${plural(before.back, "import")} ${before.back === 1 ? "closes" : "close"} ${seams.before.cycles.length === 1 ? "it" : "them"}.`,
    `${plural(files.files, "source file")}, ${fmt(files.lines)} lines, ${plural(files.imports, "import")} between them, ${fmt(before.percent)}% across modules. A file loads ${fmt(files.reach.median)} at the median, ${fmt(files.reach.p90)} at the 90th percentile${files.reachSampled === null ? "" : ` (measured on ${fmt(files.reachSampled)} files)`}.`,
  ];
  if (seams.moves.length > 0) {
    const added = after.modules - before.modules;
    lines.push(
      `${seams.source === "file" ? "The modules file moves" : "Proposed:"} ${plural(seams.moves.length, "file")}${seams.source === "file" ? "" : " moved"}${added > 0 ? `, ${plural(added, "new module")}` : ""}. After: ${fmt(after.cycled)} of ${fmt(after.modules)} in a cycle, ${plural(after.back, "import")} closing ${after.back === 1 ? "one" : "them"}.`,
    );
  } else if (seams.source === "folders" && before.cycled > 0) lines.push("No file move alone breaks a cycle here: the imports that close them are listed.");
  return lines;
}

const KIND_LABEL: Record<Finding["kind"], [string, string]> = {
  "giant-function": ["giant function", "giant functions"],
  "split-file": ["file to split", "files to split"],
  "separable-file": ["file that can lose exports", "files that can lose exports"],
  "giant-class": ["giant class", "giant classes"],
  "forwarding-class": ["forwarding class", "forwarding classes"],
  "reexport-chain": ["re-export chain", "re-export chains"],
  "unused-export": ["unused export", "unused exports"],
  "unused-file": ["unused file", "unused files"],
  "unused-dependency": ["unused dependency", "unused dependencies"],
  copies: ["copy", "copies"],
  "crowded-folder": ["crowded folder", "crowded folders"],
};

/** One finding as text: where it is, what was measured, and the fix. */
export function describeFinding(finding: Finding): { where: string; what: string; fix: string } {
  switch (finding.kind) {
    case "giant-function":
      return {
        where: `${finding.path}:${finding.line} ${finding.name}`,
        what: `${plural(finding.lines, "line")}, ${plural(finding.branches, "branch", "branches")}${finding.nested * 2 >= finding.lines ? `, ${fmt(finding.nested)} of the lines in functions nested in it` : ""}`,
        fix: finding.nested * 2 >= finding.lines ? "Move the nested functions out" : "Take parts out into named functions",
      };
    case "split-file":
      return {
        where: finding.path,
        what: `${fmt(finding.lines)} lines, ${fmt(finding.linesLeft)} after: ${finding.parts.map((part) => `${part.file.split("/").pop()} (${plural(part.lines, "line")}: ${part.exports.join(", ")})`).join("; ")}`,
        fix: `Move ${finding.parts.length === 1 ? "the part" : `the ${fmt(finding.parts.length)} parts`} its importers use apart into new files`,
      };
    case "separable-file":
      return {
        where: finding.path,
        what: `${fmt(finding.lines)} lines; ${plural(finding.pieces.length, "export")} could leave on their own, ${fmt(finding.movable)} lines besides the largest`,
        fix: "Group the exports into files; the grouping is checked before anything moves",
      };
    case "giant-class":
      return { where: `${finding.path}:${finding.line} ${finding.name}`, what: `${plural(finding.lines, "line")}, ${plural(finding.methods, "method")}`, fix: "Split the class" };
    case "forwarding-class":
      return {
        where: `${finding.path}:${finding.line} ${finding.name}`,
        what: `${fmt(finding.forwarding)} of ${plural(finding.methods, "method")} only pass their arguments to this.${finding.field}`,
        fix: `Remove the layer; callers use this.${finding.field}'s methods`,
      };
    case "reexport-chain":
      return { where: finding.path, what: `re-exports from ${finding.through.join(", ")}, which only re-exports too`, fix: "Re-export from the file that declares the names" };
    case "unused-export":
      return {
        where: `${finding.path}:${finding.line} ${finding.name}`,
        what: `${finding.typeOnly ? "a type " : ""}no file imports${finding.confirmed ? "; carveout's graph agrees" : "; carveout's graph sees an importer that may take it"}`,
        fix: "Remove `export`; the typecheck shows any user",
      };
    case "unused-file":
      return { where: finding.path, what: finding.confirmed ? "no source file imports it" : "the detector says unused; carveout's graph sees an importer", fix: "Delete it once nothing loads it by name" };
    case "unused-dependency":
      return { where: finding.path, what: `${finding.name} in ${finding.location}, imported nowhere`, fix: "Remove it from package.json" };
    case "crowded-folder":
      return {
        where: finding.path === "" ? "." : finding.path,
        what: `${fmt(finding.files)} of the package's ${plural(finding.packageFiles, "source file")} loose in it${finding.groups.length > 0 ? `; ${finding.groups.map((group) => `${group.folder.split("/").pop()} (${plural(group.files.length, "file")}, led by ${group.lead.split("/").pop()})`).join(", ")}; ${fmt(finding.left)} stay` : "; no file alone leads to three or more"}`,
        fix: finding.groups.length > 0 ? "Move each group into its folder" : "Group the files by hand or with a model",
      };
    case "copies":
      return {
        where: finding.instances.map((instance) => `${instance.path}:${instance.start}`).join(", "),
        what: `${plural(finding.instances.length, "copy", "copies")} of ${plural(finding.lines, "line")}${finding.exact ? ", exact" : ", alike"}${finding.onePackage ? "" : ", across packages"}`,
        fix: finding.tier === "B" ? "Merge into one shared function" : "The owner's call: not every copy is debt",
      };
  }
}

/** The findings as lines of text: counts by kind, then the first few. */
export function findingLines(seams: Seams, shown = 8): string[] {
  const { findings, mess } = seams;
  if (findings.length === 0) return ["Inside files: nothing found."];
  const counts = new Map<Finding["kind"], number>();
  for (const finding of findings) counts.set(finding.kind, (counts.get(finding.kind) ?? 0) + 1);
  const large = mess.before.largeFileLines === mess.after.largeFileLines ? "" : `, ${fmt(mess.after.largeFileLines)} after the splits`;
  const detected = mess.before.unusedExports === null ? "" : ` ${plural(mess.before.unusedExports, "unused export")}, ${plural(mess.before.unusedFiles ?? 0, "unused file")}, ${fmt(mess.before.copiedLines ?? 0)} lines in copies to merge.`;
  return [
    `Inside files: ${[...counts].map(([kind, n]) => `${fmt(n)} ${KIND_LABEL[kind][n === 1 ? 0 : 1]}`).join(", ")}. ${fmt(mess.before.giantFunctionLines)} lines in giant functions; ${fmt(mess.before.largeFileLines)} in ${plural(mess.before.largeFiles, "large file")}${large}.${detected}`,
    ...findings.slice(0, shown).map((finding) => {
      const { where, what } = describeFinding(finding);
      return `  ${finding.tier}  ${KIND_LABEL[finding.kind][0]}: ${where}, ${what}`;
    }),
    ...(findings.length > shown ? [`  and ${fmt(findings.length - shown)} more`] : []),
    ...planLines(seams),
  ];
}

/** The plan as lines of text: how many steps, and the first few. */
export function planLines(seams: Seams, shown = 5): string[] {
  const { steps, deferred } = seams.plan;
  if (steps.length === 0) return ["Plan: no Tier A step."];
  return [
    `Plan: ${plural(steps.length, "Tier A step")}, each applied, tested and undone alone${deferred > 0 ? `; ${fmt(deferred)} more wait for the next run` : ""}.`,
    ...steps.slice(0, shown).map((step) => `  ${fmt(step.step)}. ${step.does} (${plural(step.edits.length + step.moves.length, "file")}, ${plural(step.tests.length, "test")})`),
    ...(steps.length > shown ? [`  and ${fmt(steps.length - shown)} more`] : []),
  ];
}

function table(head: readonly string[], rows: readonly (readonly string[])[], numeric: readonly number[] = []): string {
  const cell = (tag: string, text: string, at: number) => `<${tag}${numeric.includes(at) ? ' class="n"' : ""}>${text}</${tag}>`;
  return `<div class="scroll"><table><thead><tr>${head.map((text, at) => cell("th", escapeHtml(text), at)).join("")}</tr></thead><tbody>${rows
    .map((row) => `<tr>${row.map((text, at) => cell("td", text, at)).join("")}</tr>`)
    .join("")}</tbody></table></div>`;
}

const code = (text: string) => `<code>${escapeHtml(text)}</code>`;
const more = (shown: number, total: number) => (total > shown ? `<p class="m small">${fmt(total - shown)} more in <code>carveout seams --json</code>.</p>` : "");

/** The page. */
export function renderSeamsHtml(seams: Seams, options: { readonly fonts?: string } = {}): string {
  const { before, after, files, moves } = seams;
  const changed = moves.length > 0;
  const layout = layoutOf(before, after);
  const b = numbersOf(before);
  const a = numbersOf(after);
  const stat = (label: string, was: number, now: number, unit = "", judged = true) =>
    `<div class="stat"><div class="k">${escapeHtml(label)}</div><div class="v">${changed && was !== now ? `<s>${fmt(was)}${unit}</s><b${judged ? ` class="${now < was ? "g" : "r"}"` : ""}>${fmt(now)}${unit}</b>` : `<b>${fmt(was)}${unit}</b>`}</div></div>`;
  const undrawn = [
    layout.left > 0 ? `${plural(layout.left, "module")} with the fewest imports ${layout.left === 1 ? "is" : "are"} not drawn` : "",
    layout.alone > 0 ? `${plural(layout.alone, "module")} ${layout.alone === 1 ? "has" : "have"} no import to or from another` : "",
  ].filter((text) => text !== "");
  const wasCycled = new Set(before.cycles.flat());
  const moduleRows = [...after.rows]
    .sort((x, y) => y.lines - x.lines || compare(x.name, y.name))
    .map((row) => [
      code(row.name),
      fmt(row.files),
      fmt(row.lines),
      fmt(row.importsOut),
      fmt(row.importsIn),
      fmt(row.reach),
      `${fmt(row.surfaceFiles)} of ${fmt(row.files)}`,
      row.inCycle ? '<span class="r">in a cycle</span>' : wasCycled.has(row.name) ? '<span class="g">out of its cycle</span>' : "",
    ]);
  const backRows = after.backImports.slice(0, LIST_MAX).map((link) => [code(`${link.from}${link.line === null ? "" : `:${link.line}`}`), code(link.to), escapeHtml(link.names === null ? "the whole module" : link.names.join(", "))]);
  const moveRows = moves.slice(0, LIST_MAX).map((move) => [code(move.file), code(move.from), code(move.to), fmt(move.importers), fmt(move.importersThere), fmt(move.importerModules)]);
  const largeRows = files.large.map((file) => [code(file.path), fmt(file.lines), file.shape === null || file.shape === "units" ? "many units" : `one ${file.shape === "data" ? "block of data" : file.shape}`, file.exports === null ? "" : fmt(file.exports), fmt(file.importers), fmt(file.importerModules), file.groups > 1 ? fmt(file.groups) : ""]);
  const findingRows = seams.findings.slice(0, LIST_MAX).map((finding) => {
    const { where, what, fix } = describeFinding(finding);
    return [escapeHtml(KIND_LABEL[finding.kind][0]), code(where), escapeHtml(what), escapeHtml(fix), finding.tier];
  });
  const { mess } = seams;
  const splits = mess.before.largeFileLines !== mess.after.largeFileLines;
  const messStat = (label: string, was: number, now: number) =>
    `<div class="stat"><div class="k">${escapeHtml(label)}</div><div class="v">${was !== now ? `<s>${fmt(was)}</s><b class="${now < was ? "g" : "r"}">${fmt(now)}</b>` : `<b>${fmt(was)}</b>`}</div></div>`;
  const summary = headline(seams);
  return `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(`carveout seams · ${seams.repo}`)}</title>
<style>
${options.fonts ?? fontFaces()}
:root{--bg:#09090b;--panel:#111114;--line:rgb(255 255 255/.08);--text:#fafafa;--muted:#71717a;--dim:#a1a1aa;--good:#22c55e;--bad:#f43f5e;--new:#38bdf8}
*{box-sizing:border-box;margin:0}
body{background:var(--bg);color:var(--text);font-family:Sans,"DM Sans",system-ui,sans-serif;font-size:14px;line-height:1.55;padding:0 0 80px}
code{font-family:Mono,ui-monospace,monospace;font-size:.92em}
b{font-weight:500}
.g{color:var(--good)}.r{color:var(--bad)}.m{color:var(--muted)}.small{font-size:12px}
.wrap{max-width:1352px;margin:0 auto;padding:0 28px}
header{border-bottom:1px solid var(--line);padding:16px 0}
.mark{font-family:Mono,monospace;font-weight:500;font-size:15px;letter-spacing:.02em}
.mark span{color:var(--muted)}
h1{font-family:Display,"Space Grotesk",sans-serif;font-weight:600;font-size:clamp(26px,3.4vw,40px);line-height:1.1;letter-spacing:-.03em;margin:36px 0 10px;max-width:26ch}
.lead{color:var(--dim);max-width:86ch}
.stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:1px;background:var(--line);border:1px solid var(--line);border-radius:10px;overflow:hidden;margin:28px 0 0}
.stat{background:var(--panel);padding:16px 18px}
.stat .k{font:500 11px Mono,monospace;text-transform:uppercase;letter-spacing:.12em;color:var(--muted);margin-bottom:8px}
.stat .v{font-family:Display,"Space Grotesk",sans-serif;font-weight:600;font-size:30px;letter-spacing:-.03em;line-height:1;display:flex;align-items:baseline;gap:10px}
.stat s{color:var(--muted);font-size:20px;text-decoration-thickness:1px}
h2{font:500 12px Mono,monospace;text-transform:uppercase;letter-spacing:.14em;color:var(--muted);margin:44px 0 12px}
.fig{border:1px solid var(--line);border-radius:10px;background:var(--panel);overflow:hidden}
.seg{display:flex;align-items:center;gap:4px;padding:10px 12px;border-bottom:1px solid var(--line)}
.seg label{font:500 13px Mono,monospace;color:var(--dim);border-radius:6px;padding:6px 12px;cursor:pointer}
.seg label:hover{color:var(--text)}
.seg .legend{margin-left:auto;display:flex;gap:16px;font:12px Mono,monospace;color:var(--muted);flex-wrap:wrap;justify-content:flex-end}
.seg .legend i{display:inline-block;width:14px;height:0;border-top:2px solid var(--dim);vertical-align:middle;margin-right:6px}
.seg .legend i.b{border-color:var(--bad)}.seg .legend i.n{border-top:2px dashed var(--new)}
input[name=state]{position:absolute;opacity:0;pointer-events:none}
.stage{overflow-x:auto;padding:8px}
.stage svg{display:none;min-width:900px;width:100%;height:auto}
#s-before:checked~.fig .seg label[for=s-before],#s-after:checked~.fig .seg label[for=s-after]{background:rgb(255 255 255/.09);color:var(--text)}
#s-before:focus-visible~.fig .seg label[for=s-before],#s-after:focus-visible~.fig .seg label[for=s-after]{outline:2px solid var(--new);outline-offset:1px}
#s-before:checked~.fig .stage svg.before,#s-after:checked~.fig .stage svg.after{display:block}
svg path{fill:none}
svg .fwd{stroke:rgb(255 255 255/.13)}
svg .back{stroke:var(--bad);stroke-opacity:.9}
svg .fa{fill:rgb(255 255 255/.3)}svg .ba{fill:var(--bad)}
svg .box rect{fill:#18181b;stroke:rgb(255 255 255/.14)}
svg .box.cycle rect{stroke:var(--bad);fill:#2a1219}
svg .box.new rect{stroke:var(--new);stroke-dasharray:4 3}
svg .box.gone rect{stroke-dasharray:2 4;fill:#0d0d10}
svg .box.gone text{fill:var(--muted)}
svg text{font-family:Mono,ui-monospace,monospace;fill:var(--text)}
svg .nm{font-size:11.5px;font-weight:500}
svg .sb{font-size:10px;fill:var(--muted)}
.note{color:var(--muted);font-size:12.5px;margin-top:10px;max-width:100ch}
.scroll{overflow-x:auto;border:1px solid var(--line);border-radius:10px}
table{border-collapse:collapse;width:100%;font-size:13px}
th{font:500 11px Mono,monospace;text-transform:uppercase;letter-spacing:.08em;color:var(--muted);text-align:left;padding:10px 14px;border-bottom:1px solid var(--line);white-space:nowrap;background:var(--panel)}
td{padding:7px 14px;border-bottom:1px solid var(--line);vertical-align:top}
tr:last-child td{border-bottom:0}
td.n,th.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
td code{overflow-wrap:anywhere}
details{border:1px solid var(--line);border-radius:10px;background:var(--panel)}
summary{cursor:pointer;padding:12px 14px;font:500 13px Mono,monospace;color:var(--dim)}
pre{margin:0;padding:0 14px 14px;overflow-x:auto;font:12px/1.5 Mono,ui-monospace,monospace;color:var(--dim)}
@media (max-width:760px){.wrap{padding:0 16px}.stats{grid-template-columns:repeat(2,minmax(0,1fr))}.seg .legend{display:none}}
</style>
</head>
<body>
<div class="wrap">
<header><div class="mark">carveout <span>seams · ${escapeHtml(seams.repo)}</span></div></header>
<h1>${escapeHtml(summary[0] ?? "")}</h1>
<p class="lead">${summary.slice(1).map(escapeHtml).join(" ")}</p>
<div class="stats">
${stat("Modules in a cycle", b.cycled, a.cycled)}
${stat("Imports closing a cycle", b.back, a.back)}
${stat("Imports across modules", b.percent, a.percent, "%")}
${stat("Modules", b.modules, a.modules, "", false)}
</div>
<h2>The modules and the imports between them</h2>
<input type="radio" name="state" id="s-before" checked>
<input type="radio" name="state" id="s-after"${changed ? "" : " disabled"}>
<div class="fig">
<div class="seg"><label for="s-before">${changed ? "Before" : "Today"}</label>${changed ? '<label for="s-after">After</label>' : ""}<div class="legend"><span><i></i>imports</span><span><i class="b"></i>closes a cycle</span>${changed ? '<span><i class="n"></i>new module</span>' : ""}</div></div>
<div class="stage">${renderGraph(layout, before, after, "gb").replace("<svg ", '<svg class="before" ')}${changed ? renderGraph(layout, after, before, "ga").replace("<svg ", '<svg class="after" ') : ""}</div>
</div>
<p class="note">A module is a folder of source files${seams.depth === null ? ", as the modules file names them" : `: ${seams.depth === 0 ? "each package" : `the first ${seams.depth === 1 ? "folder" : `${seams.depth} folders`} under each package's source root`}`}. Importers are drawn above what they import. Tests, test support and type declarations are left out, and an import of types alone counts for neither cycles nor reach.${undrawn.length === 0 ? "" : ` ${undrawn.join("; ")}.`}</p>
${
  changed
    ? `<h2>${escapeHtml(plural(moves.length, "move"))}</h2>
${table(["File", "From", "To", "Imported by", "Of them, in the module it joins", "From modules"], moveRows, [3, 4, 5])}${more(moveRows.length, moves.length)}
<p class="note">Imported by: the source files that import it, types included. Moving a file changes no import: it changes which modules each import is counted between.</p>`
    : ""
}
${
  after.backImports.length > 0
    ? `<h2>${escapeHtml(`${plural(after.backImports.length, "import")} that ${after.backImports.length === 1 ? "closes a cycle" : "close a cycle"}${changed ? " after the moves" : ""}`)}</h2>
${table(["Import in", "Of", "Names"], backRows)}${more(backRows.length, after.backImports.length)}
<p class="note">These point against the order of their cycle. No move of a whole file removes them: the name has to move, or the import has to turn around.</p>`
    : ""
}
<h2>${escapeHtml(plural(after.rows.length, "module"))}</h2>
${table(["Module", "Files", "Lines", "Imports out", "Imports in", "Loads", "Files used from outside", ""], moduleRows, [1, 2, 3, 4, 5, 6])}
<p class="note">Loads: the modules a module needs at runtime, through any number of imports.</p>
${
  largeRows.length > 0
    ? `<h2>Large files</h2>
${table(["File", "Lines", "Largest part", "Exports", "Importers", "From modules", "Separate uses"], largeRows, [1, 3, 4, 5, 6])}
<p class="note">Separate uses: groups of the file's names that no importer takes together. A number here says importers use the file as that many things; it does not show that the code inside is as separate. Splitting a file is not something a move does.</p>`
    : ""
}
<h2>Inside files</h2>
<div class="stats">
${messStat("Lines in giant functions", mess.before.giantFunctionLines, mess.after.giantFunctionLines)}
${messStat("Lines in large files", mess.before.largeFileLines, mess.after.largeFileLines)}
${messStat("Large files", mess.before.largeFiles, mess.after.largeFiles)}
${mess.before.unusedExports === null ? messStat("Findings", seams.findings.length, seams.findings.length) : messStat("Unused exports", mess.before.unusedExports, mess.after.unusedExports ?? 0)}
</div>
${findingRows.length > 0 ? `${table(["Kind", "Where", "Measured", "Fix", "Tier"], findingRows)}${more(findingRows.length, seams.findings.length)}` : ""}
<p class="note">A giant function is ${fmt(GIANT_FUNCTION_LINES)} lines or more, or ${fmt(GIANT_FUNCTION_BRANCHES)} branches or more in its own body; a function that is mostly a string template is data and not counted. Tier A: the engine moves text unchanged. Tier B: a model chooses, and TypeScript's own refactoring or a check makes the edit. Tier C: a model writes the code. ${mess.before.unusedExports === null ? "Unused code and copies come from a detector's output: pass <code>--fallow</code>. " : ""}${splits || mess.before.unusedExports !== null ? "The after numbers apply the Tier A changes only." : "No Tier A change applies here, so the numbers have no after."}</p>
${
  seams.plan.steps.length > 0
    ? `<h2>${escapeHtml(`The plan: ${plural(seams.plan.steps.length, "Tier A step")}`)}</h2>
${table(
  ["Step", "Does", "Edits", "Moves", "Tests"],
  seams.plan.steps.slice(0, LIST_MAX).map((step) => [fmt(step.step), escapeHtml(step.does), fmt(step.edits.length), fmt(step.moves.length), fmt(step.tests.length)]),
  [0, 2, 3, 4],
)}${more(Math.min(LIST_MAX, seams.plan.steps.length), seams.plan.steps.length)}
<p class="note">Each step is applied, typechecked and tested alone, and undone if a test that passed turns red. Tests: test files that import a file the step edits or moves, through any number of imports.${seams.plan.deferred > 0 ? ` ${plural(seams.plan.deferred, "change")} touch a file an earlier step moves or splits, and wait for the next run.` : ""}</p>`
    : ""
}
<h2>Between files</h2>
<p class="lead">${escapeHtml(
    `${plural(files.files, "source file")}, ${fmt(files.lines)} lines. ${plural(files.imports, "runtime import")} and ${fmt(files.typeImports)} of types alone. ${files.cycles === 0 ? "No cycle between files." : `${plural(files.cycles, "cycle")} between files holding ${plural(files.filesInCycles, "file")}, the largest ${fmt(files.largestCycle)}.`} The file that loads the most loads ${fmt(files.reach.max)}.`,
  )}</p>
<h2>The proposal</h2>
<details><summary>modules.json: edit it and run <code>carveout seams --modules modules.json</code></summary><pre>${escapeHtml(JSON.stringify(seams.proposal, null, 2))}</pre></details>
${seams.unknown.length > 0 ? `<p class="note r">${escapeHtml(`${plural(seams.unknown.length, "path")} in the modules file ${seams.unknown.length === 1 ? "is" : "are"} no source file here: ${seams.unknown.slice(0, 12).join(", ")}${seams.unknown.length > 12 ? "…" : ""}`)}</p>` : ""}
</div>
</body>
</html>
`;
}
