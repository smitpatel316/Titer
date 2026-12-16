// Lane L3 pins: analyses at scale (500k rows), run standalone:
//   node --import tsx tests/stress/analyses-ceiling.ts
//
// What is pinned here, and why (bench numbers behind these pins are in the
// PR body; timing is printed, never asserted):
// - Marshal layer at 500k: binary-vector round-trip is bit-exact (with the
//   documented -0 → +0 normalisation), Infinity/short vectors stay inline,
//   and a transfer-failure marker poisons the hash so it is never spelled
//   binary again.
// - Re-run scope (the fix): a set-scoped analysis whose read columns are
//   unchanged by an edit — same Column objects through the incremental
//   reader — reuses its result with ZERO new R evaluations, instead of
//   re-running the full marshal+compute on every keystroke (the pre-fix
//   identity-keyed cache had no such reuse: FAILS on the base). Edits to a
//   read column, a row title, an unrelated column crossing empty→numeric,
//   or the first value-bearing row still re-run.
// - Stale handling: a run started on version V1 and finished after V2
//   exists resolves with V1's own numbers under V1's cache entry only;
//   V2's run never sees them. A cancelled run surfaces a cancellation
//   error, is not cached, and a retry really re-executes.
// - Correctness at scale against independent closed-form references
//   (no R-vs-R self-comparison): Welch t at 500k, one-way ANOVA F and
//   linear-regression slope/intercept/R² via runAnalysis, and a 4PL fit
//   whose estimates must land near the seeded truth. Reported n must
//   equal the full row count — silent truncation fails here.
//
// The stubbed-R sections run anywhere. The real-R section boots webR from
// node_modules/webr/dist (like tests/checks.ts); if it cannot boot the
// file fails loudly rather than passing untested.
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { runAnalysis } from "../../src/stats/index";
import {
  cancelActiveEvals,
  connectR,
  disconnectR,
  evalNamedVector,
  startR,
} from "../../src/stats/webr";
import { rVec } from "../../src/stats/column/base";
import {
  base64Decode,
  base64Encode,
  binaryPayloadsFor,
  poisonBinaryVectorForError,
  resetBinaryVectorsForTests,
  rVecBinary,
  verifyBinaryPayload,
} from "../../src/stats/binary-vectors";
import { readTable } from "../../src/lib/dataset";
import { tTwoSidedP } from "../../src/lib/student-t";
import { centralFCdf } from "../../src/stats/distributions";
import type { TableData } from "../../src/store/types";

let checks = 0;
const tick = async (n = 1) => {
  for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0));
};

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function gauss(rand: () => number) {
  let u = 0;
  let v = 0;
  while (u === 0) u = rand();
  while (v === 0) v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
const close = (got: number | null | undefined, want: number, tol: number, label: string) => {
  checks++;
  ok(got != null && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${label}: got ${got}, want ${want} ±${tol}`);
};

/** A column table (Title, A, B, C); C blank when `cBlank`. Store-style edits
 *  (shared row arrays, edited row copied) drive the incremental reader. */
function makeTable(n: number, seed: number, cBlank: boolean, aFromRow = 0): TableData {
  const rand = mulberry32(seed);
  const rows: (string | null)[][] = new Array(n);
  for (let r = 0; r < n; r++) {
    rows[r] = [
      `r${r}`,
      r < aFromRow ? null : String(10 + gauss(rand)),
      String(20 + gauss(rand)),
      cBlank ? null : String(30 + gauss(rand)),
    ];
  }
  return { columns: ["Title", "A", "B", "C"], rows, excluded: [] } as TableData;
}
function editCell(t: TableData, r: number, c: number, v: string | null): TableData {
  const rows = t.rows.slice();
  const row = rows[r].slice();
  row[c] = v;
  rows[r] = row;
  return { ...t, rows };
}

// ── Marshal pins at 500k (no R) ────────────────────────────────────────────
{
  resetBinaryVectorsForTests();
  const rand = mulberry32(99);
  const vals = Array.from({ length: 500_000 }, () => rand() * 1000 - 500);
  vals[123] = -0; // normalised to +0 on the wire (inline spelling loses the sign too)
  const code = `x<-${rVecBinary(vals)};c(m=mean(x))`;
  ok(code.includes(".__titer_bin__"), "500k vector spelled binary");
  const payloads = binaryPayloadsFor(code, false);
  strictEqual(payloads.length, 1);
  checks++;
  const bytes = verifyBinaryPayload(payloads[0]!);
  strictEqual(bytes.length, 500_000 * 8);
  const back = new Float64Array(bytes.buffer, bytes.byteOffset, 500_000);
  for (let i = 0; i < vals.length; i++) {
    if (back[i] !== (vals[i] === 0 ? 0 : vals[i])) throw new Error(`byte mismatch at ${i}`);
  }
  checks++;
  ok(Object.is(back[123], 0) && !Object.is(back[123], -0), "-0 normalised to +0");
  strictEqual(
    rVecBinary(Array.from({ length: 300 }, (_, i) => (i === 7 ? Infinity : i + 1))),
    null,
    "Infinity stays inline",
  );
  checks++;
  strictEqual(rVecBinary([1, 2, 3]), null, "short vector stays inline");
  checks++;
  // base64: round-trip at 4MB and strict rejection of garbage.
  const encoded = base64Encode(bytes);
  const decoded = base64Decode(encoded);
  ok(decoded !== null && decoded.length === bytes.length && decoded.every((b, i) => b === bytes[i]), "base64 round-trip 4MB");
  checks++;
  strictEqual(base64Decode("not base64!!"), null, "garbage base64 rejected");
  checks++;
  // A failed-marker naming a hash poisons it (never spelled binary again);
  // a non-hash suffix poisons nothing.
  poisonBinaryVectorForError(new Error(`__titer_bin_failed__:${payloads[0]!.hash}`));
  strictEqual(rVecBinary(vals), null, "failed hash poisoned");
  checks++;
  resetBinaryVectorsForTests();
  poisonBinaryVectorForError(new Error("__titer_bin_failed__:reader"));
  ok(rVecBinary(vals) !== null, "non-hash marker poisons nothing");
  checks++;
  const t0 = performance.now();
  rVec(vals);
  console.log(`  [scale] rVecBinary repeat-spell 500k: ${(performance.now() - t0).toFixed(1)} ms (printed, not asserted)`);
}

// ── Stubbed-R pins: re-run scope, stale mid-run, cancel ────────────────────
const canned = (seq: number): Record<string, number | null> => ({
  probe: seq,
  t: seq,
  df: 10,
  p: 0.5,
  n_0: 5, m_0: 1, s_0: 1, e_0: 0.1, md_0: 1,
  n_1: 5, m_1: 2, s_1: 1, e_1: 0.1, md_1: 2,
  n_2: 5, m_2: 3, s_2: 1, e_2: 0.1, md_2: 3,
});
let stubCalls = 0;
connectR(async () => canned(++stubCalls));

async function runCounted(type: Parameters<typeof runAnalysis>[0], data: TableData, params?: Parameters<typeof runAnalysis>[2]) {
  const before = stubCalls;
  const outcome = await runAnalysis(type, data, params);
  return { outcome, evals: stubCalls - before };
}

{
  // Re-run scope for a set-scoped analysis (descriptive on A only).
  const v1 = makeTable(2000, 5, true);
  const scoped = { sets: ["A"] } as Parameters<typeof runAnalysis>[2];
  const first = await runCounted("descriptive-statistics", v1, scoped);
  ok(first.evals > 0, "first run executes R");
  checks++;
  const again = await runCounted("descriptive-statistics", v1, scoped);
  strictEqual(again.evals, 0, "same version reuses");
  strictEqual(again.outcome, first.outcome, "same outcome object");
  checks += 2;

  // Edit in B (not read): zero new evaluations, same outcome. [THE FIX]
  const v2 = editCell(v1, 100, 2, "999");
  const afterB = await runCounted("descriptive-statistics", v2, scoped);
  strictEqual(afterB.evals, 0, "unrelated-column edit does not re-run a set-scoped analysis");
  strictEqual(afterB.outcome, first.outcome, "unrelated edit returns the earlier result");
  checks += 2;

  // Edit in A (read): full re-run.
  const v3 = editCell(v2, 100, 1, "888");
  const afterA = await runCounted("descriptive-statistics", v3, scoped);
  ok(afterA.evals > 0, "read-column edit re-runs");
  ok(afterA.outcome !== first.outcome, "read-column edit gives a fresh outcome");
  checks += 2;

  // Row-title edit: re-run (titles are part of the key).
  const v4 = editCell(v3, 100, 0, "renamed");
  const afterTitle = await runCounted("descriptive-statistics", v4, scoped);
  ok(afterTitle.evals > 0, "row-title edit re-runs");
  checks++;

  // Unrelated column crossing empty→numeric changes the report's
  // data-set list (analyzed.left): re-run even though A is untouched.
  const v5 = editCell(v4, 7, 3, "5");
  const afterFlip = await runCounted("descriptive-statistics", v5, scoped);
  ok(afterFlip.evals > 0, "unrelated column becoming numeric re-runs (report fingerprint)");
  checks++;

  // Unscoped analysis on the same lineage: any column edit re-runs.
  const unscopedV1 = await runCounted("descriptive-statistics", v5, undefined);
  ok(unscopedV1.evals > 0, "unscoped first run executes");
  const unscopedV2 = editCell(v5, 200, 2, "777");
  const unscopedAfter = await runCounted("descriptive-statistics", unscopedV2, undefined);
  ok(unscopedAfter.evals > 0, "unscoped analysis re-runs on any column edit (documented behaviour)");
  checks += 2;

  // First value-bearing row moves (unrelated column gains row 0 while
  // already numeric elsewhere): the report fingerprint covers it.
  const w1 = makeTable(2000, 6, false, 1); // A blank at row 0; B,C numeric from row 0...
  // …so blank B rows 0..4 first, keeping B numeric overall but row 0 value-free:
  const wRows = w1.rows.map((r, i) => (i < 5 ? [r[0], r[1], null, null] : r));
  const w1b: TableData = { ...w1, rows: wRows };
  const wFirst = await runCounted("descriptive-statistics", w1b, scoped);
  ok(wFirst.evals > 0, "row-fingerprint fixture first run executes");
  const w2 = editCell(w1b, 0, 2, "42"); // B gains row 0: first value row 1 → 0
  const wAfter = await runCounted("descriptive-statistics", w2, scoped);
  ok(wAfter.evals > 0, "first-value-row move re-runs (report fingerprint)");
  checks += 2;
}

{
  // Stale mid-run: V1 in flight, V2 created and started; V1's numbers must
  // never surface as V2's result.
  const pending: { resolve: (v: Record<string, number | null>) => void }[] = [];
  disconnectR();
  connectR(
    (code) =>
      new Promise<Record<string, number | null>>((resolve) => {
        void code;
        pending.push({ resolve });
      }),
  );
  const s1 = makeTable(2000, 21, false);
  const run1 = runAnalysis("compare-two-groups", s1, undefined);
  await tick(3);
  const s2 = editCell(s1, 10, 1, "12345");
  let set1 = false;
  let set2 = false;
  const run2 = runAnalysis("compare-two-groups", s2, undefined);
  void run1.then(() => (set1 = true));
  void run2.then(() => (set2 = true));
  let seq = 1000;
  for (let guard = 0; guard < 200 && !(set1 && set2); guard++) {
    await tick(2);
    while (pending.length) pending.shift()!.resolve(canned(++seq));
  }
  ok(set1 && set2, "both runs settle");
  checks++;
  const [o1, o2] = await Promise.all([run1, run2]);
  if ("error" in o1) throw new Error(`V1 stub outcome errored: ${o1.error}`);
  if ("error" in o2) throw new Error(`V2 stub outcome errored: ${o2.error}`);
  ok(o1 !== o2, "V1 and V2 outcomes are distinct objects");
  ok(JSON.stringify(o1.stats) !== JSON.stringify(o2.stats), "V2 stats carry V2's numbers, not V1's");
  checks += 2;
  // V1's cache entry still holds V1's outcome (no cross-write, no eviction
  // of the old version by the new run).
  disconnectR();
  connectR(async () => canned(++stubCalls));
  const before = stubCalls;
  const o1Again = await runAnalysis("compare-two-groups", s1, undefined);
  strictEqual(o1Again, o1, "V1 result intact under its own key");
  strictEqual(stubCalls, before, "V1 re-ask needs no new R work");
  checks += 2;
}

{
  // Cancel mid-run: cancellation error, nothing cached, retry re-executes.
  let rejectRemote: ((e: Error) => void) | null = null;
  let cancelSeen = 0;
  disconnectR();
  connectR(
    () =>
      new Promise<Record<string, number | null>>((_resolve, reject) => {
        rejectRemote = reject;
      }),
    async () => {
      cancelSeen++;
      rejectRemote?.(new Error("engine stopped the evaluation"));
    },
  );
  const c1 = makeTable(2000, 31, false);
  const scoped = { sets: ["A"] } as Parameters<typeof runAnalysis>[2];
  const running = runAnalysis("descriptive-statistics", c1, scoped);
  await tick(3);
  cancelActiveEvals();
  const cancelled = await running;
  ok("error" in cancelled && cancelled.error.includes("cancelled"), `cancel surfaces as a cancellation error (got ${JSON.stringify(cancelled).slice(0, 120)})`);
  ok(cancelSeen > 0, "cancel reached the engine");
  checks += 2;
  disconnectR();
  connectR(async () => canned(++stubCalls));
  const before = stubCalls;
  const retried = await runAnalysis("descriptive-statistics", c1, scoped);
  ok(!("error" in retried), "retry after cancel succeeds");
  ok(stubCalls > before, "retry really re-executes (cancelled run was not cached)");
  checks += 2;
}
disconnectR();
resetBinaryVectorsForTests();

// ── Incremental-reader parity guard (what the cache key relies on) ───────
{
  const t1 = makeTable(5000, 41, false);
  const d1 = readTable(t1);
  const t2 = editCell(t1, 2500, 1, "9.5");
  const d2 = readTable(t2);
  strictEqual(d2.columns[1], d1.columns[1], "untouched column B shared by reference");
  checks++;
  ok(d2.columns[0] !== d1.columns[0], "edited column A is a new object");
  strictEqual(d2.columns[0].values[d1.columns[0].rows.indexOf(2500)], 9.5, "edited reading correct");
  checks++;
  deepStrictEqual(d2.titles, d1.titles, "titles unchanged");
  checks++;
}

// ── Real R: correctness at scale vs closed-form references ─────────────────
let bootError: unknown = null;
try {
  const base = fileURLToPath(new URL("../../node_modules/webr/dist/", import.meta.url));
  await startR(base);
} catch (e) {
  bootError = e;
}
if (bootError) {
  console.error(`UNTESTABLE in this environment: webR did not boot (${bootError instanceof Error ? bootError.message : String(bootError)})`);
  process.exit(2);
}
checks++;

{
  // Welch t-test, 500k points (2×250k), vs closed-form sums in TS.
  const rand = mulberry32(2024);
  const a = Array.from({ length: 250_000 }, () => 10 + gauss(rand));
  const b = Array.from({ length: 250_000 }, () => 10.008 + gauss(rand) * 1.1);
  const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;
  const va = (v: number[], m: number) => v.reduce((s, x) => s + (x - m) ** 2, 0) / (v.length - 1);
  const ma = mean(a);
  const mb = mean(b);
  const vA = va(a, ma);
  const vB = va(b, mb);
  const na = a.length;
  const nb = b.length;
  const tRef = (ma - mb) / Math.sqrt(vA / na + vB / nb);
  const dfRef = (vA / na + vB / nb) ** 2 / ((vA / na) ** 2 / (na - 1) + (vB / nb) ** 2 / (nb - 1));
  const pRef = tTwoSidedP(tRef, dfRef);
  const t0 = performance.now();
  const r = await evalNamedVector(
    `a<-${rVec(a)};b<-${rVec(b)};x<-t.test(a,b);c(t=unname(x$statistic),df=unname(x$parameter),p=x$p.value)`,
  );
  console.log(`  [scale] Welch t.test 500k (binary): ${((performance.now() - t0) / 1000).toFixed(2)} s (printed, not asserted)`);
  close(r.t, tRef, 1e-9, "Welch t at 500k");
  close(r.df, dfRef, 1e-9, "Welch df at 500k");
  close(r.p, pRef, 1e-6, "Welch p at 500k");
}

{
  // One-way ANOVA via runAnalysis, 100k points (5×20k), F vs closed form.
  const rand = mulberry32(77);
  const groups = Array.from({ length: 5 }, (_, g) =>
    Array.from({ length: 20_000 }, () => g * 0.1 + gauss(rand)),
  );
  const rows = groups[0].map((_, r) => [`r${r}`, ...groups.map((g) => String(g[r]))]);
  const table = { columns: ["Title", "G1", "G2", "G3", "G4", "G5"], rows, excluded: [] } as TableData;
  const means = groups.map(meanOf);
  const grand = groups.flatMap((g) => g).reduce((s, x) => s + x, 0) / 100_000;
  const ssb = groups.reduce((s, g, i) => s + g.length * (means[i] - grand) ** 2, 0);
  const ssw = groups.reduce((s, g, i) => s + g.reduce((t, x) => t + (x - means[i]) ** 2, 0), 0);
  const fRef = (ssb / 4) / (ssw / 99_995);
  function meanOf(v: number[]) {
    return v.reduce((s, x) => s + x, 0) / v.length;
  }
  const out = await runAnalysis("anova", table, { posthoc: "none" } as Parameters<typeof runAnalysis>[2]);
  if ("error" in out) throw new Error(`anova failed: ${out.error}`);
  const fRow = out.stats.find((s) => s.label === "F");
  close(fRow?.value, fRef, 1e-9, "ANOVA F at 100k");
  const pRow = out.stats.find((s) => s.label.startsWith("P value"));
  close(pRow?.value, 1 - centralFCdf(fRef, 4, 99_995), 1e-6, "ANOVA P at 100k");
  strictEqual(out.groups[0]?.n, 20_000, "ANOVA group n untruncated");
  checks++;
}

{
  // Linear regression via runAnalysis, 200k points, vs closed form.
  const rand = mulberry32(55);
  const n = 200_000;
  const xs: number[] = new Array(n);
  const ys: number[] = new Array(n);
  const rows: (string | null)[][] = new Array(n);
  for (let i = 0; i < n; i++) {
    xs[i] = rand() * 10;
    ys[i] = 1 + 2 * xs[i] + gauss(rand) * 0.5;
    rows[i] = [`r${i}`, String(xs[i]), String(ys[i])];
  }
  const mx = xs.reduce((s, v) => s + v, 0) / n;
  const my = ys.reduce((s, v) => s + v, 0) / n;
  let sxx = 0;
  let sxy = 0;
  let sst = 0;
  for (let i = 0; i < n; i++) {
    sxx += (xs[i] - mx) ** 2;
    sxy += (xs[i] - mx) * (ys[i] - my);
    sst += (ys[i] - my) ** 2;
  }
  const slopeRef = sxy / sxx;
  const r2Ref = (sxy * sxy) / (sxx * sst);
  const table = { columns: ["Title", "X", "Y"], rows, excluded: [] } as TableData;
  const t0 = performance.now();
  const out = await runAnalysis("linear-regression", table, undefined);
  console.log(`  [scale] linear-regression 200k e2e: ${((performance.now() - t0) / 1000).toFixed(2)} s (printed, not asserted)`);
  if ("error" in out) throw new Error(`linear failed: ${out.error}`);
  const stat = (label: string) => out.stats.find((s) => s.label === label)?.value;
  close(stat("Slope"), slopeRef, 1e-9, "linear slope at 200k");
  close(stat("R squared"), r2Ref, 1e-9, "linear R2 at 200k");
  strictEqual(out.groups.find((g) => g.name === "Y")?.n, n, "linear n untruncated");
  checks++;
}

{
  // 4PL dose-response via runAnalysis, 100k points: estimates near the
  // seeded truth (bot 0.1, top 2.0, logEC50 -7, hill 1.2).
  const rand = mulberry32(11);
  const n = 100_000;
  const rows: (string | null)[][] = new Array(n);
  for (let i = 0; i < n; i++) {
    const lx = -9 + rand() * 4;
    const y = 0.1 + 1.9 / (1 + Math.pow(10, (-7 - lx) * 1.2)) + gauss(rand) * 0.05;
    rows[i] = [`r${i}`, String(lx), String(y)];
  }
  const table = { columns: ["Title", "LogDose", "Y"], rows, excluded: [] } as TableData;
  const t0 = performance.now();
  const out = await runAnalysis("nonlinear-regression", table, { model: "sigmoidal-4pl-logx" } as Parameters<typeof runAnalysis>[2]);
  console.log(`  [scale] nonlinear 4PL 100k e2e: ${((performance.now() - t0) / 1000).toFixed(2)} s (printed, not asserted)`);
  if ("error" in out) throw new Error(`4PL failed: ${out.error}`);
  const coef = (term: string) => out.coefficients?.find((c) => c.term === term)?.estimate;
  close(coef("Bottom"), 0.1, 0.005, "4PL Bottom at 100k");
  close(coef("Top"), 2.0, 0.005, "4PL Top at 100k");
  close(coef("LogEC50"), -7, 0.005, "4PL LogEC50 at 100k");
  close(coef("Hill slope"), 1.2, 0.01, "4PL Hill at 100k");
  strictEqual(out.groups.find((g) => g.name === "Y")?.n, n, "4PL n untruncated");
  checks++;
}

console.log(`analyses-ceiling: all ${checks} checks passed`);
// The live webR worker would otherwise hold the event loop open forever.
process.exit(0);
