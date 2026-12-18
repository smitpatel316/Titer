/// <reference types="node" />
// Lane B (stats/tables/store) pins, Round 17.
// Run: node --import tsx tests/plane17/b.ts
// FIX pins FAIL on origin/main (31fd7ca8), PASS on this head; CONTROL pins
// (already-fixed High#3/#4 preservation + ordinary finite inputs) pass on
// both and must stay bit-identical.
//
// Derivation: addendum-7 OPEN 180 re-derived against the #216 table minus
// CLOSE-main 187 / CLOSE-verify 3 / CLOSE-on-merge 46 / CANCEL 1. In Lane B
// ownership (src/stats/**, src/store/** except mcp-export, table-data/
// project-file/materialize/calcvars/kde, plus the stats-consumed summary
// helper as in #278's kaplan-meier hunt) the OPEN rows are:
//  - High#3/#4 (PR123 review 6347765231): ALREADY FIXED on main by
//    c9c3e91b5 (plane11 FB, ancestor of main) — uncaptured claim captured
//    here as CONTROL pins (fb.ts pins the same; neighbours re-run it).
//  - Low#43 (PR46 r4921331012, lib/project-parse watchdog), Low#44 (PR46
//    r4921331032, store/use-document opening status), Low#119/#120/#121
//    (PR85 r4923213659/665/673, lib/summary): still live on main, fixed here.
// Everything else stats/store in #216 is CLOSE-* (see PR body). No src/stats
// OPEN rows remain, so the distributions huge-df family (entered sample
// sizes in sample-size-power) is hunted fresh, #264/#278 style.
import { ok } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { mean, sd, median, quantile, geometricMean } from "../../src/lib/summary";
import {
  centralTCdf,
  centralTQuantile,
  centralFCdf,
  centralFQuantile,
  centralChiSquareCdf,
  noncentralTCdf,
  normalCdf,
} from "../../src/stats/distributions";
import { parseProjectFile, serializeProjectFile } from "../../src/lib/project-file";
import { parseProjectTextAsync } from "../../src/lib/project-parse";
import { solveSampleSizePower } from "../../src/stats/sample-size-power";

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
const close = (a: number, b: number, tol: number) => Number.isFinite(a) && Math.abs(a - b) <= tol;
const MAX = Number.MAX_VALUE;

// --- CONTROL: summary ordinary values bit-identical ------------------------
check(mean([1, 2, 3, 4]) === 2.5, `summary control mean([1..4]) (got ${mean([1, 2, 3, 4])})`);
check(sd([1, 2, 3, 4]) === 1.2909944487358056, `summary control sd([1..4]) (got ${sd([1, 2, 3, 4])})`);
check(median([3, 1, 2]) === 2 && quantile([1, 2, 3, 4], 0.25) === 1.25, "summary control median/quantile");
check(sd([2, 2, 2]) === 0 && geometricMean([2, 8]) === 4, "summary control constant sd / geometric mean");

// --- FIX Low#119: mean fallback overflows on 3x MAX_VALUE ------------------
check(mean([MAX, MAX, MAX]) === MAX, `Low119 mean([MAX,MAX,MAX])===MAX (got ${mean([MAX, MAX, MAX])})`);
check(mean([-MAX, -MAX, -MAX]) === -MAX, `Low119 mean([-MAX,-MAX,-MAX]) (got ${mean([-MAX, -MAX, -MAX])})`);
check(close(mean([MAX, MAX, 1]), (MAX / 3) * 2, 4e292), `Low119 mean([MAX,MAX,1]) finite near 2MAX/3 (got ${mean([MAX, MAX, 1])})`);

// --- FIX Low#120: sd fallback maps NaN scale to silent 0 -------------------
check(Number.isNaN(sd([1, NaN, 3])), `Low120 sd([1,NaN,3]) is NaN, not 0 (got ${sd([1, NaN, 3])})`);
check(Number.isNaN(sd([MAX, NaN, MAX])), `Low120 sd([MAX,NaN,MAX]) is NaN (got ${sd([MAX, NaN, MAX])})`);

// --- FIX Low#121: sd fallback scales raw values before centering -----------
{
  const s = 2 ** 971; // representable spacing just below MAX_VALUE
  const got = sd([MAX, MAX - s, MAX - s]);
  check(close(got, s / Math.sqrt(3), (s / Math.sqrt(3)) * 1e-12), `Low121 clustered-MAX sd (got ${got}, want ${s / Math.sqrt(3)})`);
  check(sd([MAX, MAX, MAX]) === 0, `Low121 sd([MAX,MAX,MAX])===0 control (got ${sd([MAX, MAX, MAX])})`);
  // Cross-sign extremes: deviations overflow, raw scaling stays finite (checks.ts L8 control).
  check(close(sd([1e308, -1e308]), Math.SQRT2 * 1e308, Math.SQRT2 * 1e308 * 1e-12), `Low121 cross-sign sd([1e308,-1e308]) (got ${sd([1e308, -1e308])})`);
}

// --- CONTROL: distributions ordinary values bit-identical ------------------
check(close(centralTCdf(1.5, 10), 0.9177463367772808, 1e-15), `dist control tCdf(1.5,10) (got ${centralTCdf(1.5, 10)})`);
check(centralTQuantile(0.975, 5) === 2.570581835636313, `dist control tQuantile(0.975,5) (got ${centralTQuantile(0.975, 5)})`);
check(centralFCdf(2, 3, 10) === 0.8219925926248233, `dist control FCdf(2,3,10) (got ${centralFCdf(2, 3, 10)})`);
check(centralFQuantile(0.95, 3, 10) === 3.7082648190468532, `dist control FQuantile(0.95,3,10) (got ${centralFQuantile(0.95, 3, 10)})`);
check(close(centralChiSquareCdf(6, 3), 0.8883897749052875, 1e-12), `dist control chiCdf(6,3) closed-form (got ${centralChiSquareCdf(6, 3)})`);

// --- FIX: huge-df t / F / noncentral t (entered sample sizes) --------------
const PHI_HALF = 0.6914624612740131;
const Z_975 = 1.959963984540054;
check(close(centralTCdf(0.5, 1e308), PHI_HALF, 1e-12), `tCdf(0.5,1e308)≈Φ(0.5) (got ${centralTCdf(0.5, 1e308)})`);
check(close(centralTCdf(0.5, 1e15), PHI_HALF, 1e-12), `tCdf(0.5,1e15)≈Φ(0.5) (got ${centralTCdf(0.5, 1e15)})`);
check(close(centralTCdf(-0.5, 1e308), 1 - PHI_HALF, 1e-12), `tCdf(-0.5,1e308)≈Φ(-0.5) (got ${centralTCdf(-0.5, 1e308)})`);
check(close(centralTQuantile(0.975, 1e308), Z_975, 1e-9), `tQuantile(0.975,1e308)≈z (got ${centralTQuantile(0.975, 1e308)})`);
check(close(centralFCdf(2, 3, 1e308), 0.8883897749052875, 1e-9), `FCdf(2,3,1e308)≈χ²₃(6) (got ${centralFCdf(2, 3, 1e308)})`);
check(close(centralFCdf(2, 1e308, 10), 1 - centralChiSquareCdf(5, 10), 1e-9), `FCdf(2,1e308,10) reciprocal limit (got ${centralFCdf(2, 1e308, 10)})`);
check(close(noncentralTCdf(2, 1e308, 5), 0.0013498980316300935, 1e-9), `nct(2,1e308,5)≈Φ(-3) (got ${noncentralTCdf(2, 1e308, 5)})`);
check(close(noncentralTCdf(2, 1e15, 5), 0.0013498980316300935, 1e-9), `nct(2,1e15,5)≈Φ(-3) (got ${noncentralTCdf(2, 1e15, 5)})`);

// --- Public surface: sample-size power at entered n = 1e100 ----------------
await run("sample-size power entered-n", () => {
  // δ = effect·√n = 1 at n = 1e100: two-sided power → 1 − (Φ(0.959964) − Φ(−2.959964)) ≈ 0.170.
  const res = solveSampleSizePower({ test: "one-sample-t", solveFor: "power", n: 1e100, effect: 1e-50, alpha: 0.05, alternative: "two-sided" });
  check(close(res.power, 0.17, 0.005), `power(n=1e100, δ=1) ≈0.170 (got ${res.power})`);
  check(Number.isFinite(res.df ?? NaN), `power(n=1e100) df finite (got ${res.df})`);
  const ordinary = solveSampleSizePower({ test: "one-sample-t", solveFor: "power", n: 64, effect: 0.5, alpha: 0.05, alternative: "two-sided" });
  check(Number.isFinite(ordinary.power) && ordinary.power > 0.5 && ordinary.power < 1, `power(n=64) ordinary control (got ${ordinary.power})`);
});

// --- CONTROL High#3/#4: unknown transform preserved (already fixed) --------
{
  const sourceTable = {
    id: "t1", type: "table", name: "Source", parentId: null, tableType: "xy",
    data: { columns: ["Title", "X", "Y1"], rows: [["a", "1", "100"], ["b", "2", "1000"]] },
  };
  const futureTransform = { from: "t1", kind: "future-kind", futureOption: 7 };
  const file = {
    app: "titer", schemaVersion: 1,
    project: {
      nodes: {
        t1: sourceTable,
        t2: {
          id: "t2", type: "table", name: "Future", parentId: null, tableType: "xy",
          transform: futureTransform,
          data: { columns: ["Title", "X", "Y1"], rows: [["a", "1", "99"]] },
        },
      },
      rootOrder: ["t1", "t2"], childOrder: {}, activeNodeId: "t2",
    },
  };
  const parsed = parseProjectFile(file);
  check(!("error" in parsed), "High3/4 control: future-kind file parses");
  if (!("error" in parsed)) {
    const t2 = parsed.project.nodes.t2;
    check(JSON.stringify(t2.transform) === JSON.stringify(futureTransform), `High3 control: transform preserved verbatim incl extra key (got ${JSON.stringify(t2.transform)})`);
    check(parsed.issues.some((i) => i.message.includes("Future") && i.message.includes("transform")), "High3 control: preservation warned by name");
    check(!parsed.issues.some((i) => i.code === "transform-dropped"), "High4 control: preserved kind is not a lossy drop (snapshot may retire)");
    check(JSON.stringify(t2.data?.rows) === JSON.stringify([["a", "1", "99"]]), "High3 control: saved values kept, never recomputed");
    const saved = JSON.parse(serializeProjectFile(parsed.project)) as { project: { nodes: Record<string, { transform?: unknown }> } };
    check(JSON.stringify(saved.project.nodes.t2.transform) === JSON.stringify(futureTransform), "High3 control: save writes definition back verbatim");
  }
  const malformed = parseProjectFile({
    app: "titer", schemaVersion: 1,
    project: {
      nodes: {
        t1: sourceTable,
        t2: {
          id: "t2", type: "table", name: "Broken", parentId: null, tableType: "xy",
          transform: { from: "t1", kind: "percent-of-control" },
          data: { columns: ["Title", "X", "Y1"], rows: [["a", "1", "99"]] },
        },
      },
      rootOrder: ["t1", "t2"], childOrder: {}, activeNodeId: "t2",
    },
  });
  check(!("error" in malformed), "High4 control: malformed-transform file parses");
  if (!("error" in malformed)) {
    check(malformed.project.nodes.t2.transform === undefined, "High4 control: malformed known-kind transform dropped");
    check(malformed.issues.some((i) => i.code === "transform-dropped"), "High4 control: drop carries transform-dropped code (snapshot kept)");
  }
}

// --- FIX Low#43: watchdog timeout discards the wedged worker ---------------
await run("Low43 watchdog discard", async () => {
  class FakeWorker {
    static instances: FakeWorker[] = [];
    onmessage: unknown = null;
    onerror: unknown = null;
    terminated = false;
    constructor() { FakeWorker.instances.push(this); }
    postMessage(): void { /* never replies: wedged worker */ }
    terminate(): void { this.terminated = true; }
  }
  const g = globalThis as unknown as { Worker: unknown; setTimeout: typeof setTimeout };
  const prevWorker = g.Worker;
  const realSetTimeout = g.setTimeout;
  g.Worker = FakeWorker;
  // Shrink only the 30s inactivity watchdog; every other timer untouched.
  g.setTimeout = ((cb: () => void, ms?: number, ...a: unknown[]) =>
    realSetTimeout(cb, typeof ms === "number" && ms >= 30000 ? 25 : ms, ...a)) as typeof setTimeout;
  try {
    const envelope = JSON.stringify({
      app: "titer", schemaVersion: 1,
      project: { nodes: {}, rootOrder: [], childOrder: {}, activeNodeId: null },
    });
    const bigText = envelope + " ".repeat(2_000_100);
    check(bigText.length >= 2_000_000, "Low43 setup: text above worker threshold");
    await parseProjectTextAsync(bigText);
    check(FakeWorker.instances.length === 1, `Low43 first parse built one worker (got ${FakeWorker.instances.length})`);
    check(FakeWorker.instances[0]?.terminated === true, "Low43 wedged worker terminated on watchdog expiry");
    await parseProjectTextAsync(bigText);
    check(FakeWorker.instances.length === 2, `Low43 second parse builds a fresh worker (got ${FakeWorker.instances.length})`);
    check(FakeWorker.instances[1]?.terminated === true, "Low43 second wedged worker also terminated");
  } finally {
    g.Worker = prevWorker;
    g.setTimeout = realSetTimeout;
  }
});

// --- FIX Low#44: opening-status ownership (wiring pin) ----------------------
// applyProjectText lives inside the useDocument hook; the repo has no
// headless hook-mount harness (checks.ts pins this wiring by source too).
// These asserts pin the two ownership lines directly and fail on base.
await run("Low44 wiring", () => {
  const src = readFileSync(fileURLToPath(new URL("../../src/store/use-document.ts", import.meta.url)), "utf8");
  const progress = src.match(/onProgress: \(f\) => \{([\s\S]*?)\},\n/);
  check(!!progress && progress[1].includes("isCurrent(genKey, gen)"), "Low44 progress callback generation-guarded");
  const cancelledAt = src.indexOf('return { status: "cancelled" }');
  const clearAt = src.indexOf("setOpeningStatus(null);", cancelledAt);
  check(cancelledAt > 0 && clearAt > cancelledAt && clearAt - cancelledAt < 800, "Low44 current open clears superseded worker status");
});

// sanity: normalCdf limit used above is the #278-fixed tail (control)
check(close(normalCdf(0.5), PHI_HALF, 1e-15), "control normalCdf(0.5)");

console.log(`\nplane17/b: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
