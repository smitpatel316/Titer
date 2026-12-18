/// <reference types="node" />
// Round 28 lane C fallthrough (seq940 follow-on held items): Cumming
// multi-group estimation panels (shared-control / adjacent, one seeded
// difference slot per non-first group) and the log-difference /
// paired-ratio bootstrap modes.
//
// Run: `node --import tsx tests/plane28/cumming-log-ratio.ts`
//
// Independent derivation (not this kernel's own output): a Python
// transcription of the seeded stream (SplitMix64-seeded xoshiro256**
// over bigint, unbiased bounded draws; its first five u64s and first
// ten genIndex(10) draws reproduce the seq-940 stream pins exactly),
// Efron BCa with the two-sample / paired jackknife acceleration and
// type-6 quantiles, normal quantiles from statistics.NormalDist.
// Estimates were also checked in closed form at 50-digit precision
// (Decimal ln/exp): log-difference mean for A6/B6 below is
// -0.28171273838610819929… and the paired geometric-mean ratio for
// PA/PB is 1.11001673522571771336…. The Python endpoints are asserted
// here to 1e-9 relative (TS and Python normal quantiles differ only
// in the last ulps); the seeded determinism itself is asserted exact
// (two calls, same seed, identical distributions). Panel direction is
// reference − group, the linked t test's direction (first − second),
// so panel 0 of a Cumming panel is the seq-940 two-group result.
import { ok, strictEqual, throws, deepStrictEqual } from "node:assert/strict";
import {
  cummingBootstrapPanels,
  estimationBootstrap,
} from "../../src/stats/estimation-bootstrap";
import type { Column } from "../../src/lib/dataset";
import { GRAPHS, newGraphOptions } from "../../src/views/graphs";
import { paintOf } from "../../src/views/graphs/plot-helpers";
import { addEstimationPlot } from "../../src/views/graphs/estimation-plot";

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
};
const close = (actual: number, expected: number, tol = 1e-9) =>
  Math.abs(actual - expected) <= tol * Math.max(1, Math.abs(expected));

const A6 = [10, 11, 12, 13, 14, 15];
const B6 = [14, 15, 16, 17, 18, 19];
const C6 = [16, 17, 18, 19, 20, 21];
const PA = [10, 12, 11, 14, 13];
const PB = [9, 10, 12, 11, 12];

// --- Kernel: log-difference bootstrap (known answers vs Python). ---
check("log-difference BCa/percentile/median match the independent derivation", () => {
  const bca = estimationBootstrap(A6, B6, { method: "bca", reps: 2000, seed: 940, scale: "log" });
  strictEqual(bca.estimate, -0.28171273838610755);
  ok(close(bca.low, -0.4302249190224344), `log BCa low ${bca.low}`);
  ok(close(bca.high, -0.15524516451019757), `log BCa high ${bca.high}`);
  ok(close(bca.z0 ?? Number.NaN, -0.03259193669666307), `log BCa z0 ${bca.z0}`);
  ok(close(bca.acceleration ?? Number.NaN, -0.003572092567633056), `log BCa accel ${bca.acceleration}`);
  strictEqual(bca.scale, "log");
  strictEqual(bca.statistic, "difference");
  const pct = estimationBootstrap(A6, B6, { method: "percentile", reps: 2000, seed: 940, scale: "log" });
  ok(close(pct.low, -0.4248396572168625), `log pct low ${pct.low}`);
  ok(close(pct.high, -0.14918473728484424), `log pct high ${pct.high}`);
  const med = estimationBootstrap(A6, B6, {
    method: "bca",
    effect: "median",
    reps: 2000,
    seed: 940,
    scale: "log",
  });
  ok(close(med.estimate, -0.2779730295232299), `log median est ${med.estimate}`);
  ok(close(med.low, -0.49247648509779385), `log median low ${med.low}`);
  ok(close(med.high, -0.1012621320557372), `log median high ${med.high}`);
  // Seeded determinism is exact.
  const again = estimationBootstrap(A6, B6, { method: "bca", reps: 2000, seed: 940, scale: "log" });
  deepStrictEqual(again.distribution, bca.distribution);
});

// --- Kernel: paired-ratio bootstrap (known answers vs Python). ---
check("paired-ratio BCa/percentile/median match the independent derivation", () => {
  const bca = estimationBootstrap(PA, PB, {
    paired: true,
    method: "bca",
    reps: 2000,
    seed: 940,
    statistic: "ratio",
  });
  ok(close(bca.estimate, 1.1100167352257175, 1e-12), `ratio est ${bca.estimate}`);
  ok(close(bca.low, 0.9849876445157968), `ratio BCa low ${bca.low}`);
  ok(close(bca.high, 1.1947488928221968), `ratio BCa high ${bca.high}`);
  ok(close(bca.z0 ?? Number.NaN, -0.08658674787384586), `ratio z0 ${bca.z0}`);
  ok(close(bca.acceleration ?? Number.NaN, -0.04591159826713719), `ratio accel ${bca.acceleration}`);
  strictEqual(bca.scale, "log"); // a ratio implies the log scale
  strictEqual(bca.statistic, "ratio");
  ok(bca.low > 0 && bca.high > 0, "ratio CI stays positive");
  const pct = estimationBootstrap(PA, PB, {
    paired: true,
    method: "percentile",
    reps: 2000,
    seed: 940,
    statistic: "ratio",
  });
  ok(close(pct.low, 1.0002660620879609), `ratio pct low ${pct.low}`);
  ok(close(pct.high, 1.209812693149333), `ratio pct high ${pct.high}`);
  const med = estimationBootstrap(PA, PB, {
    paired: true,
    method: "bca",
    effect: "median",
    reps: 2000,
    seed: 940,
    statistic: "ratio",
  });
  ok(close(med.estimate, 1.1111111111111112, 1e-12), `ratio median est ${med.estimate}`);
  ok(close(med.low, 0.9166666666666667), `ratio median low ${med.low}`);
  ok(close(med.high, 1.1999999999999997), `ratio median high ${med.high}`);
});

// --- Kernel: Cumming multi-group panels. ---
check("shared-control Cumming panels: seeds, pins, panel 0 is the two-group result", () => {
  const groups = [
    { name: "Control", values: A6 },
    { name: "Drug A", values: B6 },
    { name: "Drug B", values: C6 },
  ];
  const panels = cummingBootstrapPanels(groups, { method: "bca", reps: 2000, seed: 940 });
  strictEqual(panels.length, 2);
  strictEqual(panels[0].control, "Control");
  strictEqual(panels[0].group, "Drug A");
  strictEqual(panels[1].group, "Drug B");
  strictEqual(panels[0].result.seed, 940);
  strictEqual(panels[1].result.seed, 941);
  // Panel 0 is bit-identical to the seq-940 two-group bootstrap.
  const two = estimationBootstrap(A6, B6, { method: "bca", reps: 2000, seed: 940 });
  strictEqual(panels[0].result.estimate, two.estimate);
  strictEqual(panels[0].result.low, two.low);
  strictEqual(panels[0].result.high, two.high);
  deepStrictEqual(panels[0].result.distribution, two.distribution);
  // Panel 1 vs the independent Python derivation (A6 − C6, seed 941).
  strictEqual(panels[1].result.estimate, -6);
  ok(close(panels[1].result.low, -8.000000000000002), `sharedC low ${panels[1].result.low}`);
  ok(close(panels[1].result.high, -4.166666666666666), `sharedC high ${panels[1].result.high}`);
  const pct = cummingBootstrapPanels(groups, { method: "percentile", reps: 2000, seed: 940 });
  ok(close(pct[1].result.low, -7.999999999999998), `sharedC pct low ${pct[1].result.low}`);
  ok(close(pct[1].result.high, -4.000000000000002), `sharedC pct high ${pct[1].result.high}`);
});

check("adjacent Cumming panels pair each group with its predecessor", () => {
  const groups = [
    { name: "Control", values: A6 },
    { name: "Drug A", values: B6 },
    { name: "Drug B", values: C6 },
  ];
  const panels = cummingBootstrapPanels(groups, { method: "bca", reps: 2000, seed: 940, layout: "adjacent" });
  strictEqual(panels[1].control, "Drug A");
  strictEqual(panels[1].group, "Drug B");
  strictEqual(panels[1].result.estimate, -2); // Drug A − Drug B
  ok(close(panels[1].result.low, -4.166666666666666), `adj low ${panels[1].result.low}`);
  ok(close(panels[1].result.high, -0.33333333333333215), `adj high ${panels[1].result.high}`);
  // Log-scale Cumming panel vs Python (A6 − C6 on logs, seed 941). Its
  // BCa endpoints agree only to ~2e-4, not 1e-9: one replicate whose
  // resampled log-sum ties the estimate in exact arithmetic lands on
  // opposite sides of it under JS vs Python logarithm rounding, flipping
  // propLess by 1/2000 (z0 −0.0376 here vs −0.0389 in Python; the streams
  // are identical, verified draw by draw). That tie-flip scale is the
  // honest cross-language tolerance for this panel.
  const logPanels = cummingBootstrapPanels(groups, {
    method: "bca",
    reps: 2000,
    seed: 940,
    scale: "log",
  });
  ok(close(logPanels[1].result.estimate, -0.3972372684794321), `logC est ${logPanels[1].result.estimate}`);
  ok(Math.abs(logPanels[1].result.low - -0.5396235736942412) < 1e-3, `logC low ${logPanels[1].result.low}`);
  ok(Math.abs(logPanels[1].result.high - -0.2686506083619568) < 1e-3, `logC high ${logPanels[1].result.high}`);
});

check("kernel validation: log/ratio need values above 0; panels need two groups", () => {
  throws(() => estimationBootstrap([1, 0, 3], [1, 2, 3], { scale: "log" }), /needs values above 0/);
  throws(() => estimationBootstrap([1, -2, 3], [1, 2, 3], { scale: "log" }), /needs values above 0/);
  throws(
    () => estimationBootstrap([1, 0, 3], [1, 2, 3], { paired: true, statistic: "ratio" }),
    /needs values above 0/,
  );
  throws(() => cummingBootstrapPanels([{ name: "Only", values: A6 }]), /at least two groups/);
  // The raw path is bit-identical to seq 940's pins.
  const raw = estimationBootstrap(A6, B6, { method: "bca", reps: 2000, seed: 940 });
  strictEqual(raw.low, -6.166666666666668);
  strictEqual(raw.high, -2.333333333333332);
  strictEqual(raw.scale, "raw");
  strictEqual(raw.statistic, "difference");
});

// --- Graph integration. ---
type Trace = {
  type?: string;
  mode?: string;
  name?: string;
  x?: number[];
  y?: (number | null)[];
  side?: string;
  yaxis?: string;
  text?: string[];
  error_y?: { array?: number[]; arrayminus?: number[] };
};
const col = (name: string, values: number[]): Column => ({
  name,
  cells: values.map(String),
  byRow: [...values],
  values,
  rows: values.map((_, i) => i),
});
const notesOf = (fig: { layout: Record<string, unknown> }): string[] =>
  ((fig.layout.annotations as { text?: string }[] | undefined) ?? []).map((a) => a.text ?? "");
const diamondsAt = (fig: { data: unknown[] }, x: number): Trace[] =>
  (fig.data as Trace[]).filter((t) => t.mode === "markers" && t.x?.[0] === x && t.name !== undefined);

check("Cumming shared-control graph: one slot per non-control group, seeded whiskers", () => {
  const options = { ...newGraphOptions("estimation-plot"), estimationMethod: "bca" as const, estimationReps: 2000, estimationSeed: 940 };
  strictEqual(options.estimationLayout, "shared-control");
  const columns = [col("Control", A6), col("Drug A", B6), col("Drug B", C6)];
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
  const halves = traces.filter((t) => t.type === "violin" && t.side === "positive");
  deepStrictEqual(halves.map((t) => t.x?.[0]), [3, 4]);
  const xaxis = fig.layout.xaxis as { ticktext?: string[]; range?: [number, number] };
  ok(xaxis.ticktext?.includes("Control − Drug A"), "shared slot for Drug A");
  ok(xaxis.ticktext?.includes("Control − Drug B"), "shared slot for Drug B");
  deepStrictEqual(xaxis.range, [-0.5, 4.5]);
  const panels = cummingBootstrapPanels(
    [
      { name: "Control", values: A6 },
      { name: "Drug A", values: B6 },
      { name: "Drug B", values: C6 },
    ],
    { method: "bca", reps: 2000, seed: 940 },
  );
  panels.forEach((p, i) => {
    const d = diamondsAt(fig, 3 + i)[0];
    strictEqual(d?.y?.[0], p.result.estimate);
    strictEqual((d?.y?.[0] ?? Number.NaN) + (d?.error_y?.array?.[0] ?? Number.NaN), p.result.high);
    strictEqual((d?.y?.[0] ?? Number.NaN) - (d?.error_y?.arrayminus?.[0] ?? Number.NaN), p.result.low);
  });
  const notes = notesOf(fig as never);
  ok(notes.some((n) => n.includes("Cumming panels") && n.includes("seed 941")), `Cumming note names both seeds: ${notes}`);
  ok(!notes.some((n) => n.includes("not drawn yet")), "the held note is gone once drawn");
});

check("Cumming adjacent graph slots read predecessor minus group", () => {
  const options = {
    ...newGraphOptions("estimation-plot"),
    estimationMethod: "bca" as const,
    estimationLayout: "adjacent" as const,
    estimationReps: 2000,
    estimationSeed: 940,
  };
  const columns = [col("Control", A6), col("Drug A", B6), col("Drug B", C6)];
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
  const xaxis = fig.layout.xaxis as { ticktext?: string[] };
  ok(xaxis.ticktext?.includes("Drug A − Drug B"), "adjacent slot label");
  strictEqual(diamondsAt(fig, 4)[0]?.y?.[0], -2);
  ok(notesOf(fig as never).some((n) => n.includes("adjacent")), "note names the adjacent layout");
});

check("log-difference graph: raw points logged, bootstrap whiskers on the ln scale", () => {
  const options = { ...newGraphOptions("estimation-plot"), estimationMethod: "bca" as const, estimationReps: 2000, estimationSeed: 940 };
  const columns = [col("Control", A6), col("Drug A", B6)];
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
      difference: { mode: "log-difference", estimate: -0.28, low: -0.43, high: -0.15, label: "Difference of log means" },
    },
    paintOf(options, 2),
    options,
  );
  const traces = fig.data as Trace[];
  const raw = traces.find((t) => t.type === "scatter"); // first scatter is the first raw group (points jitter in x)
  strictEqual(raw?.y?.[0], Math.log(10)); // raw points are drawn as logs, not double-logged violin values
  const r = estimationBootstrap(A6, B6, { method: "bca", reps: 2000, seed: 940, scale: "log" });
  const d = diamondsAt(fig, 2)[0];
  strictEqual(d?.y?.[0], r.estimate);
  strictEqual((d?.y?.[0] ?? Number.NaN) + (d?.error_y?.array?.[0] ?? Number.NaN), r.high);
  ok(traces.some((t) => t.type === "violin" && t.side === "positive" && t.x?.[0] === 2), "log half-violin at the slot");
  ok(notesOf(fig as never).some((n) => n.includes("natural logarithms")), "note says the bootstrap ran on the logs");
});

check("log bootstrap with a value at or under 0 falls back to the t interval, loudly", () => {
  const options = { ...newGraphOptions("estimation-plot"), estimationMethod: "bca" as const };
  const columns = [col("Control", [0, 2, 3]), col("Drug A", [2, 3, 4])];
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
      difference: { mode: "log-difference", estimate: Math.log(2), low: Math.log(1.2), high: Math.log(3.4), label: "Difference of log means" },
    },
    paintOf(options, 2),
    options,
  );
  const traces = fig.data as Trace[];
  ok(!traces.some((t) => t.side === "positive"), "no half-violin from a refused bootstrap");
  const d = diamondsAt(fig, 2)[0];
  strictEqual(d?.y?.[0], Math.log(2)); // the t interval stands
  ok(notesOf(fig as never).some((n) => n.includes("could not be drawn") && n.includes("above 0")), `fallback reason on figure: ${notesOf(fig as never)}`);
});

check("paired-ratio graph: ratio bootstrap on the right log axis against 1", () => {
  const options = { ...newGraphOptions("estimation-plot"), estimationMethod: "bca" as const, estimationReps: 2000, estimationSeed: 940 };
  const columns = [col("Baseline", PA), col("Week 2", PB)];
  const fig = GRAPHS["estimation-plot"].build(columns, options, paintOf(options, 2));
  addEstimationPlot(
    fig,
    columns,
    {
      testType: "compare-two-groups",
      subtitle: "Ratio paired t test",
      stats: [],
      groups: [],
      notes: "",
      difference: { mode: "ratio", estimate: 1.11, low: 0.9, high: 1.3, label: "Geometric mean ratio" },
    },
    paintOf(options, 2),
    options,
  );
  const traces = fig.data as Trace[];
  const half = traces.find((t) => t.type === "violin" && t.side === "positive");
  strictEqual(half?.yaxis, "y2");
  const r = estimationBootstrap(PA, PB, { paired: true, method: "bca", reps: 2000, seed: 940, statistic: "ratio" });
  const d = diamondsAt(fig, 2)[0];
  strictEqual(d?.yaxis, "y2");
  strictEqual(d?.y?.[0], r.estimate);
  strictEqual((d?.y?.[0] ?? Number.NaN) - (d?.error_y?.arrayminus?.[0] ?? Number.NaN), r.low);
  const shapes = fig.layout.shapes as { y0?: number; yref?: string }[];
  ok(shapes?.some((s) => s.y0 === 1 && s.yref === "y2"), "reference line at 1 on y2");
  ok(notesOf(fig as never).some((n) => n.includes("resamples pairs")), "note names pair resampling");
});

check("paired Cumming respects common rows; the t default still draws one slot", () => {
  const options = { ...newGraphOptions("estimation-plot"), estimationMethod: "percentile" as const, estimationReps: 500, estimationSeed: 940 };
  const sparse = (name: string, entries: [number, number][]): Column => {
    const byRow: (number | null)[] = [];
    for (const [r, v] of entries) byRow[r] = v;
    return {
      name,
      cells: [],
      byRow,
      values: entries.map(([, v]) => v),
      rows: entries.map(([r]) => r),
    };
  };
  const columns = [
    sparse("Baseline", [[0, 10], [1, 12], [2, 11], [3, 14], [4, 13]]),
    sparse("Week 2", [[0, 9], [1, 10], [3, 11], [4, 12]]), // row 2 missing
    sparse("Week 3", [[0, 8], [1, 11], [2, 12], [3, 10], [4, 11]]),
  ];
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
      difference: { mode: "difference", estimate: 1.2, low: -0.5, high: 2.9, label: "Mean of differences", paired: true },
    },
    paintOf(options, 2),
    options,
  );
  // Common rows are 0,1,3,4: Baseline mean of common rows minus Week 3's.
  const expectEst = (10 + 12 + 14 + 13) / 4 - (8 + 11 + 10 + 11) / 4;
  strictEqual(diamondsAt(fig, 4)[0]?.y?.[0], expectEst);

  const tOptions = newGraphOptions("estimation-plot");
  const tColumns = [col("Control", A6), col("Drug A", B6), col("Drug B", C6)];
  const tFig = GRAPHS["estimation-plot"].build(tColumns, tOptions, paintOf(tOptions, 2));
  addEstimationPlot(
    tFig,
    tColumns,
    {
      testType: "compare-two-groups",
      subtitle: "Unpaired t test",
      stats: [],
      groups: [],
      notes: "",
      difference: { mode: "difference", estimate: -4, low: -6.1, high: -1.9, label: "Difference between means" },
    },
    paintOf(tOptions, 2),
    tOptions,
  );
  ok(!(tFig.data as Trace[]).some((t) => t.side === "positive"), "t default: no bootstrap panels");
  strictEqual(diamondsAt(tFig, 3)[0]?.y?.[0], -4);
  ok(!((tFig.layout.xaxis as { ticktext?: string[] }).ticktext ?? []).some((t) => t.includes("−")), "t default: single slot only");
});

console.log(`\nplane28 cumming-log-ratio: ${passed} checks passed`);
