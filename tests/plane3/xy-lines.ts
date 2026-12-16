/// <reference types="node" />
// Lane C — XY lines/envelopes/styles (seq 366 envelopes, 367 connecting
// lines, 368 mixed styles + before-after completeness, 371 decimation).
// Standalone per-lane file: run `node --import tsx tests/plane3/xy-lines.ts`.
// Pins FAIL on base bc400c17, PASS on head. Ordinary results bit-identical:
// every new option is absent by default and changes nothing then.
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { readTable } from "../../src/lib/dataset";
import { parseProjectText, serializeProjectFile, type ProjectFilePayload } from "../../src/lib/project-file";
import type { GraphOptions, TableData } from "../../src/store/types";
import { GRAPHS, newGraphOptions } from "../../src/views/graphs";
import { exportShapeCount, paintOf, vectorTraces, withoutDenseNote, DENSE_NOTE_NAME } from "../../src/views/graphs/plot-helpers";
import { plotColumns } from "../../src/views/graphs";

let passed = 0;
const check = (name: string, fn: () => void) => {
  try {
    fn();
    passed++;
    console.log(`ok - ${name}`);
  } catch (err) {
    console.error(`not ok - ${name}: ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  }
};

type Trace = Record<string, any>;

// ── 366: xy-area shaded envelope ──────────────────────────────────────────
// Summary XY table: A mean 5±10/−2 at X=1, 7±4/−3 at X=2 (mean-plus-minus).
const summaryXY = (): TableData => ({
  columns: ["Title", "X", "A:Mean", "A:+error", "A:−error"],
  rows: [
    [null, "1", "5", "10", "2"],
    [null, "2", "7", "4", "3"],
  ],
  groups: 1,
  replicates: 3,
  summaryFormat: "mean-plus-minus",
});

check("366: xy-area with errorStyle band draws the envelope, no whiskers", () => {
  const ds = readTable(summaryXY());
  const options = { ...newGraphOptions("xy-area"), errorStyle: "band" as const };
  const fig = GRAPHS["xy-area"].build(ds.columns, options, paintOf(options, 1), ds.titles, "mean-plus-minus");
  const traces = fig.data as Trace[];
  const band = traces.find((t) => t.fill === "toself");
  ok(band, "a toself envelope trace exists");
  // hi forward (5+10, 7+4), lo back (7−3, 5−2): same stats as the whiskers.
  deepStrictEqual(band.y, [15, 11, 4, 3]);
  deepStrictEqual(band.x, [1, 2, 2, 1]);
  const area = traces.find((t) => t.fill === "tozeroy")!;
  strictEqual(area.error_y, undefined, "no whiskers under the band");
  strictEqual(band.showlegend, false);
});

check("366: xy-area without band is unchanged (whiskers, no envelope)", () => {
  const ds = readTable(summaryXY());
  const options = newGraphOptions("xy-area");
  const fig = GRAPHS["xy-area"].build(ds.columns, options, paintOf(options, 1), ds.titles, "mean-plus-minus");
  const traces = fig.data as Trace[];
  ok(!traces.some((t) => t.fill === "toself"), "no envelope by default");
  const area = traces.find((t) => t.fill === "tozeroy")!;
  deepStrictEqual(area.error_y.array, [10, 4]);
  deepStrictEqual(area.error_y.arrayminus, [2, 3]);
});

check("366: the envelope survives vectorTraces (export parity)", () => {
  const ds = readTable(summaryXY());
  const options = { ...newGraphOptions("xy-area"), errorStyle: "band" as const };
  const fig = GRAPHS["xy-area"].build(ds.columns, options, paintOf(options, 1), ds.titles, "mean-plus-minus");
  const exported = vectorTraces(fig.data) as Trace[];
  const band = exported.find((t) => t.fill === "toself")!;
  deepStrictEqual(band.y, [15, 11, 4, 3]);
});

// ── 367: connecting lines — gaps and per-series width ─────────────────────
const gapXY = (): TableData => ({
  columns: ["Title", "X", "A", "B"],
  rows: [
    ["r1", "3", "30", "300"],
    ["r2", "1", "10", "100"],
    ["r3", "2", "", "200"],
    ["r4", "4", "40", "400"],
  ],
});

check("367: by default a data gap breaks the connecting line", () => {
  const ds = readTable(gapXY());
  const options = { ...newGraphOptions("xy-scatter"), xyStyle: "points+line" as const };
  const fig = GRAPHS["xy-scatter"].build(ds.columns, options, paintOf(options, 2), ds.titles);
  const a = (fig.data as Trace[]).find((t) => t.name === "A")!;
  strictEqual(a.connectgaps, undefined, "Plotly default (break) untouched");
  // The blank-Y row (X=2) reaches the trace as a missing entry, so the
  // default break actually breaks there (Low#319).
  deepStrictEqual(a.x, [1, 2, 3, 4]);
  deepStrictEqual(a.y, [10, null, 30, 40]);
});

check("367: connectGaps joins across the gap, in X order", () => {
  const ds = readTable(gapXY());
  const options = { ...newGraphOptions("xy-scatter"), xyStyle: "points+line" as const, connectGaps: true };
  const fig = GRAPHS["xy-scatter"].build(ds.columns, options, paintOf(options, 2), ds.titles);
  const a = (fig.data as Trace[]).find((t) => t.name === "A")!;
  strictEqual(a.connectgaps, true);
  // Same gap entry, joined across by the flag (Low#319).
  deepStrictEqual(a.x, [1, 2, 3, 4]);
  deepStrictEqual(a.y, [10, null, 30, 40]);
  const dumped = vectorTraces(fig.data) as Trace[];
  strictEqual(dumped.find((t) => t.name === "A")!.connectgaps, true, "export keeps the join");
});

check("367: a series' own line width wins over the graph's", () => {
  const options = {
    ...newGraphOptions("xy-scatter"),
    series: { A: { lineWidth: 4.5 } },
  } as GraphOptions;
  const paint = paintOf(options, 2);
  strictEqual(paint.line("A", 0).width, 4.5);
  strictEqual(paint.line("B", 1).width, options.lineWidth);
});

// ── 368: mixed styles per series ──────────────────────────────────────────
check("368: per-series xyStyle mixes points, line and both in one graph", () => {
  const ds = readTable(gapXY());
  const options = {
    ...newGraphOptions("xy-scatter"),
    xyStyle: "points+line" as const,
    series: { A: { xyStyle: "line" as const }, B: { xyStyle: "points" as const } },
  } as GraphOptions;
  const fig = GRAPHS["xy-scatter"].build(ds.columns, options, paintOf(options, 2), ds.titles);
  const traces = fig.data as Trace[];
  const a = traces.find((t) => t.name === "A")!;
  const b = traces.find((t) => t.name === "B")!;
  strictEqual(a.mode, "lines");
  strictEqual(a.marker, undefined);
  strictEqual(b.mode, "markers");
  strictEqual(b.line, undefined);
  // The line-only series is drawn in X order (its line follows the trend);
  // its gap at X=2 reaches the trace as a missing entry (Low#319, as 367).
  deepStrictEqual(a.x, [1, 2, 3, 4]);
  deepStrictEqual(a.y, [10, null, 30, 40]);
});

check("368: before-after plots a subject with a single value as a point", () => {
  const ds = readTable({
    columns: ["Title", "Before", "After"],
    rows: [
      ["both", "1", "2"],
      ["before-only", "5", ""],
      ["after-only", "", "7"],
      ["neither", "", ""],
    ],
  });
  const options = newGraphOptions("before-after");
  const fig = GRAPHS["before-after"].build(ds.columns, options, paintOf(options, 2), ds.titles);
  const traces = (fig.data as Trace[]).filter((t) => t.mode?.includes("markers") && t.x.length > 0);
  const allX = traces.flatMap((t) => t.x);
  const allY = traces.flatMap((t) => t.y);
  // before-only (x=0,y=5) and after-only (x=1,y=7) points are plotted;
  // the pair keeps its connecting line.
  ok(allY.includes(5) && allX[allY.indexOf(5)] === 0, "before-only point drawn");
  ok(allY.includes(7) && allX[allY.indexOf(7)] === 1, "after-only point drawn");
  const pair = traces.find((t) => t.y.length === 2)!;
  deepStrictEqual(pair.y, [1, 2]);
  const single = traces.filter((t) => t.y.length === 1);
  ok(single.every((t) => t.mode === "markers"), "singletons carry no line");
});

// ── 371: user-visible screen decimation, full data in export ─────────────
const denseXY = (n: number): TableData => ({
  columns: ["Title", "X", "A"],
  rows: Array.from({ length: n }, (_, i) => [null, String(i), String(i % 97)]),
});

check("371: screenPointCap thins screen points only; export restores all", () => {
  const n = 6000;
  const ds = readTable(denseXY(n));
  const options = {
    ...newGraphOptions("xy-scatter"),
    xyStyle: "points+line" as const,
    screenPointCap: 1000,
  } as GraphOptions;
  const fig = GRAPHS["xy-scatter"].build(ds.columns, options, paintOf(options, 1), ds.titles);
  const traces = fig.data as Trace[];
  const markers = traces.filter((t) => t.mode?.includes("markers"));
  const screenPoints = markers.reduce((s, t) => s + t.x.length, 0);
  ok(screenPoints <= 1000, `screen shows ${screenPoints} of ${n}`);
  // The line still holds every value (one path, drawn whole).
  const line = traces.find((t) => t.mode === "lines")!;
  strictEqual(line.x.length, n);
  // The thinning is said on the figure, tagged screen-only.
  const notes = (fig.layout.annotations ?? []) as Trace[];
  ok(notes.some((a) => a.name === DENSE_NOTE_NAME), "loud named cap on screen");
  const stripped = withoutDenseNote(fig.layout) as Trace;
  strictEqual((stripped.annotations as Trace[] | undefined)?.some((a) => a.name === DENSE_NOTE_NAME), false);
  // Export: every point is back, mode and line included.
  const exported = vectorTraces(fig.data) as Trace[];
  const full = exported.reduce((s, t) => s + (t.mode?.includes("markers") ? t.x.length : 0), 0);
  strictEqual(full, n);
  const restored = exported.find((t) => t.mode?.includes("markers"))!;
  strictEqual(restored.mode, "lines+markers");
  strictEqual(restored.line?.width, options.lineWidth);
});

check("371 attack: decimated trace with error bars exports as ONE full trace", () => {
  // Replicated XY summarized+mean errors would need summary plumbing; the
  // summary-format table gives each X a mean±error directly.
  const rows = Array.from({ length: 600 }, (_, i) => [null, String(i), String(i % 50), "2", "1"]);
  const ds = readTable({
    columns: ["Title", "X", "A:Mean", "A:+error", "A:−error"],
    rows,
    groups: 1,
    replicates: 3,
    summaryFormat: "mean-plus-minus",
  } as TableData);
  const options = {
    ...newGraphOptions("xy-scatter"),
    xyStyle: "points+line" as const,
    xyReplicates: "mean" as const,
    screenPointCap: 100,
  } as GraphOptions;
  const fig = GRAPHS["xy-scatter"].build(ds.columns, options, paintOf(options, 1), ds.titles, "mean-plus-minus");
  const exported = vectorTraces(fig.data) as Trace[];
  strictEqual(exported.length, 1, "no duplicated line/error siblings at export");
  strictEqual(exported[0].x.length, 600);
  deepStrictEqual(exported[0].error_y.array, Array(600).fill(2));
  // The shape census counts the restored trace once, at full size:
  // 600 points + 600 upper + 600 lower error lengths.
  strictEqual(exportShapeCount(fig.data), 1800);
});

check("371 attack: bubble cap restores every point at export, note screen-only", () => {
  const rows = Array.from({ length: 6001 }, (_, i) => [`S${i}`, String(i), String(i % 97), "10"]);
  const table = readTable({ columns: ["Title", "H", "W", "N"], rows } as TableData);
  const options = { ...newGraphOptions("bubble-plot"), xVariable: "H", yVariable: "W", bubbleSizeVariable: "N" };
  const cols = plotColumns(table, "bubble-plot", options, "multiple");
  const fig = GRAPHS["bubble-plot"].build(cols, options, paintOf(options, 1), table.titles);
  const screen = (fig.data as Trace[])[0];
  ok(screen.x.length <= 5000, `screen thinned to ${screen.x.length}`);
  const exported = vectorTraces(fig.data) as Trace[];
  strictEqual(exported[0].x.length, 6001);
  const notes = (fig.layout.annotations ?? []) as Trace[];
  ok(notes.some((a) => a.name === DENSE_NOTE_NAME && /Bubble plot point cap/.test(String(a.text))), "loud on screen");
});

check("368 attack: grouped before-after also plots singletons", () => {
  const ds = readTable({
    columns: ["Title", "A:Y1", "A:Y2", "B:Y1", "B:Y2"],
    rows: [
      ["both", "1", "2", "3", "4"],
      ["a-only", "5", "", "", ""],
      ["b-only", "", "", "9", ""],
    ],
    groups: 2,
    replicates: 2,
  } as TableData);
  const options = newGraphOptions("grouped-before-after");
  const fig = GRAPHS["grouped-before-after"].build(ds.columns, options, paintOf(options, 2), ds.titles);
  const ys = (fig.data as Trace[]).flatMap((t) => (t.mode?.includes("markers") ? t.y : []));
  ok(ys.includes(5), "grouped singleton A plotted");
  ok(ys.includes(9), "grouped singleton B plotted");
});

check("371: without a cap, ordinary results are bit-identical (no meta)", () => {
  const ds = readTable(denseXY(50));
  const options = newGraphOptions("xy-scatter");
  const fig = GRAPHS["xy-scatter"].build(ds.columns, options, paintOf(options, 1), ds.titles);
  ok(!(fig.data as Trace[]).some((t) => t.meta?.denseFullPoints), "no decimation bookkeeping");
});

// ── Persistence: new options round-trip a saved file ──────────────────────
check("persistence: connectGaps, screenPointCap and series lineWidth/xyStyle round-trip", () => {
  const payload = {
    nodes: {
      t1: { id: "t1", type: "table", name: "XY", parentId: null, tableType: "xy", data: denseXY(3) },
      g1: {
        id: "g1",
        type: "graph",
        name: "Scatter",
        parentId: "t1",
        graphType: "xy-scatter",
        graphOptions: {
          connectGaps: true,
          screenPointCap: 1000,
          series: { A: { lineWidth: 4.5, xyStyle: "line" } },
        },
      },
    },
    rootOrder: ["t1"],
    childOrder: { t1: ["g1"] },
    activeNodeId: "g1",
  } as unknown as ProjectFilePayload;
  const parsed = parseProjectText(serializeProjectFile(payload));
  ok(!("error" in parsed), JSON.stringify(parsed));
  if ("error" in parsed) return;
  const graph = Object.values(parsed.project.nodes).find((n: any) => n.type === "graph") as any;
  strictEqual(graph.graphOptions.connectGaps, true);
  strictEqual(graph.graphOptions.screenPointCap, 1000);
  strictEqual(graph.graphOptions.series.A.lineWidth, 4.5);
  strictEqual(graph.graphOptions.series.A.xyStyle, "line");
});

check("persistence: an out-of-range series lineWidth clamps, junk drops", () => {
  const payload = {
    nodes: {
      t1: { id: "t1", type: "table", name: "XY", parentId: null, tableType: "xy", data: denseXY(3) },
      g1: {
        id: "g1",
        type: "graph",
        name: "Scatter",
        parentId: "t1",
        graphType: "xy-scatter",
        graphOptions: { series: { A: { lineWidth: 99 }, B: { lineWidth: "fat", xyStyle: "wiggly" } } },
      },
    },
    rootOrder: ["t1"],
    childOrder: { t1: ["g1"] },
    activeNodeId: "g1",
  } as unknown as ProjectFilePayload;
  const parsed = parseProjectText(serializeProjectFile(payload));
  ok(!("error" in parsed), JSON.stringify(parsed));
  if ("error" in parsed) return;
  const graph = Object.values(parsed.project.nodes).find((n: any) => n.type === "graph") as any;
  strictEqual(graph.graphOptions.series.A.lineWidth, 6, "clamped to the lineWidth limit");
  strictEqual(graph.graphOptions.series.B, undefined, "junk series style dropped whole");
});

console.log(`\n${passed} passed`);
