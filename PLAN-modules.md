# Plan: clean up a tangled repository

Status on 2026-11-29: Phases 0 to 3 are committed in carveout
(`c822ed8`); Phase 4 is being built in `public/unspaghetti`. Phase 2 ran
and failed two bars (G2, G3). The owner then widened the aim from modules
to every kind of mess: spaghetti, lasagna, ravioli and other
anti-patterns. This file is revised for that aim after reading the
published evidence and surveying the ten Phase 2 repositories; both are in
`experiments/PLAN-modules.md`. Phase 3 was built the same day: all seven
steps (below). The owner said to start; the defaults taken for the open
questions are marked there. The product name is unspaghetti. Background and
the market check are in `lunox-work/IDEAS.md` (row 1) and its research
page. Delete this file when the work lands.

## The promise

One command shows which kinds of mess a repository has and what it would
look like cleaned, with numbers for both. A second step applies the
cleaning one change at a time, runs the tests after each change, and
undoes a change that turns them red.

## Decisions so far

- **Two homes.** The read-only analysis is in carveout (`src/seams/`,
  exported as `carveout/seams`). The loop that changes code, the README
  and the launch go into a new repository that pins carveout exactly, as
  sandbox-factory does.
- **No model in carveout.** Everything `seams` reports is computed from
  the import graph and the syntax. A model appears only in the new
  repository's skill.
- **Do not rebuild what others find well.** Unused code and copies are
  read from an existing detector's output. carveout measures only what
  its own graph gives: cycles, the shape of large files, crowded folders,
  layers that only pass things on.
- **The model points, an engine changes the code.** Wherever a change can
  be made by moving text or by TypeScript's own refactorings, the model
  only chooses where.
- **No single score.** The survey found no count that separates
  agent-written repositories from well-kept ones. Each finding is a
  proposal with its own numbers, and can be declined.
- **One package, subpath exports.** No new npm packages inside carveout
  and no network services.
- **The target is a modular monolith** that builds and passes its tests.
  Turning modules into services is out of scope.
- **TypeScript only** for every phase below.
- **The modules file is the contract** for where files belong.
  `seams --write` saves a proposal, a person or an agent edits it,
  `seams --modules` scores it (`docs/REFERENCE.md`, "the modules and the
  seams between them"). Declined findings will be recorded the same way.

## The kinds of mess

"Survey" is the ten Phase 2 repositories, five agent-written ("messy")
and five well-kept ("tidy"). Thresholds are defaults, to be settable.

| Kind               | Sign that is measured                                                   | Fix                                             | Tier | Survey                                       |
| ------------------ | ----------------------------------------------------------------------- | ----------------------------------------------- | ---- | -------------------------------------------- |
| Giant function     | A function of 200 lines or more, or cyclomatic 50 or more               | Take parts out into named functions             | B    | 35 large files in the messy half, 6 in tidy  |
| Unused code        | Exports, files and dependencies nothing uses                            | Delete                                          | A    | 70 to 189 unused exports in four messy repos |
| Giant file         | 400 lines or more, made of many top-level units                         | Split along groups of units that use each other | A    | 38 of 104 messy large files                  |
| Giant class        | A class that is half of a large file                                    | Split the class                                 | C    | 17 messy, 7 tidy; median 22 methods          |
| Crowded folder     | Most source files in one folder                                         | Group files into folders                        | A    | visual-notes 72 of 90 files, hatice 26 of 35 |
| Copies             | The same code in several places                                         | One shared function                             | B, C | Common in both halves                        |
| Spaghetti, modules | Modules in a cycle; imports closing a cycle                             | Move files; give shared files a base module     | A    | Built. More in the tidy half than the messy  |
| Spaghetti, files   | Files importing each other in a ring                                    | Move the shared name to a third file            | B    | 0 to 19 per repository                       |
| Lasagna            | A class or function that only passes its arguments on; re-export chains | Remove the layer; callers use the target        | B    | 4 forwarding classes in ten repositories     |
| Ravioli            | Pieces too small to mean anything alone, each with one user             | Merge the piece into its user                   | B    | Not found. No measure yet                    |

Order of work is the order of the table: how common the kind is in
agent-written code, then how safely it can be changed. Lasagna and
ravioli come last because the survey found one clear case and none.

## The tiers of change

Passing tests is not proof: 19 to 35% of model refactorings change
behaviour and about a fifth of those pass the existing tests. So checks
rise with how much of the edit a model writes.

| Tier | Who writes the edit                                                              | Checks before the change is kept                                              |
| ---- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| A    | The engine. Text moves unchanged or is deleted                                   | Typecheck, tests by totals, each package entry exports as before              |
| B    | The model picks the lines and the names; TypeScript's refactoring makes the edit | Tier A, `gate`, and a test covers the changed lines; with no cover, no change |
| C    | The model                                                                        | Tier B, and tests written without sight of the change. Off unless asked for   |

## Rules for the loop

Each comes from a source listed in `experiments/PLAN-modules.md`.

- **One change, one commit, undo on red.** The loop keeps the state in
  code; agents fail multi-file refactoring by losing track of it.
- **Changed-often code first.** Size and number of changes explain
  maintenance effort better than smell counts. Rank findings by git
  history where there is one, and leave alone a mess nobody touches.
- **Not every copy is debt.** Merge only exact copies in one package with
  three or more instances. Anything else is the owner's call.
- **Data is not a giant function.** A large file that is one table or one
  list of constants stays as it is.
- **Do not make ravioli.** A part that leaves a file needs 3 units and 60
  lines, or 150 lines alone, and an importer. The first draft also asked
  for two importers; on the ten that blocked every split, including
  390-line generators, which are not ravioli.
- **Stop at a fixed point.** A second run on the result proposes nothing.
  G5 showed the module moves are not there yet (9 more moves).
- **A detector's word is not enough to delete.** Unconfigured, it called
  69 of nitro's files unused; they sit in folders nitro loads by name.
  Deletion needs the entry points and a Tier A check.
- **From the tools read in Phase 0:** read test totals, not the exit
  code; a skipped test counts as red; the test count must not drop.

## The numbers

No score. The page shows these before and after, each for the whole
repository:

- lines inside giant functions, and lines in giant files;
- unused exports and files;
- modules in a cycle, and imports closing a cycle;
- copied lines, counted for exact copies with three or more instances.

Moving a file changes only the numbers between modules. Every other
number needs a change to code.

Measured on 2026-11-28 with `carveout seams`:

| Repository      | Source files | Modules | In a cycle | Imports closing a cycle | After the proposal                | Time  |
| --------------- | ------------ | ------- | ---------- | ----------------------- | --------------------------------- | ----- |
| carveout        | 93           | 11      | 6          | 12                      | 2 moves: 4 of 12 in a cycle, 10   | 0.8 s |
| sandbox-factory | 566          | 54      | 26         | 102                     | 22 moves: 13 of 58 in a cycle, 18 | 1.1 s |

The 22 sandbox-factory moves were applied to a scratch copy on
2026-11-29: 4,157 tests and every typecheck as before, and the measured
numbers equal to the predicted ones. carveout's own mess is of the other
kinds: `src/carve.ts` is 4,201 lines, and seven of its ten remaining
closing imports go through `src/core.ts`, a file that re-exports.

## Phases 0 to 2 (done)

- **Phase 0, the nearest tools.** No tool projects numbers for a change
  that has not happened, and none enforces "one change, run the tests,
  undo on red" in code. fallow (5,426 stars, since March 2026) finds
  unused code, copies, complex functions and cycles, and lists the cleanup
  loop on its roadmap as not built.
- **Phase 1, `carveout seams`.** `src/seams/` (`model.ts`, `index.ts`,
  `html.ts`), the command in `src/cli.ts`, the `./seams` export,
  `test/seams.test.ts` (12 tests), the reference section. Folders are the
  modules; a root in a cycle gets a base module; a file whose importers
  are all in one other module moves there; a move is kept only if it
  leaves fewer imports closing a cycle or fewer modules in one.
- **Phase 2, the registered test.** G1 and G5 passed, G2 and G3 failed,
  G4 was not run. Proposals that exist are safe to apply, but
  agent-written repositories mostly have no cycle between modules to cut.
  The registered stop rule pointed at a rerun with a flat-repository
  rule; the owner widened the aim instead.

Known gaps in `seams`, now folded into the table above: a flat
repository shows nothing (crowded folder); a container folder such as
`features/` is one module unless `--depth 2` is given; the cycle order
can name the natural direction as the import to remove; a re-exporting
file counts as importing what it forwards.

## Phase 3: findings, still a dry run

In carveout, no model. `seams` gains a list of findings. Each has its
kind, its place, the numbers behind it, the fix, the tier, and the change
in the numbers it predicts.

1. **The shape of large files (done).** `src/seams/shape.ts`. Many
   units, one function, one class, data, or other; a file 80% types and
   data is data.
2. **The graph of names inside a file (done).** Same file: which
   top-level units use which, and the split. Importers that never take
   two names together give Tier A parts (`split-file`); otherwise each
   export that could leave alone is a piece (`separable-file`, Tier B)
   and `checkSplit` checks a grouping a model proposes. A unit something
   staying uses stays, so a new file imports from the old one and never
   the reverse. Not yet: the name to move out of a file cycle.
3. **Crowded folder (done).** `src/seams/folders.ts`: the files one file
   alone leads to (its dominator subtree in the folder's imports) become a
   folder; entries and files that lead to two groups stay. Finds the two
   crowded folders of the ten (visual-notes: 25 files led by
   `freeform-view.ts`, all named `freeform-view-*`; hatice: no group).
4. **Read a detector (done).** `src/seams/detector.ts`, `--fallow
<file>`. Each finding is checked against the graph. An unused export
   is Tier A only when its file has an importer, none takes the name, and
   the file is neither generated nor a published entry; unconfirmed ones
   are often public API (immer: 10 of 11). Unused files stay Tier B.
5. **Try TypeScript's refactorings on one file (done, it works).**
   `experiments/m3-ts-refactors.mjs`, results in
   `experiments/PLAN-modules.md`. Extract to a module-scope function was
   offered on 21 of 26 giant functions and left the file's errors as they
   were in all 21; "Move to a new file" gave edits on 7 of 7 parts. Each
   took under 0.4 s with loading. Tier B can rest on them.
6. **Forwarding classes and re-export chains (done)**, reported only.
   Also giant functions (200 lines, or 50 branches in their own body;
   mostly string templates is data) and giant classes.
7. **The plan (done).** `src/seams/plan.ts`: Tier A findings and moves
   as ordered steps with the files each edits, moves and creates, and the
   tests that reach them. Not `impactOf`, which builds the graph again per
   call: the source graph now keeps each test's imports.

**Done when** applying the Tier A plan to the graph in memory gives the
after numbers `seams` reported, two runs give the same plan, and a run on
the result proposes nothing. Status: two runs give the same output
(checked on sedon and visual-notes). The other two need the plan applied,
which is Phase 4; G5 showed module moves measure as predicted but are not
a fixed point.

**What the ten show about the next bars.** Tier A barely touches the
mess in agent-written code: lines in large files fall 0 to 9%, and lines
in giant functions not at all (18,550 in sedon). R4 can pass only with
Tier B extracts. Table in `experiments/PLAN-modules.md`.

## Phase 4: apply, in the new repository

A skill and a thin CLI. Depends on carveout at an exact version.

- **Before the first change:** require a clean working tree, work on a
  branch, and record which tests fail already. Every later verdict is
  against that baseline.
- **Each change:** apply, run the checks of its tier, then commit. If a
  check fails, undo that change alone and record why.
- **Tier A first.** File moves use the rewrite proven in G5
  (`experiments/m1-apply-moves.mjs`: import paths and test mock paths,
  0.8 s for 22 moves). Tier B follows if step 5 of Phase 3 works. Tier C
  is not in the first release.
- **No tests, no apply.** A repository with no test command gets the
  findings and the plan only. A typecheck-only mode can exist but must be
  labelled as weaker in its output.

**Status 2026-11-29: Tier A built** in `public/unspaghetti` (`plan`,
`apply`, the skill; 9 tests). carveout gained `spans` on split parts and
exports `publicEntries`. Exploratory runs on the Phase 2 clones, not
registered:

- **visual-notes, applied with fallow:** 15 kept, 4 undone, one commit
  each, the tree clean after every undo. Unused exports 70 → 8, as
  predicted. A fresh plan proposes nothing not tried.
- **Undone, all correctly:**
  - a dependency removal: with the packages hidden, 3 tests failed, so
    fallow's "unused" was wrong;
  - two folder moves: a test reads `src/…-storyboard.ts` by path.
- **`gate` left Tier A.** Its first run held all 4 of those steps for
  rewritten test imports, `package.json`, and an existing `@ts-ignore` at
  a new path. A Tier A edit only moves text and rewrites imports, so
  `gate` is now a Tier B check.
- **Splits, dry run on tsx, sedon and sparkset:**
  - 4 of 5 made; no new type error besides packages not installed;
  - sparkset's `sidebar.tsx` refused: a staying statement
    (`X.displayName = …`) uses a moved name. carveout's units should attach
    such statements to their declaration.
- **Splits export a lot back.** tsx's part imports 15 names from the file
  it left. Nothing bounds `usesLeft` yet.

Open: Tier B (extracts, through TypeScript's refactorings, `gate` on),
needed for R4; ranking by change history.

## The next registered run (draft, to confirm)

On ten new repositories picked by the Phase 2 rule; the first ten have
been looked at too closely to test on.

The tidy list, written 2026-11-29 before any is measured (the owner said
Claude writes it): mswjs/msw, pmndrs/jotai, pmndrs/zustand, sindresorhus/ky,
unjs/h3, unjs/ofetch, unjs/unstorage, remeda/remeda, elysiajs/elysia,
egoist/tsup. h3, ofetch and tsup were on the first list but never
measured. The messy half comes from the Phase 2 search, skipping every
repository named in `experiments/PLAN-modules.md`.

| Bar | Pass when                                                                                                           |
| --- | ------------------------------------------------------------------------------------------------------------------- |
| R1  | No kept change turns a baseline-green test red, breaks the typecheck, or changes what a package entry exports. Hard |
| R2  | At least 70% of attempted Tier A changes are kept                                                                   |
| R3  | Of 30 findings sampled across kinds from three repositories, the owner would act on at least 70%                    |
| R4  | In 3 of the 5 messy repositories, lines inside giant functions and giant files fall by half or more                 |
| R5  | A second run on the result proposes nothing, in 9 of 10                                                             |

No bar on how few findings the tidy half gets: the survey shows counts do
not separate the halves. R3 must include one tidy repository.

**Stop rule.** If R1 fails, stop: `seams` stays a report and the new
repository is not created. If R4 fails with Tier A alone, run it once
more with Tier B; if it fails again, release Tier A only and say what it
does not reach.

## Phase 5: name, README and launch

- The name is **unspaghetti** (the owner, 2026-11-29), in
  `public/unspaghetti`.
- README in the format of `viral-readme-format`: the hook, a before and
  after drawing as the hero, four numbers from the registered run,
  install. Long text goes to `docs/REFERENCE.md`.
- Limits stated up front: TypeScript only; needs tests to apply; which
  tiers are on.
- No claim that agents work better in a cleaned repository unless a
  registered run shows it. Agents in a slice read 17 to 24% more
  (`experiments/RESULTS.md`, Phases 5 to 8).
- Publish carveout first with the `./seams` export, then the new package
  pinned to it. Posting notes are on the research page.

## Later, not planned here

- **Other languages.** The modules file and the findings are
  language-neutral, so another reader can feed the same plan.
- **Rules that keep a cleaned repository clean:** fail only on a new
  finding, as a `gate` hold. dependency-cruiser's shrink-only baseline and
  fallow's changed-files audit are the models.
- **A measure for ravioli**, if a repository that has it turns up.

## Open questions for the owner

Defaults taken on 2026-11-29 when the owner said to start; each can be
changed:

1. **Which detector to read** for unused code and copies: fallow, for one
   typed output with stable finding ids. Its risk: it is young and its
   roadmap aims at this same loop. knip with jscpd is the alternative.
2. **The draft bars above** as written. The tidy list for the new ten is
   written (above).
3. **Tier C off by default.**
4. **Whether `seams` is announced as a carveout feature** or ships
   quietly until the new repository launches. The README has one row for
   it now.
5. **`IDEAS.md` row 1** names desloppify as the nearest tool. fallow is
   nearer on finding the mess; the row has not been changed.
