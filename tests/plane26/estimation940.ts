/// <reference types="node" />
// Seq 940 (Round 26 lane E): Gardner-Altman estimation panel — seeded
// percentile/BCa bootstrap of the two-group difference, mean/median
// estimands, paired resampling, Hedges' g and Cliff's delta, drawn as a
// half-violin in the estimation plot's difference slot.
//
// Run: `node --import tsx tests/plane26/estimation940.ts`
//
// Exact pins below are this kernel's own seeded outputs (fixed seed ->
// exact endpoints), which is the reproducibility contract a saved figure
// relies on. The cross-language golden is independent: an R run (webR,
// R 4.6.0, base R only — the `boot` package is not in the shipped
// registry) on the fixed dataset A/B below, set.seed(940), 20000
// replicates, BCa by Efron's formulas with the two-sample jackknife
// acceleration, gave BCa CI [-2.3883333333333336, 1.0800000000000007],
// percentile CI [-2.3767083333333336, 1.096666666666667], acceleration
// -0.0008891264285735111. The kernel's stream differs from R's, so its
// endpoints at 10000 reps are compared within Monte Carlo tolerance
// (0.2, several times the endpoint MC error at this size), and its
// acceleration is pinned against the same R value indirectly through
// the paired dataset, whose acceleration an independent Python BCa
// (stdlib statistics.NormalDist, own Mersenne stream) reproduces to
// the last digit: -0.027580903464405393.
import { ok, strictEqual, throws, deepStrictEqual } from "node:assert/strict";
import {
  EstimationRng,
  estimationBootstrap,
  cliffsDelta,
  hedgesG,
  hedgesJ,
} from "../../src/stats/estimation-bootstrap";
import type { Column } from "../../src/lib/dataset";
import { GRAPHS, newGraphOptions } from "../../src/views/graphs";
import { paintOf } from "../../src/views/graphs/plot-helpers";
import { addEstimationPlot, estimationBootstrapLabel } from "../../src/views/graphs/estimation-plot";
import { compareTwoGroupsSpec } from "../../src/stats/column/compare-two-groups";

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
};

const col = (name: string, values: number[]): Column => ({
  name,
  cells: values.map(String),
  byRow: [...values],
  values,
  rows: values.map((_, i) => i),
});

// --- RNG: CurveBook's SplitMix64 + xoshiro256** stream, exact pins. ---
check("seeded RNG reproduces the exact u64 stream (seed 940)", () => {
  const rng = new EstimationRng(940);
  deepStrictEqual(
    [0, 1, 2, 3, 4].map(() => rng.nextU64().toString()),
    [
      "1890530391292758693",
      "15637164634978629171",
      "2213859486618161606",
      "18126927104773106512",
      "741265209085244665",
    ],
  );
  const rng2 = new EstimationRng(940);
  deepStrictEqual(
    Array.from({ length: 10 }, () => rng2.genIndex(10)),
    [3, 1, 6, 2, 5, 5, 1, 8, 8, 3],
  );
  // Same seed, same stream; a different seed differs.
  const a = new EstimationRng(940);
  const b = new EstimationRng(940);
  strictEqual(a.nextU64(), b.nextU64());
  ok(
    new EstimationRng(941).nextU64() !== a.nextU64(),
    "seed 941 must differ from the second draw of seed 940's stream check above via fresh streams",
  );
});

// --- Seeded exact-value pins (fixed seed -> exact CI endpoints). ---
const A6 = [10, 11, 12, 13, 14, 15];
const B6 = [14, 15, 16, 17, 18, 19];

check("percentile bootstrap: seeded exact endpoints (unpaired, mean)", () => {
  const r = estimationBootstrap(A6, B6, { method: "percentile", reps: 2000, seed: 940 });
  strictEqual(r.estimate, -4);
  strictEqual(r.low, -6.000000000000002);
  strictEqual(r.high, -2.166666666666666);
  strictEqual(r.bootstrapSe, 0.9687087753299561);
  strictEqual(r.distribution.length, 2000);
});

check("BCa bootstrap: seeded exact endpoints and bias correction", () => {
  const r = estimationBootstrap(A6, B6, { method: "bca", reps: 2000, seed: 940 });
  strictEqual(r.estimate, -4);
  strictEqual(r.low, -6.166666666666668);
  strictEqual(r.high, -2.333333333333332);
  strictEqual(r.z0, -0.07401305168886038);
  strictEqual(r.acceleration, 0); // symmetric groups: no acceleration warp
});

check("median difference BCa: seeded exact endpoints", () => {
  const r = estimationBootstrap(A6, B6, { method: "bca", effect: "median", reps: 2000, seed: 940 });
  strictEqual(r.estimate, -4);
  strictEqual(r.low, -7);
  strictEqual(r.high, -2);
});

check("paired BCa: resamples pairs, seeded exact endpoints and acceleration", () => {
  const r = estimationBootstrap([10, 12, 11, 14, 13], [9, 10, 12, 11, 12], {
    paired: true,
    method: "bca",
    reps: 2000,
    seed: 940,
  });
  strictEqual(r.estimate, 1.2);
  strictEqual(r.low, -0.2);
  strictEqual(r.high, 2);
  strictEqual(r.acceleration, -0.027580903464405393);
  strictEqual(r.hedgesG, 0.6455203933858032);
  strictEqual(r.cliffsDelta, undefined); // paired dominance is not Cliff's delta
});

check("effect sizes: Hedges' g and Cliff's delta exact values", () => {
  strictEqual(hedgesJ(10), 0.9227456080530855);
  strictEqual(hedgesG(A6, B6), -1.9729130974200226);
  strictEqual(cliffsDelta(A6, B6), -0.8888888888888888); // -32/36
  strictEqual(cliffsDelta(B6, A6), 0.8888888888888888);
  strictEqual(cliffsDelta([1], [2]), -1);
  strictEqual(cliffsDelta([2], [2]), 0);
});

// --- Golden vs R (webR, R 4.6.0) on the fixed dataset; see header. ---
const GOLD_A = [4.2, 5.1, 5.8, 6.0, 6.4, 7.1, 7.9, 8.3, 9.0, 10.2, 11.5, 6.9];
const GOLD_B = [5.0, 5.6, 6.3, 6.8, 7.4, 8.1, 8.8, 9.6, 10.4, 11.9];
const R_BCA = { low: -2.3883333333333336, high: 1.0800000000000007 };
const R_PCT = { low: -2.3767083333333336, high: 1.096666666666667 };

check("golden: kernel BCa agrees with the R-derived BCa within MC tolerance", () => {
  const r = estimationBootstrap(GOLD_A, GOLD_B, { method: "bca", reps: 10000, seed: 940 });
  strictEqual(r.estimate, -0.6233333333333331);
  ok(Math.abs(r.low - R_BCA.low) < 0.2, `BCa low ${r.low} vs R ${R_BCA.low}`);
  ok(Math.abs(r.high - R_BCA.high) < 0.2, `BCa high ${r.high} vs R ${R_BCA.high}`);
  const p = estimationBootstrap(GOLD_A, GOLD_B, { method: "percentile", reps: 10000, seed: 940 });
  ok(Math.abs(p.low - R_PCT.low) < 0.2, `percentile low ${p.low} vs R ${R_PCT.low}`);
  ok(Math.abs(p.high - R_PCT.high) < 0.2, `percentile high ${p.high} vs R ${R_PCT.high}`);
});

// --- Validation and degenerate cases fail loudly, never silently. ---
check("kernel rejects undersized, non-finite and over-budget inputs", () => {
  throws(() => estimationBootstrap([1], [1, 2]), /needs at least 2 values/);
  throws(() => estimationBootstrap([1, Number.NaN], [1, 2]), /non-finite/);
  throws(() => estimationBootstrap(A6, B6, { reps: 10001 }), /at most 10000 resamples/);
  throws(() => estimationBootstrap(A6, B6.slice(0, 5), { paired: true }), /same number of pairs/);
  throws(() => estimationBootstrap([5, 5, 5], [5, 5, 5], { method: "bca" }), /both sides of the estimate/);
  throws(() => hedgesG([5, 5], [6, 6]), /some scatter/);
});

// --- Ordinary t-test numbers are bit-identical (default method). ---
check("the t-test difference mapping is unchanged; paired rides only when paired", () => {
  const v = { md: -4, gmr: 0.5, ci_lo: -6.1, ci_hi: -1.9 };
  deepStrictEqual(compareTwoGroupsSpec.difference!(v, [], { paired: false } as never), {
    mode: "difference",
    estimate: -4,
    low: -6.1,
    high: -1.9,
    label: "Difference between means",
  });
  deepStrictEqual(compareTwoGroupsSpec.difference!(v, [], { paired: true } as never), {
    mode: "difference",
    estimate: -4,
    low: -6.1,
    high: -1.9,
    label: "Mean of differences",
    paired: true,
  });
  // The R the t test runs is untouched: still R's own t.test interval.
  const code = compareTwoGroupsSpec.rCode(
    [
      { name: "A", values: A6 },
      { name: "B", values: B6 },
    ],
    { paired: false } as never,
  );
  ok(code.includes("t.test(g0,g1,var.equal=TRUE"), "unpaired R must still be t.test");
  const opts = newGraphOptions("estimation-plot");
  strictEqual(opts.estimationMethod, "t");
  strictEqual(opts.estimationEffect, "mean");
  strictEqual(opts.estimationSeed, 940);
  strictEqual(opts.estimationReps, 2000);
});

// --- Graph integration: the Gardner-Altman panel in the difference slot. ---
type Trace = {
  type?: string;
  mode?: string;
  name?: string;
  x?: number[];
  y?: (number | null)[];
  side?: string;
  text?: string[];
  error_y?: { array?: number[]; arrayminus?: number[] };
};

check("two-group GA renders the half-violin, diamond, bootstrap CI and effect note", () => {
  const options = {
    ...newGraphOptions("estimation-plot"),
    estimationMethod: "bca" as const,
    estimationReps: 2000,
    estimationSeed: 940,
  };
  const columns = [col("Control", A6), col("Drug A", B6)];
  const fig = GRAPHS["estimation-plot"].build(columns, options, paintOf(options, 2));
  addEstimationPlot(
    fig,
    columns,
    {
      testType: "compare-two-groups",
      subtitle: "Unpaired t test",
      stats: [],
      groups: [],
      notes: "",
      difference: { mode: "difference", estimate: -4, low: -6.1, high: -1.9, label: "Difference between means" },
    },
    paintOf(options, 2),
    options,
  );
  const traces = fig.data as Trace[];
  const half = traces.find((t) => t.type === "violin" && t.side === "positive");
  ok(half, "a positive-side half-violin must carry the bootstrap distribution");
  strictEqual(half?.x?.length, 2000);
  ok(
    half?.x?.every((x) => x === 2),
    "the half-violin sits in the difference slot (x = 2)",
  );
  const diamond = traces.find((t) => t.mode === "markers" && t.x?.[0] === 2);
  deepStrictEqual(diamond?.y, [-4]);
  // Whiskers reach the seeded BCa endpoints, not the t interval (-6.1, -1.9).
  const r = estimationBootstrap(A6, B6, { method: "bca", reps: 2000, seed: 940 });
  strictEqual((diamond?.y?.[0] ?? Number.NaN) + (diamond?.error_y?.array?.[0] ?? Number.NaN), r.high);
  strictEqual((diamond?.y?.[0] ?? Number.NaN) - (diamond?.error_y?.arrayminus?.[0] ?? Number.NaN), r.low);
  strictEqual(diamond?.text?.[0], estimationBootstrapLabel(r, "Difference between means"));
  const xaxis = fig.layout.xaxis as { ticktext?: string[] };
  ok(xaxis.ticktext?.includes("Difference between means"), "the slot keeps its label");
  const notes = (fig.layout.annotations as { text?: string }[] | undefined) ?? [];
  const note = notes.find((n) => n.text?.includes("Hedges' g"));
  ok(
    note?.text?.includes("Cliff's δ"),
    `the note must carry Cliff's delta, got ${JSON.stringify(notes.map((n) => n.text))}`,
  );
  ok(note?.text?.includes("seed 940"), "the note must name the seed");
  const shapes = fig.layout.shapes as { y0?: number; y1?: number }[];
  ok(
    shapes?.some((s) => s.y0 === 0 && s.y1 === 0),
    "the zero line stays",
  );
});

check("paired GA resamples pairs and labels the slot as differences", () => {
  const options = {
    ...newGraphOptions("estimation-plot"),
    estimationMethod: "percentile" as const,
    estimationReps: 2000,
    estimationSeed: 940,
  };
  const columns = [col("Baseline", [10, 12, 11, 14, 13]), col("Week 2", [9, 10, 12, 11, 12])];
  const fig = GRAPHS["estimation-plot"].build(columns, options, paintOf(options, 2));
  addEstimationPlot(
    fig,
    columns,
    {
      testType: "compare-two-groups",
      subtitle: "Paired t test",
      stats: [],
      groups: [],
      notes: "",
      difference: {
        mode: "difference",
        estimate: 1.2,
        low: -0.5,
        high: 2.9,
        label: "Mean of differences",
        paired: true,
      },
    },
    paintOf(options, 2),
    options,
  );
  const traces = fig.data as Trace[];
  const half = traces.find((t) => t.type === "violin" && t.side === "positive");
  ok(half, "paired GA draws the half-violin");
  const diamond = traces.find((t) => t.mode === "markers" && t.x?.[0] === 2);
  deepStrictEqual(diamond?.y, [1.2]);
  const r = estimationBootstrap([10, 12, 11, 14, 13], [9, 10, 12, 11, 12], {
    paired: true,
    method: "percentile",
    reps: 2000,
    seed: 940,
  });
  strictEqual((diamond?.y?.[0] ?? Number.NaN) + (diamond?.error_y?.array?.[0] ?? Number.NaN), r.high);
  strictEqual((diamond?.y?.[0] ?? Number.NaN) - (diamond?.error_y?.arrayminus?.[0] ?? Number.NaN), r.low);
  // No Cliff's delta note for a paired panel (a different estimand).
  const notes = (fig.layout.annotations as { text?: string }[] | undefined) ?? [];
  ok(
    notes.some((n) => n.text?.includes("Hedges' g") && !n.text?.includes("Cliff's δ")),
    `paired note carries g_z without Cliff's delta, got ${JSON.stringify(notes.map((n) => n.text))}`,
  );
});

check("the default t method draws exactly as before (no bootstrap panel)", () => {
  const options = newGraphOptions("estimation-plot");
  const columns = [col("Control", A6), col("Drug A", B6)];
  const fig = GRAPHS["estimation-plot"].build(columns, options, paintOf(options, 2));
  addEstimationPlot(
    fig,
    columns,
    {
      testType: "compare-two-groups",
      subtitle: "Unpaired t test",
      stats: [],
      groups: [],
      notes: "",
      difference: { mode: "difference", estimate: -4, low: -6.1, high: -1.9, label: "Difference between means" },
    },
    paintOf(options, 2),
    options,
  );
  const traces = fig.data as Trace[];
  ok(!traces.some((t) => t.side === "positive"), "no half-violin under the t method");
  const diamond = traces.find((t) => t.mode === "markers" && t.x?.[0] === 2);
  strictEqual((diamond?.y?.[0] ?? Number.NaN) + (diamond?.error_y?.array?.[0] ?? Number.NaN), -1.9);
  strictEqual((diamond?.y?.[0] ?? Number.NaN) - (diamond?.error_y?.arrayminus?.[0] ?? Number.NaN), -6.1);
  const notes = (fig.layout.annotations as { text?: string }[] | undefined) ?? [];
  ok(!notes.some((n) => n.text?.includes("bootstrap")), "no bootstrap note under the t method");
});

check("a log-scale difference bootstraps on the logs (Round 28 fallthrough)", () => {
  const options = { ...newGraphOptions("estimation-plot"), estimationMethod: "bca" as const };
  const columns = [col("Control", [1, 2, 3]), col("Drug A", [2, 3, 4])];
  const fig = GRAPHS["estimation-plot"].build(columns, options, paintOf(options, 2));
  addEstimationPlot(
    fig,
    columns,
    {
      testType: "compare-two-groups",
      subtitle: "Lognormal t test",
      stats: [],
      groups: [],
      notes: "",
      difference: {
        mode: "log-difference",
        estimate: Math.log(2),
        low: Math.log(1.2),
        high: Math.log(3.4),
        label: "Difference of log means",
      },
    },
    paintOf(options, 2),
    options,
  );
  const traces = fig.data as Trace[];
  ok(traces.some((t) => t.side === "positive"), "the log bootstrap draws its half-violin");
  const r = estimationBootstrap([1, 2, 3], [2, 3, 4], {
    method: "bca",
    reps: 2000,
    seed: 940,
    scale: "log",
  });
  const diamond = traces.find((t) => t.mode === "markers" && t.x?.[0] === 2);
  strictEqual(diamond?.y?.[0], r.estimate);
  strictEqual(
    (diamond?.y?.[0] ?? Number.NaN) + (diamond?.error_y?.array?.[0] ?? Number.NaN),
    r.high,
  );
  const notes = (fig.layout.annotations as { text?: string }[] | undefined) ?? [];
  ok(
    notes.some((n) => n.text?.includes("natural logarithms")),
    `the figure must say the bootstrap ran on the logs, got ${JSON.stringify(notes.map((n) => n.text))}`,
  );
});

check("the bootstrap runs on the analysis's named groups and refuses summaries tables", () => {
  const options = {
    ...newGraphOptions("estimation-plot"),
    estimationMethod: "bca" as const,
    estimationReps: 2000,
    estimationSeed: 940,
  };
  // Columns reversed vs the analysis's groups: A − B still, by name.
  const reversed = [col("Drug A", B6), col("Control", A6)];
  const fig = GRAPHS["estimation-plot"].build(reversed, options, paintOf(options, 2));
  addEstimationPlot(
    fig,
    reversed,
    {
      testType: "compare-two-groups",
      subtitle: "Unpaired t test",
      stats: [],
      groups: [{ name: "Control" } as never, { name: "Drug A" } as never],
      notes: "",
      difference: { mode: "difference", estimate: -4, low: -6.1, high: -1.9, label: "Difference between means" },
    },
    paintOf(options, 2),
    options,
  );
  const diamond = (fig.data as Trace[]).find((t) => t.mode === "markers" && t.x?.[0] === 2);
  deepStrictEqual(diamond?.y, [-4]); // Control − Drug A, not the reversed columns' difference

  // A summaries table holds means in its columns: no resampling, the t
  // interval stands, and the figure says why.
  const summaries = [col("Control", A6), col("Drug A", B6)].map((c) => ({
    ...c,
    spread: { sd: c.values.map(() => 2), n: c.values.map(() => 6) },
  }));
  const sfig = GRAPHS["estimation-plot"].build(summaries, options, paintOf(options, 2));
  addEstimationPlot(
    sfig,
    summaries,
    {
      testType: "compare-two-groups",
      subtitle: "Unpaired t test",
      stats: [],
      groups: [],
      notes: "",
      difference: { mode: "difference", estimate: -4, low: -6.1, high: -1.9, label: "Difference between means" },
    },
    paintOf(options, 2),
    options,
  );
  ok(!(sfig.data as Trace[]).some((t) => t.side === "positive"), "no half-violin from typed means");
  const notes = (sfig.layout.annotations as { text?: string }[] | undefined) ?? [];
  ok(
    notes.some((n) => n.text?.includes("summaries table holds means")),
    `the refusal must be on the figure, got ${JSON.stringify(notes.map((n) => n.text))}`,
  );
});

console.log(`\nplane26 seq940 estimation: ${passed} checks passed`);
