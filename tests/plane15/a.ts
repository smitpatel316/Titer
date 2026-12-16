/// <reference types="node" />
// Round 15 Lane A pins (graphs/export remainder after #242): seeds
// Low#335 (PR154 r4938168593, MCP vs stored geometry — conflicting #240 /
// #242 verdicts re-verified on 63e5e290: the MCP surface rejects <8px on
// add AND update, so the thread's silent-clamp scenario no longer exists;
// pinned here at the update path the thread names) and Low#319 spaghetti
// sub-scope (PR153 r4938033386; normal branch fixed by open #242, cited
// not redone — the single-strand blank case is fixed here, the
// multi-strand assignment stays undecided and PIN-STILL documents it),
// plus the next unclaimed PR151–154 cluster rows Low#304/#305/#306/#307/
// #309–#318/#336, re-verified against current main (all already fixed
// there by sweeps/#218/#228-staging — pinned as controls, not re-fixed).
// Standalone: node --import tsx tests/plane15/a.ts
// FIX checks fail on base, PASS on head; CONTROL/PIN-STILL pass on both.
// test:plane15 wiring into `npm test` is deferred to the drain (Atlas).
import { readFileSync } from "node:fs";
import { deepStrictEqual, ok, strictEqual, throws } from "node:assert/strict";
import { readTable } from "../../src/lib/dataset";
import type { GraphOptions, TableData } from "../../src/store/types";
import { GRAPHS, newGraphOptions } from "../../src/views/graphs";
import { normalizeRotationDeg } from "../../src/lib/layout-objects";
import { paintOf, pointsOverAxes } from "../../src/views/graphs/plot-helpers";
import { densify } from "../../src/views/graphs/dense-points";
import { atRiskLogTicks } from "../../src/views/graphs/survival";
import { withoutSeriesXyStyle, xyScatter } from "../../src/views/graphs/xy-scatter";
import { executeAddDrawingObject, executeUpdateDrawingObject } from "../../src/store/mcp-graphs";

let passed = 0;
let failed = 0;
const check = (name: string, fn: () => void) => {
  try {
    fn();
    passed++;
    console.log(`ok - ${name}`);
  } catch (err) {
    failed++;
    console.log(`FAIL - ${name}: ${err instanceof Error ? err.message : String(err)}`);
  }
};
const src = (rel: string) => readFileSync(new URL(`../../src/${rel}`, import.meta.url), "utf8");
type Trace = Record<string, any>;

// ── Low#319 spaghetti sub-scope (PR153 r4938033386): single-strand blanks ──
const gapXY = (): TableData => ({
  columns: ["Title", "X", "A", "B"],
  rows: [
    ["r1", "3", "30", "300"],
    ["r2", "1", "10", "100"],
    ["r3", "2", "", "200"],
    ["r4", "4", "40", "400"],
  ],
});
const spaghetti = (options: GraphOptions, data: TableData = gapXY()) => {
  const ds = readTable(data);
  return GRAPHS["xy-scatter"].build(ds.columns, options, paintOf(options, 2), ds.titles);
};
check("Low319 spaghetti FIX: single-strand blank Y is a missing entry (breaks by default)", () => {
  const fig = spaghetti({ ...newGraphOptions("xy-scatter"), xyStyle: "spaghetti" as const });
  const lines = (fig.data as Trace[]).find((t) => t.name === "A" && t.mode === "lines")!;
  deepStrictEqual(lines.x, [1, 2, 3, 4]);
  deepStrictEqual(lines.y, [10, null, 30, 40], "the blank breaks the only strand instead of joining across it");
  strictEqual(lines.connectgaps, undefined);
  const b = (fig.data as Trace[]).find((t) => t.name === "B" && t.mode === "lines")!;
  deepStrictEqual(b.y, [100, 200, 300, 400], "complete series unchanged");
});
check("Low319 spaghetti FIX: connectGaps joins across the single-strand gap", () => {
  const fig = spaghetti({ ...newGraphOptions("xy-scatter"), xyStyle: "spaghetti" as const, connectGaps: true });
  const lines = (fig.data as Trace[]).find((t) => t.name === "A" && t.mode === "lines")!;
  strictEqual(lines.connectgaps, true);
  deepStrictEqual(lines.x, [1, 2, 3, 4]);
  deepStrictEqual(lines.y, [10, null, 30, 40]);
});
check("Low319 spaghetti FIX: all-blank X gaps a wide-replicate single strand", () => {
  const fig = spaghetti(
    { ...newGraphOptions("xy-scatter"), xyStyle: "spaghetti" as const },
    {
      columns: ["Title", "X", "A:Y1", "A:Y2"],
      rows: [
        [null, "1", "10", ""],
        [null, "2", "", ""],
        [null, "3", "30", ""],
      ],
      groups: 1,
      replicates: 2,
    } as TableData,
  );
  const lines = (fig.data as Trace[]).find((t) => t.name === "A" && t.mode === "lines")!;
  deepStrictEqual(lines.x, [1, 2, 3]);
  deepStrictEqual(lines.y, [10, null, 30]);
});
check("Low319 spaghetti CONTROL: markers keep paired points only (no gap entry drawn)", () => {
  const fig = spaghetti({ ...newGraphOptions("xy-scatter"), xyStyle: "spaghetti" as const, connectGaps: true });
  const markers = (fig.data as Trace[]).find((t) => t.name === "A" && t.mode === "markers")!;
  deepStrictEqual(markers.x, [3, 1, 4], "table row order, paired points only");
  deepStrictEqual(markers.y, [30, 10, 40]);
});
check("Low319 spaghetti PIN-STILL: multi-strand assignment undecided, separators stay breaks", () => {
  // Two replicates per X (long format); the blank at X=2 replicate 1 has no
  // provable strand, so paired-points strand assignment is unchanged and
  // connectGaps must not join the strand separators either.
  const fig = spaghetti(
    { ...newGraphOptions("xy-scatter"), xyStyle: "spaghetti" as const, connectGaps: true },
    {
      columns: ["Title", "X", "A"],
      rows: [
        [null, "1", "10"],
        [null, "1", "20"],
        [null, "2", ""],
        [null, "2", "22"],
        [null, "3", "30"],
        [null, "3", "32"],
      ],
    },
  );
  const lines = (fig.data as Trace[]).find((t) => t.name === "A" && t.mode === "lines")!;
  deepStrictEqual(lines.y, [10, 22, 30, null, 20, 32], "occurrence strands over present points, as before");
  strictEqual(lines.connectgaps, undefined, "multi-strand separators must not join");
});

// ── Low#335 (PR154 r4938168593): MCP update path rejects < MIN_OBJECT_SIZE ──
check("Low335 CONTROL: MCP add/update reject width/height below 8 (no silent store clamp)", () => {
  const state = {
    nodes: {
      g1: {
        id: "g1", type: "graph", name: "G", parentId: null, graphType: "xy-scatter",
        drawingObjects: [{ id: "o1", kind: "rect", x: 0, y: 0, width: 40, height: 40 }],
      },
    },
    rootOrder: ["g1"], childOrder: {}, activeNodeId: "g1",
  } as never;
  const added: unknown[] = [];
  const updated: unknown[] = [];
  const deps = {
    getState: () => state,
    addDrawingObject: (_n: string, o: unknown) => void added.push(o),
    updateDrawingObject: (n: string, id: string, p: unknown) => void updated.push([n, id, p]),
  } as never;
  const job = (action: string, args: unknown) =>
    ({ job_id: "j", project_id: "p1", action, args, status: "queued" }) as never;
  throws(() => executeAddDrawingObject(job("add", { node_id: "g1", object: { kind: "rect", x: 0, y: 0, width: 2, height: 8 } }), deps));
  throws(() => executeUpdateDrawingObject(job("update", { node_id: "g1", object_id: "o1", patch: { width: 2 } }), deps));
  throws(() => executeUpdateDrawingObject(job("update", { node_id: "g1", object_id: "o1", patch: { height: 7 } }), deps));
  executeUpdateDrawingObject(job("update", { node_id: "g1", object_id: "o1", patch: { width: 8 } }), deps);
  strictEqual(added.length, 0, "rejected adds never dispatch");
  deepStrictEqual(updated, [["g1", "o1", { width: 8 }]], "only the at-minimum patch dispatches, stored as asked");
});

// ── Already-fixed controls on main (re-verified 63e5e290, cited not re-fixed) ──
check("Low310 CONTROL: spaghetti markers carry error_x while xError is on", () => {
  const fig = spaghetti(
    { ...newGraphOptions("xy-scatter"), xyStyle: "spaghetti" as const, xError: true },
    {
      columns: ["Title", "X", "X error", "A"],
      rows: [
        [null, "1", "0.5", "10"],
        [null, "2", "0.25", "20"],
      ],
    },
  );
  const markers = (fig.data as Trace[]).find((t) => t.name === "A" && t.mode === "markers")!;
  deepStrictEqual(markers.error_x?.array, [0.5, 0.25]);
  ok(!(fig.data as Trace[]).some((t) => t.name === "X error"), "the X-error column is not a series");
});
check("Low316 CONTROL: xy-area and its band share a legend group", () => {
  const ds = readTable({
    columns: ["Title", "X", "A:Mean", "A:+error", "A:−error"],
    rows: [
      [null, "1", "5", "1", "1"],
      [null, "2", "7", "1", "1"],
    ],
    groups: 1,
    replicates: 3,
    summaryFormat: "mean-plus-minus",
  } as TableData);
  const options = { ...newGraphOptions("xy-area"), errorStyle: "band" as const };
  const fig = GRAPHS["xy-area"].build(ds.columns, options, paintOf(options, 1), ds.titles, "mean-plus-minus");
  const traces = fig.data as Trace[];
  const area = traces.find((t) => t.name === "A" && t.fill === "tozeroy")!;
  const band = traces.find((t) => t.name === "A" && t.fill === "toself")!;
  strictEqual(area.legendgroup, "A");
  strictEqual(band.legendgroup, area.legendgroup, "one legend click hides both");
});
check("Low304+Low336 CONTROL: log ticks stay exact inside closed bounds", () => {
  deepStrictEqual(atRiskLogTicks(Math.E, Math.E, "ln"), [Math.E]);
  deepStrictEqual(atRiskLogTicks(Math.E ** 2, Math.E ** 2, "ln"), [Math.E ** 2]);
  deepStrictEqual(atRiskLogTicks(2 ** -18, 2 ** -18, "log2"), [2 ** -18]);
});
check("Low330 CONTROL: rounded rotation wraps back into [0, 360)", () => {
  strictEqual(normalizeRotationDeg(359.9999), 0);
  strictEqual(normalizeRotationDeg(359.999), 359.999);
  strictEqual(normalizeRotationDeg(-0.0001), 0);
});
check("Low317+Low318 CONTROL: series overrides in predicates, stripped for fitted wrappers", () => {
  const base = newGraphOptions("xy-scatter");
  const graphPoints = { ...base, xyStyle: "points" as const, series: { A: { xyStyle: "line" as const } } };
  strictEqual(xyScatter.lines?.(graphPoints as GraphOptions), true, "a line series shows the Lines group");
  const graphLine = { ...base, xyStyle: "line" as const, series: { A: { xyStyle: "points" as const } } };
  strictEqual(xyScatter.points?.(graphLine as GraphOptions), true, "a points series shows point controls");
  const stripped = withoutSeriesXyStyle(graphPoints as GraphOptions);
  strictEqual(stripped.series?.A?.xyStyle, undefined, "fitted-curve wrappers keep raw points forced");
  ok(src("views/graphs/smooth-curve.ts").includes("withoutSeriesXyStyle"), "smooth wrapper strips");
  ok(src("views/graphs/logistic-curve.ts").includes("withoutSeriesXyStyle"), "logistic wrapper strips");
});
check("Low313+Low314 CONTROL: series width and screen cap offered only where consumed", () => {
  const panel = src("views/graphs/format-panel.tsx");
  const setBlock = panel.slice(panel.indexOf("SERIES_LINE_WIDTH_TYPES = new Set(["), panel.indexOf("]);", panel.indexOf("SERIES_LINE_WIDTH_TYPES = new Set([")));
  ok(setBlock.includes('"xy-scatter"'), "xy-scatter keeps its series width");
  for (const excluded of ["before-after", "grouped-before-after", "roc-curve", "bland-altman", "logistic-curve"])
    ok(!setBlock.includes(`"${excluded}"`), `${excluded} is not offered a width nothing draws`);
  ok(src("views/graphs/bubble-plot.ts").includes("options.screenPointCap"), "bubble builder honors the selected cap");
});
check("Low315 CONTROL: pointsOverAxes filters the shared denseFullPoints snapshot too", () => {
  const full = { type: "scatter", mode: "lines+markers", name: "A", x: [0, 1, 2, 3], y: [0, 1, 2, 3.2] };
  const fig = {
    data: [{ type: "scatter", mode: "markers", x: [0, 1, 2, 3], y: [0, 1, 2, 3.2], meta: { denseFullPoints: full } }],
    layout: { xaxis: { range: [0, 3] }, yaxis: { range: [0, 3] } },
  };
  pointsOverAxes(fig as never);
  const trace = (fig.data as Trace[])[0];
  deepStrictEqual(trace.y, [0, 1, 2, null], "on-limit points kept, past-limit nulled");
  deepStrictEqual(trace.meta.denseFullPoints.y, [0, 1, 2, null], "the export restore cannot resurrect 3.2");
});
check("Low309 CONTROL: xy-box gap search loops instead of spreading the gaps", () => {
  const box = src("views/graphs/xy-box.ts");
  ok(!box.split("\n").some((l) => !l.trim().startsWith("//") && l.includes("Math.min(...")), "no spread into Math.min in code (argument-limit RangeError at ~125k gaps)");
  ok(/for \(const g of gaps\)/.test(box), "smallest positive gap tracked by loop");
});
check("Low311 CONTROL: the screen cap is a budget across traces, phase carried", () => {
  const traces = ["A", "B", "C", "D"].map((name) => ({
    type: "scatter", mode: "markers", name, x: [0, 1], y: [0, 1], marker: { color: "#111111" },
  }));
  const options = { ...newGraphOptions("xy-scatter"), screenPointCap: 3 } as GraphOptions;
  const fig = densify({ data: traces, layout: {} } as never, options);
  const shown = (fig.data as Trace[]).reduce((n, t) => n + (t.mode?.includes("markers") ? t.x.length : 0), 0);
  ok(shown <= 3, `cap 3 across four 2-point series shows ${shown}, not one restart per trace`);
});
check("Low312 CONTROL: line-only error traces do not consume the marker cap", () => {
  const xs = Array.from({ length: 100 }, (_, i) => i);
  const fig = {
    data: [
      { type: "scatter", mode: "lines", name: "L", x: xs, y: xs, error_y: { type: "data", array: xs.map(() => 1) } },
      { type: "scatter", mode: "markers", name: "M", x: xs, y: xs, marker: { color: "#111111" } },
    ],
    layout: {},
  };
  const options = { ...newGraphOptions("xy-scatter"), screenPointCap: 100 } as GraphOptions;
  const out = densify(fig as never, options);
  const markers = (out.data as Trace[]).find((t) => t.name === "M" && t.mode?.includes("markers"))!;
  strictEqual(markers.x.length, 100, "all 100 markers fit the cap on their own; the line's errors are not counted");
});
check("Low305+Low306 CONTROL: grand stats pool drawn Y only (bubble size, X-error, waterfall value)", () => {
  const grand = src("views/graphs/index.ts");
  ok(grand.includes('type === "bubble-plot"'), "bubble value column selected by type");
  ok(grand.includes("xErrorName"), "X-error column excluded by name");
  ok(grand.includes('type === "waterfall"'), "waterfall pools its drawn set, not a blind slice");
  const fig = src("views/graphs/graph-figure.ts");
  ok(fig.includes("grandStatValues(type, columns, buildOptions, dataset.summary)"), "figure grand lines read the same pool");
});
check("Low307 CONTROL: point Reset clears styles and nudges in one store update", () => {
  const view = src("views/graphs/graph-view.tsx");
  const at = view.indexOf("Both cleared maps in one store update");
  ok(at > 0, "reset builds one patch (comment present)");
  const block = view.slice(at, at + 700);
  ok(block.includes("set(patch)"), "a single set carries points and pointOffsets");
  ok(block.includes("pointOffsets"), "nudges cleared in the same patch");
});

console.log(`\n${passed} passed / ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
