/**
 * `carveout seams` on a small repository built for it: a root whose loose
 * files hold both what its folders build on and what ties them together, a
 * helper only one folder uses and that imports it back, and two folders
 * that import each other. The
 * numbers before and under the proposal, the modules file read back, the
 * page, and the command.
 */

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { after, test } from "node:test";
import { headline, layoutOf, renderSeamsHtml } from "../src/seams/html.js";
import { buildSeams } from "../src/seams/index.js";
import { cyclesOf, folderOf, isSource, parseProposal } from "../src/seams/model.js";

const CLI = resolve(import.meta.dirname, "../src/cli.js");
const scratch = realpathSync(mkdtempSync(join(tmpdir(), "carveout-seams-")));
after(() => rmSync(scratch, { recursive: true, force: true }));

/** The repository: `src` is a root with loose files, `billing`, `users` and `util` its folders. */
function fixtureRepo(name: string, extra: Readonly<Record<string, string>> = {}): string {
  const root = join(scratch, name);
  const files: Record<string, string> = {
    "package.json": `${JSON.stringify({ name: "ledger", version: "1.0.0", type: "module" })}\n`,
    "tsconfig.json": `${JSON.stringify({ compilerOptions: { module: "NodeNext", moduleResolution: "NodeNext", strict: true }, include: ["src"] })}\n`,
    // Ties the folders together: imports them.
    "src/app.ts": 'import { invoice } from "./billing/invoice.js";\nimport { list } from "./users/list.js";\nimport { log } from "./log.js";\nexport const run = () => log(String(invoice(1)) + list().join());\n',
    // What the folders build on: they import these, and these import no folder.
    "src/log.ts": 'import { stamp } from "./clock.js";\nexport const log = (text: string) => stamp() + text;\n',
    "src/clock.ts": "export const stamp = () => String(Date.now());\n",
    "src/ids.ts": "export const id = (n: number) => `id-${n}`;\n",
    "src/billing/invoice.ts":
      'import { log } from "../log.js";\nimport { id } from "../ids.js";\nimport { find } from "../users/find.js";\nimport { money } from "../util/money.js";\nexport interface Invoice { readonly total: string }\nexport const invoice = (n: number) => log(id(n) + find(n) + money(n));\n',
    "src/billing/tax.ts": 'import { money } from "../util/money.js";\nexport const tax = (n: number) => money(n / 10);\n',
    "src/billing/invoice.test.ts": 'import { invoice } from "./invoice.js";\nvoid invoice;\n',
    "src/users/find.ts": 'import type { Invoice } from "../billing/invoice.js";\nimport { id } from "../ids.js";\nexport const find = (n: number, last?: Invoice) => id(n) + (last?.total ?? "");\n',
    // Closes a cycle between the two folders: users imports billing, which imports users.
    "src/users/list.ts": 'import { log } from "../log.js";\nimport { tax } from "../billing/tax.js";\nexport const list = () => [log("a"), tax(1)];\n',
    // Only billing imports it, and it imports billing: a cycle between the two folders that moving it ends.
    "src/util/money.ts": 'import { rate } from "../billing/rates.js";\nexport const money = (n: number) => (n * rate).toFixed(2);\n',
    "src/billing/rates.ts": "export const rate = 1;\n",
    "src/util/dates.ts": "export const day = () => new Date().getDay();\n",
    "src/types.d.ts": "declare const VERSION: string;\n",
    ...extra,
  };
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

test("a source file is a script that is no test, test support or declaration", () => {
  assert.equal(isSource("src/a.ts"), true);
  assert.equal(isSource("src/a.tsx"), true);
  assert.equal(isSource("scripts/build.mjs"), true);
  assert.equal(isSource("src/a.test.ts"), false);
  assert.equal(isSource("src/__tests__/a.ts"), false);
  assert.equal(isSource("test/fixtures/a.ts"), false);
  assert.equal(isSource("src/types.d.ts"), false);
  assert.equal(isSource("README.md"), false);
});

test("a file's module is the first folders under its package's source root", () => {
  const roots = ["packages/core", ""];
  assert.equal(folderOf("src/billing/deep/a.ts", roots, 1), "src/billing");
  assert.equal(folderOf("src/billing/deep/a.ts", roots, 2), "src/billing/deep");
  assert.equal(folderOf("src/app.ts", roots, 1), "src");
  assert.equal(folderOf("scripts/build.mjs", roots, 1), "scripts");
  assert.equal(folderOf("vite.config.ts", roots, 1), "");
  assert.equal(folderOf("packages/core/src/slice/a.ts", roots, 1), "packages/core/src/slice");
  assert.equal(folderOf("packages/core/src/slice/a.ts", roots, 0), "packages/core/src");
  assert.equal(folderOf("packages/core/index.ts", roots, 1), "packages/core");
});

test("cycles are found without recursion, however long the chain", () => {
  assert.deepEqual(cyclesOf(4, [[1], [2], [0], []]), [[0, 1, 2]]);
  assert.deepEqual(cyclesOf(3, [[1], [2], []]), []);
  const count = 60_000;
  const chain = Array.from({ length: count }, (_, at) => (at + 1 < count ? [at + 1] : [0]));
  assert.equal(cyclesOf(count, chain)[0]?.length, count);
});

test("the folders as modules: the cycle, the imports that close it, and what a file loads", () => {
  const { seams } = buildSeams({ root: fixtureRepo("before") });
  assert.equal(seams.source, "folders");
  assert.equal(seams.files.files, 11, "the test and the declaration are no source");
  assert.equal(seams.files.imports, 13);
  assert.equal(seams.files.typeImports, 1, "users/find takes a type of billing/invoice");
  assert.equal(seams.files.cycles, 0, "no two files import each other");
  assert.deepEqual(seams.before.cycles, [["src", "src/billing", "src/users", "src/util"]]);
  assert.equal(seams.before.modules, 4);
  assert.equal(seams.before.modulesInCycles, 4);
  // Four pairs of modules import each other, and one import ends each pair: the lighter way of the two.
  assert.deepEqual(
    seams.before.backImports.map((link) => `${link.from} > ${link.to}`),
    ["src/app.ts > src/billing/invoice.ts", "src/app.ts > src/users/list.ts", "src/users/list.ts > src/billing/tax.ts", "src/util/money.ts > src/billing/rates.ts"],
  );
  const util = seams.before.rows.find((row) => row.name === "src/util");
  assert.deepEqual([util?.files, util?.importsIn, util?.importsOut, util?.usedBy, util?.reach, util?.inCycle], [2, 2, 1, 1, 3, true]);
  const billing = seams.before.rows.find((row) => row.name === "src/billing");
  assert.deepEqual(billing?.dependsOn, ["src", "src/users", "src/util"]);
  assert.deepEqual([billing?.importsIn, billing?.importsOut, billing?.importsWithin], [3, 5, 0]);
  assert.equal(billing?.surfaceFiles, 3, "invoice, tax and rates are imported from outside");
});

test("the proposal: a base for the root, and the helper to its only user", () => {
  const { seams } = buildSeams({ root: fixtureRepo("after") });
  assert.deepEqual(
    seams.moves.map((move) => `${move.file}: ${move.from} > ${move.to}`),
    ["src/clock.ts: src > src/shared", "src/ids.ts: src > src/shared", "src/log.ts: src > src/shared", "src/util/money.ts: src/util > src/billing"],
  );
  const money = seams.moves.find((move) => move.file === "src/util/money.ts");
  assert.deepEqual([money?.importers, money?.importersThere, money?.importerModules], [2, 2, 1]);
  // The root is out of the cycle; billing and users still import each other.
  assert.deepEqual(seams.after.cycles, [["src/billing", "src/users"]]);
  assert.equal(seams.after.backImports.length, 1);
  assert.equal(seams.after.modules, 5);
  assert.deepEqual(
    seams.after.rows.map((row) => `${row.name} ${row.files}`),
    ["src 1", "src/billing 4", "src/shared 3", "src/users 2", "src/util 1"],
  );
  assert.deepEqual(
    seams.proposal.modules.find((module) => module.name === "src/shared"),
    { name: "src/shared", folder: "src/shared", files: ["src/clock.ts", "src/ids.ts", "src/log.ts"] },
  );
  assert.equal(seams.proposal.modules.find((module) => module.name === "src/util")?.files, undefined);
  const lines = headline(seams);
  assert.match(lines[0] ?? "", /^4 of 4 modules import each other in a cycle; 4 imports close it\.$/);
  assert.match(lines[2] ?? "", /^Proposed: 4 files moved, 1 new module\. After: 2 of 5 in a cycle, 1 import closing one\.$/);
});

test("a modules file is scored as written, and the proposal read back gives the same numbers", () => {
  const root = fixtureRepo("file");
  const proposed = buildSeams({ root }).seams;
  const again = buildSeams({ root, proposal: parseProposal(JSON.stringify(proposed.proposal)) }).seams;
  assert.equal(again.source, "file");
  assert.deepEqual(again.after, proposed.after);
  assert.deepEqual(again.moves, proposed.moves);
  // A person's own modules: users joins billing, which leaves no cycle between folders.
  const merged = buildSeams({
    root,
    proposal: parseProposal(
      JSON.stringify({
        modules: [
          { name: "app", folder: "src" },
          { name: "base", folder: "src/base", files: ["src/log.ts", "src/clock.ts", "src/ids.ts", "src/nowhere.ts"] },
          { name: "billing", folder: "src/billing", files: ["src/users/find.ts", "src/users/list.ts", "src/util/money.ts"] },
        ],
      }),
    ),
  }).seams;
  assert.deepEqual(merged.after.cycles, []);
  assert.deepEqual(merged.unknown, ["src/nowhere.ts"]);
  assert.equal(merged.before.rows.find((row) => row.name === "app")?.files, 8, "a file is of the deepest folder that holds it");
  assert.equal(merged.moves.length, 6);
  assert.deepEqual(
    merged.after.rows.map((row) => `${row.name} ${row.files}`),
    ["app 2", "base 3", "billing 6"],
  );
});

test("a modules file that is no proposal is refused with the reason", () => {
  assert.throws(() => parseProposal("{"), /not JSON/);
  assert.throws(() => parseProposal("{}"), /must hold/);
  assert.throws(() => parseProposal('{"modules":[{"folder":"src"}]}'), /needs a name/);
  assert.throws(() => parseProposal('{"modules":[{"name":"a"}]}'), /needs a folder/);
  assert.throws(() => parseProposal('{"modules":[{"name":"a","folder":"x"},{"name":"a","folder":"y"}]}'), /Two modules are named a/);
  assert.throws(() => parseProposal('{"modules":[{"name":"a","folder":"x","files":["f.ts"]},{"name":"b","folder":"y","files":["./f.ts"]}]}'), /listed in two modules: a and b/);
  assert.deepEqual(parseProposal('{"modules":[{"name":"a","folder":"./src/x/"}]}').modules, [{ name: "a", folder: "src/x" }]);
});

test("a tidy repository gets no move and no cycle", () => {
  const { seams } = buildSeams({
    root: fixtureRepo("tidy", {
      "src/app.ts": 'import { invoice } from "./billing/invoice.js";\nexport const run = () => invoice(1);\n',
      "src/util/money.ts": "export const money = (n: number) => n.toFixed(2);\n",
      "src/billing/invoice.ts": 'import { money } from "../util/money.js";\nimport { day } from "../util/dates.js";\nexport const invoice = (n: number) => money(n) + day();\n',
      "src/users/find.ts": 'import { day } from "../util/dates.js";\nexport const find = () => day();\n',
      "src/users/list.ts": 'import { find } from "./find.js";\nexport const list = () => [find()];\n',
    }),
  });
  assert.deepEqual(seams.before.cycles, []);
  assert.deepEqual(seams.moves, []);
  assert.deepEqual(seams.after, seams.before);
  assert.match(headline(seams)[0] ?? "", /^No cycle between 4 modules\.$/);
});

test("large files are listed with how separately their names are used", () => {
  const big = `${Array.from({ length: 450 }, (_, at) => `export const v${at} = ${at};`).join("\n")}\n`;
  const { seams } = buildSeams({
    root: fixtureRepo("large", {
      "src/util/big.ts": big,
      "src/billing/tax.ts": 'import { v1, v2 } from "../util/big.js";\nimport { money } from "../util/money.js";\nexport const tax = (n: number) => money(n / 10) + v1 + v2;\n',
      "src/users/list.ts": 'import { v2, v3 } from "../util/big.js";\nimport { v9 } from "../util/big.js";\nexport const list = () => [v2, v3, v9];\n',
      "src/app.ts": 'import { v7 } from "./util/big.js";\nexport const run = () => v7;\n',
    }),
  });
  assert.deepEqual(seams.files.large, [{ path: "src/util/big.ts", lines: 450, exports: 450, importers: 3, importerModules: 3, groups: 2, shape: "data" }]);
});

test("the same repository gives the same numbers and the same page twice, with no script in it", () => {
  const root = fixtureRepo("twice");
  const first = buildSeams({ root }).seams;
  const second = buildSeams({ root }).seams;
  assert.deepEqual(second, first);
  const page = renderSeamsHtml(first, { fonts: "" });
  assert.equal(renderSeamsHtml(second, { fonts: "" }), page);
  assert.equal(page.includes("<script"), false);
  assert.match(page, /<title>carveout seams · twice<\/title>/);
  assert.match(page, /<s>4<\/s><b class="g">2<\/b>/, "modules in a cycle, before and after");
  assert.match(page, /src\/users\/list\.ts:2/, "the import that still closes a cycle, with its line");
  const layout = layoutOf(first.before, first.after);
  assert.equal(new Set(layout.places.map((place) => `${place.x} ${place.y}`)).size, layout.places.length, "no two modules are drawn in one place");
  assert.deepEqual(layout.places.map((place) => place.name).sort(), ["src", "src/billing", "src/shared", "src/users", "src/util"]);
  const y = (name: string) => layout.places.find((place) => place.name === name)?.y ?? -1;
  assert.ok(y("src") < y("src/billing") && y("src/billing") < y("src/shared"), "importers are drawn above what they import");
});

test("the command prints the numbers, writes the page and the modules file, and reads one back", () => {
  const root = fixtureRepo("cli");
  const run = (...args: string[]) => spawnSync(process.execPath, [CLI, "seams", "--repo", root, ...args], { cwd: root, encoding: "utf8" });
  const json = run("--json");
  assert.equal(json.status, 0, json.stderr);
  assert.equal(JSON.parse(json.stdout).before.modulesInCycles, 4);
  assert.equal(existsSync(join(root, "carveout-seams.html")), false, "--json writes no page");
  const page = run("--no-open", "--write", "modules.json");
  assert.equal(page.status, 0, page.stderr);
  assert.match(page.stdout, /^carveout seams: 4 of 4 modules import each other in a cycle; 4 imports close it\.\n/);
  assert.match(page.stdout, /src\/util\/money\.ts: src\/util -> src\/billing/);
  assert.match(page.stdout, /Nothing was run or moved\.\n$/);
  assert.ok(readFileSync(join(root, "carveout-seams.html"), "utf8").startsWith("<!doctype html>"));
  const back = run("--json", "--modules", "modules.json");
  assert.equal(back.status, 0, back.stderr);
  assert.equal(JSON.parse(back.stdout).after.modulesInCycles, 2);
  assert.deepEqual(JSON.parse(back.stdout).moves, JSON.parse(json.stdout).moves);
  const deeper = run("--json", "--depth", "0");
  assert.equal(JSON.parse(deeper.stdout).before.modules, 1, "depth 0 is each package");
  assert.match(run("--modules", "modules.json", "--depth", "2").stderr, /Pass one/);
  assert.match(run("--modules", "missing.json").stderr, /No modules file/);
  assert.match(run("src/app.ts").stderr, /takes no positional arguments/);
});

test("carveout/seams resolves by the package's exports", () => {
  assert.equal(import.meta.resolve("carveout/seams"), new URL("../src/seams/index.js", import.meta.url).href);
});
