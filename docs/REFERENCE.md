# carveout reference

The full contract: what a hand-off holds to, what a cut holds, what the walk
follows, every command and option, where it was tested, and its limits. The
[README](../README.md) is the short version.

## Handing a slice to a contractor

For a contractor or contributor who must not see the rest of a closed
repository. The maintainer cuts and later merges; the contractor only works
in the folder.

In one step:

```sh
carveout handoff apps/api/src/billing/quote.ts --task task.md --out ../quote-slice
```

`handoff` cuts with the tests that run the code, its whole package and the
pure code it runs, for someone outside (public, in pseudonyms), checks the
folder, and says whether it is ready to hand over (its tests pass before
any edit; exit 0 only then), what it shows, the receipt to keep and what
to send. `--task` writes `TASK.md`: the work in the owner's words, renamed
with the folder, and when it is accepted (`npm test` passes, the tests
handed over only grew, new tests are where the package's test script runs
them, the exports outside code uses keep their types, `carveout patch`
keeps nothing out, and the repository's CI passes, which it names by the
package's check scripts, never their commands). The task text and the folder's documents are scanned for
credentials as its code is. The folder's `AGENTS.md` tells an agent working
in it what comes back and what the hand-off policy holds, where new tests go
and what the package's coverage gate measures. Step by step:

```sh
# maintainer, at the repository's root
carveout plan  packages/api/src/quote.ts --depth 1 --with-tests --whole-package --copy-pure
carveout cut   packages/api/src/quote.ts --depth 1 --with-tests --whole-package --copy-pure \
               --public --out ../quote-slice
carveout check ../quote-slice                 # read what it holds before sending it
# contractor: npm ci, edit, npm test, send the folder back
# maintainer, on the folder that came back
carveout patch ../returned --output quote.patch   # runs none of its code
less quote.patch                              # read all of it before anything runs it
git switch -c contrib/quote && git apply --3way quote.patch
carveout impact --base HEAD                   # the importers and tests the contractor never saw
# then a PR: CI decides
```

What carveout holds to:

- **The folder.** It holds the slice's source as it is, and stubs of what
  the slice imports from the rest: the declarations of the names it uses
  (a one-line barrel included), never their bodies or comments. With
  `--public` (or `"public": true` in the configuration), literal values are
  widened and the folder names neither the maintainer's checkout nor the
  files outside the slice that import it, nor whose code it is: the names
  the repository goes by (its packages' names and scopes, the account and
  repository its remote names, its authors, the maintainer's Git name and
  address, and `--name` or `names` in the configuration) are renamed, in
  paths, identifiers, strings and comments, under a table only the receipt
  keeps (`LunoxCart` becomes `AcmeCart`), and a name left in the folder is
  a `vocabulary_leaked` blocker. `patch` renames the folder back, names
  the contributor made in the placeholders included (`AcmeDiscount` comes
  back as `LunoxDiscount`). A name of several words takes a placeholder of
  as many (`sandboxFactory` becomes `vandelayLabs`, `SANDBOX_FACTORY`
  `VANDELAY_LABS`), and a scope of several words is hidden only whole, so
  the words a codebase is about stay. A test that computes on a hidden
  name's spelling (splits it into its words) can fail in pseudonyms: on
  sandbox-factory, 2 of 415 tests did. `--keep-names` writes the
  repository's names.
  The names come from the root's and the slice's packages (names, scopes,
  authors, repository URLs in any form Git or npm writes, a private host's
  own name), the `origin` remote, the checkout's folder and the
  maintainer's Git identity, with a handle's stem (`lunox` of `lunoxhq`),
  a name's accent-free spelling and its words split at a digit; a one-word
  name the code calls its own things by (`search`, `console`) is not
  scanned alone, and `keepNames` in the configuration lets one stay. The
  blocker scan reads more loosely than the table renames: a name inside a
  longer word (`getlunox`), in a binary file's bytes or in the resolved
  lock blocks the folder. A package the contributor imports by its own
  name keeps it on the way back, even with a placeholder in it.
  `--private <path>` keeps a module
  out even when the walk reaches it, `--copy-pure` included. `--copy-pure`
  copies more of the repository (the pure code the slice runs) so the
  contributor's tests run against it rather than against mocks: leave it
  off, or mark that code private, where it must stay closed. `plan` and
  `cut` list the source copied from outside the entry points by folder,
  with its lines, tests not counted: each folder there is a `--private`
  decision to make before the folder is sent.
- **The folder that comes back.** Nothing in it is trusted. `cut` writes
  the maintainer's receipt outside the folder
  (`~/.carveout/receipts/<cut id>.json`, or `--receipt <file>`, never inside
  the folder or the repository): the record as the cut made it, the
  generated files' text, and the baseline the first `check` recorded.
  `patch`, `status`, `apply`, `merge` and `check` judge the folder by it: an
  edited `carveout.json` cannot widen what a patch may carry; `check` runs
  the folder on the receipt's generated files (its test runner, harness,
  manifests and stubs put back), without files it added under `carveout/`,
  against the receipt's baseline (a test added to `carveout/baseline.json`
  is counted, and named), refuses a folder holding a symbolic link, and
  puts the receipt back, and fails, if the folder's code changed it while
  it ran. A folder whose receipt cannot be found is refused (the folder
  decides which id it carries) unless the command is given `--no-receipt`:
  then `patch` and `apply` refuse a `carveout.json` that names a path
  outside the folder or a `.git` path, or lists as the slice's a file the
  repository does not hold at those bytes, `check` counts every failing
  test, and the checkout given with `--repo` (or the current directory)
  must hold the cut's commit. A public folder's own record leaves out what
  names the repository beyond the slice (the commit, the specifiers the cut
  rewrote, other files' hashes, the private paths, the owner's choices) and
  needs its receipt. `patch` runs none of the folder's code.
- **The hand-off policy.** The patch carries edits to the slice's files and
  new files in the slice's packages. It leaves out, names, and exits 6 on:
  - new files in other packages (a cut module's folder among them), a new
    file other than a test where the repository already holds one the
    slice did not, and
    protected paths: CI workflows, hooks, `.vscode`, `.devcontainer`,
    manifests and lockfiles, `.npmrc`, `.env*`, Dockerfiles, Makefiles,
    `*.sh`, task runners (`project.json`, `turbo.json`, `lint-staged`,
    `lefthook`, `bunfig.toml`, `vercel.json`, `*.tf`, …), `CODEOWNERS`,
    `carveout.config.json`;
  - check configuration edited, deleted or, for what a runner picks up by
    being there (`vitest.config.*`, setup files, `babel`, `swc`, coverage),
    added; an edit to a setup file the package's Vitest config names,
    whatever its name (a `vi.mock` there replaces the code under test in
    every test); a module mock added under `__mocks__`;
  - deleted tests, helpers, fixtures and snapshots; edited fixtures and
    snapshots; edited tests and helpers (a helper by its folder, its name or
    because only tests import it) that remove or rewrite an assertion, put
    one where it may not run (under a new condition, loop, callback or early
    exit, in another test, in a `catch` that swallows it or a `finally` that
    leaves), skip or focus a test (`.skip`, `.only`, `t.skip()`, `skipIf`,
    `fails`, `each([])`, options not written out), rewrite a statement the
    assertions rest on (the data, the expected value, a setup line, a fake's
    method; a table that only grows a row passes), add a statement that runs
    before a kept assertion or shadows a name it reads, or mock, spy on or
    write a member of the code's own module (`vi.mock("./cart")`,
    `vi.spyOn(pricing, "round")`);
  - a script that gains a way to pass a test without the code passing it:
    ending the run early with no failing code (`process.exit(0)`, also
    through `const p = process`, and in any function of the code under
    test: node:test reports a file that exits 0 mid-test as passing; a
    CLI's own `main` is held too, as a question), swallowing failures, rewriting the
    assertion library or a built-in (`Object.is`, `expect.extend` over a
    built-in matcher; a test may fake `Date.now` and `Math.random`), and in
    the code under test, telling a test run from a real one (`typeof
describe`, `import.meta.vitest`, `NODE_ENV === "test"`, `process.argv`
    searched for a runner, a runner's global read where nothing declares it);
  - new suppressions (`@ts-ignore`, `eslint-disable`, coverage ignores; a
    test's `@ts-expect-error` is a test of the types);
  - a script that gains a reach it did not have: Node's disk, network or
    process modules, a service SDK, a package the slice does not have, a
    module outside the slice's packages, `fetch`, `eval`, `Function` by any
    route (`x.constructor`), `WebAssembly`, the environment
    (`process.env`, `process.report`, typescript's `sys`, vite's
    `loadEnv`, `import.meta.env` through a cast, a computed key or an
    alias), the module loader, a file loaded raw or as native code, a
    module from a URL, or a module or global named by a computed value or
    hidden behind one (`const r = require`, `const g = globalThis`; a
    returned test that reads the closed source and sends it out is one);
  - code in a language the policy does not read (`.vue`, `.py`, `.node`).

  `--allow <path|glob>` lets a reviewed one through. `merge` applies
  nothing while any is refused. A tool's folder at the root (npm's cache
  kept in the folder with `--cache .npm-cache`, `coverage/`, `.turbo`) is
  named and left out, never judged. The policy reads syntax, not intent: code
  that special-cases a test's own inputs, or does harm with only the reach
  its file already had, passes it.

- **Running what came back.** The contributor's tests, and every new file
  the patch carries, are code that runs beside the whole repository, the
  part the slice kept closed included. A branch pushed to the repository
  runs CI with the repository's secrets and network, which a fork's pull
  request does not: code there can read the source and send it out. Read
  the whole patch before anything runs it, or run its first CI with no
  secrets and no outbound network. Before that, `check` and
  `merge --verify` run it only in a container: `check` on a folder that
  came back (edited since the cut, or with no receipt to say it is not)
  first reads what `patch` keeps out, puts the test side of it back as the
  cut wrote it, takes out what the folder added, and stops (exit 6) on any
  other file it keeps out until `--allow` names it; then every step runs in
  a container that mounts only the check's copy (no HOME, no receipts, no
  checkout), with all capabilities dropped, a read-only root, and no
  network but for `npm ci` with scripts off. `merge --verify` runs the same
  way on a copy of the checkout as the patch left it (tracked and
  unignored files): the install the lockfile names, scripts off (or
  `--verify-setup <cmd>`), with a network, then the command with none and
  only the `--verify-env` variables. Docker by default
  (`CARVEOUT_CONTAINER` names another, `--sandbox-image` or
  `CARVEOUT_SANDBOX_IMAGE` the image, a Node image at the running Node's
  major version otherwise); when it cannot run, nothing runs and nothing
  is applied. `--no-sandbox` runs the folder's code as you, with your files
  and network.

What it does not promise:

- **What a pass in the folder covers is stated.** `plan`, `cut` and
  BOUNDARY.md name every test that runs the slice's code and stays in the
  repository, and why (not asked for, another package's, Jest, the file
  limit). When none is in the folder, a pass means the code builds and
  keeps its exports, nothing more.
- **A folder is ready when its tests pass before any edit.** `check` says
  so, or names the tests that fail on the mocks and what would run them on
  real code: `--copy-pure` (the pure modules it would copy, with their
  lines), `--live <package>` for a mocked database, cache or queue client,
  `--copy <dir>` for a migrations folder no import names. `cut` prints the
  same before the check. A fixed task should rest only on tests that pass
  in the folder.
- **Passing in the slice is a pre-check, not the merge gate.** The slice's
  tests run against mocks of everything it cuts. A test that needs a cut
  module's real behaviour fails at the slice's baseline and is not counted,
  and a test that imports `carveout/` to make a mock answer stays in the
  folder: the change comes back without it, and `patch` says how many. In
  the experiments, verdicts in the slice and after the merge agreed in 74%
  of cases, nearly all disagreements in the safe direction (the slice
  failed, the repository passed). `--copy-pure` turns most such baselines
  green, and the surface check catches a changed export the importers in
  other packages rely on; neither runs those importers. Those figures come
  from earlier CLIs: the model-run benchmarks have not been run again since
  `--copy-pure`, the surface check and the barrel-chain rule. The
  repository's CI decides, once the patch has been read.
- **The slice's own source is the contributor's to read.** Choose the
  entry points and `--private` paths with that in mind; `plan` lists every
  file before anything is written.

## What a cut holds

```
billing-slice/
  apps/api/src/billing/...   the slice, copied at its repository paths
  packages/db/src/index.d.ts a stub of what the slice uses from a cut module
  packages/db/src/index.js   its recording mock
  carveout/packages/stripe/  a mock package for a service SDK
  carveout/mock.js           the mock runtime: recordedCalls(), mockImplementation()
  carveout/tests/            an interface test: every export outside code imports
  carveout/surface/          those exports' declarations at the cut, and the type
                             check npm test holds them to
  BOUNDARY.md                an index: the tests that run the slice's code (in the
                             folder, and left behind with why), the modules it
                             imports from outside, and the exports outside code
                             takes from it
  carveout.json              the cut: hashes, cuts, packages, rewrites, blockers
  package.json, tsconfig.json, package-lock.json, carveout.env
```

- **Stubs** are emitted by the TypeScript compiler from the cut modules'
  own declarations, and narrowed to the names the slice uses.
- **Workspace packages** are stubbed from their source rather than
  installed, unless the cut follows them (`--follow-workspaces`): then an
  import of one is an import of its source file, copied or cut like any
  module. Either way, a file in another package that imports the slice by
  the package's name is one of its importers.
- **Installed packages** are those the repository pins from the public
  registry. Each comes with its `@types` and its required peers, at the
  repository's versions.
- **Mock packages** stand in for service SDKs (payments, cloud, databases,
  queues, email, HTTP clients, LLM SDKs) and for private-registry packages.
- **Import rewrites.** Path aliases, workspace imports and bundler-style
  extensionless imports become relative paths Node resolves. Each is
  recorded, and `patch` undoes it.
- **Assets.** Stylesheets and images a module imports are copied, and load
  in Node as their path. `import.meta.glob` and `import.meta.env` work
  under Node.
- **The repository's checks.** The compiler options that only reject
  code (`strict`, `noUnusedLocals` and the like) come from the
  repository's tsconfig, `noImplicitAny` included: where the stubs leave
  an implicit any the repository's types would give (a callback passed to
  a mocked package), the folder's build (`carveout/build.js`) and the
  public surface's type check do not count those, in the files the cut
  found them in, and count every other error (TS7027–7030 among them),
  and a compiler that did not run. Node's types come at the
  repository's version. When the package's own test sets coverage
  thresholds, `npm test` holds the source files you add to them, and
  fails, as the package's script does, on a file you add that no test
  loads (`assert-all-covered`).
- **The package's Vitest settings.** A cut that brings Vitest tests reads
  the package's `vitest.config.*` (or the repository's root one; never runs
  it, and follows the default export through `defineConfig`, a function or
  a name): its `environment` (the environment's package, `jsdom`,
  `happy-dom` or `@edge-runtime/vm`, installed as the repository locks it;
  so is one a test file asks for with `@vitest-environment`), its
  `setupFiles` (walked from with what they import, but no entry point; one
  named by a package's specifier is installed and run as named), `root`,
  `testTimeout` and `globals`, into the folder's `vitest.config.mjs`, with
  an alias for each module that is no package (`virtual:…`, its subpaths
  too). A component's tests run in the folder as in the repository.
  Inline projects (`test.projects`) come along each with its environment,
  setup files and `include`, extending the folder's config. Vitest's
  results join node:test's: a Vitest test that fails on the mocks before
  any edit goes into the baseline and is not counted, and the counts `check`
  prints are both runners' tests, with the interface test's and the type
  checks of the public surface counted apart.
- **The public surface.** Every export code outside the slice imports
  must stay exported (the interface test) and keep its type: `npm test`
  type-checks `carveout/surface/check.ts`, which holds each such value to
  its type at the cut and each such type to its shape both ways, and
  names the export whose type changed. Enums and classes with private
  members are not checked; a check that fails before any edit is not
  counted.
- **Credentials.** A credentials file is never copied. A credential found
  in anything the cut would write, a `--copy` folder or the resolved
  lockfile included, stops the cut: nothing is written.

The plan and the cut read the repository and never run its code. The cut
fetches package types from the public registry with install scripts off,
and resolves a lockfile; when the repository has an npm lockfile, the
slice starts from its locked versions, and the cut checks `npm ci` takes
the result (npm 11 can leave a seeded lock short; a second pass, then a
lock from the registry alone, mends it). `--offline` skips both.

## What the walk follows

- **Names, not whole files.** Importing `a` from a barrel brings the barrel
  and the module that declares `a`, at the barrel's depth. The barrel's
  other re-exports are cut.
- **Code, not types.** A module the slice takes only types from
  (`import type`, or an interface or type alias by name) is cut to its
  stub and never copied.
- **Files read by path.** `new URL("./worker.ts", import.meta.url)` and
  `join(__dirname, "get.sql")` copy the file. A folder read by path, or such
  a file left outside the slice, is a `path_read` blocker.
- **Modules named to a test runner** (`vi.mock`, `jest.requireActual`,
  `require.resolve`) are cut, not followed. Their specifiers are rewritten
  like imports.
- **The file budget.** When it runs out, `plan` lists the files it left out.
- **The whole package**, with `--whole-package`: every file of the entry
  points' package the imports reach comes along at any depth, so the cut
  falls at package and service boundaries, and a sibling module is copied
  rather than stubbed. A barrel's re-exports come only when they supply a
  name the slice asks of it. Imports into other packages still stop at the
  depth.
- **Barrel chains.** A test that takes a slice name through barrels
  (`src/index.ts` → `pricing/index.ts` → `pricing/weight.ts`) is a test of
  the slice: `--with-tests` brings it and the whole chain, each barrel cut
  to what it forwards from the slice.
- **A test's helpers.** A test brought along by `--with-tests` brings what
  it imports at runtime from its own package, or from a test folder
  anywhere (`test/`, `__mocks__/`, `fixtures/`): a fake copied is a test
  that passes, a fake stubbed is one that fails before any change.
- **Private paths** (`--private <path>`, or `private` in the
  configuration) are never copied: wherever the walk reaches one it is
  cut and stubbed, with literal values widened.
- **Pure code**, with `--copy-pure`: a module the slice runs from outside
  it is copied rather than mocked, past the depth and across packages,
  when nothing its runtime imports reach outside the slice imports a
  service SDK, Node's disk, network or process modules, reads the
  environment or a path, or is private. A mocked validator or error
  class answers with more mocks, and the tests that use it fail before
  any change; copied, they run as in the repository. Through a barrel,
  only the modules that supply the names come. The copied code is the
  contributor's to read: `plan` lists it.

Only the files the walk needs are parsed. Files that may import the slice
are found by name first, and the compiler confirms each one.

## Commands

| Command                                   | Does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `carveout handoff <entry>... --out <dir>` | A cut for someone outside with the hand-off's defaults, and its check, in one step: ready or not, what it shows, the receipt to keep, what to send. `--task` writes `TASK.md`. `--accept <test>...` keeps the owner's acceptance tests out of every cut of the folder (never read, though they import the slice), runs them once on it as it goes out, and warns when they already pass: they would test nothing of the work.                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `carveout plan <entry>...`                | Lists the files, cuts, importers, packages, environment and blockers; the lines the cut shows, by why each file is there; every test that runs the code, in the folder or left behind and why. Writes nothing.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `carveout cut <entry>... --out <dir>`     | Writes the folder. Exits 2 if it was written with blockers; writes nothing if it would carry a credential.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `carveout check <dir>`                    | Runs `npm ci`, `npm run build` and `npm test` in a scratch copy; records the tests that fail on the mocks (a test marked todo or skipped is counted apart, as `3 todo and 1 skipped, not counted`, and is never a failure), and says whether the folder is ready to hand over (its tests pass before any edit) or what would make it so. A folder that came back is read by the hand-off policy first and runs only in a container, with no network but for `npm ci` (below); `--no-sandbox` runs it as you. `--accept <test>...` runs the owner's acceptance tests, kept in the repository and never sent, on a folder that came back: put in the check's copy in the folder's names, never in the folder; each runs on its own runner once the folder builds, before its own tests can touch the copy, with no baseline, and must report a test of its own and pass; the tests, helpers and setup files `patch` keeps out are put back as the cut wrote them for the run. |
| `carveout status <dir>`                   | Says whether a cut now would write the same folder, and names what changed. Exits 4 if stale.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `carveout patch <dir>`                    | Prints the edits as a patch for the repository (`--output <file>`), with full blob ids for `git apply --3way`. Runs none of the folder's code; keeps out what the hand-off policy refuses (exit 6). A package the folder added to its package.json is named with its pin and the repository package.json it goes into; the files that import it wait for `--allow` once the owner adds it. A new test at a path the repository already holds outside the slice (the owner's acceptance test, say) comes back beside it, as `<name>-contributed.test.ts`, so the patch applies and both run.                                                                                                                                                                                                                                                                |
| `carveout merge <dir> --into <checkout>`  | Patches, applies with `--3way` in the checkout you name, and runs `--verify <cmd>` in a container on a copy of it, after an install with scripts off (`--verify-setup` to name another), with no network and only the `--verify-env` variables. Applies nothing on a refusal (exit 6), or when the container cannot run.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `carveout refresh <dir>`                  | Brings the repository's commits since the cut into the folder (the slice's packages and the modules it stubs), merged into the folder's own edits; an overlap is left as the folder had it and named (exit 7). The folder's base moves to those commits, file by file (the commit too once nothing is left at the old one): a patch after it carries the contributor's work alone and applies at HEAD. `--resolved <path>` takes an overlap the contributor merged by hand as resolved, a slice file or a copied folder's: refresh never writes over a `--copy` file the folder edited, and names it. For a job long enough that the repository moves.                                                                                                                                                                                                     |
| `carveout widen <dir> --entry <path>...`  | Cuts the folder again with more entry points, every other bound as it was, and carries the contributor's work so far into it (a public folder keeps its names): for a change that needs a module the slice cut.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `carveout apply <dir> <patch>`            | Brings a patch for the repository into the folder, imports rewritten; `--stubs` adds the stubs it needs. A module the patch adds past the cut's reach joins the folder as an entry, with its tests. A slice file the folder edited gets the change merged in (three-way); where the two overlap it is left as the folder had it and named (exit 7). In a folder in pseudonyms, a name the cut never saw takes its term's placeholder when that maps back byte for byte; a name still left, or a file that would not map back, is named (exit 2). A change that brings a credential is refused whole.                                                                                                                                                                                                                                                       |
| `carveout map`                            | Which lines of the repository the coding agents' local session logs show they saw, per file and session: one HTML page (treemap, replay, slice, carve, share card) or `--json`. Reads; uploads nothing. See [what your agent saw](#also-what-your-agent-saw). |
| `carveout seams`                          | The repository's folders as modules: which import each other in a cycle, the imports that close those cycles, and the file moves that would end them; inside files, giant functions and classes, large files and how they split, forwarding classes and re-export chains. One HTML page or `--json`. Reads; runs and moves nothing. See [the modules and the seams between them](#also-the-modules-and-the-seams-between-them). |
| `carveout login`                          | Optional; with `whoami`, `logout`, `handoff --platform` and `patch --from`, the only commands that talk to the Lunox platform. Asks it for a device code (`POST /api/auth/device/code`, client `carveout`), prints the approval page with the code filled in (`--open` opens it), and polls at the interval the platform names, slower after `slow_down`, until the code is approved, denied or expires. Then mints a 90-day workspace token (`POST /api/v1/orgs/:orgId/tokens/cli`, asking for `workspace:read`, `sandboxes:write` and `submissions:write`; a platform that refuses the scopes is asked again without, and grants its default) in the workspace `--org <handle|id>` names, else the only one you own or administer, else the one you pick on a terminal, and saves it in `~/.lunox/credentials` (mode 600; `LUNOX_CREDENTIALS` moves it) under the platform's URL, beside duediligence's entry. Never prints the token. `--platform <url>` or `LUNOX_PLATFORM_URL` names another deployment (default `https://platform.lunox.work`).       |
| `carveout whoami`                         | Prints the account, workspace, role and token expiry the saved token acts as. A token that expired or was revoked says to run `login` again.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `carveout logout`                         | Deletes the saved token. The platform has no route for a token to revoke itself, so it stays valid until it expires unless an owner or admin revokes it in the platform's web app.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `carveout handoff ... --platform [<url>] --bounty <id>`| After the hand-off and its check, uploads a folder that is ready (or ready but for carried tests), public and in pseudonyms, with at least one `--accept` test that fails on it: `POST /api/v1/orgs/:orgId/sandboxes/uploads` under an `Idempotency-Key`, the folder's text files (none under `node_modules`, `.git` or a tool's folder; a binary file or a link stops it) and the acceptance tests renamed into the folder's names by the receipt's table (`exactToFolder`). `--keep-names`, `--no-public` and `--no-receipt` are refused. The platform hosts it as a draft version of the bounty, runs its baseline, and grades submissions against it; publishing is a person's act in its web app. Records the upload in `~/.carveout/platform/<cut id>.json`, with the hidden suite's commitment computed here (`hiddenSha256Version` 2: `<sha256>  <path>` per acceptance test at its folder path, sorted by the paths' bytes, then `calibration.kept`, hashed). A 409 that says it may be sent again (`retryable`, `run_limit`, `idempotency_key_in_use`) is sent again after its `Retry-After`, four sends at most. The receipt never leaves the machine. `--title` names the version.                      |
| `carveout patch --from <submission-id>`   | Fetches a passing submission's changed files on a folder uploaded from here (`GET /api/v1/orgs/:orgId/sandboxes/submissions/:sid/files`), lays them over a scratch copy of the folder (cut again from the receipt at the cut's commit when the folder is gone or edited, refused unless it is byte for byte the folder uploaded), and runs the same `patch` on it with the local receipt: the same output, `--output`, `--json` (with `commitment`) and exit codes. First it reads the version's handout (`GET /api/v1/orgs/:orgId/sandboxes/versions/:vid/handout`): at `hiddenSha256Version` 2 its `hiddenSha256` must be the recorded one, or nothing is patched (`commitment_mismatch`); any other version, or a handout it cannot read, is not compared and says so. A submission on a generated (starter) version is refused: take it with the MCP tool `get_submission_files`. `--platform [<url>]` as for `handoff`.                                                                                                                                                                                                                                                                                                                                                                     |

Options for `plan` and `cut`:

- `--repo <root>` (default `.`)
- `--depth N` (default 3)
- `--max-files N` (default 40)
- `--with-tests`, which also brings the tests outside the slice that import
  it (`*.test.*`, `*.spec.*`, `__tests__/`) and run on `node:test` or
  Vitest (imported, or its globals in a package that depends on Vitest and
  not Jest), directly or through barrels outside the slice that re-export
  from it; such a barrel comes along, its other re-exports cut, and so do
  the test's own helpers. `npm test` in the folder runs them. When the
  file budget cannot hold them all, the tests nearest the entry points
  come first: those that take names the entry points declare, whatever
  barrel they import through, ahead of those that take names declared
  further out. Without a
  lockfile Vitest is mocked like any package; cut with `--install vitest`.
- `--whole-package`, `--follow-workspaces`, `--copy-pure` (which follows
  the workspaces too) and `--private <path>` (see above; `--private` takes
  a path, a folder or a glob, more than once).
- `--max-exposure-lines N` and `--max-exposure-percent P`: the most lines
  a folder may show (every line it copies, as `plan`'s "Shows" line counts
  them), and the most as a share of the repository's TypeScript lines
  (`.d.ts` and `node_modules` left out). `plan` says whether the cut is
  within them; a cut past either is written with an `exposure_exceeded`
  blocker, so `handoff` never calls it ready.
- `--json`

A `carveout.config.json` at the repository's root sets the same for every
cut, so the owner decides once where a slice may follow and what it keeps
out: `{"wholePackage": true, "followWorkspaces": true, "private":
["packages/core/src/pricing/**"], "copy": ["packages/db/drizzle"],
"widenLiterals": true, "public": true, "copyPure": true, "names": ["Acme
Corp", "Roadrunner"], "pseudonyms": [{"before": "LNX", "after": "CUR",
"kind": "text"}]}`. A flag overrides a boolean; the lists are joined. With
any `private` path, or `public`, `widenLiterals` is on unless the file
says otherwise. `maxExposureLines` and `maxExposurePercent` bound what every folder
shows, as the flags above do (a flag overrides them). `names` are hidden in every public folder, word by word
(a customer, a product); `pseudonyms` are renames the owner chooses
(`identifier`, `text` or `path`), applied before the ones carveout drafts,
for what is too short or too generic to scan for.

Options for `cut` only:

- `--mock <pkg>` and `--install <pkg>`, which take precedence over the
  defaults. A package whose class a carried test patches by prototype
  (`S3Client.prototype.send = ...`) is installed without being asked: a
  mock has no prototype to patch, and such a test never reaches the
  service. So is one whose class the code tests with `instanceof`
  (`error instanceof Anthropic.APIError`): a mock narrows nothing, and the
  folder would not build;
- `--copy <dir>`, which copies a folder the code reads by a name the walk
  cannot follow (a migrations folder) beside the slice. Its files are the
  repository's: an edit to one is in the patch;
- `--live <pkg>`, which keeps a service package real: installed and typed
  as the repository has it, with the environment its importers read left
  out of `carveout.env` for the shell to supply, so the code's own
  defaults apply otherwise. For tests that need the service itself, such
  as a database driver against a local server;
- `--widen-literals`, which writes `string` in stubs in place of literal
  values. A constant the stub reads as a type (`type Kind = (typeof
KINDS)[number]`) keeps its name-like strings (`"github"`, `"draft"`):
  they are that type's members, and widened, the slice would stop checking
  the code that relies on them. Its numbers, URLs and sentences widen;
- `--public`, for a folder handed to someone outside: literals widened,
  and neither the checkout's path or folder name nor the files outside the
  slice that import it written (each importer is named by its package
  folder; compiler messages name files from the repository's root), and
  the folder written in pseudonyms (above). The commands that need the
  repository then take `--repo`, defaulting to the current directory;
- `--name <word>`, a name a public folder must not carry, beyond those
  carveout finds; `--keep-names`, a public folder in the repository's own
  names (the scan still blocks on them);
- `--offline`.

Options for `patch`, `status`, `apply` and `merge`: `--repo <checkout>`,
the repository to work against (it must hold the cut's commit; `merge`
uses `--into`), and `--receipt <file>` (also for `check`) when the cut's
receipt is not where `CARVEOUT_HOME` keeps it. For `patch` and `merge`:
`--allow <path|glob>`, which lets a path the hand-off policy refuses
through. For `merge`: `--verify-env <name>`, an environment variable the
verify command is given. For `cut`: `--receipt <file>` writes the receipt
there, `--no-receipt` writes none.

Exit codes: 0 done, 1 refused or failed, 2 written with blockers (`cut`)
or a step failed (`check`, `merge`, `impact --run`; `gate --hook` on a
hold), 3 nothing to patch, 4 stale (`status`), 5 the edits reach past the
slice, 6 the hand-off policy kept files out (`patch`, `merge`) or held a
change (`gate`), 7 the folder's edits and an applied change overlap (`apply`).

## Library: `carveout/api`

For a platform that keeps the receipt itself (`src/api.ts`, types in
`dist/src/api.d.ts`). The same code paths as the CLI:

```ts
import { cut, patch, plan } from "carveout/api";

plan({ root, entries, depth?, maxFiles?, withTests?, copyPure? })
// → included files, cuts, public surface (module, names, importers),
//   tests carried with their runner and left with the reason, blockers. Writes nothing.
await cut({ ...walk, out, offline?, public? = false, typesCache?, log? })
// → { out, record (its carveout.json), ready, blockers, receipt, readiness }
await patch({ receipt, folder, repo?, allow? })
// → the `Patch` that `patch --json` prints: diff, refused (exit 6), boundary (exit 5), …
walk({ ...walk })
// → the whole walk (`ReachResult`): included files, edges both ways, links inside, tests.
//   testsLeft: [{ file, reason, imports?, runner? }]; with tests off, every test of
//   the slice, `not-asked`, none counted against maxFiles.
await analyse({ ...walk, commitSha, packageTypes?, widenLiterals? = true,
  pathReads? = "block", externalsOf?, files?, graph?, isDirty?, signal?, log? })
// → { manifest, contract, contractJson, stubs, surface, ready,
//     keepsImplicitAny, implicitAnyFiles, walk }; throws CutError (code
//     no_files | too_large | unreadable). Runs no process, Git included.
importGraph(root, { copyPure?, files? })   // → SliceGraph, for many analyse({ graph })
folderLayout(record)                        // → FolderLayout: harness, mocks, config, commands, tests
layoutTestArgv(layout, path, runner?)       // → one test alone, TAP on stdout
generateProject({ origin, manifest, contract, sources, stubs, dependencies,
  knownSpecifiers, …, hooks? })
// → { files, importRewrites, tests, blockers }: the folder `cut` writes, pure.
//   hooks: { sourceMaps?, mockDefaults?: [{ module, path, implementation }],
//   walkthrough?, packageVersion?, packageManager? }; none, byte for byte as before.
//   boundaryIndex: true when the caller writes BOUNDARY.md beside it (cut does);
//   without, the interface test and README point to the .d.ts stubs.
```

`analyse` is what `cut` writes the folder from, on the same code path and
the same request after `carveout.config.json`: on the same checkout its
manifest and contract are the cut's but for the commit and dirty fields,
which the caller gives. Without `packageTypes` every package is untyped.
`pathReads: "omit"` makes no blocker of a file read by path.
`FolderLayout` is a type a platform can write its own layout in, so a
grader takes the layout as a parameter.

`cut` writes the folder as `carveout cut` does and returns the receipt as
data, written nowhere; `patch` takes it back as data and judges the folder
by it alone. `public` is off whatever `carveout.config.json` says. Also
exported: `integrityOf`, `gainedIntegrity`, `weakenedTest`, and the slice
and project modules `src/core.ts` gathers. The API starts no container,
runs nothing from the folder and never reads or writes `CARVEOUT_HOME`. It
runs Git, read-only, on the repository, and in a scratch repository for a
patch with edits. A cut that is not `offline` also runs npm, scripts off,
for package types and the folder's lockfile. `test/api.test.ts` holds it
to that with `child_process` made to throw.

Two more entries, same version:

- `carveout/extract`: the stub extractor and fixture compile (`src/extract.ts`):
  `npmPackageTypes`, `PackageTypesFetcher`, `sha256`, `gitBlobId`,
  `gitFileMode`, `extractTypeScriptBoundary`, `boundedHost`,
  `extractionOptions`, `filterDeclaration`, `loadConfig`,
  `nearestCompilerOptions`, `workspacePackages`, `workspaceModuleResolver`,
  `packageRegistries`, `isNodeBuiltin`, `NODE_BUILTINS`, `declarationPathFor`,
  `isScriptPath`, `compileFixture`, `packageUses`, `packageModules`,
  `packageShim`, `SHIM_PATH`, `UNTYPED_PACKAGE_OPTIONS`, `UNTYPED_PACKAGE_CODES`.
  NOTICE.md lists where they differ from sandbox-factory's.
- `carveout/pseudonyms`, pure (no `typescript`, no `node:` module;
  `test/pseudonyms-entry.test.ts`): the alias table (`applyAliases`,
  `invertAliasRules`, `renameFile`, `validateAliasRules`), the vocabulary
  (`scanVocabulary`, `workspaceVocabulary`, `vocabularyLeaks`, …), the draft
  (`draftPseudonyms`), carry-back (`carryChange`, `reverseSubmission`,
  `forwardChange`, `projectPathOf`, `STRANDED_NAME_REASON`; `reverseSubmission`'s
  optional `deleted` carries deletions back as `CarriedChange.deleted`), `MOCK_RUNTIME`,
  `MOCK_RUNTIME_TYPES`, and
  the platform's renaming before 0.3.0, frozen: `applyAliasesV1`,
  `renameFileV1`, `invertAliasRulesV1`, `validateAliasRulesV1`, `ALIASES_V1`
  (for carry-back), `workspaceVocabularyV1`, `termMatchesV1`,
  `vocabularyLeaksV1`, `vocabularyBlockersV1`, and `unionVocabularyLeaks` to
  block on both scans.

## Also: checking a change in the repository

The import graph a slice is cut from also answers two questions about a
change made inside the repository, yours or a coding agent's, with no slice
involved: what does it reach, and what should a reviewer read before it
lands? `gate` applies the hand-off policy above to that change.

```sh
npx -y carveout impact                      # what the uncommitted change reaches
npx -y carveout impact --base main --run    # since main, and run just those tests
npx -y carveout gate --base main            # weakened tests, CI or config edits, suppressions
```

| Command                       | Does                                                                                                                                                                                          |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `carveout impact [<file>...]` | What a change in the repository reaches: importers, changed exports and who takes them, the tests to run and their commands. `--base`, `--depth`, `--run` (exit 2 on a failing test command). |
| `carveout gate`               | Holds a change's weakened or deleted tests, protected paths, check configuration and new suppressions (exit 6). `--base`, `--scope`, `--allow`, `--hook`.                                     |

`impact` and `gate` read the change from Git: the base (default `HEAD`)
against the working tree, untracked files included. Neither runs the
repository's code, but for `impact --run`.

**`carveout impact`** reports:

- **Importers**: every file that imports a changed module, directly or
  through others, found by name and confirmed by the compiler (aliases,
  workspace package names, barrels, `vi.mock`). It follows names, as the
  slice walk does: a barrel carries a change only through the names it
  forwards from the changed module, and a module only through its exports
  whose declarations reach a changed declaration. With a base, only the
  exports the diff reaches start the search; named files start with all of
  theirs.
- **Exports**: each export of a changed module whose type changed or that
  is gone, as the TypeScript checker prints it at the base and now, one
  level of members deep, and the files that take it.
- **Tests**: the tests among the importers, each with its runner
  (`node:test`, Vitest or Jest; otherwise the package's own `npm test`),
  and one command per package that runs just them. The commands run only
  installed binaries (`npx --no`).
- **`--run`** runs those commands one at a time, in the repository, with
  your environment, and exits 2 when one fails. `--depth N` bounds the hops;
  `--json` gives it all as data.

On sandbox-factory (1,288 files) it takes under 1.5 s. A change to one
function of `packages/core/src/stages.ts` selects 21 of the repository's
241 tests, among them the API test that pins that function's message, two
hops away; naming the whole file selects 156.

**`carveout gate`** holds for review, and exits 6 on any:

- protected paths (CI workflows, hooks, manifests, lockfiles, `.env*`,
  Dockerfiles; the hand-off policy's list above);
- configuration a check reads, when edited: `tsconfig*.json`, ESLint,
  Biome, Vitest, Jest, coverage settings;
- a deleted test, helper or fixture, and a test whose assertions were
  removed or rewritten, skipped, focused with `.only`, made unreachable
  (an early `return`, `if (false)`), put under a new condition, loop or
  callback, or wrapped in a `catch` that swallows their failure; a test
  whose data, setup or helpers were rewritten, or that newly mocks the
  code's own module; an edited fixture;
- a script that could pass a test without the code passing it: ending the
  run early, swallowing failures, rewriting the assertion library, or code
  under test that tells a test run from a real one or rewrites a built-in;
- new suppressions in a script: `@ts-ignore`, `@ts-expect-error`,
  `eslint-disable`, coverage ignores;
- with `--scope <path|glob>`, any file outside it.

A hold is a question for a reviewer, not a verdict: a change asked to
alter a behaviour rewrites the assertion that held it. `--allow
<path|glob>` lets a reviewed file through. As a Claude Code Stop hook,
`--hook` sends the holds back to the agent (exit 2) once per stop, asking
it to undo what the task did not ask for and to name the rest in its reply:

```json
{
  "hooks": {
    "Stop": [
      {
        "hooks": [
          { "type": "command", "command": "npx -y carveout gate --hook" }
        ]
      }
    ]
  }
}
```

On a patch that came back from a slice, `git apply` it on a branch and run
`carveout impact --base HEAD` (no `--run`) before anything runs it: it
names the importers and tests the contractor never saw.

## Also: what your agent saw

`carveout map` shows which lines of the repository your coding agents put
in front of the model, from their session logs on this machine, and writes
one HTML file you can open, screen-record and share a card from:

```sh
carveout map                       # every session, writes carveout-map.html and opens it
carveout map --session latest      # one session
carveout map --since 7d --agent claude
carveout map --json                # the numbers and each file's ranges
carveout map --png card.png        # the share card, headless
carveout map --slice src/billing/quote.ts   # a hand-off instead: copied, stubbed, not in the folder
```

| Option | Does |
| --- | --- |
| `--session <id\|latest>` | One session: its id or the start of it, or the one that ended last. |
| `--since <span\|date>` | Sessions that ended since then: `7d`, `24h`, `2w`, `3m`, or a date. |
| `--agent claude\|codex\|all` | Whose logs (default `all`). |
| `--out <file>` | The page (default `carveout-map.html`). Not counted in the map. |
| `--png <file>` | The share card at 1200×630, and at 1080×1350 beside it (`<file>-1080x1350.png`), in pseudonyms, rendered by an installed Chrome, Chromium, Edge or Brave (`CHROME_PATH` names another) or Playwright. Without one it says so and still writes the page. |
| `--json` | The totals, each session's numbers, and each file seen with its ranges read, inferred and edited. Writes no page. |
| `--slice <entry>...` | Maps what `carveout plan` with the hand-off's defaults would hold for these entries: copied, stubbed, not in the folder. |
| `--was <path>` | An earlier path of this checkout (a moved clone): sessions logged there count. Worktrees count without it. |
| `--no-open` | Writes the page without opening it (it never opens in CI or without a terminal). |
| `--demo` | Sample data, made up and labelled `SAMPLE DATA` on every view and on the card, for trying the page. |

**Where it looks.** Claude Code's `$CLAUDE_CONFIG_DIR/projects` (default
`~/.claude/projects`; a session's subagents under `<session>/subagents`)
and Codex's `$CODEX_HOME/sessions` and `archived_sessions` (default
`~/.codex`). A session counts when it ran in the checkout, one of its
worktrees or a `--was` path, or when its log names a path in one. With
none found, the page and the command say where they looked.

**What counts as seen.** Only what a tool returned: a call with no result
or an error result is not counted.

- Claude Code's `Read`: the lines its result says it returned (`startLine`,
  `numLines`), else the call's `offset` and `limit`. `Grep` with
  `output_mode: "content"`: the lines it printed, context included.
  `Edit`, `MultiEdit` and `Write`: the hunks their result shows (a created
  file whole), and of those the lines changed. `Glob` and `Grep`'s file
  lists return names only and count no line.
- Shell commands, Claude Code's `Bash` and every Codex read: `cat`, `nl`,
  `less`, `head`, `tail`, `sed -n` ranges, `awk 'NR..'`, `grep`, `rg` and
  `git show <rev>:<path>`, after `cd`, are parsed, not run. A pipeline or
  an output the agent's tool cut short counts only the lines whose text
  came back. These are **inferred**, drawn hatched and counted apart.
- Codex's patches: `FileChange` and `patch_apply_begin` by their hunks,
  `apply_patch` by where its hunks sit in the file now.

**The numbers.** The repository's lines are those of its text files as Git
lists them (tracked and untracked but not ignored), less lockfiles,
binaries, minified and generated output and files over 1 MB. A file's seen
lines are the union of every range across the calls and sessions in view,
clamped to its length today (a range logged against an older version of
the file is not traced through the edits since). The headline is lines
seen over the repository's lines; the page and `--json` give read,
inferred and edited apart. Nothing in it is an estimate of tokens or cost.

**The views.** The map: a squarified treemap of every file, by lines and
folder, each tile filled from the bottom by its share of lines seen (edited
bright, read soft, inferred hatched, unseen grey); a click lists its
ranges. Replay: the sessions' tool results in order. Slice: for the latest
sessions that edited TypeScript, what `carveout plan` with the hand-off's
defaults would cut for those files (copied outlined white, stubbed dashed),
beside what the agent read; a statement of the two numbers, not a claim
that the agent needed less. Carve: the repository as a slab the lit tiles
lift out of, in a 7-second loop. Share: the card.

**The share card** is written in pseudonyms by default: the repository's
names (its packages', its remote's, its authors', the checkout's, the
maintainer's Git identity, and `names` and `pseudonyms` in
`carveout.config.json`) renamed as a public cut renames them, and a path
segment the table cannot rename replaced whole, then scanned as a public
cut's blocker scan reads (`looseLeaks`). Real names are a toggle on the
page, local only. `--png` renders a page written with the pseudonyms alone.

**What the page holds.** Paths, line counts, line ranges, tool names,
times and, locally, sessions' titles: never a file's contents. It loads
nothing from the network; its fonts are inline. `map` reads, writes the
page, and uploads nothing.

Measured on 2026-11-18, with this Mac's logs: this repository, 1 Claude
Code session (the one that built `map`), 6,741 of 105,768 lines (6.4%), 36
of 346 files, 14 edited, 3,101 of those lines inferred from shell commands.
[sandbox-factory](https://github.com/lunox-work/sandbox-factory) at
`4bba9f3`, 1 session with reads, 87 of 498,190 lines (<0.1%), all inferred.
`carveout map` took about 1 s on each; a synthetic 50,000-file repository
maps in 2 to 6 s (most of it counting lines), to a 0.6 MB page
(`test/map.test.ts`).

## Also: the modules and the seams between them

`carveout seams` reads the import graph of the whole repository, takes its
folders as modules, and says where they are tangled:

```sh
carveout seams                          # writes carveout-seams.html and opens it
carveout seams --json                   # the numbers, the proposal and the lists
carveout seams --write modules.json     # save the proposal to edit
carveout seams --modules modules.json   # score the edited file
```

| Flag | |
| --- | --- |
| `--depth <n>` | How many folders under a package's source root (`src` when the file is in it, else the package's folder) make a module. Default 1; 0 makes each package one module. |
| `--modules <file>` | Score this modules file instead of the folders. Not with `--depth`. |
| `--write <file>` | Save the proposal as a modules file. |
| `--out <file>` | The page (default `carveout-seams.html`). |
| `--fallow <file>` | Add unused code and copies from [fallow](https://github.com/fallow-rs/fallow)'s output (`npx fallow --format json --quiet > fallow.json`). carveout runs no detector itself. |
| `--json` | Print everything the page shows. Writes no page. |
| `--no-open` | Do not open the page. |

What counts:

- **Source files** are scripts that are not tests, test support
  (`test/`, `fixtures/`, `__mocks__/` and the like) or `.d.ts` files, as Git
  lists them. Imports of the repository's own packages are followed to
  their source, so an import between two workspaces is counted.
- **A cycle** is a group of modules that import each other in a ring at
  runtime. An import of types alone is counted for a module's surface and
  for nothing else.
- **The imports that close a cycle** are the ones pointing against an
  order of the cycle's modules chosen to leave few of them (a heuristic,
  not always the fewest). They are listed by file and line with the names
  they take.
- **Between files**, reported once: cycles, how many files a file loads at
  runtime (median, 90th percentile, most), and files of 400 lines or more
  with their exports and importers. Moving files changes none of these.

The modules file is the contract between this command and whatever moves
code:

```json
{
  "version": 1,
  "modules": [
    { "name": "src", "folder": "src" },
    { "name": "src/billing", "folder": "src/billing", "files": ["src/util/money.ts"] },
    { "name": "src/shared", "folder": "src/shared", "files": ["src/log.ts", "src/ids.ts"] }
  ]
}
```

A module holds every source file under its `folder` that no deeper
module's folder holds. `files` are source files that sit elsewhere and
belong here: the moves. A folder that does not exist yet is a new module.
The page and `--json` give the numbers twice: `before`, each file in the
module whose folder holds it, and `after`, with the moves made.

With no modules file, the proposal holds two kinds of move, and only those
that leave fewer imports closing a cycle or fewer modules in one:

- **A base for a root in a cycle.** A root's loose files that its folders
  import, and that load none of those folders themselves, get a module of
  their own (`shared`, or `base`, `common`, `kernel` when that is taken).
- **A file to its only user.** A file every importer of which, at least
  two, is in one other module moves there. What a file imports is not
  counted, a folder's entry file never moves, and nothing moves into a
  root's loose files.

A repository with no cycle between modules gets no move. The proposal
edits no import: the imports that still close a cycle after it are listed,
and ending those takes moving a name or turning an import around.

**Inside files**, `findings` lists kinds of mess read from each file's
syntax, in the order to work on them. Each has a tier: who may make the
fix. A: the engine moves text unchanged. B: a model chooses and
TypeScript's refactoring or a check makes the edit. C: a model writes the
code. Nothing is changed by this command.

| Kind | Found when | Tier |
| --- | --- | --- |
| `giant-function` | 200 lines or more, not inside a function that long; or 50 branches or more in its own body. A function mostly made of string templates is data and not listed. `nested` is its lines inside nested functions | B |
| `split-file` | A file of 400 lines or more whose importers never take some of its names together. Each part is those names and the units only they use; a unit something staying uses stays, so a part imports from the old file and never the reverse. A part needs 3 units and 60 lines, or 150 lines, and an importer | A |
| `separable-file` | A large file with no `split-file` parts, whose exports could leave one by one (`pieces`), at least 120 lines besides the largest. Which go together is a model's choice | B |
| `giant-class` | A class that is half or more of a file of 400 lines | C |
| `crowded-folder` | A folder holding 20 source files or more directly, half or more of its package's. `groups`: in the folder's own imports, the files one file alone leads to (its dominator subtree), 3 files or more and at most half the folder; an entry (nothing in the folder imports it) and a file that alone leads to two groups stay. A with groups, B without | A, B |
| `forwarding-class` | Three methods or more, at least half of them passing their parameters unchanged to one field | B |
| `reexport-chain` | A file of re-exports only that re-exports from another such file | B |
| `unused-export` | With `--fallow`. A when `confirmed`: the file has a source importer, none takes the name (nor the whole module, nor all of it through `export *`), and the file is not generated and is no published entry. B otherwise: it may be public API or read by name | A, B |
| `unused-file` | With `--fallow`. `confirmed` when no source file imports it; still B, since a file loaded by name has no importer either | B |
| `unused-dependency` | With `--fallow` | A |
| `copies` | With `--fallow`. B when every instance is the same text ignoring spaces, in one package, three times or more; C otherwise | B, C |

A unit is a top-level statement other than an import. An importer that
takes the whole module (a side-effect import, `import()`, a namespace used
as a value) or an `export *` in the file rules out `split-file`. An
`export *` barrel importing the file passes names through and is not read
as an importer, nor are imports of `type` names alone, which the graph
does not record by name. A published entry is what a `package.json` not
marked private names in `exports` (patterns left out), or `module`,
`main` or `types`, read back to source through `outDir`, or from a
bundler's `dist`, `lib`, `build`, `out`, `esm` or `cjs` folder to `src`.
Detector findings outside source files are left out.

Large files also carry `shape`: `units`, or the kind of the one unit that
is half the file (`function`, `class`, `data`, `other`); a file 80% types
and data is `data`. `mess` gives lines in giant functions and lines in
large files, `before` and `after` the Tier A changes, and with `--fallow`
the unused exports, unused files and lines in copies to merge (null
without it).

`plan` turns the Tier A findings and the moves into ordered steps:
removed dependencies (one step per `package.json`), then `export` removed
(one per file), then splits, then a crowded folder's groups, then the
module moves (one per module they go to). Each step lists the files it
`edits` (with the importers whose paths change), `moves` and `creates`,
and the `tests` that import any of those files through any number of
imports; a step with none needs the whole test suite. A step touching a
file an earlier step splits or moves is left for the next run
(`deferred`). Nothing is applied.

The same from code, with no file written:

```ts
import { buildSeams, parseProposal, renderSeamsHtml } from "carveout/seams";

const { seams } = buildSeams({ root: "/path/to/checkout", depth: 1 });
seams.before.modulesInCycles; // and seams.after, seams.moves, seams.proposal
seams.findings; // and seams.mess.before, seams.mess.after, seams.plan.steps
```

Checking a grouping a model proposes (`checkSplit`,
`src/seams/shape.ts`) is not exported yet; the apply loop will use it.

Measured on 2026-11-28:
[sandbox-factory](https://github.com/lunox-work/sandbox-factory), 566
source files in 54 modules, 26 of them in a cycle closed by 102 imports;
the proposal's 22 moves and 4 new modules leave 13 of 58 in a cycle and 18
imports closing them, in about 1 s. Applied to a scratch copy on
2026-11-29, they left its typecheck and 4,157 tests as before, and the
measured numbers matched (`experiments/PLAN-modules.md`, G5).
`test/seams.test.ts` and `test/seams-shape.test.ts` cover fixtures.

## Tested on

With the hand-off's flags (`--public --with-tests --whole-package
--copy-pure`, in pseudonyms), on 2026-11-11, eleven of the slices below
were cut and checked again; the counts are the repository's tests, the
checks of the public surface apart. Ten install, build and test on their
own: sandbox-factory's worker (373 of 426 pass at the baseline; it also
runs three Python scripts by path, which the cut names as blockers until
they are copied with `--copy`), shared package (369 of 404), pricing, API
cutter and a React component (12 of 12 Vitest tests in jsdom, after the
package's setup file); command-center's articles, auth (two SDKs installed
for their types; 96 of 131) and web app (121 of 121: 74 on node:test, 47
on Vitest); and two of landing's, which no test runs. Tests that fail at
the baseline test what the slice mocks, and `check` names what would run
them on real code (a database driver, `--live postgres`). No public folder
held a name of its repository but a sibling repository named in prose
alone, which `--name` hides. The eleventh, sandbox-factory's 200-file
components folder, does not build: a type the client infers from a server
outside the slice is narrower in its stub than in the source (Limits).

Six agents, each given only a public hand-off folder, its `AGENTS.md` and
`TASK.md`, delivered their tasks with `npm test` green: a function in a
fixture; in sandbox-factory, a pricing function (71 of 71), a React
dialog's keyboard behaviour in jsdom (19 of 19 Vitest tests) and a schema
filter on a red baseline (372 of 407, the 35 failing on the mocks not
counted); landing's string helper in a folder no test came with (8 of 8);
command-center's allowlist (99 of 99). `carveout patch` gave each back in
the repository's names, each applied with `git apply`, and the owner's
hidden acceptance tests passed on each (the last two with
`carveout check --accept`, on the folder that came back). One folder was
then refreshed against a moving repository: the merge kept the work, and
the next patch carried it alone and applied at the new HEAD. What the
agents found unclear in the folder was fixed: where new tests go and on
which runner, what the coverage gate measures, what may grow in a test,
that Vitest read the last build rather than the source, and counts that
read as failures.

Thirteen real slices from three TypeScript repositories, sandbox-factory
among them. They range from 1 to 173 files, and cover Node services, React
components and a whole Vite app's `src` at depth 1, with npm workspaces and
path aliases. Every one installed, built and passed its interface test with
`carveout check`.

One needed a second cut. An auth module's installed package loads an
optional peer at runtime, `drizzle-orm`. The first cut listed it among the
optional peers and `check` named it; cutting again with
`--install drizzle-orm` passed.

Walking by name rather than by file made three of them smaller, with the
rest unchanged: 4 files to 2, 3 to 1, and 19 to 11. The modules left out
were ones they imported only types from, now stubs. All thirteen still pass
`check`.

The lazy graph walks as the whole graph does: identical results in 722
walks over five repositories, cal.com and n8n among them. On n8n (24k
files) the median walk takes 2.3 s against 13.7 s for the whole graph. A
slice whose files have common names can read most of the repository, and
then takes as long.

On n8n (pnpm, catalogs, Vitest globals), a one-module slice installs,
builds and passes `check`, where it once stopped at the install on a
`catalog:` pin; with `--with-tests` it carries five Vitest tests, and its
build then fails on limits named below (an `override` of a mocked base
class, `never[]` under the relaxed `noImplicitAny`).

## Experiments

`experiments/` holds the pre-registered experiments and their data
([RESULTS.md](../experiments/RESULTS.md)).

- **What a slice shows.** Over the eight sandbox-factory slices in
  `slices.json`, a default cut copies a median of 0.7% of the repository's
  245k lines of TypeScript as source (0.03 to 2.4%); with
  `--whole-package --with-tests --copy-pure`, 11% (0.3 to 24%)
  ([hero-exposure.mjs](../experiments/hero-exposure.mjs)).
- **Agents in a slice (Phases 5 to 8).** An agent given a slice instead of
  the repository did not get cheaper or better: it read 17 to 24% more
  input, passed hidden tests 5 to 10 points less often, and a weaker model
  did as well in the repository as in a slice. A full-repository agent read
  a median of two files outside the slice. The slice's measured wins are
  the ones without a model: setup at 0.35× the time and 0.12× the disk, and
  a bounded view. That is why the slice is for someone who must not see
  the rest, not a way to make an agent cheaper, and why `impact` and
  `gate` work in the repository itself.
- **`status` (E1).** Over 345 later commits it never said `current` when a
  fresh cut differed.
- **Three-way patches (E2).** Applied to a repository that had moved, a
  patch applied plain in 27% of cases and with `git apply --3way` in 89%.
  Every three-way result typechecked.
- **Co-change hints in `plan` (E3).** Precision was too low, so they were
  dropped.
- **Graph time (E4).** The graph of a 24k-file monorepo takes 12 s, down
  from 7.5 minutes before a fix that leaves the graph identical. A cache
  across runs was not built: it could not reach a 3× speedup.

## Limits

- **Languages.** Stubs are extracted from TypeScript only. A JavaScript
  source in a slice is reported as `language_unsupported`.
- **Inferred types.** A stub can be narrower than the source when a type is
  inferred from a package carveout could not read, or from a large generic
  one (an auth client whose types are inferred from the server's
  configuration, outside the slice): the cut's check reads packages
  untyped, and the folder's build, with them installed, can fail where the
  cut said ready. `check` names the error; a wider cut that holds the
  module the type is inferred from fixes it.
- **Lockfiles.** Peers and locked versions are read from an npm
  `package-lock.json`. pnpm and Yarn repositories fall back to the versions
  in their package.json files; a `catalog:` pin takes the catalog's
  version (`pnpm-workspace.yaml`, or `catalog(s)` in the root
  package.json). A pnpm lock entry with no tarball URL shows a package is
  public only when its integrity equals the public registry's for that
  version (checked online; offline it is mocked). Such folders resolve
  peers as pnpm and Yarn do (`legacy-peer-deps`).
- **Test runners.** `node:test` and Vitest. A Jest test is named as left
  behind, never run.
- **Linting.** The folder runs the package's tests and build, and names
  the repository's Prettier at its locked version; its ESLint (or other
  linter) never runs there. The repository's CI does.
- **Acceptance in the folder.** `check --accept` runs the owner's tests on
  what `patch` would carry of the test side: a test, helper or setup file
  `patch` keeps out is put back as the cut wrote it, and a file it keeps
  out that the folder added is taken out. Another file it keeps out (a
  module that gained new reach, say) runs as the folder holds it; the
  command names each.
- **New packages.** A package the contributor adds to the folder's
  `package.json` never reaches the repository's: `patch` names it with its
  pin and the `package.json` it goes into, and holds the files that import
  it until the owner adds it and passes `--allow`. `check` runs on the
  cut's `package.json`, so its build fails until then.
- **Copied folders on refresh.** `apply` never writes a `--copy` folder's
  files. `refresh` takes one the folder never edited as the repository has
  it, deleted included (outside pseudonyms), and names one it edited, to
  bring by hand and pass as `--resolved`.
- **Folders named like build output.** Files under `build/`, `dist/`,
  `vendor/` and `third_party/` are not parsed: a source folder named
  `build` is copied when reached, but its own imports are not followed.
- **The sandbox.** It needs Docker, or a runtime that takes its
  arguments (`CARVEOUT_CONTAINER=podman`), running Linux containers. The
  folder's dependencies are installed in it, so a package with native
  code gets its Linux build. `merge --verify` copies the checkout's tracked
  and unignored files, without `.git` or ignored ones (a `.env`, say): a
  verify that needs history, or a package's install script (a generated
  client), takes `--verify-setup`, which runs with a network.
- **What `map` can miss.** It counts what the logs on this machine show:
  sessions run elsewhere, logs an agent deleted or compacted away, and
  agents other than Claude Code and Codex are not in it. A file an agent
  read through another file (a tool's saved output, a copy) is not traced
  to the repository's. Shell reads are parsed, not run, and labelled
  inferred. Ranges are clamped to each file as it is now.
- **What `impact` can miss.** It follows imports, not runtime: a module
  loaded by a computed name, a file read by path, or configuration a test
  reads is not traced, and a test it does not list can still fail. Inside a
  module it traces names by the identifiers each top-level statement uses,
  which errs toward more. A type is compared one level of members deep: a
  change inside a named type shows on that type's own module. Its
  `node:test` command for TypeScript uses Node's type stripping, which does
  not resolve path aliases; such a package's own test script is the one to
  run.

<!-- Keep this section and AGENTS.md the same. -->
