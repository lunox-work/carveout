/**
 * What `seams` reads inside a file: its units and which use which, its
 * shape, giant functions, forwarding classes, and the split of a large
 * file, as Tier A parts its importers separate and Tier B pieces a model
 * may group. Then the findings on a small repository built for them.
 */

import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { findMess } from "../src/seams/findings.js";
import { crowdedFolders, dominators } from "../src/seams/folders.js";
import { describeFinding, findingLines, planLines } from "../src/seams/html.js";
import { buildSeams } from "../src/seams/index.js";
import { checkSplit, readSyntax, splitOf } from "../src/seams/shape.js";

const scratch = realpathSync(mkdtempSync(join(tmpdir(), "carveout-shape-")));
after(() => rmSync(scratch, { recursive: true, force: true }));

/** `n` lines of a function body that each do one plain thing. */
const body = (n: number, name = "x") =>
  Array.from({ length: n }, (_, i) => `  const ${name}${i} = ${i};`).join("\n");

test("units, the names each uses, and the exports with their local names", () => {
  const syntax = readSyntax(
    "a.ts",
    [
      'import { z } from "./z.js";',
      "const helper = (n: number) => n + 1;",
      "function used() { return helper(1) + z; }",
      "export class Box { value = used(); }",
      "export interface Shape { box: Box }",
      "const local = 1;",
      "export { local as renamed };",
      "export default used;",
      'export { other } from "./other.js";',
      "console.log(local);",
    ].join("\n"),
  );
  assert.deepEqual(
    syntax.units.map((unit) => [unit.names, unit.kind]),
    [
      [["helper"], "function"],
      [["used"], "function"],
      [["Box"], "class"],
      [["Shape"], "type"],
      [["local"], "data"],
      [[], "reexport"],
      [[], "statement"],
    ],
  );
  assert.deepEqual(
    syntax.units[1]?.uses,
    [0],
    "used calls helper; z is an import, not a unit",
  );
  assert.deepEqual(syntax.units[3]?.uses, [2]);
  assert.deepEqual(syntax.units[6]?.uses, [4]);
  assert.deepEqual(Object.fromEntries(syntax.exports), {
    Box: 2,
    Shape: 3,
    renamed: 4,
    default: 1,
    other: 5,
  });
  assert.equal(syntax.exportsAll, false);
  assert.equal(syntax.onlyReexports, false);
});

test("a property name or member is not a use of a unit with that name", () => {
  const syntax = readSyntax(
    "a.ts",
    [
      "const size = 1;",
      "const box = { size: 2 };",
      "export const read = (o: { size: number }) => o.size + box.size;",
    ].join("\n"),
  );
  assert.deepEqual(syntax.units[2]?.uses, [1], "read uses box, not size");
});

test("the shape is the largest unit's kind when it is half the file, and data when types and data fill it", () => {
  const one = readSyntax(
    "one.ts",
    `export function big() {\n${body(40)}\n}\nexport const small = 1;\n`,
  );
  assert.equal(one.shape, "function");
  const many = readSyntax(
    "many.ts",
    Array.from(
      { length: 6 },
      (_, i) => `export function f${i}() {\n${body(5)}\n}`,
    ).join("\n"),
  );
  assert.equal(many.shape, "units");
  const types = readSyntax(
    "types.ts",
    Array.from(
      { length: 8 },
      (_, i) => `export interface T${i} {\n  a: string;\n  b: number;\n}`,
    ).join("\n"),
  );
  assert.equal(types.shape, "data");
  const cls = readSyntax(
    "cls.ts",
    `export class Big {\n${Array.from({ length: 30 }, (_, i) => `  m${i}() { return ${i}; }`).join("\n")}\n}\n`,
  );
  assert.equal(cls.shape, "class");
  assert.equal(
    cls.giantClass,
    null,
    "a class under the large-file line count is not a giant",
  );
});

test("a giant function is long or branchy; one inside a long one counts only for its branches; a template is data", () => {
  const branches = Array.from(
    { length: 50 },
    (_, i) => `    if (n === ${i}) return ${i};`,
  ).join("\n");
  const text = [
    "export function outer(n: number) {",
    body(150),
    "  const inner = (n: number) => {",
    body(200, "y"),
    "  };",
    "  const branchy = (n: number) => {",
    branches,
    "    return -1;",
    "  };",
    "  return inner(n) + branchy(n);",
    "}",
    "export function page() {",
    "  return `",
    ...Array.from({ length: 220 }, (_, i) => `<p>${i}</p>`),
    "`;",
    "}",
  ].join("\n");
  const syntax = readSyntax("g.ts", text);
  assert.deepEqual(
    syntax.giantFunctions.map((fn) => [fn.name, fn.branches]),
    [
      ["outer", 1],
      ["branchy", 51],
    ],
  );
  const outer = syntax.giantFunctions[0];
  assert.ok(
    outer !== undefined && outer.nested >= 250 && outer.nested < outer.lines,
  );
});

test("a class whose methods mostly pass their arguments to one field forwards", () => {
  const syntax = readSyntax(
    "f.ts",
    [
      "export class Adapter {",
      "  constructor(private client: { get(id: string): string; put(id: string, v: string): void; del(id: string): void }) {}",
      "  get(id: string) { return this.client.get(id); }",
      "  put(id: string, value: string) { this.client.put(id, value); }",
      "  async del(id: string) { return await this.client.del(id); }",
      "  size(id: string) { return this.client.get(id).length; }",
      "}",
      "export class Real {",
      "  constructor(private client: { get(id: string): string }) {}",
      "  get(id: string) { return this.client.get(id.trim()); }",
      "  a() { return 1; }",
      "  b() { return 2; }",
      "}",
    ].join("\n"),
  );
  assert.deepEqual(syntax.forwardingClasses, [
    { name: "Adapter", line: 1, methods: 4, forwarding: 3, field: "client" },
  ]);
});

/** A file of three families: the parser, the printer, and a helper both use. */
function familiesFile(): string {
  return [
    "const shared = (s: string) => s.trim();",
    `const tokenize = (s: string) => {\n${body(30, "t")}\n  return shared(s).split(" ");\n};`,
    `const parseOne = (s: string) => {\n${body(30, "p")}\n  return tokenize(s);\n};`,
    "export const parse = (s: string) => parseOne(s);",
    `const indent = (n: number) => {\n${body(30, "i")}\n  return " ".repeat(n);\n};`,
    `const line = (s: string) => {\n${body(30, "l")}\n  return indent(2) + shared(s);\n};`,
    "export const print = (s: string) => line(s);",
    "export const VERSION = 1;",
  ].join("\n");
}

test("importers that never take two names together split a file; what both use stays", () => {
  const syntax = readSyntax("text.ts", familiesFile());
  const split = splitOf(syntax, [["parse"], ["print"], ["parse", "VERSION"]]);
  assert.equal(split.reason, null);
  assert.equal(split.parts.length, 1);
  const part = split.parts[0];
  assert.ok(part !== undefined);
  // The parser and VERSION reach the most lines, so they stay and the printer goes.
  assert.deepEqual(part.exports, ["print"]);
  assert.deepEqual(
    part.units.map((at) => syntax.units[at]?.names[0]),
    ["indent", "line", "print"],
  );
  assert.equal(part.usesLeft, 1, "the printer imports shared back");
  assert.equal(part.importers, 1);
});

test("an importer of the whole module, export *, or one group of names gives no parts", () => {
  const syntax = readSyntax("text.ts", familiesFile());
  assert.equal(
    splitOf(syntax, [["parse"], null]).reason,
    "whole-module importer",
  );
  assert.equal(splitOf(syntax, [["parse", "print"]]).reason, "one group");
  assert.deepEqual(
    splitOf(syntax, [["parse", "print"]]).pieces.map((piece) => piece.exports),
    [["VERSION"], ["parse"], ["print"]],
    "each export alone is still a piece a model may group",
  );
  const all = readSyntax(
    "all.ts",
    `${familiesFile()}\nexport * from "./more.js";\n`,
  );
  assert.equal(splitOf(all, [["parse"], ["print"]]).reason, "export *");
  const small = readSyntax(
    "small.ts",
    ["a", "b", "c", "d"]
      .map((name) => `export function ${name}() { return 1; }`)
      .join("\n"),
  );
  assert.equal(
    splitOf(small, [["a"], ["b"], ["c"], ["d"]]).reason,
    "no part big enough",
    "four one-line files would be ravioli",
  );
});

test("a grouping a model proposes is checked: what something staying uses stays", () => {
  const syntax = readSyntax("text.ts", familiesFile());
  const [both, alone] = checkSplit(
    syntax,
    [
      ["parse", "print"],
      ["VERSION", "missing"],
    ],
    [["parse"]],
  );
  assert.ok(both !== undefined && alone !== undefined);
  // Together the two families take shared with them; VERSION alone takes itself.
  assert.deepEqual(
    both.units.map((at) => syntax.units[at]?.names[0]),
    ["shared", "tokenize", "parseOne", "parse", "indent", "line", "print"],
  );
  assert.deepEqual(alone.exports, ["VERSION"]);
  assert.equal(alone.units.length, 1);
});

/** A repository with a large file its importers split, a re-export chain and a giant function. */
function messRepo(): string {
  const root = join(scratch, "mess");
  const filler = (prefix: string) =>
    Array.from({ length: 70 }, (_, i) => `const ${prefix}${i} = ${i};`).join(
      "\n",
    );
  const files: Record<string, string> = {
    "package.json": `${JSON.stringify({ name: "mess", version: "1.0.0", type: "module" })}\n`,
    "src/text.ts": [
      familiesFile(),
      filler("a"),
      filler("b"),
      filler("c"),
      filler("d"),
      filler("e"),
    ].join("\n"),
    "src/read.ts":
      'import { parse } from "./text.js";\nexport const read = (s: string) => parse(s);\n',
    "src/write.ts":
      'import { print } from "./text.js";\nexport const write = (s: string) => print(s);\n',
    "src/write-again.ts":
      'import { print } from "./text.js";\nexport const again = (s: string) => print(s);\n',
    "src/index.ts": 'export * from "./api/index.js";\n',
    "src/api/index.ts": 'export { read } from "../read.js";\n',
    "src/big.ts": `export function big() {\n${body(210)}\n}\n`,
  };
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

test("the findings on a repository: a split, a chain of re-exports, a giant function, and the numbers", () => {
  const root = messRepo();
  const { seams, graph } = buildSeams({ root });
  const mess = findMess(root, graph);
  assert.deepEqual(
    seams.findings.map((finding) => [finding.kind, finding.path]),
    [
      ["giant-function", "src/big.ts"],
      ["split-file", "src/text.ts"],
      ["reexport-chain", "src/index.ts"],
    ],
  );
  const split = seams.findings[1];
  assert.ok(split !== undefined && split.kind === "split-file");
  assert.deepEqual(
    split.parts.map((part) => [part.file, part.exports, part.importers]),
    [["src/text-print.ts", ["print"], 2]],
  );
  assert.equal(split.linesLeft, split.lines - (split.parts[0]?.lines ?? 0));
  assert.deepEqual(
    split.parts[0]?.spans,
    [
      [69, 101],
      [102, 134],
      [135, 135],
    ],
    "indent, line and print: the lines an applier moves",
  );
  assert.ok(seams.mess.after.largeFileLines < seams.mess.before.largeFileLines);
  assert.equal(seams.mess.before.giantFunctionLines, 212);
  assert.equal(mess.shapes.get("src/text.ts"), "units");
  assert.equal(
    seams.files.large.find((file) => file.path === "src/text.ts")?.shape,
    "units",
  );

  const chain = seams.findings[2];
  assert.ok(chain !== undefined && chain.kind === "reexport-chain");
  assert.deepEqual(chain.through, ["src/api/index.ts"]);
  assert.match(describeFinding(chain).what, /src\/api\/index\.ts/);
  const lines = findingLines(seams);
  assert.match(
    lines[0] ?? "",
    /^Inside files: 1 giant function, 1 file to split, 1 re-export chain\. 212 lines in giant functions/,
  );
  assert.equal(
    lines.length,
    6,
    "three findings, then the plan's line and its one step",
  );
});

/** fallow's output for `messRepo`, as `fallow --format json` writes it, cut to the fields read. */
function fallowOutput(): unknown {
  return {
    kind: "combined",
    check: {
      unused_exports: [
        {
          path: "src/text.ts",
          export_name: "VERSION",
          line: 8,
          is_type_only: false,
          is_re_export: false,
          finding_id: "e1",
        },
        {
          path: "src/read.ts",
          export_name: "read",
          line: 2,
          is_type_only: false,
          is_re_export: false,
          finding_id: "e2",
        },
        {
          path: "src/big.ts",
          export_name: "big",
          line: 1,
          is_type_only: false,
          is_re_export: false,
          finding_id: "e3",
        },
        {
          path: "src/text.test.ts",
          export_name: "x",
          line: 1,
          is_type_only: false,
          is_re_export: false,
          finding_id: "e4",
        },
      ],
      unused_types: [],
      unused_files: [
        { path: "src/big.ts", finding_id: "f1" },
        { path: "test/old.test.ts", finding_id: "f2" },
      ],
      unused_dependencies: [
        {
          package_name: "left-pad",
          location: "dependencies",
          path: "package.json",
          line: 3,
          finding_id: "d1",
        },
      ],
    },
    dupes: {
      clone_groups: [
        {
          fingerprint: "dup:1",
          instances: [1, 2, 3].map((n) => ({
            file: `src/copy-${n}.ts`,
            start_line: 1,
            end_line: 4,
          })),
        },
        {
          fingerprint: "dup:2",
          instances: [
            { file: "src/copy-1.ts", start_line: 1, end_line: 4 },
            { file: "src/near.ts", start_line: 1, end_line: 4 },
          ],
        },
      ],
    },
  };
}

test("a detector's findings are checked against the graph and tiered by what they risk", () => {
  const root = messRepo();
  const copy =
    "export function sum(xs: number[]) {\n  let total = 0;\n  for (const x of xs) total += x;\n  return total;\n}\n";
  for (const n of [1, 2, 3])
    writeFileSync(join(root, `src/copy-${n}.ts`), copy);
  writeFileSync(join(root, "src/near.ts"), copy.replace("total", "sum"));
  const { seams } = buildSeams({ root, detector: fallowOutput() });
  const of = (kind: string) =>
    seams.findings.filter((finding) => finding.kind === kind);
  // VERSION: text.ts has importers and none takes it. read: the re-export in api/index.ts takes it. big: nothing imports big.ts.
  assert.deepEqual(
    of("unused-export").map(
      (finding) =>
        finding.kind === "unused-export" && [
          finding.name,
          finding.confirmed,
          finding.tier,
        ],
    ),
    [
      ["big", false, "B"],
      ["read", false, "B"],
      ["VERSION", true, "A"],
    ],
  );
  assert.deepEqual(
    of("unused-file").map(
      (finding) =>
        finding.kind === "unused-file" && [
          finding.path,
          finding.confirmed,
          finding.tier,
        ],
    ),
    [["src/big.ts", true, "B"]],
    "a confirmed unused file is still Tier B; a test file is left out",
  );
  assert.equal(of("unused-dependency").length, 1);
  assert.deepEqual(
    of("copies").map(
      (finding) =>
        finding.kind === "copies" && [
          finding.instances.length,
          finding.exact,
          finding.tier,
        ],
    ),
    [
      [3, true, "B"],
      [2, false, "C"],
    ],
  );
  assert.deepEqual(seams.mess.before.unusedExports, 3);
  assert.deepEqual(
    seams.mess.after.unusedExports,
    2,
    "the Tier A export is removed; the others wait",
  );
  assert.equal(seams.mess.before.copiedLines, 8);
  assert.match(
    findingLines(seams)[0] ?? "",
    /3 unused exports, 1 unused file, 8 lines in copies to merge\.$/,
  );
  assert.throws(
    () => buildSeams({ root, detector: { nothing: true } }),
    /fallow's JSON/,
  );
});

test("a published package's entries are public API: their unused exports are not confirmed", () => {
  const root = join(scratch, "published");
  const files: Record<string, string> = {
    "package.json": `${JSON.stringify({ name: "lib", version: "1.0.0", type: "module", exports: { ".": { types: "./dist/types/index.d.ts", import: "./dist/index.js" }, "./extra": "./dist/extra.js" } })}\n`,
    "src/index.ts":
      'import { helper } from "./helper.js";\nexport const api = () => helper();\nexport const spare = 1;\n',
    "src/extra.ts":
      'import { api } from "./index.js";\nexport const more = () => api();\n',
    "src/helper.ts":
      "export const helper = () => 1;\nexport const unused = 2;\n",
    "src/main.ts": 'import { more } from "./extra.js";\nmore();\n',
    "src/routes.gen.ts":
      'import { helper } from "./helper.js";\nexport const routes = [helper];\nexport const spareRoute = 1;\n',
    "src/use-routes.ts":
      'import { routes } from "./routes.gen.js";\nexport const n = routes.length;\n',
  };
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  const output = {
    check: {
      unused_exports: [
        { path: "src/index.ts", export_name: "spare", line: 3 },
        { path: "src/helper.ts", export_name: "unused", line: 2 },
        { path: "src/routes.gen.ts", export_name: "spareRoute", line: 3 },
      ],
    },
  };
  const { seams } = buildSeams({ root, detector: output });
  assert.deepEqual(
    seams.findings
      .filter((finding) => finding.kind === "unused-export")
      .map(
        (finding) =>
          finding.kind === "unused-export" && [finding.path, finding.tier],
      ),
    [
      ["src/helper.ts", "A"],
      ["src/index.ts", "B"],
      ["src/routes.gen.ts", "B"],
    ],
  );
});

test("dominators: the file each file can be reached only through", () => {
  // 0 -> 1 -> 2 -> 4, 0 -> 3 -> 4: 4 is reached two ways, so only 0 dominates it.
  const idom = dominators(5, [[1, 3], [2], [4], [4], []]);
  assert.deepEqual([...idom], [0, 0, 1, 0, 0]);
});

test("a crowded folder groups its files by the file that alone leads to them", () => {
  const root = join(scratch, "crowded");
  const files: Record<string, string> = {
    "package.json": `${JSON.stringify({ name: "flat", version: "1.0.0", type: "module" })}\n`,
  };
  // main leads to app, which leads to the editor family and the export family; util is used by both.
  const families = {
    editor: ["toolbar", "canvas", "cursor"],
    exporter: ["pdf", "png", "zip"],
  };
  files["src/main.ts"] = 'import { app } from "./app.js";\napp();\n';
  files["src/app.ts"] =
    'import { editor } from "./editor.js";\nimport { exporter } from "./exporter.js";\nexport const app = () => editor() + exporter();\n';
  files["src/util.ts"] = "export const util = () => 1;\n";
  for (const [lead, members] of Object.entries(families)) {
    files[`src/${lead}.ts`] =
      `${members.map((m) => `import { ${m} } from "./${m}.js";`).join("\n")}\nexport const ${lead} = () => ${members.map((m) => `${m}()`).join(" + ")};\n`;
    for (const member of members)
      files[`src/${member}.ts`] =
        `import { util } from "./util.js";\nexport const ${member} = () => util();\n`;
  }
  for (let n = 0; n < 12; n++)
    files[`src/loose-${n}.ts`] = `export const loose${n} = ${n};\n`;
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  const { graph, seams } = buildSeams({ root });
  const [crowded] = crowdedFolders(graph);
  assert.ok(crowded !== undefined);
  assert.equal(crowded.folder, "src");
  assert.equal(crowded.files, 23);
  assert.deepEqual(
    crowded.groups.map((group) => [
      group.folder,
      group.lead,
      group.files.length,
    ]),
    [
      ["src/editor", "src/editor.ts", 4],
      ["src/exporter", "src/exporter.ts", 4],
    ],
  );
  assert.equal(
    crowded.left,
    15,
    "main, app, util and the twelve loose files stay",
  );
  const finding = seams.findings.find((each) => each.kind === "crowded-folder");
  assert.ok(finding !== undefined && finding.tier === "A");
  assert.match(
    describeFinding(finding).what,
    /editor \(4 files, led by editor\.ts\)/,
  );
});

test("the plan: Tier A changes in order, each with the files it edits and the tests that reach them", () => {
  const root = messRepo();
  writeFileSync(
    join(root, "src/write.test.ts"),
    'import { write } from "./write.js";\nvoid write;\n',
  );
  writeFileSync(
    join(root, "src/big.test.ts"),
    'import { big } from "./big.js";\nvoid big;\n',
  );
  const output = {
    check: {
      unused_exports: [
        { path: "src/text.ts", export_name: "VERSION", line: 8 },
      ],
      unused_dependencies: [
        {
          package_name: "left-pad",
          location: "dependencies",
          path: "package.json",
        },
      ],
    },
  };
  const { seams } = buildSeams({ root, detector: output });
  assert.deepEqual(
    seams.plan.steps.map((step) => [step.step, step.kind]),
    [
      [1, "remove-dependency"],
      [2, "unexport"],
      [3, "split-file"],
    ],
    "removing `export` moves nothing, so the split of the same file follows it in this run",
  );
  // The module proposal also moves text.ts (and read.ts) into src/shared: the split claimed text.ts, so that move waits.
  assert.deepEqual(
    seams.moves.map((move) => [move.file, move.to]),
    [
      ["src/read.ts", "src/shared"],
      ["src/text.ts", "src/shared"],
    ],
  );
  assert.equal(seams.plan.deferred, 1);
});

test("a split edits the file and its importers; its tests are the ones that reach any of them", () => {
  const root = messRepo();
  writeFileSync(
    join(root, "src/write.test.ts"),
    'import { write } from "./write.js";\nvoid write;\n',
  );
  writeFileSync(
    join(root, "src/big.test.ts"),
    'import { big } from "./big.js";\nvoid big;\n',
  );
  const { seams } = buildSeams({ root });
  const split = seams.plan.steps.find((step) => step.kind === "split-file");
  assert.ok(split !== undefined);
  assert.deepEqual(split.edits, [
    "src/read.ts",
    "src/text.ts",
    "src/write-again.ts",
    "src/write.ts",
  ]);
  assert.deepEqual(split.creates, ["src/text-print.ts"]);
  assert.deepEqual(
    split.tests,
    ["src/write.test.ts"],
    "big.test.ts reaches nothing the split touches",
  );
  assert.match(planLines(seams)[0] ?? "", /^Plan: 1 Tier A step/);
});
