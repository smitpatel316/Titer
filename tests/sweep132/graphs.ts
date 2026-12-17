/// <reference types="node" />
// Sweep 132 pins, graphs/views lane: keyboard zoom-out at the minimum,
// duplicate-X blank rows, connectGaps error band, bar caps masking,
// caps-twin plot-order pairing, minor-tick extent padding, ridgeline
// opposite extremes, waterfall grand-stat lone X, rotated drawing text
// height, inset bar hover, slopegraph equal limits, stale test headers.
// Standalone:
//   node --import tsx tests/sweep132/graphs.ts
// Exit 1 while any check fails (base pins FAIL, head pins PASS).
// Runs under `npm test` via test:sweep132.
import { readFileSync } from "node:fs";
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { readTable } from "../../src/lib/dataset";
import { DEFAULT_GRAPH_OPTIONS, type DrawingObject, type GraphOptions, type TableData } from "../../src/store/types";
import { GRAPHS, grandStatValues, newGraphOptions, type GraphFigure } from "../../src/views/graphs";
import {
  applyBarHover,
  applyPlotOrder,
  computedMinorTickvals,
  paintOf,
  pointsOverAxes,
  withCaps,
} from "../../src/views/graphs/plot-helpers";
import { ridgelinePlot } from "../../src/views/graphs/density-plot";
import { slopegraph } from "../../src/views/graphs/slopegraph";
import { withDrawingObjects } from "../../src/lib/drawing-object-export";

let pass = 0;
let fail = 0;
const check = (name: string, fn: () => void) => {
  try {
    fn();
    pass++;
    console.log(`ok - ${name}`);
  } catch (err) {
    fail++;
    console.log(`FAIL - ${name}: ${err instanceof Error ? err.message : String(err)}`);
  }
};
const src = (rel: string) => readFileSync(new URL(`../../src/${rel}`, import.meta.url), "utf8");
type Trace = Record<string, any>;

// ── M1: keyboard zoom-out at/below the minimum is a no-op ─────────────
check("M1: '-' at the explicit minimum does not fall through to reset", () => {
  const s = src("views/graphs/graph-view.tsx");
  const guard = s.indexOf('action === "out" && zoomRef.current > ZOOM_LIMITS.min');
  const noop = s.indexOf('else if (action === "out") return;');
  const reset = s.indexOf("else resetZoomFit();", guard);
  ok(guard >= 0 && noop > guard && reset > noop, "out-at-minimum branch sits between the guard and reset");
});

// ── M2: a blank row at a duplicate X is not a line gap ────────────────
check("M2: duplicate-X blank breaks no line (points+line, mean, spaghetti)", () => {
  const ds = readTable({
    columns: ["Title", "X", "A"],
    rows: [
      ["r1", "1", "10"],
      ["r2", "2", "20"],
      ["r3", "2", ""],
      ["r4", "3", "30"],
    ],
  });
  const lineOpts = { ...newGraphOptions("xy-scatter"), xyStyle: "points+line" as const };
  const fig = GRAPHS["xy-scatter"].build(ds.columns, lineOpts, paintOf(lineOpts, 1), ds.titles);
  const a = (fig.data as Trace[]).find((t) => t.name === "A")!;
  deepStrictEqual(a.x, [1, 2, 3]);
  deepStrictEqual(a.y, [10, 20, 30], "no null at the duplicated X");

  const rep = readTable({
    columns: ["Title", "X", "A:Y1", "A:Y2"],
    rows: [
      [null, "1", "10", "12"],
      [null, "2", "20", "22"],
      [null, "2", "", ""],
      [null, "3", "30", "32"],
    ],
    groups: 1,
    replicates: 2,
  } as TableData);
  const meanOpts = { ...lineOpts, xyReplicates: "mean" as const };
  const meanFig = GRAPHS["xy-scatter"].build(rep.columns, meanOpts, paintOf(meanOpts, 1), rep.titles);
  const center = (meanFig.data as Trace[]).find((t) => t.name === "A")!;
  deepStrictEqual(center.x, [1, 2, 3]);
  deepStrictEqual(center.y, [11, 21, 31], "the center at X=2 stands, unbroken");

  const spOpts = { ...newGraphOptions("xy-scatter"), xyStyle: "spaghetti" as const };
  const spFig = GRAPHS["xy-scatter"].build(ds.columns, spOpts, paintOf(spOpts, 1), ds.titles);
  const strand = (spFig.data as Trace[]).find((t) => t.name === "A" && t.mode === "lines")!;
  deepStrictEqual(strand.x, [1, 2, 3]);
  deepStrictEqual(strand.y, [10, 20, 30], "single strand unbroken at the duplicate");

  // Control: a blank at a unique X still breaks the line.
  const gap = readTable({
    columns: ["Title", "X", "A"],
    rows: [
      ["r1", "1", "10"],
      ["r2", "2", ""],
      ["r3", "3", "30"],
    ],
  });
  const gapFig = GRAPHS["xy-scatter"].build(gap.columns, lineOpts, paintOf(lineOpts, 1), gap.titles);
  deepStrictEqual((gapFig.data as Trace[]).find((t) => t.name === "A")!.y, [10, null, 30]);
});

// ── L1: connectGaps joins the error band across the blank too ─────────
check("L1: connectGaps band spans the blank; without it, it breaks", () => {
  const ds = readTable({
    columns: ["Title", "X", "A:Mean", "A:+error", "A:−error"],
    rows: [
      [null, "1", "5", "1", "1"],
      [null, "2", "", "", ""],
      [null, "3", "7", "1", "1"],
    ],
    groups: 1,
    replicates: 3,
    summaryFormat: "mean-plus-minus",
  } as TableData);
  const base = { ...newGraphOptions("xy-scatter"), xyStyle: "points+line" as const, errorStyle: "band" as const };
  const joined = GRAPHS["xy-scatter"].build(
    ds.columns,
    { ...base, connectGaps: true },
    paintOf(base, 1),
    ds.titles,
    "mean-plus-minus",
  );
  const bands = (joined.data as Trace[]).filter((t) => t.fill === "toself");
  strictEqual(bands.length, 1, "one band, not a notch at the blank");
  deepStrictEqual(bands[0]!.x, [1, 3, 3, 1], "the band spans all three X");
  const broken = GRAPHS["xy-scatter"].build(ds.columns, base, paintOf(base, 1), ds.titles, "mean-plus-minus");
  ok(!(broken.data as Trace[]).some((t) => t.fill === "toself"), "control: no band bridges without connectGaps");
});

// ── L2: a bar caps twin is cap-masked like a scatter twin ─────────────
check("L2: bar cap over a clipped bar hides (vertical and horizontal)", () => {
  const options = { ...newGraphOptions("xy-scatter"), errorDirection: "above" as const };
  const fig = {
    data: [
      {
        type: "bar",
        name: "B",
        x: [0, 1, 2],
        y: [5, -0.25, 9],
        error_y: { type: "data", array: [0.5, 0.5, 0.5], color: "#2563eb", thickness: 1, width: 0 },
      },
    ],
    layout: { xaxis: { range: [-0.5, 2.5] }, yaxis: { range: [0, 10] } },
  } as unknown as GraphFigure;
  fig.data = withCaps(fig.data, options);
  pointsOverAxes(fig);
  const twin = (fig.data as Trace[]).find((t) => t.error_y?.width === options.errorCaps)!;
  ok(twin, "bar caps twin exists");
  deepStrictEqual(twin.y, [5.5, null, 9.5], "cap at 0.25 hides with its -0.25 bar");

  const hFig = {
    data: [
      {
        type: "bar",
        name: "H",
        orientation: "h",
        y: [0, 1, 2],
        x: [5, -0.25, 9],
        error_x: { type: "data", array: [0.5, 0.5, 0.5], color: "#2563eb", thickness: 1, width: 0 },
      },
    ],
    layout: { xaxis: { range: [0, 10] }, yaxis: { range: [-0.5, 2.5] } },
  } as unknown as GraphFigure;
  hFig.data = withCaps(hFig.data, options);
  pointsOverAxes(hFig);
  const hTwin = (hFig.data as Trace[]).find((t) => t.error_x?.width === options.errorCaps)!;
  deepStrictEqual(hTwin.x, [5.5, null, 9.5], "horizontal cap hides with its bar");
});

// ── L3: plot order keeps a caps twin with its carrier ─────────────────
check("L3: lines-on-top keeps the caps twin adjacent and masked", () => {
  const options = {
    ...newGraphOptions("xy-scatter"),
    errorDirection: "above" as const,
    plotOrder: "lines-on-top" as const,
  };
  const fig = {
    data: [
      {
        type: "scatter",
        mode: "lines",
        name: "L",
        x: [0, 1, 2],
        y: [5, -0.25, 9],
        error_y: { type: "data", array: [0.5, 0.5, 0.5], color: "#2563eb", thickness: 1, width: 0 },
        hoverinfo: "x+y",
      },
      { type: "scatter", mode: "markers", name: "P", x: [0], y: [1], hoverinfo: "x+y" },
    ],
    layout: { xaxis: {}, yaxis: { range: [0, 10] } },
  } as unknown as GraphFigure;
  fig.data = withCaps(fig.data, options);
  applyPlotOrder(fig, options as GraphOptions);
  const names = (fig.data as Trace[]).map((t) => t.name ?? "(twin)");
  const carrierAt = (fig.data as Trace[]).findIndex((t) => t.name === "L");
  const twinAt = (fig.data as Trace[]).findIndex((t) => t.error_y?.width === options.errorCaps);
  strictEqual(twinAt, carrierAt + 1, `twin follows its carrier: ${names}`);
  pointsOverAxes(fig);
  const twin = (fig.data as Trace[])[twinAt]!;
  deepStrictEqual(twin.y, [5.5, null, 9.5], "the cap still hides with its point after reordering");
});

// ── L4: minor ticks pad past the data extent ──────────────────────────
check("L4: dtick minors cover the autorange padding past the data", () => {
  const vals = computedMinorTickvals({ type: "linear", dtick: 10, tick0: 0 }, [0, 1000]);
  ok(vals.some((v) => v < -10), "minors below the old extent-dtick window");
  ok(vals.some((v) => v > 1010), "minors above the old extent+dtick window");
  // Control: the sweep-131 far-from-tick0 window is unchanged in kind.
  const far = computedMinorTickvals({ type: "linear", dtick: 10, tick0: 0 }, [1_000_000, 1_000_050]);
  ok(far.length > 0 && far.every((v) => v > 999_990 && v < 1_000_060), "small-span extent keeps its window");
});

// ── L5: ridgeline grid stays finite for opposite-extreme series ───────
check("L5: ridgeline over -1e308 and +1e308 series has a finite grid", () => {
  const table = readTable({
    columns: ["Title", "A", "B"],
    rows: [
      ["r1", "-1e308", "1e308"],
      ["r2", "-1e308", "1e308"],
      ["r3", "-9.9e307", "9.9e307"],
    ],
  });
  const columns = table.columns.filter((c) => c.name !== "Title");
  const options = { ...DEFAULT_GRAPH_OPTIONS };
  const fig = ridgelinePlot.build(columns, options, paintOf(options, 2));
  strictEqual(fig.data.length, 2, "both ridges drawn");
  for (const t of fig.data as Trace[])
    for (const v of [...(t.x as number[]), ...(t.y as number[])])
      ok(Number.isFinite(v), "every ridge coordinate finite");
});

// ── L6: a lone X column never pools as waterfall values ───────────────
check("L6: waterfall grand pool reads table provenance", () => {
  const ds = readTable({
    columns: ["Title", "X", "A"],
    rows: [
      ["r1", "1", "10"],
      ["r2", "2", "20"],
    ],
  });
  const x = ds.columns.find((c) => c.name === "X")!;
  const options = { ...newGraphOptions("waterfall"), grandMean: true };
  deepStrictEqual(
    grandStatValues("waterfall", [x], options, undefined, "xy"),
    [],
    "XY table, every Y hidden: the lone column is X, pools nothing",
  );
  deepStrictEqual(
    grandStatValues("waterfall", [x], options, undefined, "column"),
    [1, 2],
    "Column table: the lone column is the value column",
  );
});

// ── L7: rotated text takes its box height, text at the top ────────────
check("L7: rotated annotation carries height + valign top at the centre", () => {
  const objects: DrawingObject[] = [
    { id: "t", kind: "text", x: 100, y: 100, width: 200, height: 100, text: "Hi", rotation: 90 },
  ];
  const layout = withDrawingObjects({}, { objects, sheet: { width: 800, height: 600 } }, { width: 1600, height: 1200 }) as {
    annotations?: Trace[];
  };
  const ann = layout.annotations!.find((a) => a.name === "drawing-object:t")!;
  strictEqual(ann.x, 0.25, "centre anchor kept");
  strictEqual(ann.y, 0.75);
  strictEqual(ann.xanchor, "center");
  strictEqual(ann.yanchor, "middle");
  strictEqual(ann.height, 200, "box height at the draw scale (100 x 2)");
  strictEqual(ann.valign, "top", "text at the box top, as on the sheet");
  const plain = withDrawingObjects(
    {},
    { objects: [{ ...objects[0]!, rotation: undefined }], sheet: { width: 800, height: 600 } },
    { width: 800, height: 600 },
  ) as { annotations?: Trace[] };
  strictEqual(plain.annotations![0]!.height, undefined, "control: unrotated placement untouched");
});

// ── L8 (sweep 133): bar hover is a main-panel pass ────────────────────
// Bars never duplicate into the inset (graph-inset's duplicable() takes
// scatter only), so the early pre-capture passes sweep 132 added were
// no-ops for the copies; they are removed and the later pass in each
// pipeline covers the main panel. Behavioural pin: applyBarHover names
// a moved-baseline bar's original values, and is idempotent.
check("L8: main-panel bar hover applied once, idempotently", () => {
  const fig = { data: [{ type: "bar", base: 5, x: ["a", "b"], y: [6, 1] }] as Record<string, unknown>[] };
  applyBarHover(fig);
  deepStrictEqual(fig.data[0]!.customdata, [11, 6], "hover names values, not sizes over the baseline");
  ok(String(fig.data[0]!.hovertemplate).includes("customdata"), "template reads the original values");
  const once = JSON.stringify(fig.data);
  applyBarHover(fig);
  strictEqual(JSON.stringify(fig.data), once, "second pass (the surviving later one) changes nothing");
});

// ── L9: slopegraph equal typed limits space tied labels ───────────────
check("L9: yMin === yMax still spaces endpoint labels", () => {
  const table = readTable({
    columns: ["Title", "A", "B"],
    rows: [
      ["one", "5", "5"],
      ["two", "5", "6"],
      ["three", "5", "7"],
    ],
  });
  const columns = table.columns.filter((c) => c.name !== "Title");
  const options = { ...DEFAULT_GRAPH_OPTIONS, yMin: 5, yMax: 5 };
  const fig = slopegraph.build(columns, options, paintOf(options, 2), table.titles);
  const anns = (fig.layout.annotations ?? []) as { x: number; y: number; text?: string }[];
  const left = anns.filter((a) => a.x === 0).map((a) => a.y).sort((a, b) => a - b);
  strictEqual(left.length, 3, "labels kept");
  ok(left[1]! - left[0]! > 0.01 && left[2]! - left[1]! > 0.01, `tied labels spaced, got ${left.join(",")}`);
});

// ── L10: plane14/15 headers state their npm-test wiring ───────────────
check("L10: plane14/a and plane15/a headers are not stale", () => {
  for (const rel of ["../plane14/a.ts", "../plane15/a.ts"]) {
    const s = readFileSync(new URL(rel, import.meta.url), "utf8");
    ok(!s.includes("wiring into `npm test` is deferred"), `${rel}: no deferred-wiring claim`);
    ok(s.includes("Runs under `npm test`"), `${rel}: states it runs under npm test`);
  }
  const p15 = readFileSync(new URL("../plane15/a.ts", import.meta.url), "utf8");
  ok(!p15.includes("fixed by open #242"), "plane15/a: #242 no longer called open");
});

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
