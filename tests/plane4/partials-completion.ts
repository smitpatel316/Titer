// Lane A partials completion (seq 365, 398, 399, 410, 181, 94) pins.
// Standalone: node --import tsx tests/plane4/partials-completion.ts
// Oracles are hand calculations from the fixtures below. Stacked on
// plane3/bar-xy-appearance (#152) + merges of #151/#148: every FIX case
// fails on that stack without this lane's src changes (and on bc400c17
// the new modules/options do not exist at all); DEFAULT cases pin that
// an ordinary graph draws exactly as before.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readTable } from "../../src/lib/dataset";
import { kaplanMeier } from "../../src/lib/kaplan-meier";
import { GRAPHS, newGraphOptions } from "../../src/views/graphs";
import { paintOf } from "../../src/views/graphs/plot-helpers";
import { addBindingCurve } from "../../src/views/graphs/binding-curve";
import { addGeneratedCurves } from "../../src/views/graphs/generated-curves";
import { applyAxisFrame } from "../../src/views/graphs/axis-frame";
import { recommendTests, visibleGuidanceQuestions } from "../../src/lib/guidance";
import { executeBuildGraph, type GraphJobDeps } from "../../src/store/mcp-graphs";
import { validateAnalysisParams } from "../../src/lib/project-file";
import type { GraphFigure } from "../../src/views/graphs";
import type { GraphOptions, TableData } from "../../src/store/types";
import type { AnalysisResult } from "../../src/stats/types";
import { runAnalysis } from "../../src/stats";
import { startR } from "../../src/stats/webr";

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
const close = (a: number | null | undefined, b: number, tol = 1e-9) =>
  a != null && Number.isFinite(a) && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));

type Trace = Record<string, unknown> & { type?: string; mode?: string; x?: unknown[]; y?: unknown[]; name?: string };

// Grouped fixture (as in plane3/bar-xy-appearance): A row0 values 10/20, B row0 30/40.
const groupedTable: TableData = {
  columns: ["Title", "A:Y1", "A:Y2", "B:Y1", "B:Y2"],
  rows: [
    ["r1", "10", "20", "30", "40"],
    ["r2", "20", "40", "60", "80"],
  ],
};
const groupedCols = readTable(groupedTable).columns;

// ── 365: nudging on grouped points that carry keys ──────────────────────────
{
  const opts = {
    ...newGraphOptions("grouped-scatter"),
    pointOffsets: { "A:Y1#0": { x: 0.25, y: 7 } },
  } as GraphOptions;
  const fig = GRAPHS["grouped-scatter"].build(groupedCols, opts, paintOf(opts, 2), undefined, "replicates");
  const pts = (fig.data as Trace[]).find((t) => t.mode === "markers" && t.name === "A")!;
  const plain = GRAPHS["grouped-scatter"].build(groupedCols, newGraphOptions("grouped-scatter"), paintOf(opts, 2), undefined, "replicates");
  const plainPts = (plain.data as Trace[]).find((t) => t.mode === "markers" && t.name === "A")!;
  const k = (plainPts.y as number[]).indexOf(10);
  check(
    "365 FIX grouped-scatter point A:Y1#0 moves by (dx slot, dy value)",
    k >= 0 && (pts.y as number[])[k] === 17 && Math.abs((pts.x as number[])[k] - ((plainPts.x as number[])[k] + 0.25)) < 1e-12,
    JSON.stringify(pts),
  );
  // Summary grouped-scatter: no individual points trace exists to nudge.
  const sum = GRAPHS["grouped-scatter"].build(groupedCols, opts, paintOf(opts, 2), undefined, "mean-sd-n");
  check("365 PIN summary grouped-scatter draws no points trace", !(sum.data as Trace[]).some((t) => t.mode === "markers" && t.name === "A"), JSON.stringify(sum.data));
  // Grouped-lines centers are computed means without keys: an offset
  // addressed at a replicate key must not move them.
  const lineOpts = { ...newGraphOptions("grouped-lines"), pointOffsets: { "A:Y1#0": { x: 9, y: 9 } } } as GraphOptions;
  const lines = GRAPHS["grouped-lines"].build(groupedCols, lineOpts, paintOf(lineOpts, 2), undefined, "replicates");
  const lineTrace = (lines.data as Trace[]).find((t) => t.name === "A")!;
  check("365 PIN grouped-lines centers (keyless) never move for a replicate offset", (lineTrace.y as unknown[]).includes(15), JSON.stringify(lineTrace.y));
}
{
  // Bars with points overlaid (grouped-bars-scatter): keyed overlay points move.
  const opts = {
    ...newGraphOptions("grouped-bars-scatter"),
    pointOffsets: { "B:Y2#1": { x: 0, y: -5 } },
  } as GraphOptions;
  const fig = GRAPHS["grouped-bars-scatter"].build(groupedCols, opts, paintOf(opts, 2), undefined, "replicates");
  const scatters = (fig.data as Trace[]).filter((t) => t.type === "scatter");
  const overlay = scatters[scatters.length - 1];
  check("365 FIX grouped-bars-scatter overlay point B:Y2#1 moves dy=-5 (80 -> 75)", !!(overlay?.y as unknown[])?.includes(75), JSON.stringify(scatters.map((s) => s.y)));
  // Horizontal bars: dx is along the value (X) axis, dy along categories (Y).
  const hopts = {
    ...newGraphOptions("grouped-hbars"),
    showPoints: true,
    pointOffsets: { "A:Y1#0": { x: 5, y: 0.2 } },
  } as GraphOptions;
  const hfig = GRAPHS["grouped-hbars"].build(groupedCols, hopts, paintOf(hopts, 2), undefined, "replicates");
  const hov = (hfig.data as Trace[]).find((t) => t.type === "scatter");
  check("365 FIX horizontal grouped-bars overlay: value 10 moves +5 along X", !!(hov?.x as unknown[])?.includes(15), JSON.stringify(hov?.x));
}
// MCP loud refusal: pointOffsets on a keyless graph type throws by name.
{
  const nodes = {
    t1: { id: "t1", type: "table", name: "T", parentId: null, tableType: "grouped", data: groupedTable },
  } as never;
  const state = { nodes, rootOrder: ["t1"], childOrder: {}, activeNodeId: "t1" } as never;
  const deps: GraphJobDeps = {
    getState: () => state,
    createGraph: () => "g1",
    updateGraph: () => undefined,
  } as GraphJobDeps;
  const job = (graph_type: string): never =>
    ({ job_id: "j", project_id: "p1", action: "build-graph", args: { table_id: "t1", graph_type, options: { pointOffsets: { "A:Y1#0": { x: 1, y: 1 } } } }, status: "queued" }) as never;
  let refused = "";
  try {
    executeBuildGraph(job("grouped-lines"), deps);
  } catch (e) {
    refused = String(e);
  }
  check("365 FIX MCP refuses pointOffsets on grouped-lines (no keys)", refused.includes("pointOffsets") && refused.includes("grouped-lines"), refused);
  let built = "";
  try {
    executeBuildGraph(job("grouped-scatter"), deps);
    built = "ok";
  } catch (e) {
    built = String(e);
  }
  check("365 MCP accepts pointOffsets on grouped-scatter", built === "ok", built);
}

// ── 399: fit-line style on binding and generated curves ─────────────────────
{
  const xyCols = readTable({
    columns: ["Title", "X", "Y", "Y2"],
    rows: [
      ["r1", "1", "50", "10"],
      ["r2", "10", "91", "19"],
    ],
  }).columns;
  const fit = {
    coefficients: [
      { term: "Bmax", estimate: 100 },
      { term: "Kd", estimate: 5 },
      { term: "NS", estimate: 1 },
      { term: "Background", estimate: 0 },
    ],
    stats: [{ label: "R squared", value: 0.99 }],
  } as unknown as AnalysisResult;
  const params = { model: "one-site-total-and-ns", y: "Y", y2: "Y2" } as never;
  const fig: GraphFigure = { data: [], layout: {} };
  addBindingCurve(fig, xyCols, newGraphOptions("xy-scatter"), fit, params, paintOf(newGraphOptions("xy-scatter"), 2));
  const total = (fig.data as Trace[])[0];
  const lineOf = (t: Trace) => t.line as Record<string, unknown>;
  check("399 DEFAULT binding total line is 1.5px, no dash key", lineOf(total).width === 1.5 && !("dash" in lineOf(total)), JSON.stringify(lineOf(total)));
  check("399 DEFAULT binding nonspecific branch stays dashed", lineOf((fig.data as Trace[])[1]).dash === "dash", JSON.stringify(lineOf((fig.data as Trace[])[1])));

  const styled = { ...newGraphOptions("xy-scatter"), fitWidth: 3, fitColor: "#123456", fitDash: "dot" } as GraphOptions;
  const fig2: GraphFigure = { data: [], layout: {} };
  addBindingCurve(fig2, xyCols, styled, fit, params, paintOf(styled, 2));
  const s0 = lineOf((fig2.data as Trace[])[0]);
  const s1 = lineOf((fig2.data as Trace[])[1]);
  check("399 FIX binding lines take fitWidth/fitColor/fitDash", s0.width === 3 && s0.color === "#123456" && s0.dash === "dot" && s1.width === 3 && s1.color === "#123456" && s1.dash === "dot", JSON.stringify([s0, s1]));
}
{
  const result = {
    generatedCurves: {
      x: [0, 1, 2],
      curves: [{ label: "f", y: [0, 1, 4], extra: { label: "f'", y: [0, 1, 2] } }],
    },
  } as unknown as AnalysisResult;
  const fig: GraphFigure = { data: [], layout: {} };
  addGeneratedCurves(fig, result, paintOf(newGraphOptions("xy-scatter"), 2), 0);
  const lineOf = (t: Trace) => t.line as Record<string, unknown>;
  check(
    "399 DEFAULT generated curves 1.5px; extra dashed",
    lineOf((fig.data as Trace[])[0]).width === 1.5 && !("dash" in lineOf((fig.data as Trace[])[0])) && lineOf((fig.data as Trace[])[1]).dash === "dash",
    JSON.stringify(fig.data),
  );
  const styled = { ...newGraphOptions("xy-scatter"), fitWidth: 2.5, fitColor: "#abcdef", fitDash: "dashdot" } as GraphOptions;
  const fig2: GraphFigure = { data: [], layout: {} };
  addGeneratedCurves(fig2, result, paintOf(styled, 2), 0, styled);
  const a = lineOf((fig2.data as Trace[])[0]);
  const b = lineOf((fig2.data as Trace[])[1]);
  check(
    "399 FIX generated main+extra take fitWidth/fitColor/fitDash",
    a.width === 2.5 && a.color === "#abcdef" && a.dash === "dashdot" && b.width === 2.5 && b.color === "#abcdef" && b.dash === "dashdot",
    JSON.stringify([a, b]),
  );
}

// ── 398: survival band color (built) + step position (pinned) ───────────────
{
  const cols = readTable({
    columns: ["Title", "Time", "G1"],
    rows: [
      ["s1", "1", "1"],
      ["s2", "2", "1"],
      ["s3", "3", "0"],
      ["s4", "4", "1"],
    ],
  }).columns;
  const opts = { ...newGraphOptions("survival"), survivalShowBand: true } as GraphOptions;
  const fig = GRAPHS["survival"].build(cols, opts, paintOf(opts, 1));
  const band = (fig.data as Trace[]).find((t) => t.fill === "tonexty")!;
  const seriesColor = paintOf(opts, 1).color("G1", 0);
  check("398 DEFAULT band fill is the series color at 0.2 opacity", band.fillcolor === `rgba(${parseInt(seriesColor.slice(1, 3), 16)},${parseInt(seriesColor.slice(3, 5), 16)},${parseInt(seriesColor.slice(5, 7), 16)},0.2)`, JSON.stringify(band.fillcolor));
  const colored = { ...opts, survivalBandColor: "#ff0000" } as GraphOptions;
  const fig2 = GRAPHS["survival"].build(cols, colored, paintOf(colored, 1));
  const band2 = (fig2.data as Trace[]).find((t) => t.fill === "tonexty")!;
  check("398 FIX band color overrides at the same opacity", band2.fillcolor === "rgba(255,0,0,0.2)", JSON.stringify(band2.fillcolor));
  // Step position PINNED (not built): the KM estimator is right-continuous
  // — S drops AT each event time — and Plotly's "hv" draws exactly that
  // (horizontal at the old S, vertical drop at t_i). "vh" would drop at the
  // previous time, misstating the estimator, so no step-position choice is
  // offered. Hand KM: events at 1,2,4 (censor at 3): S = 1, .75, .5, 0.
  const km = kaplanMeier([1, 2, 3, 4], [1, 1, 0, 1]);
  const curve = (fig.data as Trace[]).find((t) => t.name === "G1" && t.mode === "lines")!;
  const expT = km.t;
  const expS = km.s.map((v) => v * 100);
  check(
    "398 PIN step traces are hv and drop at the event times (right-continuous KM)",
    (curve.line as Record<string, unknown>).shape === "hv" && JSON.stringify(curve.x) === JSON.stringify(expT) && JSON.stringify(curve.y) === JSON.stringify(expS),
    JSON.stringify([curve.x, curve.y, (curve.line as Record<string, unknown>).shape]),
  );
}

// ── 410: origin/spine-crossing PINNED (attempted overlay workaround) ─────────
// Plotly axes carry side/anchor/overlaying/domain but no fractional
// placement of an overlaying axis's line (bundled plotly.min.js axis
// attribute definitions: side is top/bottom/left/right, anchor picks the
// axis it sits on — the line lands on a plot edge). The honest subset is
// #148's: full-span crossing lines in the crossed spine's look, edge
// spines retained. These pins lock that composition in.
{
  const mk = (layout: Record<string, unknown>): GraphFigure => ({ data: [], layout });
  const opts = { ...newGraphOptions("xy-scatter"), xOrigin: 0, yOrigin: 0 } as GraphOptions;
  const fig = mk({ xaxis: { type: "linear" }, yaxis: { type: "linear" } });
  applyAxisFrame(fig, opts);
  const shapes = (fig.layout.shapes as Record<string, unknown>[]) ?? [];
  const layout = fig.layout as Record<string, unknown>;
  check(
    "410 PIN origin lines draw full-span, no overlay axis emitted, edge spines retained",
    shapes.length === 2 &&
      shapes.some((s) => s.type === "line" && s.xref === "x" && s.x0 === 0 && s.x1 === 0) &&
      shapes.some((s) => s.type === "line" && s.yref === "y" && s.y0 === 0 && s.y1 === 0) &&
      layout.xaxis2 === undefined &&
      layout.yaxis2 === undefined &&
      (layout.xaxis as Record<string, unknown>).showline === undefined,
    JSON.stringify([shapes, layout.xaxis2]),
  );
  const logFig = mk({ xaxis: { type: "log" }, yaxis: { type: "linear" } });
  applyAxisFrame(logFig, opts);
  const logShapes = (logFig.layout.shapes as Record<string, unknown>[]) ?? [];
  check("410 PIN log X axis draws no vertical origin line (horizontal still does)", logShapes.length === 1 && logShapes[0].yref === "y", JSON.stringify(logShapes));
  const boxFig = mk({ xaxis: { type: "linear" }, yaxis: { type: "linear" } });
  applyAxisFrame(boxFig, { ...opts, frameStyle: "box" } as GraphOptions);
  check(
    "410 composition: box frame mirrors spines alongside origin lines",
    (boxFig.layout.xaxis as Record<string, unknown>).mirror === true && ((boxFig.layout.shapes as unknown[]) ?? []).length === 2,
    JSON.stringify(boxFig.layout),
  );
}

// ── 94: guidance contracts re-verified on this stack (verify-only) ───────────
{
  const two = recommendTests({ goal: "compare", outcome: "continuous", groups: 2, design: "independent", distribution: "gaussian" });
  check("94 gaussian two-group compare recommends compare-two-groups first", two[0]?.analysis === "compare-two-groups", JSON.stringify(two[0]));
  const cat = recommendTests({ goal: "compare", outcome: "categorical", groups: 2, design: "independent" });
  check("94 categorical outcome never gets a means test", !cat.some((r) => r.analysis === "compare-two-groups"), JSON.stringify(cat.map((r) => r.analysis)));
  // #155 D2 contract, re-verified: the distribution goal recommends
  // nothing until its groups answer exists (guidance.ts), then it does.
  check("94 distribution goal waits for its groups answer", recommendTests({ goal: "distribution" }).length === 0 && recommendTests({ goal: "distribution", groups: 1 }).length > 0, "");
  const vis = visibleGuidanceQuestions({ goal: "compare", outcome: "categorical" }).map((q) => q.id);
  check("94 categorical flow never asks distribution", !vis.includes("distribution"), JSON.stringify(vis));
}

// ── 181: multifactor Games-Howell (webR) ─────────────────────────────────────
// k=2 oracle: A=[1,2,3,4], B=[2,3,4,9]: diff -2, Welch |t| 1.1881770515720091,
// df 4.0046189376443415; the k=2 studentized-range P is the two-sided Welch-t
// P = 0.3004189689727086 (independent pure-Python incomplete-beta, self-checked
// against t-table values 0->1, df1 t1->0.5, df10 t2.228139->0.05).
await startR(fileURLToPath(new URL("../../node_modules/webr/dist/", import.meta.url)));
type MfOutcome = {
  error?: string;
  comparisons?: { group1: string; group2: string; diff: number | null; p: number | null }[];
  comparisonsLabel?: string;
};
const runMF = runAnalysis as unknown as (t: string, d: TableData, p: never) => Promise<MfOutcome>;
const mfTable = (rows: (string | null)[][]): TableData => ({ columns: ["Title", "Y", "F"], rows });
const mfParams = (extra: Record<string, unknown>) => ({ response: "Y", factors: ["F"], posthocTerm: "F", ...extra }) as never;
{
  const two = await runMF("multifactor-anova", mfTable([
    [null, "1", "A"], [null, "2", "A"], [null, "3", "A"], [null, "4", "A"],
    [null, "2", "B"], [null, "3", "B"], [null, "4", "B"], [null, "9", "B"],
  ]), mfParams({ posthoc: "games-howell" }));
  const ab = two.comparisons?.find((c) => c.group1 === "A" && c.group2 === "B");
  // Tolerance 1e-6: R ptukey quadrature vs the exact k=2 t identity (2.6e-7 here).
  check("181 FIX multifactor Games-Howell k=2 P equals the hand Welch-t oracle", !!ab && close(ab.diff, -2) && close(ab.p, 0.3004189689727086, 1e-6), JSON.stringify(ab));
  check("181 FIX multifactor GH label names Games-Howell", (two.comparisonsLabel ?? "").includes("Games-Howell"), two.comparisonsLabel ?? "");

  // Sweep 129: the Welch df must survive extreme magnitudes — va²/vb²
  // overflow at Y×1e120 and underflow at Y×1e-120, blanking P as NaN
  // (the scaled-cells rescue does not engage: the raw MSE is finite).
  // P is scale-invariant, so both read the unscaled oracle above.
  for (const factor of [1e120, 1e-120]) {
    const scaled = await runMF("multifactor-anova", mfTable([
      [null, String(1 * factor), "A"], [null, String(2 * factor), "A"],
      [null, String(3 * factor), "A"], [null, String(4 * factor), "A"],
      [null, String(2 * factor), "B"], [null, String(3 * factor), "B"],
      [null, String(4 * factor), "B"], [null, String(9 * factor), "B"],
    ]), mfParams({ posthoc: "games-howell" }));
    const pair = scaled.comparisons?.find((c) => c.group1 === "A" && c.group2 === "B");
    check(
      `sweep129 multifactor GH P at Y×${factor} equals the unscaled oracle`,
      !!pair && close(pair.p, 0.3004189689727086, 1e-6),
      JSON.stringify(scaled.error ?? pair),
    );
  }

  const three = await runMF("multifactor-anova", mfTable([
    [null, "1", "A"], [null, "2", "A"], [null, "3", "A"], [null, "4", "A"],
    [null, "2", "B"], [null, "3", "B"], [null, "4", "B"], [null, "9", "B"],
    [null, "10", "C"], [null, "12", "C"],
  ]), mfParams({ posthoc: "games-howell" }));
  check(
    "181 FIX n=2 cell still computes (Welch df carries it); all 3 pairs present, P in (0,1)",
    !three.error && three.comparisons?.length === 3 && three.comparisons.every((c) => c.p != null && c.p > 0 && c.p < 1),
    JSON.stringify(three.error ?? three.comparisons),
  );

  const single = await runMF("multifactor-anova", mfTable([
    [null, "1", "A"], [null, "2", "A"], [null, "3", "A"], [null, "4", "A"], [null, "10", "C"],
  ]), mfParams({ posthoc: "games-howell" }));
  check("181 PIN n=1 compared cell refused by name", (single.error ?? "").includes("2 values or more that vary"), single.error ?? "");
  const flat = await runMF("multifactor-anova", mfTable([
    [null, "1", "A"], [null, "2", "A"], [null, "3", "A"], [null, "5", "B"], [null, "5", "B"],
  ]), mfParams({ posthoc: "games-howell" }));
  check("181 PIN identical (zero-scatter) compared cell refused by name", (flat.error ?? "").includes("2 values or more that vary"), flat.error ?? "");

  const v = validateAnalysisParams("multifactor-anova", { response: "Y", factors: ["F"], posthoc: "games-howell" } as never);
  check("181 FIX params validation accepts multifactor games-howell", !("error" in v), JSON.stringify(v));
  const schema = JSON.parse(readFileSync(new URL("../../src-tauri/src/analysis-params-schema.json", import.meta.url), "utf8")) as Record<
    string,
    { params?: { name: string; enum?: string[] }[] }
  >;
  const mfEnum = schema["multifactor-anova"]?.params?.find((p) => p.name === "posthoc")?.enum ?? [];
  check("181 FIX schema lists games-howell in the multifactor posthoc enum", mfEnum.includes("games-howell"), JSON.stringify(mfEnum));
}

console.log(`\nplane4/partials-completion: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
