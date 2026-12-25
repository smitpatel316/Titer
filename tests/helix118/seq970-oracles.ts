// Seq 970 (Helix 1.1.8 clean-room, Plane spec only): seven-leg stats
// edge-case oracle audit. Standalone:
//   node --import tsx tests/helix118/seq970-oracles.ts
// Oracles are hand calculations / exact enumerations under each leg, not
// Titer's own output. Legs labelled FIX failed on the base commit
// (06b58ea6) and pass here; ORACLE legs pin already-correct behaviour.
// Package-backed cases (survival) need webr-repo/ served over localhost,
// as in tests/plane/stats-correctness.ts; without it the file exits 2
// (UNTESTABLE) after the pure pins unless TITER_ALLOW_WEBR_SKIP=1.
import { createServer } from "node:http";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runAnalysis } from "../../src/stats";
import { readTable } from "../../src/lib/dataset";
import { runTwoWayAnova } from "../../src/stats/grouped/two-way-anova";
import { setPackageRepo, startR } from "../../src/stats/webr";
import type { AnalysisOutcome, AnalysisParams, AnalysisType } from "../../src/stats/types";
import type { TableData } from "../../src/store/types";

const table = (
  columns: string[],
  rows: (string | number | null)[][],
  extra: Partial<TableData> = {},
): TableData => ({
  columns,
  rows: rows.map((row) => row.map((c) => (c === "" || c == null ? null : String(c)))),
  ...extra,
});
const col = (name: string, vals: (number | null)[]) => table(["Title", name], vals.map((v) => ["", v]));
const twoCol = (a: (number | null)[], b: (number | null)[]) =>
  table(["Title", "A", "B"], a.map((v, i) => ["", v, b[i] ?? null]));
const xy = (rows: number[][]) => table(["Title", "X", "Y"], rows.map((r) => ["", r[0], r[1]]));
const subjects = (groups: [number, number][][]) =>
  table(
    ["Title", "Time", ...groups.map((_, k) => `G${k + 1}`)],
    groups.flatMap((g, k) => g.map(([t, code]) => ["", t, ...groups.map((_, j) => (j === k ? code : null))])),
  );

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, detail = "") => {
  if (ok) {
    pass++;
    console.log(`ok   ${name}`);
  } else {
    fail++;
    console.log(`FAIL ${name} ${detail}`);
  }
};
const near = (name: string, got: number | null | undefined, want: number, relTol = 1e-9) => {
  const tol = want === 0 ? 1e-12 : relTol * Math.abs(want);
  check(name, got != null && Math.abs(got - want) <= tol, `(got ${got}, want ${want})`);
};
const stat = (o: AnalysisOutcome, label: string) =>
  "error" in o ? undefined : o.stats.find((s) => s.label === label)?.value;
const notes = (o: AnalysisOutcome) => ("error" in o ? o.error : o.notes);
const summary = (o: AnalysisOutcome) => ("error" in o ? o.error : (o.summary ?? ""));

await startR(fileURLToPath(new URL("../../node_modules/webr/dist/", import.meta.url)));
const REPO_DIR = fileURLToPath(new URL("../../webr-repo/", import.meta.url));
const repoReady = existsSync(`${REPO_DIR}MANIFEST.json`);
if (repoReady) {
  const repoServer = createServer((req, res) => {
    const path = decodeURIComponent(req.url!.split("?")[0]).replace(/^\/+/, "");
    const file = resolve(REPO_DIR, path);
    if (!path || !file.startsWith(REPO_DIR) || !existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, { "Content-Type": "text/plain" });
    res.end(readFileSync(file));
  });
  await new Promise<void>((r) => repoServer.listen(0, "127.0.0.1", r));
  setPackageRepo(`http://127.0.0.1:${(repoServer.address() as { port: number }).port}`, {
    allowCdnFallback: false,
  });
} else {
  console.log(
    process.env.TITER_ALLOW_WEBR_SKIP === "1"
      ? "SKIP webr-repo/ not built (TITER_ALLOW_WEBR_SKIP=1) — survival pins skipped (not a pass)."
      : "UNTESTABLE: webr-repo/ not built — survival pins did not run; exiting 2 after the pure pins.",
  );
}
const run = (type: AnalysisType, data: TableData, params?: AnalysisParams) =>
  runAnalysis(type, data, params as never);

// ── Leg 1: two-way RM-ANOVA, sphericity assumed, groups within a row ────
// FIX. Subjects A: (1,4,7)(2,5,9)(3,6,10)(4,8,11); B: (5,8,12)(6,9,13)
// (7,11,15)(9,12,16) over rows r1..r3. Hand strata: Subjects SS 49.9167
// (MS 599/72 on 6 df), within residual SS 4/3 (MS 1/9 on 12 df). Groups
// within r1: means 2.5 vs 6.75, diff −4.25. The error variance is
// σ²_subject + σ²_within, estimated by (MS_subj + (R−1)·MS_within)/R
// = (599/72 + 2/9)/3 = 205/72; Satterthwaite df 6.3225596…; SE of the
// diff (n = 4 each) sqrt(205/72 / 2); t = −3.5619945…, P = 0.01089723…,
// LSD 95% CI diff ± qt(0.975, df)·SE. Base used MS_subj alone on 6 df
// (P = 0.0823, CI −9.24…0.74).
{
  const rm = table(
    ["Title", "A:Y1", "A:Y2", "A:Y3", "A:Y4", "B:Y1", "B:Y2", "B:Y3", "B:Y4"],
    [
      ["r1", 1, 2, 3, 4, 5, 6, 7, 9],
      ["r2", 4, 5, 6, 8, 8, 9, 11, 12],
      ["r3", 7, 9, 10, 11, 12, 13, 15, 16],
    ],
    { groups: 2, replicates: 4 },
  );
  const o = await run("two-way-anova", rm, {
    design: "repeated-measures", posthoc: "lsd", posthocTarget: "groups", sphericity: true,
  } as never);
  const c = "error" in o ? undefined : o.comparisons?.[0];
  near("970 leg1 RM groups-in-row diff", c?.diff, -4.25, 1e-12);
  near("970 leg1 RM groups-in-row P (combined error)", c?.p, 0.010897238442273319, 1e-9);
  near("970 leg1 RM groups-in-row CI low", c?.low, -7.133809359878367, 1e-8);
  near("970 leg1 RM groups-in-row CI high", c?.high, -1.3661906401216326, 1e-8);
  check("970 leg1 notes name combined error", /combined subjects-and-within error/.test(notes(o)), notes(o));
  // ORACLE: rows within a group keep the within stratum (subject cancels):
  // r1 vs r2 in A diff −3.25, SE sqrt((1/9)/2), t on 12 df.
  const rows = await run("two-way-anova", rm, {
    design: "repeated-measures", posthoc: "lsd", posthocTarget: "rows", sphericity: true,
  } as never);
  const rc = "error" in rows ? undefined : rows.comparisons?.[0];
  near("970 leg1 RM rows-in-group diff", rc?.diff, -3.25, 1e-12);
  near("970 leg1 RM rows-in-group P (within error)", rc?.p, 1.013981937843002e-8, 1e-9);
}

// ── Leg 2: Mann-Whitney / Wilcoxon Hodges-Lehmann CIs with ties ─────────
// ORACLE (MW): A [1,2,2,3,4,4], B [2,3,3,4,5,6]. Exact conditional
// enumeration over the C(12,6) = 924 rank assignments: 121 give a rank
// sum ≤ A's 31, so two-sided P = 242/924. HL estimate −1 (median of the
// 36 pairwise differences), exact CI −3…1 (R wilcox.test conf.int).
{
  const mw = await run("compare-two-groups", twoCol([1, 2, 2, 3, 4, 4], [2, 3, 3, 4, 5, 6]), {
    paired: false, gaussian: false, equalVariance: false, ratio: false, tails: "two-sided",
  } as never);
  near("970 leg2 MW tied exact P", stat(mw, "P value"), 242 / 924, 1e-12);
  near("970 leg2 MW tied HL", stat(mw, "Hodges-Lehmann difference"), -1, 1e-12);
  near("970 leg2 MW tied HL CI low", stat(mw, "Hodges-Lehmann difference 95% CI lower"), -3, 1e-12);
  near("970 leg2 MW tied HL CI high", stat(mw, "Hodges-Lehmann difference 95% CI upper"), 1, 1e-12);
  // ORACLE (Wilcoxon): differences [2,2,2,3,3,3] — all positive, exact
  // P = 2/2^6 = 1/32; Walsh averages median 2.5, CI 2…3.
  const wx = await run("compare-two-groups", twoCol([3, 4, 5, 6, 7, 8], [1, 2, 3, 3, 4, 5]), {
    paired: true, gaussian: false, equalVariance: false, ratio: false, tails: "two-sided",
  } as never);
  near("970 leg2 wilcoxon tied exact P", stat(wx, "P value"), 1 / 32, 1e-12);
  near("970 leg2 wilcoxon tied HL", stat(wx, "Hodges-Lehmann difference"), 2.5, 1e-12);
  near("970 leg2 wilcoxon tied HL CI low", stat(wx, "Hodges-Lehmann difference 95% CI lower"), 2, 1e-12);
  near("970 leg2 wilcoxon tied HL CI high", stat(wx, "Hodges-Lehmann difference 95% CI upper"), 3, 1e-12);
  check("970 leg2 wilcoxon tied note says exact conditional", /exact conditional distribution/.test(notes(wx)), notes(wx));
  // FIX: five tied same-sign differences — exact P = 2/2^5 = 0.0625 sits
  // above 0.05, so the unreachable-P warning must fire (base claimed the
  // normal approximation and stayed silent; R 4.6 is exact with ties).
  const wx5 = await run("compare-two-groups", twoCol([2, 2, 2, 2, 2], [1, 1, 1, 1, 1]), {
    paired: true, gaussian: false, equalVariance: false, ratio: false, tails: "two-sided",
  } as never);
  near("970 leg2 wilcoxon tied n=5 exact P", stat(wx5, "P value"), 0.0625, 1e-12);
  check(
    "970 leg2 wilcoxon tied n=5 warns unreachable",
    /cannot reach P < 0\.05/.test(notes(wx5)) && /0\.0625/.test(notes(wx5)),
    notes(wx5),
  );
  const os5 = await run("one-sample-t", col("Y", [1, 1, 1, 1, 1]), {
    hypotheticalValue: 0, tails: "two-sided", gaussian: false,
  } as never);
  near("970 leg2 one-sample tied n=5 exact P", stat(os5, "Y — P value"), 0.0625, 1e-12);
  check(
    "970 leg2 one-sample tied n=5 warns unreachable + exact note",
    /cannot reach P < 0\.05/.test(notes(os5)) && /exact conditional distribution/.test(notes(os5)),
    notes(os5),
  );
}

// ── Leg 3: AUC with repeated X across rows ──────────────────────────────
// FIX: X [0,1,1,3], Y [0,10,0,0] — the two X = 1 rows pool to mean 5, so
// area = (0+5)/2·1 + (5+0)/2·2 = 7.5 in either row order (base gave 5
// or 10 by order).
{
  for (const rows of [
    [[0, 0], [1, 10], [1, 0], [3, 0]],
    [[0, 0], [1, 0], [1, 10], [3, 0]],
  ]) {
    const o = await run("area-under-curve", xy(rows), {} as never);
    const area = "error" in o ? undefined : o.areas?.[0];
    near(`970 leg3 AUC dup-X pooled (${rows[1][1]} first)`, area?.area, 7.5, 1e-12);
    check("970 leg3 AUC n counts rows", area?.n === 4, JSON.stringify(area));
  }
}

// ── Leg 4: log-rank when one group ends before the first event ─────────
// ORACLE: G1 censored at 1,2; G2 events at 5,8 — risk sets never
// overlap, so chi-square/P/hazard ratios are undefined (null) and the
// note says why; medians still stand (G2 median 6.5).
if (repoReady) {
  const o = await run("survival", subjects([[[1, 0], [2, 0]], [[5, 1], [8, 1]]]), {
    curveTest: "logrank", correction: "none",
  } as never);
  check("970 leg4 disjoint chi null", stat(o, "Chi-square") == null, JSON.stringify(o).slice(0, 200));
  check("970 leg4 disjoint P null", stat(o, "P value") == null, JSON.stringify(o).slice(0, 200));
  check("970 leg4 disjoint note", /risk sets do not overlap/.test(notes(o)), notes(o));
  // ORACLE + FIX (note): trend over G1 (ends at 2), G2 events 5,8, G3
  // event 6 censored 9. Hand O−E = (0, 2/3, −2/3), scores 1,2,3 give
  // numerator −2/3 and variance 13/18, so chi² = (4/9)/(13/18) = 8/13.
  // The G1 pairs cannot be compared and the note must name them (base
  // left bare "—" P values).
  const trend = await run(
    "survival",
    subjects([[[1, 0], [2, 0]], [[5, 1], [8, 1]], [[6, 1], [9, 0]]]),
    { curveTest: "trend", correction: "none" } as never,
  );
  near("970 leg4 trend chi (early-ending group)", stat(trend, "Chi-square"), 8 / 13, 1e-9);
  check(
    "970 leg4 trend pairwise disjoint pairs named",
    /No comparison is possible for “G1” vs\. “G2”, “G1” vs\. “G3”/.test(notes(trend)),
    notes(trend),
  );
}

// ── Leg 5: ROUT on a mostly-identical column ────────────────────────────
// FIX: 19×10 + 11 — over 68% of residuals are 0, so RSDR = 0; the far
// point is infinitely many RSDR away and must flag, with the robust
// mean 10 reported (base skipped the column as "all alike", no flag).
{
  const o = await run("outliers", col("Y", [...Array(19).fill(10), 11]), { q: 1 } as never);
  near("970 leg5 ROUT 19x10+11 outliers", stat(o, "Outliers detected"), 1, 1e-12);
  check("970 leg5 ROUT 19x10+11 flags row 20", /Y row 20 \(value 11\)/.test(notes(o)), notes(o));
  const g = "error" in o ? undefined : o.outlierGroups?.[0];
  near("970 leg5 ROUT robust mean", g?.robustMean, 10, 1e-9);
  // FIX: 9×10 + 10.001 — same zero-RSDR threshold, scale-free.
  const tiny = await run("outliers", col("Y", [...Array(9).fill(10), 10.001]), { q: 1 } as never);
  near("970 leg5 ROUT 9x10+10.001 outliers", stat(tiny, "Outliers detected"), 1, 1e-12);
  // ORACLE: all alike — nothing flags, robust mean stands, not skipped.
  const flat = await run("outliers", col("Y", Array(10).fill(10)), { q: 1 } as never);
  near("970 leg5 ROUT all-alike outliers", stat(flat, "Outliers detected"), 0, 1e-12);
  check("970 leg5 ROUT all-alike not skipped", !/Skipped/.test(notes(flat)), notes(flat));
  // ORACLE: jittered column with a far point still flags exactly it.
  const jit = await run(
    "outliers",
    col("Y", [10, 10.01, 9.99, 10.02, 9.98, 10.01, 10, 9.99, 10.02, 15]),
    { q: 1 } as never,
  );
  near("970 leg5 ROUT jitter outliers", stat(jit, "Outliers detected"), 1, 1e-12);
  check("970 leg5 ROUT jitter flags row 10", /Y row 10 \(value 15\)/.test(notes(jit)), notes(jit));
}

// ── Leg 6: X = 0 kept; omitted points counted with reason ───────────────
// ORACLE: Michaelis-Menten exact data Vmax 100, Km 1 incl. X = 0 — the
// vehicle point is fitted and the note says so.
{
  const mm = [[0, 0], [0.5, 100 / 3], [1, 50], [2, 200 / 3], [4, 80], [8, 800 / 9]];
  const o = await run("nonlinear-regression", xy(mm), { model: "michaelis-menten" } as never);
  check("970 leg6 MM X=0 included note", /X = 0 \(vehicle\) point is included/.test(notes(o)), notes(o));
  const vmax = "error" in o ? undefined : o.coefficients?.find((c) => c.term === "Vmax")?.estimate;
  near("970 leg6 MM Vmax", vmax, 100, 1e-4);
  // FIX: hyperbola with an X < 0 point — omitted, counted, reason stated
  // (base dropped it silently); X = 0 stays.
  const hyp = await run("nonlinear-regression", xy([[-1, 5], [0, 0.4], [0.5, 32.9], [1, 50.6], [2, 66.1], [4, 80.5], [8, 88.4]]), { model: "hyperbola" } as never);
  check(
    "970 leg6 hyperbola omitted X<0 stated",
    /1 point was not fitted: 1 with X < 0 \(this curve needs X ≥ 0\)/.test(notes(hyp)),
    notes(hyp),
  );
  // FIX: semilog line (log X) with X = 0 and X < 0 — both omitted,
  // counted with the log-X reason.
  const semi = await run(
    "nonlinear-regression",
    xy([[0, 5], [-1, 4], [1, 1], [2, 2], [3, 3], [4, 4]]),
    { model: "semilog-line" } as never,
  );
  check(
    "970 leg6 semilog omitted X≤0 stated",
    /2 points were not fitted: 2 with X ≤ 0 \(this curve is fitted against log X/.test(notes(semi)),
    notes(semi),
  );
  // FIX: log-log line with Y ≤ 0 — omitted with the log-Y reason.
  const ll = await run(
    "nonlinear-regression",
    xy([[1, 1], [2, 2], [3, 0], [4, 4], [5, -1], [6, 6]]),
    { model: "log-log-line" } as never,
  );
  check(
    "970 leg6 log-log omitted Y≤0 stated",
    /2 points were not fitted: 2 with Y ≤ 0 \(this curve is fitted on log Y/.test(notes(ll)),
    notes(ll),
  );
}

// ── Leg 7: falling-curve plain-words direction ──────────────────────────
// FIX: exact falling 4PL (Bottom 0, Top 100, EC50 1, Hill −1) incl. the
// X = 0 vehicle point — the summary must say it falls from the Top
// plateau to the Bottom plateau (base: "runs between two plateaus,
// 0.03 and 99.98", direction unstated).
{
  const dose = [[0, 100], [0.01, 100 / 1.01], [0.1, 100 / 1.1], [1, 50], [10, 100 / 11], [100, 100 / 101]];
  const falling = await run("nonlinear-regression", xy(dose), { model: "sigmoidal-4pl-x" } as never);
  check(
    "970 leg7 falling summary direction",
    /falls from a plateau of .* to a plateau of .* as “X” increases/.test(summary(falling)),
    summary(falling),
  );
  check("970 leg7 falling X=0 not omitted", !/not fitted/.test(notes(falling)), notes(falling));
  const rising = await run(
    "nonlinear-regression",
    xy(dose.map(([x, y]) => [x, 100 - y])),
    { model: "sigmoidal-4pl-x" } as never,
  );
  check(
    "970 leg7 rising summary direction",
    /rises from a plateau of .* to a plateau of .* as “X” increases/.test(summary(rising)),
    summary(rising),
  );
  // The inhibitor parameterization carries a POSITIVE Hill slope on a
  // falling curve (100/(1+10^((x−LogIC50)·Hill))) — direction must
  // follow the curve's limits, not the slope's sign alone.
  const inhib = await run(
    "nonlinear-regression",
    xy(
      [-2, -1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2].map((x, i) => [
        x,
        100 / (1 + 10 ** (x * 1.5)) + [0.4, -0.3, 0.2, -0.5, 0.3, -0.2, 0.5, -0.4, 0.1][i],
      ]),
    ),
    { model: "inhibitor-4pl-normalized-logx" } as never,
  );
  check(
    "970 leg7 inhibitor-normalized falls 100 to 0",
    /falls from a plateau of 100 to a plateau of 0 as “X” increases/.test(summary(inhib)),
    summary(inhib),
  );
  // A non-sigmoid model has no plateaus or EC50 to name.
  const flat = await run("nonlinear-regression", xy([[0, 7], [1, 7], [2, 7], [3, 7]]), {
    model: "horizontal-line",
  } as never);
  check(
    "970 leg7 horizontal line claims no plateau/EC50",
    !/plateau|EC50/.test(summary(flat)),
    summary(flat),
  );
}

// ── Sweep 167 pins (UNRUN in the fix lane; gate owed) ────────────────────
{
  // RM combined-error Satterthwaite df at extremes: leg1 data scaled
  // by 1e160 / 1e-160 — groups LSD P equals the unscaled P and the CI
  // scales exactly (base: df NaN from ms² overflow/underflow).
  const baseRows = [
    [1, 2, 3, 4, 5, 6, 7, 9],
    [4, 5, 6, 8, 8, 9, 11, 12],
    [7, 9, 10, 11, 12, 13, 15, 16],
  ];
  for (const scale of [1e160, 1e-160, 1e140, 1e-140]) {
    const rm = table(
      ["Title", "A:Y1", "A:Y2", "A:Y3", "A:Y4", "B:Y1", "B:Y2", "B:Y3", "B:Y4"],
      baseRows.map((r, i) => [`r${i + 1}`, ...r.map((x) => x * scale)]),
      { groups: 2, replicates: 4 },
    );
    const o = await run("two-way-anova", rm, {
      design: "repeated-measures", posthoc: "lsd", posthocTarget: "groups", sphericity: true,
    } as never);
    const c = "error" in o ? undefined : o.comparisons?.[0];
    near(`167 RM groups LSD P at x${scale}`, c?.p, 0.010897238442273319, 1e-6);
    near(`167 RM groups LSD CI low at x${scale}`, c?.low != null ? c.low / scale : c?.low, -7.133809359878367, 1e-6);
    near(`167 RM groups LSD CI high at x${scale}`, c?.high != null ? c.high / scale : c?.high, -1.3661906401216326, 1e-6);
  }
  // Absolute IC50 conclusion: Bottom 20, Top 100, EC50 2 — halfway is
  // Y=60 at X=2 (the EC50); Y=50 absolute is at X=10/3 (the IC50),
  // which is not "50% of the way".
  const abs = await run(
    "nonlinear-regression",
    xy([0.1, 0.5, 1, 2, 4, 10, 20].map((x) => [x, 20 + 80 / (1 + x / 2)])),
    { model: "absolute-ic50-x" } as never,
  );
  check(
    "167 absolute-IC50 halfway sentence names EC50",
    /halfway between them when “X” is .*\(the EC50;/.test(summary(abs)),
    summary(abs),
  );
  check(
    "167 absolute-IC50 absolute sentence, no 50%-of-way IC50",
    /reaches 50 in absolute units .*\(the absolute IC50[;)]/.test(summary(abs)) && !summary(abs).includes("; )") &&
      !/50% of the way .*IC50/.test(summary(abs)),
    summary(abs),
  );
  // Wilcoxon one-sample note aggregation: tied small A (exact) beside
  // tied large B (normal approximation) — each named with its own.
  const mixed = await run(
    "one-sample-t",
    table(["Title", "A", "B"], [
      ...[1, 1, 2, 3].map((a, i) => ["", a, i < 2 ? 1 : 2]),
      ...Array.from({ length: 56 }, (_, i) => ["", null, i < 28 ? 1 : 2]),
    ]),
    { hypotheticalValue: 0, tails: "two-sided", gaussian: false } as never,
  );
  check(
    "167 one-sample wilcoxon note per-column aggregation",
    /“A” uses the exact conditional distribution/.test(notes(mixed)) &&
      /“B” uses the normal approximation/.test(notes(mixed)),
    notes(mixed),
  );
  // Survival pairwise note: 3 groups all tied at one event time —
  // risk sets overlap, so no disjointness claim; generic reason.
  if (repoReady) {
    const tied = await run(
      "survival",
      subjects([[[5, 1], [5, 1]], [[5, 1], [5, 1]], [[5, 1], [5, 1]]]),
      { curveTest: "logrank", correction: "none" } as never,
    );
    check(
      "167 survival tied pairwise note is not disjointness",
      !/risk sets do not overlap/.test(notes(tied)) && /variance of the comparison is zero/.test(notes(tied)),
      notes(tied),
    );
  }
}


// ── Sweep 170 pins (UNRUN in the fix lane; gate owed) ───────────────────
{
  // No debug logging left in the stats tree (runRepeatedMeasures
  // carried an unconditional console.log("DBG", …)).
  const statsDir = fileURLToPath(new URL("../../src/stats/", import.meta.url));
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? walk(`${dir}${e.name}/`) : e.name.endsWith(".ts") ? [`${dir}${e.name}`] : [],
    );
  const dbg = walk(statsDir).filter((f) => readFileSync(f, "utf8").includes('console.log("DBG"'));
  check("170 no console.log(\"DBG\") in src/stats", dbg.length === 0, dbg.join(", "));

  // Ordinary two-way post-hoc at ~1e154: the restored mse overflows
  // to Infinity (mseS finite, mseS x sc2 not) — the scaled path
  // must take over, as RM already did, instead of interpolating
  // Infinity into R. Comparisons come back finite.
  const huge = table(
    ["Title", "A:Y1", "A:Y2", "B:Y1", "B:Y2"],
    [
      ["r1", 1e154, -1e154, 1e154, -0.9e154],
      ["r2", 1.1e154, -0.9e154, 0.9e154, -1e154],
    ],
    { groups: 2, replicates: 2 },
  );
  const hugeOut = await run("two-way-anova", huge, {
    design: "ordinary", posthoc: "lsd", posthocTarget: "groups",
  } as never);
  const hugeComps = "error" in hugeOut ? undefined : hugeOut.comparisons;
  check(
    "170 ordinary two-way 1e154 post-hoc finite (scaled mse)",
    !!hugeComps?.length &&
      hugeComps.every(
        (c) =>
          c.p != null && Number.isFinite(c.p) && c.p >= 0 && c.p <= 1 &&
          c.diff != null && Number.isFinite(c.diff),
      ),
    "error" in hugeOut ? hugeOut.error : JSON.stringify(hugeComps),
  );
  // Summary cells cannot scale: a non-finite mse there must pass
  // null to runPosthoc (no comparisons), never interpolate
  // Infinity into R — pinned at the source, as no summary shape
  // reaches a non-finite mse with a finite scaled mse (the scaled
  // mse is a weighted average of var/sc2 <= 1 there).
  const twoWaySrc = readFileSync(
    fileURLToPath(new URL("../../src/stats/grouped/two-way-anova.ts", import.meta.url)),
    "utf8",
  );
  check(
    "170 summary-cell non-finite mse passes null, not Infinity",
    twoWaySrc.includes("Number.isFinite(v.mse)") &&
      twoWaySrc.includes("!Number.isFinite(v.mse)") &&
      // Sweep 173 D13: pin the exact zero/subnormal guard too, not
      // just any finiteness mention elsewhere in the file.
      twoWaySrc.includes("v.mse !== 0") &&
      twoWaySrc.includes("Math.abs(v.mse) >= 2.2250738585072014e-308"),
    "posthoc mse argument guard",
  );
  // Sweep 171: summary means/SDs ~1e-160 — the restored mse is
  // zero/subnormal, its standard errors underflow, and every
  // post-hoc comparison read P = 0. It passes null like the
  // non-finite case, so no comparisons come back.
  const tinySummary = table(
    ["Title", "A:Mean", "A:SD", "A:N", "B:Mean", "B:SD", "B:N"],
    [
      ["r1", 1e-160, 1e-160, 5, 2e-160, 1e-160, 5],
      ["r2", 3e-160, 1e-160, 5, 5e-160, 1e-160, 5],
    ],
    { groups: 2, replicates: 3, summary: "sd" } as never,
  );
  // The runner directly: runAnalysis refuses summary tables, but
  // the runner's summary path is the unit under test here.
  const tinyTable = readTable(tinySummary);
  const tinyOut = await runTwoWayAnova(
    tinyTable.columns,
    { design: "ordinary", posthoc: "lsd", posthocTarget: "groups" } as never,
    tinyTable.titles,
  );
  const tinyComps = "error" in tinyOut ? undefined : tinyOut.comparisons;
  // Sweep 173 D13: assert the documented marker specifically —
  // runPosthoc returns undefined comparisons (and no label) when the
  // mse passes null. The old pin passed vacuously for undefined,
  // an empty array, or any comparisons without P = 0.
  check(
    "171 summary two-way 1e-160 post-hoc has no P = 0 comparisons",
    !("error" in tinyOut) &&
      tinyComps === undefined &&
      tinyOut.comparisonsLabel === undefined,
    "error" in tinyOut ? tinyOut.error : JSON.stringify(tinyComps),
  );

  // Survival disjointness at 200k subjects in one group: the
  // Math.min/max spread threw RangeError; the memoized loop must
  // return the disjoint note instead. (Group 2 is censored before
  // group 1's first event, so no event time has both at risk and
  // the comparison variance is zero.)
  if (repoReady) {
    const big = await run(
      "survival",
      subjects([
        Array.from({ length: 200_000 }, (): [number, number] => [1, 1]),
        [[0.5, 0], [0.5, 0]],
      ]),
      { curveTest: "logrank", correction: "none" } as never,
    );
    check(
      "170 survival 200k-subject group disjoint, no RangeError",
      /risk sets do not overlap/.test(notes(big)),
      notes(big),
    );
  }
}

console.log(`\nseq970-oracles: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : !repoReady && process.env.TITER_ALLOW_WEBR_SKIP !== "1" ? 2 : 0);
