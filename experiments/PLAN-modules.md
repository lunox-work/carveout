# Modules: prior tools, the Phase 2 registration, and the wider aim

Belongs to `../PLAN-modules.md`. Recorded here: Phase 0, the Phase 2
registration and results, and the reading and survey behind the wider aim
(every kind of mess, from 2026-11-29).

## Phase 0: the nearest tools, read on 2026-11-28

Read through `gh` without cloning or running any of them. Stars and last
push are from `gh repo view` that day. "Source" means the file named was
read; "docs" means only the README or docs were.

| Tool                | Stars  | Boundaries chosen by                           | Number reported                                     | Changes code                               | Tests per step | Stops at                                               |
| ------------------- | ------ | ---------------------------------------------- | --------------------------------------------------- | ------------------------------------------ | -------------- | ------------------------------------------------------ |
| desloppify          | 4,172  | Existing folders and a model; two hard-coded   | Health score 0 to 100, 25% mechanical and 75% model | Yes: fixers, a `move` command, agent edits | No             | Scores and queues fixes. No split, no projected number |
| deslop-please       | 1,385  | The existing module tree                       | Error count                                         | No                                         | n/a            | Diagnosis. Rust only                                   |
| untangle-everything | 8      | A model recommends, a person approves each row | 14-point pass or fail card, before and after        | Yes: model edits, one commit per slice     | Yes, as prose  | No import map and no graph numbers                     |
| dependency-cruiser  | 7,479  | Rules the user writes over existing folders    | Violations; per folder N, Ca, Ce, I                 | No                                         | n/a            | Present state and rules. No proposal                   |
| knip                | 12,745 | Nothing                                        | Issue counts                                        | Yes: removes unused code                   | No             | Removal only                                           |

Sources: desloppify `engine/detectors/coupling.py`,
`app/commands/move/`, `data/global/scoring.md`; deslop-please
`src/lint/{cycles,tangles,shallow,layout}.rs`, `src/main.rs`;
untangle-everything `skills/untangle/SKILL.md`; dependency-cruiser and knip
from docs only.

| Tool     | Stars   | Picture shows                                                        | After state                                                         |
| -------- | ------- | -------------------------------------------------------------------- | ------------------------------------------------------------------- |
| graphify | 154,387 | Symbols, files and concepts; calls, imports, inherits; communities   | No. `graph_diff` compares two real snapshots                        |
| archify  | 101,100 | Authored diagrams, and a ring of modules with file dependency curves | Partly. Counts between two real commits; computes no proposed split |

Others found by search: destiny (3,509 stars, last push 2023) derives a
folder structure from the import graph and moves files in one shot, with no
tests and no numbers. Four prose skills under 1,600 stars describe a
refactoring loop for a model to follow.

**Does any tool do the whole promise? No.**

- No tool projects numbers for a split that has not happened.
- desloppify `move --dry-run` and destiny plan one move or one whole
  reshuffle; neither orders small moves.
- Only untangle-everything and a Mikado-method skill run tests after each
  step and revert on red, and both do it as instructions to a model. No
  tool selects the covering tests or enforces the revert in code.

**Borrowed or confirmed:**

- desloppify's "boundary candidate" is the single-user rule `seams`
  arrived at: a shared file whose importers all come from one module
  belongs there.
- untangle-everything's verify rule goes into Phase 4: read totals and not
  the exit code, a skipped test is red, the test count must not drop.
- dependency-cruiser's `--baseline` with shrink-only mode is the model for
  keeping a split in place.
- deslop-please and architecture-doctor both name the cheapest import to
  cut in a cycle; `seams` lists the imports that close each cycle.

**Not verified:** last commit on default branches (the dates are last
push); desloppify's model prompts; whether dependency-cruiser reports how
much each file loads; archify's source.

## Phase 2: registration

Registered on 2026-11-29, unchanged from the draft: the owner read it and
said to continue. G5 runs first because it needs no corpus.

### Corpus rule

Ten public repositories, picked before any is measured:

1. GitHub search, language TypeScript, between 5,000 and 100,000 lines of
   TypeScript, a `test` script in the root `package.json`, pushed in the
   last six months, not a fork, not a template or a list.
2. **Messy half:** five whose own README, issues or commit messages say
   the code was written mostly by an agent, or that call it a prototype in
   need of restructuring. Take the first five by stars that meet rule 1.
3. **Tidy half:** five from maintainers known for structure, the first
   five by stars from a list of ten written down before measuring.
4. Write the ten names, the commit each is at and the reason for its half
   here before the first run. A repository that fails to list or parse is
   replaced once, by the next on its list, and the replacement is noted.

The tidy list, written 2026-11-29 before any is measured: honojs/hono,
colinhacks/zod, statelyai/xstate, immerjs/immer, sindresorhus/got,
unjs/h3, unjs/nitro, egoist/tsup, privatenumber/tsx, unjs/ofetch.

The messy search, fixed the same day: `gh search repos` with language
TypeScript, sorted by stars, for each of the phrases "vibe coded", "built
with Claude Code", "written by Claude", "generated by AI" in the README,
merged, deduplicated and sorted by stars. A
candidate counts as messy only if its README says the agent wrote most of
the code.

**The ten, written 2026-11-29 before the first run.** Lines are tracked
`.ts`, `.tsx`, `.mts`, `.cts` lines at a shallow clone of the default
branch.

| Half  | Repository                | Commit  | Lines  | Why this half                                                    |
| ----- | ------------------------- | ------- | ------ | ---------------------------------------------------------------- |
| Messy | mksglu/hatice             | c9cc68f | 11,864 | "Every line of code in this repository was written by AI agents" |
| Messy | kresogalic8/unwatched     | 6cb9486 | 29,004 | "most of it was built with Claude Code"                          |
| Messy | dandersondev/visual-notes | 6c2a1c6 | 57,944 | "Most of the code is written by Claude"                          |
| Messy | overtrue/sparkset         | 146e62b | 63,753 | "All code in this project is generated by AI"                    |
| Messy | greggman/sedon            | 427e065 | 97,167 | "All the actual data flow etc, is entire written by Claude"      |
| Tidy  | honojs/hono               | 717dc17 | 97,113 | Tidy list                                                        |
| Tidy  | immerjs/immer             | 1068cee | 5,463  | Tidy list                                                        |
| Tidy  | sindresorhus/got          | c196ad0 | 82,521 | Tidy list                                                        |
| Tidy  | privatenumber/tsx         | 4473971 | 16,086 | Tidy list                                                        |
| Tidy  | unjs/nitro                | 925c135 | 72,437 | Tidy list                                                        |

Passed over, in order, for failing rule 1: messy phantomptr/ps5upload,
TimeLovercc/mojito, circularsquare/trainsworld (no `test` script),
xiaolai/vmark (849,336 lines), simonw/battledrones (112,750),
joiha-steven/quireink (231,054), gbl08ma/waarm64 (204,478); tidy
colinhacks/zod (104,251), statelyai/xstate (248,909). The search went from
40 to 100 results per phrase when the first 40 gave four messy repositories.

Installing each is needed only for G5-style checks; the map reads source
alone, so the 1 GB limit applies to Phase 4.

### Bars

| Bar | Pass when                                                                                         |
| --- | ------------------------------------------------------------------------------------------------- |
| G1  | `seams` finishes on at least 9 of 10 in under 60 s each                                           |
| G2  | On the messy half, the proposal cuts the imports closing a cycle by at least half in 3 of 5       |
| G3  | On the tidy half, fewer than five moves per repository                                            |
| G4  | The owner reads the proposals for three repositories and would keep at least 70% of the moves     |
| G5  | The 22 moves applied to a scratch copy of sandbox-factory leave its typecheck and tests as before |

Recorded without a bar: how many of the ten have fewer than three modules
at depth 1; modules in a cycle before and after; file cycles; files of 400
lines or more.

### Stop rule

If G2 or G4 fails, build the flat-repository rule in `../PLAN-modules.md`
once and run again on the same ten. If it fails again, stop.

## Phase 2: results, 2026-11-29

`carveout seams` from the working tree (Phase 1, uncommitted), default
depth 1, one repository at a time. Pages and JSON were kept in the session
scratchpad, not in the repository.

| Half  | Repository   | Files | Modules | In a cycle | Closing | Moves | After: in a cycle | After: closing | Files ≥ 400 lines | Time  |
| ----- | ------------ | ----- | ------- | ---------- | ------- | ----- | ----------------- | -------------- | ----------------- | ----- |
| Messy | hatice       | 35    | 6       | 4          | 4       | 0     | 4                 | 4              | 2                 | 1.6 s |
| Messy | unwatched    | 274   | 18      | 0          | 0       | 0     | 0                 | 0              | 10                | 1.4 s |
| Messy | visual-notes | 90    | 6       | 0          | 0       | 0     | 0                 | 0              | 20                | 1.8 s |
| Messy | sparkset     | 411   | 26      | 3          | 3       | 1     | 0                 | 0              | 20                | 2.2 s |
| Messy | sedon        | 443   | 7       | 2          | 3       | 0     | 2                 | 3              | 20                | 2.6 s |
| Tidy  | hono         | 289   | 38      | 6          | 13      | 3     | 6                 | 4              | 12                | 1.1 s |
| Tidy  | immer        | 31    | 9       | 5          | 13      | 0     | 5                 | 13             | 5                 | 2.5 s |
| Tidy  | got          | 34    | 3       | 0          | 0       | 0     | 0                 | 0              | 5                 | 2.0 s |
| Tidy  | tsx          | 71    | 11      | 4          | 3       | 3     | 2                 | 1              | 2                 | 0.5 s |
| Tidy  | nitro        | 532   | 92      | 2          | 1       | 5     | 0                 | 0              | 10                | 1.9 s |

Large-file counts stop at 20 (the page's limit). Times include starting
Node.

| Bar | Result                                                                                   |
| --- | ---------------------------------------------------------------------------------------- |
| G1  | **Pass.** 10 of 10, slowest 2.6 s                                                        |
| G2  | **Fail.** 1 of 5 (sparkset, 3 → 0). Two messy repositories have no cycle between modules |
| G3  | **Fail.** nitro gets 5 moves; the bar was fewer than five. The other four get 0 to 3     |
| G4  | Not run; needs the owner                                                                 |
| G5  | **Pass.** Typecheck and tests identical before and after the 22 moves (below)            |

Recorded without a bar:

- **Flat by the registered rule (fewer than three modules): none.** But the
  rule misses the case: visual-notes has 72 of its 90 files in `src`,
  hatice 26 of 35.
- **The messy half's problem is large files, not modules.** visual-notes
  has 20 files of 400 lines or more, the largest 4,418; sedon's largest is
  2,577, unwatched's 2,131. Between modules they are tidier than the tidy
  half: hono and immer have 13 imports closing a cycle each.
- **hatice misses on a threshold.** Its cycle is the shared-base pattern
  (`src/errors.ts`, imported by the github, gitlab and linear folders), but
  a base module needs two files. Not changed after seeing the data.
- **nitro's moves look wrong.** Its base module would take `src/nitro.ts`
  and `src/module.ts`, files with one importer each, which a maintainer
  would likely refuse. G4 would show it.

### G5: the 22 moves applied to sandbox-factory

On an APFS clone of the checkout at b73f4e5, in the session scratchpad,
deleted afterwards. The real checkout was not touched.

- **Mover:** `m1-apply-moves.mjs`. It rewrites module specifiers read with
  `ts.preProcessFile` and string paths given to `vi.mock`, keeping each
  specifier's style, then runs `git mv`. The TypeScript language service's
  rename edits were tried first and had not finished the first move after
  ten minutes; the direct rewrite takes 0.8 s.
- **Edits:** 22 renames, 142 other files edited, 215 import paths and 10
  `vi.mock` paths rewritten, none left unresolved. Without the mock pass
  ten web test files would have mocked a path that no longer exists.
- **Check:** `turbo run lint test --force --concurrency=1` (typecheck of
  every workspace, then every test suite with its coverage gate). Before:
  26 of 26 tasks pass, 4,157 tests, 0 failed or skipped. After: the same,
  per package. `lint:deps` (dependency-cruiser) gives the same result
  before and after.
- **Predicted against measured:** `seams` on the moved copy reports 13 of
  58 modules in a cycle and 18 imports closing them, as predicted.
- **Not a fixed point:** run again on the moved copy, `seams` proposes 9
  more moves into a second new module (`base`), down to 6 imports closing a
  cycle.

### What the stop rule says next

G2 failed, so the registered next step is to build the flat-repository
rule once and rerun the same ten. Before doing that, note that G2 cannot
pass on unwatched or visual-notes whatever the rule does, since they have
no cycle between modules to cut; the best possible rerun is 3 of 5. The
owner decides whether to run it, or to stop here and move to large files.

**Decided 2026-11-29:** the owner widened the aim to every kind of mess
(spaghetti, lasagna, ravioli and other anti-patterns) and the flat-rule
rerun was not run. The Phase 2 result stands as failed on G2 and G3;
nothing below reopens it.

## The wider aim: what is published, read 2026-11-29

Numbers marked (abstract) were checked against the paper's abstract. The
rest come from search summaries and were not checked against full text.

**The pasta names.** Spaghetti is too little structure; lasagna and
ravioli are too much
([IBM](https://www.ibm.com/think/topics/spaghetti-code),
[Wikipedia](https://en.wikipedia.org/wiki/Spaghetti_code)). Lasagna today
means too many layers. Ravioli began as the ideal (small parts, each
replaceable) and is a fault only when the parts are so many that the whole
is hard to follow. So a cleaner has to remove structure as well as add it.

**Smell counts are weak evidence.**

- After file size and number of changes, none of 12 smells was linked to
  more maintenance effort in 298 changed Java files
  ([Sjøberg 2013](https://www.simula.no/research/quantifying-effect-code-smells-maintenance-effort)).
- Developers agree little on what is a smell, and thresholds depend on the
  domain; a parser is a large class by nature
  ([review](https://arxiv.org/pdf/2306.01377)).
- Some copies are deliberate and merging them is the mistake
  ([Kapser and Godfrey](https://swag.uwaterloo.ca/publications/cloning-considered-harmful-considered-harmful.html)).
- Change history ranks better than size alone: files that are complex and
  often changed
  ([Tornhill](https://adamtornhill.com/articles/software-revolution/part1/index.html)).

**Code written by agents.** Vendor data: copied blocks up 81% per changed
line from 2023 to 2026 and moved lines down from 21% to 3.8%
([GitClear, reported](https://thenewstack.io/ai-coding-duplication-rose/)).
Preprints find more smells in agent commits, most later removed
([2601.20109](https://arxiv.org/pdf/2601.20109),
[2609.04208](https://arxiv.org/pdf/2609.04208)).

**A model that refactors breaks code, and tests miss part of it.**

- 19 to 35% of model refactorings change behaviour, and about 21% of those
  pass the existing tests
  ([Dristi and Dwyer 2026](https://arxiv.org/abs/2602.15761), abstract).
- Up to 76.3% of a model's extract-function suggestions are invalid or
  useless. Letting the IDE's own refactoring check and apply them found
  the developer's real refactoring in 53.4% of cases against 39.4% for the
  best earlier tool
  ([Pomian 2024](https://arxiv.org/abs/2401.15298), abstract).
- Agents solve 22% of 100 multi-file refactoring tasks; a developer short
  of time solves 87%. The failures are in keeping track of state
  ([RefactorBench 2025](https://arxiv.org/abs/2503.07832), abstract).
- Vendor: 37% of model refactorings are correct unchecked
  ([CodeScene](https://codescene.com/hubfs/whitepapers/Refactoring-vs-Refuctoring-Advancing-the-state-of-AI-automated-code-improvements.pdf)).
- Healthier code is associated with fewer breaks when a model refactors it
  ([Borg 2026](https://arxiv.org/abs/2601.02200), abstract; no figure
  there).

**Tools, added to the Phase 0 table.** Stars and dates from `gh` on
2026-11-29; fallow from its README and ROADMAP, the others from their
description only.

| Tool                  | Stars | Since   | Finds                                                                                | Changes code                            |
| --------------------- | ----- | ------- | ------------------------------------------------------------------------------------ | --------------------------------------- |
| fallow                | 5,426 | 2026-03 | Unused code, copies, complex functions, file cycles, boundary rules, change hotspots | Removes unused exports and dependencies |
| jscpd                 | 6,635 | 2013    | Copies                                                                               | No                                      |
| polyscan              | 14    | 2026-02 | Unused code, copies, complexity, dependencies                                        | Not read                                |
| codebase-intelligence | 8     | 2026-02 | Hotspots, unused exports, architecture numbers                                       | Not read                                |

fallow's roadmap lists "agent-driven cleanup loop" under Vision, not
built: "deleting files, consolidating duplicates, and restructuring
modules still need review". Its findings carry a stable id and an
`actions[]` list in typed JSON. So finding the mess is done by others;
what Phase 0 found missing is still missing: numbers for a change that has
not happened, an engine that applies structural changes, and a test run
after each step enforced in code.

## The wider aim: survey of the ten, 2026-11-29

**Exploratory, not registered.** The ten Phase 2 clones at the same
commits. fallow 3.43.0 with no configuration, plus a syntax pass
(`typescript` 5.9.3). Source files only: tests, fixtures, examples, docs
and scripts are left out. The script is `m2-mess-survey.mjs`; its inputs
(the clones and the fallow and `seams` output) were in the session
scratchpad. These ten have now been looked at for every kind of mess, so
the next registered run needs ten new ones.

| Half  | Repository   | Thousand lines | Files ≥ 400 lines | Share of lines in them | One unit is half the file | Functions, cyclomatic ≥ 50 | Copy groups | Unused exports | Imports closing a cycle | Forwarding classes |
| ----- | ------------ | -------------- | ----------------- | ---------------------- | ------------------------- | -------------------------- | ----------- | -------------- | ----------------------- | ------------------ |
| Messy | hatice       | 4.8            | 2                 | 21%                    | 2                         | 0                          | 7           | 2              | 4                       | 3                  |
| Messy | unwatched    | 24.6           | 10                | 34%                    | 7                         | 26                         | 14          | 96             | 0                       | 0                  |
| Messy | visual-notes | 35.1           | 23                | 74%                    | 17                        | 6                          | 133         | 70             | 0                       | 0                  |
| Messy | sparkset     | 52.4           | 24                | 25%                    | 18                        | 1                          | 135         | 176            | 3                       | 1                  |
| Messy | sedon        | 79.5           | 45                | 44%                    | 22                        | 5                          | 328         | 189            | 3                       | 0                  |
| Tidy  | hono         | 29.8           | 12                | 33%                    | 4                         | 1                          | 82          | 19             | 13                      | 0                  |
| Tidy  | immer        | 3.6            | 2                 | 27%                    | 2                         | 0                          | 12          | 11             | 13                      | 0                  |
| Tidy  | got          | 12.7           | 5                 | 81%                    | 4                         | 3                          | 0           | 11             | 0                       | 0                  |
| Tidy  | tsx          | 6.3            | 2                 | 30%                    | 0                         | 0                          | 20          | 13             | 3                       | 0                  |
| Tidy  | nitro        | 37.5           | 10                | 17%                    | 5                         | 1                          | 12          | 43             | 1                       | 0                  |

A forwarding class has three or more methods and at least half of them
only pass their arguments to one field (Fowler's "middle man").

What the largest unit is, in the large files where one unit is half the
file or more:

| Half  | Such files | One function | One class | Data | Other |
| ----- | ---------- | ------------ | --------- | ---- | ----- |
| Messy | 66 of 104  | 35           | 17        | 14   | 0     |
| Tidy  | 15 of 31   | 6            | 7         | 1    | 1     |

What it says:

- **No count separates the halves.** got has 81% of its lines in large
  files; hono's copied share (12.4% of lines) is above all five messy
  repositories (0.3 to 11.2%); the tidy half has more cycles. A score
  built from large files, copies and cycles would not put the tidy half
  ahead.
- **The agent-written mess is mostly one giant function.** 35 large files
  in the messy half are a single function holding half the file or more
  (sedon 18, sparkset 11, unwatched 5, hatice 1), against 6 in the tidy
  half. unwatched has 26 functions at cyclomatic 50 or above, the largest
  674 (`World.tsx:889`, 370 lines). visual-notes is the exception: its
  giants are 8 classes and 9 data files. Classes in that position have a
  median of 22 methods in both halves.
- **Splitting a file along its top-level units reaches 38 of the 104.**
  The other 66 need code taken out of a function or a class (14 of them
  are data and should stay).
- **Unused exports are common in four of the messy five** (70 to 189),
  less so per line: the halves overlap.
- **Lasagna is clear in one repository.** hatice's GitHub and GitLab
  adapters forward 4 of 5 methods to a client. Four forwarding classes in
  the ten.
- **Ravioli was not found.** Small files with one importer exist
  (unwatched has 17) but they are React components and pages, which is
  normal. No measure for it yet.
- **An unconfigured detector over-reports unused files.** nitro's 69 sit
  in its runtime and preset folders, which nitro loads by name; sedon's 28
  are demos; immer's 6 are performance scripts. Judged from the folders,
  not checked file by file.

## Phase 3, step 5: TypeScript's refactorings on one file, 2026-11-29

`m3-ts-refactors.mjs` on four of the ten clones, with `seams` findings
from the Phase 3 build. The language service holds the one file and the
default lib files, nothing else, so imported names are `any`. Errors are
compared by message and count before and after, in that same program.

| Repository | Extract offered | Left errors as they were | Refused                                          | Move to a new file |
| ---------- | --------------- | ------------------------ | ------------------------------------------------ | ------------------ |
| sparkset   | 8 of 8          | 8                        |                                                  | 2 of 2             |
| sedon      | 6 of 8          | 6                        | 2, "Cannot extract exported declaration"         | 3 of 3             |
| unwatched  | 5 of 8          | 5                        | 1 the same, 1 conditional return, 1 no statement | none to try        |
| tsx        | 2 of 2          | 2                        |                                                  | 2 of 2             |

- **Extract:** the largest statement of each giant function's body, to a
  function at module scope. In tsx each added one error, `Cannot find
namespace 'NodeJS'`: the new function's signature names Node's types,
  which the one-file program does not have. Not counted as a break.
- **Time:** loading the file 83 to 233 ms; each refactoring 2 to 149 ms
  (the 1,481-line statement in sedon's store took 149).
- **Move to a new file** needs the preference
  `allowTextChangesInNewFiles`; without it the refactoring is not offered.
  With it, 15 to 40 ms, two files edited (the old one and the new). It
  does not touch importers elsewhere in a one-file program, so the import
  rewrite from `m1-apply-moves.mjs` is still needed.
- **"Cannot extract exported declaration"** on 3: not yet looked into;
  the range picker may have chosen a statement that holds an exported
  name.
- **What this does not show:** that behaviour is kept. The same errors in
  a one-file program is a weak check. Tier B still needs the repository's
  typecheck and the tests that cover the changed lines.

## Phase 3: the findings on the ten, 2026-11-29

`carveout seams --json --fallow <fallow 3.43.0 output>` from the working
tree, on the same clones. Exploratory: these ten shaped the rules, so they
cannot test them.

| Repository   | Giant functions | Their lines | Splits (A) | Separable (B) | Crowded | Unused exports, A of all | Unused files | Copies (B) | Forwarding, chains | Plan steps | Lines in large files |
| ------------ | --------------- | ----------- | ---------- | ------------- | ------- | ------------------------ | ------------ | ---------- | ------------------ | ---------- | -------------------- |
| hatice       | 0               | 0           | 0          | 0             | 1       | 2 of 2                   | 0            | 1          | 3                  | 1          | 998 → 998            |
| unwatched    | 15              | 4,378       | 0          | 0             | 0       | 55 of 57                 | 21           | 0          | 0                  | 20         | 8,432 → 8,432        |
| visual-notes | 11              | 3,473       | 0          | 1             | 1       | 62 of 70                 | 0            | 1          | 0                  | 17         | 26,395 → 26,395      |
| sparkset     | 23              | 7,921       | 2          | 1             | 0       | 130 of 156               | 44           | 4          | 3                  | 57         | 13,197 → 12,494      |
| sedon        | 42              | 18,550      | 1          | 10            | 0       | 32 of 49                 | 158          | 16         | 0                  | 23         | 35,669 → 35,039      |
| hono         | 2               | 416         | 0          | 1             | 0       | 18 of 19                 | 50           | 17         | 2                  | 11         | 9,789 → 9,789        |
| immer        | 3               | 1,158       | 0          | 0             | 0       | 1 of 11                  | 6            | 0          | 0                  | 4          | 3,400 → 3,400        |
| got          | 7               | 2,428       | 0          | 0             | 0       | 1 of 4                   | 8            | 0          | 0                  | 2          | 10,259 → 10,259      |
| tsx          | 2               | 531         | 2          | 0             | 0       | 3 of 5                   | 9            | 0          | 0                  | 7          | 1,902 → 1,735        |
| nitro        | 5               | 1,410       | 0          | 1             | 0       | 32 of 43                 | 165          | 0          | 1                  | 52         | 6,579 → 6,579        |

Rules changed on seeing the ten, each recorded in the code's comments:

- **Ravioli guard by size, not importers.** Two importers per part
  blocked every split.
- **A file 80% types and data is data**, so a 600-line types file is not
  proposed for splitting.
- **A function mostly of string templates is data**, not a giant (hatice's
  434-line dashboard template). A giant mostly of nested functions is
  labelled, since its fix is to move them out (sedon's 1,811-line store).
- **Unconfirmed unused exports are Tier B.** Through `export *` barrels
  and published entries they are public API: 10 of immer's 11.
- **An unused export in a file nothing imports is not confirmed.** The
  file is loaded some other way and may be read for that name.
- **A crowded folder's entry files stay**, or the grouping moved
  `main.ts`.

Timing: under 1.1 s on each of the ten with the findings; sandbox-factory
2.1 s and 330 MB. Two runs give identical JSON.
