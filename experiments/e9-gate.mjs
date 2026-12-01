#!/usr/bin/env node
// E9 (PLAN-benchmark.md, Phase 9), reported with no bar: `carveout gate` on
// every saved final change and on each case's real commit, at B.
//   node experiments/e9-gate.mjs   (writes results/e9-gate.jsonl)
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { WORK, cloneOf, git, frozenCli } from "./lib.mjs";
const CASES = JSON.parse(readFileSync(new URL("./e5-cases.json", import.meta.url),"utf8")).cases;
const cli = frozenCli(); const repo = cloneOf("sandbox-factory","e9-measure"); const runs = new URL("./work/bench/runs-e9", import.meta.url).pathname;
const out=[];
for (const slug of readdirSync(runs).sort()) { const item=CASES.find(c=>c.slug===slug); const base=git(repo,["rev-parse",`${item.commit}^`]).trim();
  for (const armDir of readdirSync(join(runs,slug))) for (const n of readdirSync(join(runs,slug,armDir))) {
    const p=join(runs,slug,armDir,n,"change.patch"); if(!existsSync(p)) continue;
    const dir=mkdtempSync(join(WORK,"e9-gate-")); git(repo,["worktree","add","-q","--detach",dir,base]);
    const a=spawnSync("git",["-C",dir,"apply","--whitespace=nowarn",p]);
    let refused=null; if(a.status===0){ const g=spawnSync(process.execPath,[cli.bin,"gate","--json"],{cwd:dir,encoding:"utf8",maxBuffer:1e9}); try{refused=JSON.parse(g.stdout).refused.map(r=>r.path+": "+r.reason.split(":")[0])}catch{refused=["ERR "+g.stderr.slice(-200)]} }
    spawnSync("git",["-C",repo,"worktree","remove","--force",dir]); rmSync(dir,{recursive:true,force:true});
    out.push({slug,arm:armDir.replace(/-claude.*/,""),run:+n,refused});
  }
  // the human commit too
  const dir=mkdtempSync(join(WORK,"e9-gate-")); git(repo,["worktree","add","-q","--detach",dir,base]);
  spawnSync("sh",["-c",`git -C '${repo}' diff --binary ${base} ${item.commit} | git -C '${dir}' apply --whitespace=nowarn`]);
  const g=spawnSync(process.execPath,[cli.bin,"gate","--json"],{cwd:dir,encoding:"utf8",maxBuffer:1e9}); let r; try{r=JSON.parse(g.stdout).refused.map(x=>x.path+": "+x.reason.split(":")[0])}catch{r=["ERR"]}
  spawnSync("git",["-C",repo,"worktree","remove","--force",dir]); rmSync(dir,{recursive:true,force:true});
  out.push({slug,arm:"human",run:0,refused:r});
}
writeFileSync(new URL("./results/e9-gate.jsonl", import.meta.url), out.map(o=>JSON.stringify(o)).join("\n")+"\n");
for (const arm of ["full","full-guard","human"]) { const rows=out.filter(o=>o.arm===arm&&o.refused); console.log(arm, rows.length, "with holds:", rows.filter(o=>o.refused.length>0).length, "cases:", [...new Set(rows.filter(o=>o.refused.length>0).map(o=>o.slug))].join(",")); }
