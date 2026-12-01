#!/usr/bin/env node
// E9's bars (PLAN-benchmark.md, Phase 9), from e9-measure.mjs's lines and
// the run's bench rows, as fixed before the run. G3 (acceptance) is
// analyze.mjs --arm full-guard on the same bench rows.
//
//   node experiments/e9-analyze.mjs <measure.jsonl> <bench.jsonl>

import { readFileSync } from "node:fs";

const [measurePath, benchPath] = process.argv.slice(2);
const read = (path) => readFileSync(path, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line));
const measures = read(measurePath);
const bench = read(benchPath);
const median = (values) => {
  const sorted = values.filter((v) => typeof v === "number").sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
const sum = (values) => values.reduce((a, b) => a + b, 0);
const KEYS = ["pointsAdded", "duplicateLinesAdded", "sourceLinesAdded", "over10Added"];

// Only runs with a change that applied: no change measures nothing.
const runs = measures.filter((m) => m.arm !== "human" && m.applied && m.changedSource > 0);
const human = new Map(measures.filter((m) => m.arm === "human" && m.applied).map((m) => [m.slug, m]));
const slugs = [...new Set(runs.map((m) => m.slug))].sort();
const of = (arm) => runs.filter((m) => m.arm === arm);

const out = { runs: { full: of("full").length, "full-guard": of("full-guard").length }, pooled: {}, cases: {}, bars: {} };
for (const key of KEYS) {
  const full = sum(of("full").map((m) => m[key]));
  const guard = sum(of("full-guard").map((m) => m[key]));
  out.pooled[key] = { full, guard, ratio: full === 0 ? null : guard / full };
}
// Per-run means too: the arms may differ in how many runs left a change.
for (const key of KEYS) {
  out.pooled[key].perRunFull = of("full").length ? out.pooled[key].full / of("full").length : null;
  out.pooled[key].perRunGuard = of("full-guard").length ? out.pooled[key].guard / of("full-guard").length : null;
}
let lower = 0;
let higher = 0;
for (const slug of slugs) {
  const caseMedian = (arm, key) => median(runs.filter((m) => m.slug === slug && m.arm === arm).map((m) => m[key]));
  const row = {};
  for (const key of KEYS) row[key] = { full: caseMedian("full", key), guard: caseMedian("full-guard", key), human: human.get(slug)?.[key] ?? null };
  out.cases[slug] = row;
  if (row.pointsAdded.full !== null && row.pointsAdded.guard !== null) {
    if (row.pointsAdded.guard < row.pointsAdded.full) lower += 1;
    if (row.pointsAdded.guard > row.pointsAdded.full) higher += 1;
  }
}
const g1 = out.pooled.pointsAdded;
out.bars.G1 = { ratio: g1.ratio, lowerCases: lower, higherCases: higher, pass: g1.ratio !== null && g1.ratio <= 0.75 && lower > higher };
const g2 = out.pooled.duplicateLinesAdded;
out.bars.G2 = g2.full < 20 ? { unavailable: `full added ${g2.full} duplicate lines, fewer than 20` } : { ratio: g2.ratio, pass: g2.ratio <= 0.75 };

// Reported, no bar: agents against the developer, per case (full's median / the commit's).
out.agentVsHuman = {};
for (const key of KEYS) {
  const pairs = slugs.map((slug) => out.cases[slug][key]).filter((row) => row.full !== null && row.human !== null);
  out.agentVsHuman[key] = { cases: pairs.length, full: sum(pairs.map((row) => row.full)), human: sum(pairs.map((row) => row.human)), guard: sum(pairs.map((row) => row.guard ?? 0)) };
}
// The guard: how often it held, and on what.
const guarded = of("full-guard");
out.guard = {
  runs: guarded.length,
  held: guarded.filter((m) => (m.guard?.held ?? 0) > 0).length,
  found: guarded.flatMap((m) => m.guard?.found ?? []).map((line) => line.replace(/`[^`]*`/g, "`…`").replace(/\d+/g, "N").replace(/ in \S+| at \S+|^\S+ is now/g, (m) => (m.startsWith(" in") ? " in …" : m.startsWith(" at") ? " at …" : "… is now"))).reduce((acc, line) => ((acc[line] = (acc[line] ?? 0) + 1), acc), {}),
};
// Cost per arm, from the bench rows.
out.cost = {};
for (const arm of ["full", "full-guard"]) {
  const rows = bench.filter((row) => row.arm === arm && row.agent);
  out.cost[arm] = {
    runs: rows.length,
    accepted: rows.filter((row) => row.verdict === "accepted").length,
    medianInput: median(rows.map((row) => row.agent.usage?.totalInput)),
    medianCost: median(rows.map((row) => row.agent.costUsd)),
    totalCost: sum(rows.map((row) => row.agent.costUsd ?? 0)),
    medianTurns: median(rows.map((row) => row.agent.turns)),
  };
}
process.stdout.write(`${JSON.stringify(out, null, 2)}\n`);
