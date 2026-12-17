/// <reference types="node" />
// Sweep 133 pins, graphs lane: wide spaghetti duplicate-X blank, minor-tick
// pad vs the 1000-major cap, ridgeline fallback pad overflow, slopegraph
// opposite-extreme labels, bubbleMaxSize clamp, inset connectgaps:false
// separator contract, figure keyboard zoom floor.
// Standalone:
//   node --import tsx tests/sweep133/graphs.ts
// Exit 1 while any check fails (base pins FAIL, head pins PASS).
// Wiring (test:sweep133 into `npm test`) is the UI lane's, not here.
import { readFileSync } from "node:fs";
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { readTable } from "../../src/lib/dataset";
import { DEFAULT_GRAPH_OPTIONS, type GraphOptions, type TableData } from "../../src/store/types";
import { GRAPHS, newGraphOptions, type GraphFigure } from "../../src/views/graphs";
import { computedMinorTickvals, paintOf } from "../../src/views/graphs/plot-helpers";
import { ridgelinePlot } from "../../src/views/graphs/density-plot";
import { slopegraph } from "../../src/views/graphs/slopegraph";
import { withInset } from "../../src/views/graphs/graph-inset";
import { ZOOM_LIMITS, zoomOutStep } from "../../src/store/use-zoom";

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

// ── 1: wide spaghetti blank beside a valued duplicate X ───────────────
check("wide spaghetti: duplicate-X blank breaks no strand; unique-X blank still does", () => {
  const build = (rows: (string | null)[][]) => {
    const ds = readTable({ columns: ["Title", "X", "A:Y1", "A:Y2"], rows, groups: 1, replicates: 2 } as TableData);
    const options = { ...newGraphOptions("xy-scatter"), xyStyle: "spaghetti" as const };
    const fig = GRAPHS["xy-scatter"].build(ds.columns, options, paintOf(options, 2), ds.titles);
    return (fig.data as Trace[]).find((t) => t.name === "A" && t.mode === "lines")!;
  };
  const dup = build([[null, "1", "10", "100"], [null, "1", "", "200"], [null, "2", "30", ""]]);
  deepStrictEqual(dup.y, [10, 30, null, 100, 200], "no null inside strand Y1 at its valued X=1");
  const unique = build([[null, "1", "10", "100"], [null, "2", "", "200"], [null, "3", "30", "300"]]);
  deepStrictEqual(unique.y, [10, null, 30, null, 100, 200, 300], "control: blank at a unique X still breaks its strand");
});

// ── 2: minor-tick pad must not delete every minor via the cap ─────────
check("minor ticks: pad shrinks instead of pushing past the 1000-major cap", () => {
  const vals = computedMinorTickvals({ type: "linear", dtick: 10, tick0: 0 }, [0, 9000]);
  ok(vals.length > 0, "minors survive (901 majors unpadded, 1081 at the full 10% pad)");
  ok(vals.every((v) => v > -20 && v < 9020), "window shrunk toward the extent, not the full pad");
  // Control: an extent itself over the cap still computes nothing.
  deepStrictEqual(computedMinorTickvals({ type: "linear", dtick: 10, tick0: 0 }, [0, 20000]), []);
  // A subnormal dtick overflows the tick indices to Infinity (count
  // NaN): computes nothing, never loops (CodeRabbit, PR #295).
  deepStrictEqual(computedMinorTickvals({ type: "linear", dtick: 1e-310, tick0: 0 }, [10, 20]), []);
  // Control: the ordinary padded window is unchanged in kind.
  const small = computedMinorTickvals({ type: "linear", dtick: 10, tick0: 0 }, [0, 1000]);
  ok(small.some((v) => v < -10) && small.some((v) => v > 1010), "small span keeps its 10% pad");
});

// ── 3: ridgeline fallback pad clamps to the finite range ──────────────
check("ridgeline: 1e308..MAX_VALUE grid stays finite", () => {
  const table = readTable({
    columns: ["Title", "A"],
    rows: [["r1", "1e308"], ["r2", "1.7976931348623157e308"], ["r3", "1.2e308"]],
  });
  const columns = table.columns.filter((c) => c.name !== "Title");
  const options = { ...DEFAULT_GRAPH_OPTIONS };
  const fig = ridgelinePlot.build(columns, options, paintOf(options, 1));
  strictEqual(fig.data.length, 1, "ridge drawn");
  for (const t of fig.data as Trace[])
    for (const v of [...(t.x as number[]), ...(t.y as number[])])
      ok(Number.isFinite(v), "every ridge coordinate finite");
  const neg = readTable({
    columns: ["Title", "A"],
    rows: [["r1", "-1e308"], ["r2", "-1.7976931348623157e308"], ["r3", "-1.2e308"]],
  });
  const negFig = ridgelinePlot.build(
    neg.columns.filter((c) => c.name !== "Title"),
    options,
    paintOf(options, 1),
  );
  for (const t of negFig.data as Trace[])
    for (const v of t.x as number[]) ok(Number.isFinite(v), "negative side finite too");
});

// ── 4: slopegraph opposite extremes omit labels, never Infinity ───────
check("slopegraph: -1e308/1e308 omits endpoint labels with the note", () => {
  const table = readTable({
    columns: ["Title", "A", "B"],
    rows: [["one", "-1e308", "-1e308"], ["two", "1e308", "1e308"]],
  });
  const columns = table.columns.filter((c) => c.name !== "Title");
  const options = { ...DEFAULT_GRAPH_OPTIONS };
  const fig = slopegraph.build(columns, options, paintOf(options, 2), table.titles);
  const anns = (fig.layout.annotations ?? []) as Trace[];
  ok(!anns.some((a) => a.xref === "x"), "no endpoint labels at non-finite spacing");
  ok(
    anns.every((a) => typeof a.y !== "number" || Number.isFinite(a.y)),
    "no annotation at y=Infinity",
  );
  ok(
    anns.some((a) => String(a.text ?? "").includes("Endpoint labels are omitted")),
    "the omission is said on the figure",
  );
});

// ── 5: bubbleMaxSize clamps to the documented 4–200 ───────────────────
check("bubble: bubbleMaxSize 1e9 clamps to 200, 0.001 to 4", () => {
  const data = {
    columns: ["Title", "X", "Y", "S"],
    rows: [[null, "1", "10", "5"], [null, "2", "20", "10"]],
  } as TableData;
  const sizesFor = (bubbleMaxSize: number) => {
    const options = { ...newGraphOptions("bubble-plot"), bubbleMaxSize } as GraphOptions;
    const ds = readTable(data);
    const fig = GRAPHS["bubble-plot"].build(ds.columns, options, paintOf(options, 1), ds.titles);
    return (fig.data as Trace[])[0]!.marker.size as number[];
  };
  strictEqual(Math.max(...sizesFor(1e9)), 200, "huge max clamps to the documented ceiling");
  strictEqual(Math.max(...sizesFor(0.001)), 4, "tiny max clamps to the documented floor");
  strictEqual(Math.max(...sizesFor(40)), 40, "control: in-range max untouched");
});

// ── 6/7: inset separators at any skipped index ────────────────────────
check("inset: connectgaps:false breaks at missing and out-of-window skips alike", () => {
  const options = {
    ...DEFAULT_GRAPH_OPTIONS,
    inset: { xMin: 0, xMax: 3, yMin: 0, yMax: 10, xDomain: [0.7, 0.95] as [number, number], yDomain: [0.7, 0.95] as [number, number] },
  } as GraphOptions;
  const copyOf = (y: (number | null)[]) => {
    const fig = {
      data: [{ type: "scatter", mode: "lines", x: [0, 1, 2, 3], y, connectgaps: false }],
      layout: { xaxis: {}, yaxis: {} },
    } as unknown as GraphFigure;
    withInset(fig, options);
    return (fig.data as Trace[]).find((t) => t.xaxis === "x2")!;
  };
  deepStrictEqual(copyOf([0, 100, 2, 3]).y, [0, null, 2, 3], "skipped point outside the window: separator, no false segment joining its neighbours");
  deepStrictEqual(copyOf([0, null, 2, 3]).y, [0, null, 2, 3], "skipped point missing: separator kept");
});

// ── 7: figure keyboard zoom-out at the floor is a no-op ───────────────
check("figure zoom: '-' at/below the floor neither zooms in nor resets", () => {
  strictEqual(zoomOutStep(ZOOM_LIMITS.min), ZOOM_LIMITS.min, "step out from the floor stays at the floor");
  ok(zoomOutStep(ZOOM_LIMITS.min / 2) > ZOOM_LIMITS.min / 2, "below the floor a step out would zoom IN — hence the guard");
  const s = src("views/figures/figure-view.tsx");
  const guard = s.indexOf('else if (action === "out") {');
  const cond = s.indexOf("if (zoomRef.current > ZOOM_LIMITS.min) setExplicitZoom(zoomOutStep(zoomRef.current));", guard);
  const reset = s.indexOf("else setExplicitZoom(null);", guard);
  ok(guard >= 0 && cond > guard && reset > cond, "out branch guards on the floor before the reset branch");
});

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
