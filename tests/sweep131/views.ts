/// <reference types="node" />
// Sweep 131 Lane B pins (views/graphs): dense-full-points identity,
// raster legend-hidden resurrection, hidden capped shape count, minor
// ticks far from tick0, ridgeline extreme guards, slopegraph inverted
// limits, wizard "none" sentinel, waterfall grand pooling, bar hover
// over a moved baseline, figure Locate after a panel move, and the
// export frame pass after overlays. Standalone:
//   node --import tsx tests/sweep131/views.ts
// Exit 1 while any check fails (base pins FAIL, head pins PASS).
import { readFileSync } from "node:fs";
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { readTable } from "../../src/lib/dataset";
import { DEFAULT_GRAPH_OPTIONS } from "../../src/store/types";
import {
  applyBarHover,
  computedMinorTickvals,
  exportShapeCount,
  paintOf,
  pointsOverAxes,
  rasterTraces,
  vectorTraces,
} from "../../src/views/graphs/plot-helpers";
import { ridgelinePlot } from "../../src/views/graphs/density-plot";
import { slopegraph } from "../../src/views/graphs/slopegraph";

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
type Trace = Record<string, unknown> & { meta?: Record<string, unknown> };

// ── 1: pointsOverAxes keeps one denseFullPoints wrapper per original ──
check("1: filtered full-points wrapper is shared, restore dedupes", () => {
  const full = {
    type: "scatter",
    mode: "lines+markers",
    x: [0, 1, 2],
    y: [1, 50, 2],
    name: "S",
  };
  const part = (mode: string) => ({
    type: "scatter",
    mode,
    x: [0, 2],
    y: [1, 2],
    meta: { denseFullPoints: full },
  });
  const fig = {
    data: [part("lines"), part("markers")] as unknown[],
    layout: { yaxis: { range: [0, 10] } } as Record<string, unknown>,
  };
  pointsOverAxes(fig);
  const wrappers = (fig.data as Trace[]).map((t) => t.meta?.denseFullPoints);
  ok(wrappers[0], "wrapper present");
  strictEqual(wrappers[0], wrappers[1], "same wrapper object for both parts");
  deepStrictEqual((wrappers[0] as Trace).y, [1, null, 2], "out-of-range point nulled once");
  strictEqual(vectorTraces(fig.data).length, 1, "vector restore draws the trace once");
});

// ── 2: rasterTraces keeps legend-hidden line/error hidden ─────────────
check("2: raster line + error carrier carry state.visible", () => {
  const full = {
    type: "scatter",
    mode: "lines+markers",
    x: [0, 1],
    y: [1, 2],
    name: "S",
    error_y: { array: [0.1, 0.1] },
  };
  const fullErr = { type: "scatter", mode: "markers", x: [0, 1], y: [1, 2], error_y: { array: [0.1, 0.1] } };
  const data = [
    { type: "scatter", mode: "lines", x: [0], y: [1], meta: { denseFullPoints: full } },
    {
      type: "scatter",
      mode: "markers",
      x: [0],
      y: [1],
      visible: "legendonly",
      meta: { denseFullPoints: full, denseFullErrors: fullErr },
    },
  ];
  const out = rasterTraces(data) as Trace[];
  ok(out.length >= 3, "line, carrier and markers restored");
  for (const t of out) strictEqual(t.visible, "legendonly", `part ${String(t.mode)} stays hidden`);
});

// ── 3: exportShapeCount uses part visibility for capped traces ────────
check("3: hidden capped series counts no shapes", () => {
  const full = { type: "scatter", mode: "markers", x: [0, 1, 2], y: [1, 2, 3] };
  const hidden = [
    { type: "scatter", mode: "markers", x: [0], y: [1], visible: "legendonly", meta: { denseFullPoints: full } },
  ];
  strictEqual(exportShapeCount(hidden), 0);
  const shown = [{ type: "scatter", mode: "markers", x: [0], y: [1], meta: { denseFullPoints: full } }];
  strictEqual(exportShapeCount(shown), 3, "shown capped series counts the full arrays once");
});

// ── 4: minor ticks anchor to the data extent ──────────────────────────
check("4: dtick minors follow the extent, not a distant tick0", () => {
  const vals = computedMinorTickvals({ type: "linear", dtick: 10, tick0: 0 }, [1_000_000, 1_000_050]);
  ok(vals.length > 0, "minors computed");
  ok(vals.every((v) => v > 999_990 && v < 1_000_060), "minors stand over the data");
  ok(vals.some((v) => Math.abs(v - 1_000_002) < 1e-9), "subdivisions of the majors there");
});

// ── 5: ridgeline extreme guards ───────────────────────────────────────
check("5: ridgeline clamps overlap and keeps the grid finite", () => {
  const table = readTable({
    columns: ["Title", "A", "B"],
    rows: [
      ["r1", "1", "10"],
      ["r2", "2", "11"],
      ["r3", "3", "12"],
      ["r4", "2.5", "10.5"],
    ],
  });
  const columns = table.columns.filter((c) => c.name !== "Title");
  const options = { ...DEFAULT_GRAPH_OPTIONS, ridgelineOverlap: 1e9 };
  const fig = ridgelinePlot.build(columns, options, paintOf(options, 2));
  const yaxis = fig.layout.yaxis as { range: number[] };
  ok(yaxis.range[1] <= 1 + 4 + 0.05 + 1e-9, `range top clamped, got ${yaxis.range[1]}`);
  for (const t of fig.data as Trace[]) {
    for (const v of [...(t.x as number[]), ...(t.y as number[])])
      ok(Number.isFinite(v), "every ridge coordinate finite");
    ok(Math.max(...(t.y as number[])) <= 1 + 4 + 1e-9, "lift clamped into the slot overlap");
  }
});

// ── 6: slopegraph inverted Y limits ───────────────────────────────────
check("6: inverted limits still space endpoint labels", () => {
  const table = readTable({
    columns: ["Title", "A", "B"],
    rows: [
      ["one", "5", "5"],
      ["two", "5", "6"],
      ["three", "5", "7"],
    ],
  });
  const columns = table.columns.filter((c) => c.name !== "Title");
  const options = { ...DEFAULT_GRAPH_OPTIONS, yMin: 10, yMax: 0 };
  const fig = slopegraph.build(columns, options, paintOf(options, 2), table.titles);
  const anns = (fig.layout.annotations ?? []) as { x: number; y: number }[];
  const left = anns.filter((a) => a.x === 0).map((a) => a.y).sort((a, b) => a - b);
  strictEqual(left.length, 3, "labels kept");
  ok(left[1] - left[0] > 0.1 && left[2] - left[1] > 0.1, `tied labels spaced, got ${left.join(",")}`);
});

// ── 7/8/10/11: source pins (wizard sentinel, waterfall pool, Locate
//    fallback, export frame order) ─────────────────────────────────────
check("7: competing-risks sentinel is unrepresentable", () => {
  const s = src("views/analyses/wizards/multiple.ts");
  ok(s.includes('"\\u0000none"'), "NUL sentinel offered");
  ok(!s.includes('a.groupBy !== "none"'), "plain 'none' no longer the sentinel");
});
check("8: waterfall with X but no drawable Y pools nothing", () => {
  const s = src("views/graphs/index.ts");
  ok(s.includes("tableType && hasXColumn(tableType)"), "a table with an X column never pools the lone X (sweep 132 L6)");
});
check("10: Locate falls back / reports after a panel move", () => {
  const s = src("views/figures/figure-view.tsx");
  ok(s.includes("wasPath"), "pre-picker identity captured");
  ok(s.includes("nothing was relinked"), "failure reported, not silent");
});
check("11: export frame pass runs after overlays, before breaks", () => {
  const s = src("views/graphs/graph-figure.ts");
  ok(s.includes("deferAxisFrame: true"), "base pass deferred in the full builder");
  const frame = s.lastIndexOf("applyAxisFrame(fig, buildOptions");
  const breaks = s.lastIndexOf("applyAxisBreaks(fig, buildOptions, horizontal)");
  ok(frame > 0 && breaks > frame, "frame before breaks in buildGraphFigure");
});

// ── 9: bar hover over a moved baseline ────────────────────────────────
check("9: bar hover names the original value", () => {
  const fig = {
    data: [
      { type: "bar", x: ["a", "b"], y: [6, -2], base: 5, name: "S" },
      { type: "bar", x: ["a"], y: [3], name: "plain" },
      { type: "bar", y: ["a"], x: [6], base: 5, orientation: "h", name: "H" },
    ] as unknown[],
  };
  applyBarHover(fig);
  const [moved, plain, horiz] = fig.data as Trace[];
  deepStrictEqual(moved.customdata, [11, 3], "original values, not v-base");
  ok(String(moved.hovertemplate).includes("%{customdata}"));
  strictEqual(plain.hovertemplate, undefined, "ordinary bar untouched");
  deepStrictEqual(horiz.customdata, [11]);
  applyBarHover(fig);
  deepStrictEqual((fig.data[0] as Trace).customdata, [11, 3], "idempotent");
});

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
