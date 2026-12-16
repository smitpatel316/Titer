/// <reference types="node" />
// Lane B (stats/tables/store) adversarial pins, Round 16 (bug-hunt; the
// #216 stats/store cluster was cleared in Round 15 — PR #250 queued-40).
// Run: node --import tsx tests/plane16/b.ts
// FIX pins FAIL on origin/main (63e5e290), PASS on this head; CONTROL pins
// (ordinary finite inputs) pass on both and must stay bit-identical.
//
// Defects fixed here (sweep-131 escape classes, untouched families):
//  1. ROC: a NaN score (generated/converted column byRow) made the pooled
//     tie-group loop spin forever — NaN !== NaN, so the group never
//     advances. rocPairs now drops non-finite scores as incomplete rows
//     and computeRocCurve filters them for direct (graph) callers.
//  2. Frequency distribution: computeFrequencyBins([]) threw RangeError
//     (negative array length from min/max over no values); a NaN value
//     was silently lost from counts while inflating denominators;
//     prettyBreaks returned [] for degenerate ranges (contradicting its
//     own "never fewer than two breaks" invariant); sturgesCount(0) was
//     -Infinity.
import { ok } from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { computeRocCurve, rocPairs } from "../../src/stats/column/roc-curve";
import {
  computeFrequencyBins,
  prettyBreaks,
  runFrequencyDistribution,
  sturgesCount,
} from "../../src/stats/column/frequency-distribution";
import { readTable } from "../../src/lib/dataset";
import type { AnalysisOutcome, StatRow } from "../../src/stats/types";
const { startR } = await import("../../src/stats/webr");
await startR(fileURLToPath(new URL("../../node_modules/webr/dist/", import.meta.url)));

let passed = 0;
let failed = 0;
const check = (cond: boolean, label: string) => {
  try {
    ok(cond, label);
    passed++;
    console.log(`ok - ${label}`);
  } catch (e) {
    failed++;
    console.log(`FAIL - ${label}: ${e instanceof Error ? e.message : String(e)}`);
  }
};
const run = async (name: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
  } catch (e) {
    failed++;
    console.log(`FAIL - ${name} threw: ${e instanceof Error ? e.message : String(e)}`);
  }
};
const stat = (out: AnalysisOutcome, label: string): number | null | undefined =>
  (out as { stats?: StatRow[] }).stats?.find((s) => s.label === label)?.value;

// --- ROC controls: ordinary finite inputs bit-identical -------------------
{
  const perfect = computeRocCurve(
    [
      { label: "P", score: 3 },
      { label: "P", score: 4 },
      { label: "N", score: 1 },
      { label: "N", score: 2 },
    ],
    "P",
  );
  check(perfect.auc === 1 && perfect.optimum.threshold === 3, `ROC control perfect separation (auc=${perfect.auc})`);
  // Ties count 0.5: pos [2,2] vs neg [2,1] -> U=3, AUC=3/4.
  const tied = computeRocCurve(
    [
      { label: "P", score: 2 },
      { label: "P", score: 2 },
      { label: "N", score: 2 },
      { label: "N", score: 1 },
    ],
    "P",
  );
  check(tied.auc === 0.75, `ROC control tied scores AUC 0.75 (got ${tied.auc})`);
}

// --- ROC fix 1a: rocPairs drops non-finite scores (no hang in-process) ----
await run("rocPairsNaN", () => {
  const ds = readTable({
    columns: ["", "Truth", "Score"],
    rows: [
      ["r1", "P", "3"],
      ["r2", "P", "4"],
      ["r3", "N", "1"],
      ["r4", "N", "2"],
    ],
  });
  const truth = ds.columns[0];
  const score = ds.columns[1];
  score.byRow[1] = NaN; // a generated/converted score cell
  const { pairs, dropped } = rocPairs(truth, score);
  check(pairs.length === 3 && pairs.every((p) => Number.isFinite(p.score)), `rocPairs excludes NaN score (pairs=${pairs.length})`);
  check(dropped === 1, `rocPairs counts NaN row dropped (dropped=${dropped})`);
  score.byRow[1] = Infinity;
  const inf = rocPairs(truth, score);
  check(inf.pairs.length === 3 && inf.dropped === 1, `rocPairs excludes Infinity score (pairs=${inf.pairs.length})`);
});

// --- ROC fix 1b: computeRocCurve + runner survive NaN (child, timed) ------
// On base this hangs forever (tie-group loop); the child timeout turns the
// hang into a recorded FAIL instead of stalling the pin suite.
await run("rocNaNChild", () => {
  const rocUrl = new URL("../../src/stats/column/roc-curve.ts", import.meta.url).href;
  const dsUrl = new URL("../../src/lib/dataset.ts", import.meta.url).href;
  const webrUrl = new URL("../../src/stats/webr.ts", import.meta.url).href;
  const distPath = fileURLToPath(new URL("../../node_modules/webr/dist/", import.meta.url));
  const code = `
    const { startR } = await import(${JSON.stringify(webrUrl)});
    await startR(${JSON.stringify(distPath)});
    const { computeRocCurve, runRocCurve } = await import(${JSON.stringify(rocUrl)});
    const { readTable } = await import(${JSON.stringify(dsUrl)});
    const direct = computeRocCurve(
      [{label:"P",score:NaN},{label:"P",score:4},{label:"N",score:1},{label:"N",score:2}], "P");
    console.log("directAuc=" + direct.auc + " nPos=" + direct.nPositive);
    const ds = readTable({ columns:["","Truth","Score"], rows:[["r1","P","3"],["r2","P","4"],["r3","N","1"],["r4","N","2"]] });
    ds.columns[1].byRow[0] = NaN;
    const out = await runRocCurve(ds.columns, { truth: "Truth", score: "Score", positive: "P" });
    const auc = out.stats?.find((s) => s.label === "AUC")?.value;
    console.log("runnerAuc=" + auc + " error=" + (out.error ?? ""));
    process.exit(0); // webR workers would otherwise hold the child open
  `;
  const res = spawnSync(process.execPath, ["--import", "tsx", "--eval", code], {
    cwd: fileURLToPath(new URL("../../", import.meta.url)),
    timeout: 30000,
    encoding: "utf8",
  });
  const timedOut = (res.error as NodeJS.ErrnoException | undefined)?.code === "ETIMEDOUT";
  check(!timedOut && res.status === 0, `ROC NaN child completes (timedOut=${timedOut} status=${res.status})`);
  // Finite remainder: P=[4] vs N=[1,2] -> AUC 1; runner P=[4] vs N=[1,2] -> AUC 1 (r1 dropped).
  check(/directAuc=1 nPos=1/.test(res.stdout ?? ""), `computeRocCurve drops NaN pair, AUC over finite pairs (out=${(res.stdout ?? "").trim().slice(0, 80)})`);
  check(/runnerAuc=1 /.test(res.stdout ?? ""), `runRocCurve with NaN score cell runs the finite pairs (out=${(res.stdout ?? "").trim().slice(0, 80)})`);
});

// --- Frequency fix 2a: empty / non-finite inputs are total ----------------
await run("freqEmpty", () => {
  const empty = computeFrequencyBins([], undefined);
  check(empty.bins.length === 0 && empty.edges.length === 0, `computeFrequencyBins([]) returns no bins, no throw (bins=${empty.bins.length})`);
  const allNaN = computeFrequencyBins([NaN, Infinity], undefined);
  check(allNaN.bins.length === 0, `computeFrequencyBins(all-non-finite) returns no bins (bins=${allNaN.bins.length})`);
  const withNaN = computeFrequencyBins([1, NaN, 2, 3], undefined);
  const total = withNaN.bins.reduce((a, b) => a + b.count, 0);
  const lastCum = withNaN.bins.at(-1)?.cumulativeFrequency;
  check(total === 3 && lastCum === 1, `NaN not counted in bins or denominator (total=${total} cumFreq=${lastCum})`);
});

// --- Frequency fix 2b: prettyBreaks / sturgesCount degenerate ranges ------
{
  check(sturgesCount(0) === 1 && sturgesCount(-5) === 1 && sturgesCount(1) === 1, `sturgesCount floors at 1 (0->${sturgesCount(0)})`);
  check(sturgesCount(16) === 5, `sturgesCount ordinary unchanged (16->${sturgesCount(16)})`);
  const flat = prettyBreaks(5, 5, 10);
  check(flat.length >= 2 && flat.every(Number.isFinite), `prettyBreaks(5,5) gives >=2 finite breaks (${flat.join(",")})`);
  const inf = prettyBreaks(-Infinity, Infinity, 10);
  check(inf.length >= 2 && inf.every(Number.isFinite), `prettyBreaks(-Inf,Inf) gives >=2 finite breaks (${inf.join(",")})`);
  const rev = prettyBreaks(10, 0, 10);
  check(rev.length >= 2 && rev.every(Number.isFinite), `prettyBreaks reversed gives >=2 finite breaks (${rev.join(",")})`);
  // Ordinary control (R-pinned in tests/reference.ts): 2.1-9.3 asking 5.
  const ord = prettyBreaks(2.1, 9.3, 5);
  check(JSON.stringify(ord) === JSON.stringify([2, 4, 6, 8, 10]), `prettyBreaks ordinary unchanged (${ord.join(",")})`);
}

// --- Frequency E2E: runner over a column carrying a NaN value ------------
// readTable nulls non-numeric text, so inject NaN into values directly —
// the generated-column route a hand-built Column can take.
await run("freqRunnerNaN", async () => {
  const ds = readTable({
    columns: ["", "Y"],
    rows: [
      ["a", "1"],
      ["b", "2"],
      ["c", "3"],
      ["d", "4"],
    ],
  });
  ds.columns[0].values.push(NaN);
  const out = await runFrequencyDistribution(ds.columns, { binMode: "auto" } as never);
  check(!("error" in out), "frequency runner runs with NaN value in column");
  if (!("error" in out)) {
    const n = stat(out, "Y — N");
    check(n === 4, `frequency N counts finite values only (N=${n})`);
  }
  // Control: constant column still runs (both bases).
  const dsC = readTable({
    columns: ["", "Y"],
    rows: [
      ["a", "5"],
      ["b", "5"],
      ["c", "5"],
    ],
  });
  const outC = await runFrequencyDistribution(dsC.columns, { binMode: "auto" } as never);
  check(!("error" in outC) && stat(outC, "Y — N") === 3, "frequency runner constant-column control");
});

console.log(`\nplane16/b: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0); // webR workers would otherwise hold the process open
