/// <reference types="node" />
// Round 16b Lane A pins (graphs/export round 2): seed Low#319 long-format
// multi-strand sub-scope re-verified on current main (31fd7ca8, 2.6.3 —
// #242/#247 merged, #259 wide fix still OPEN as neighbour, #269 sweep-132
// M2 explicitly leaves the blank-beside-duplicate unassigned). No spacer/
// replicate-slot distinction exists in the data model (dataset.ts: titles
// are free row labels; xyPoints pairs present points only), so the
// cancel verdict STANDS: PIN-STILL below + cancel-ready entry in the PR.
// Adversarial round-2 hunt (log breaks, secondary-axis breaks, inset+break,
// bubble/dense caps, legacy JSON) found three real defects fixed here:
// secondary-axis (y2) break mask anchored to the primary Y axis, inset
// copies joining across gaps the main panel breaks at, and a hostile
// bubbleMaxSize leaking NaN marker sizes. Clean probes pinned as controls.
// Standalone: node --import tsx tests/plane16b/a.ts
// FIX checks fail on base, PASS on head; CONTROL/PIN-STILL pass on both.
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { readTable } from "../../src/lib/dataset";
import type { GraphOptions, TableData } from "../../src/store/types";
import { GRAPHS, newGraphOptions } from "../../src/views/graphs";
import { paintOf } from "../../src/views/graphs/plot-helpers";
import { applyAxisBreaks, sanitizeAxisBreak } from "../../src/views/graphs/axis-breaks";
import { withInset } from "../../src/views/graphs/graph-inset";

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
type Trace = Record<string, any>;

const build = (id: keyof typeof GRAPHS, data: TableData, opts: Partial<GraphOptions> = {}) => {
  const options = { ...newGraphOptions(id), ...opts } as GraphOptions;
  const ds = readTable(data);
  return { fig: GRAPHS[id].build(ds.columns, options, paintOf(options, 2), ds.titles), options };
};
const tracesOf = (fig: { data: unknown }) => fig.data as Trace[];
const linesOf = (fig: { data: unknown }, name = "A") =>
  tracesOf(fig).find((t) => t.name === name && t.mode === "lines")!;

const INSET = {
  xMin: 0,
  xMax: 5,
  yMin: 0,
  yMax: 50,
  xDomain: [0.7, 0.95] as [number, number],
  yDomain: [0.7, 0.95] as [number, number],
};
const lineGap: TableData = {
  columns: ["Title", "X", "A"],
  rows: [
    [null, "1", "10"],
    [null, "2", ""],
    [null, "3", "30"],
    [null, "4", "40"],
  ],
} as TableData;

// ── Seed Low#319 long-format multi-strand: verdict re-verified, PIN-STILL ──
check("Low319 PIN-STILL: long multi-strand blank assignment undecided on main (cancel-ready)", () => {
  // One Y column, several rows per X. A blank row's slot (missing replicate-1
  // vs spacer row) is nowhere in the data model (no spacer/replicate marker
  // in dataset.ts; titles are free labels), so occurrence-over-present-points
  // strands stay and connectgaps must not join the separators. Same fixture
  // and expectation as #259's pin (open neighbour); #269 M2 likewise leaves
  // the blank-beside-a-duplicate unassigned.
  const l = linesOf(
    build(
      "xy-scatter",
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
      } as TableData,
      { xyStyle: "spaghetti", connectGaps: true },
    ).fig,
  );
  deepStrictEqual(l.y, [10, 22, 30, null, 20, 32], "occurrence strands over present points, as before");
  strictEqual(l.connectgaps, undefined, "connectgaps would join the strand separators");
});
check("Low319 CONTROL: single-strand long blank at a unique X still gaps its line (#247 merged)", () => {
  const l = linesOf(build("xy-scatter", lineGap, { xyStyle: "spaghetti" }).fig);
  deepStrictEqual(l.y, [10, null, 30, 40]);
});

// ── FIX 1: secondary-axis (y2) break mask must anchor to y2, not primary y ──
const twoSets: TableData = {
  columns: ["Title", "X", "A", "B"],
  rows: [
    [null, "1", "10", "1000"],
    [null, "2", "20", "2000"],
    [null, "3", "30", "3000"],
    [null, "4", "40", "9000"],
  ],
} as TableData;
const y2Break = {
  segments: 2 as const,
  style: "/" as const,
  gapPercent: 5,
  ranges: [
    { min: 0, max: 2500 },
    { min: 8000, max: 10000 },
  ],
};

check("FIX secondary-axis break: mask band and glyphs reference y2 (right spine only)", () => {
  const { fig, options } = build("xy-scatter", twoSets, { xyStyle: "points", rightYDataset: "B", y2Break });
  const applied = applyAxisBreaks(fig as never, options);
  strictEqual(applied.y2, true, "y2 break drawn");
  const shapes = (fig.layout as Trace).shapes as Trace[];
  ok(shapes.length >= 2, "mask + glyphs drawn");
  for (const s of shapes)
    strictEqual(s.yref, "y2", "break furniture anchors to the broken (right) axis, not primary y");
  const glyphs = shapes.filter((s) => s.type === "line");
  ok(
    glyphs.every((g) => g.x0 >= 0.99),
    "glyphs sit on the right spine only",
  );
  const b = tracesOf(fig).find((t) => t.name === "B")!;
  ok(
    b.y.every((v: unknown) => v === null || (typeof v === "number" && v >= 0 && v <= 1)),
    "right-axis values remapped to display [0,1] (the 3000 in the omitted range drops to null)",
  );
  strictEqual((fig.layout as Trace).yaxis2.tickmode, "array");
});
check("CONTROL primary-axis break unchanged: mask references y, glyphs on both spines", () => {
  const { fig, options } = build("xy-scatter", twoSets, {
    xyStyle: "points",
    yBreak: {
      segments: 2,
      style: "/",
      gapPercent: 5,
      ranges: [
        { min: 0, max: 25 },
        { min: 35, max: 45 },
      ],
    },
  });
  strictEqual(applyAxisBreaks(fig as never, options).y, true);
  const shapes = (fig.layout as Trace).shapes as Trace[];
  ok(shapes.length >= 2 && shapes.every((s) => s.yref === "y"), "primary break furniture still on y");
});

// ── FIX 2: inset copies must break where the main panel breaks ──
check("FIX inset: line copy breaks across a blank the main panel breaks at (connectgaps unset)", () => {
  const { fig, options } = build("xy-scatter", lineGap, { xyStyle: "line", inset: INSET });
  deepStrictEqual(
    linesOf(fig).y,
    [10, null, 30, 40],
    "main breaks at the blank (connectgaps unset = Plotly default break)",
  );
  withInset(fig as never, options);
  const copy = tracesOf(fig).find((t) => t.xaxis === "x2")!;
  ok(copy, "inset copy drawn");
  deepStrictEqual(copy.y, [10, null, 30, 40], "inset copy keeps the break instead of joining 10→30 across the blank");
});
check("FIX inset: multi-strand spaghetti copy keeps the strand separator", () => {
  const { fig, options } = build(
    "xy-scatter",
    {
      columns: ["Title", "X", "A"],
      rows: [
        [null, "1", "10"],
        [null, "1", "20"],
        [null, "2", "12"],
        [null, "2", "22"],
        [null, "3", "14"],
        [null, "3", "24"],
      ],
    } as TableData,
    { xyStyle: "spaghetti", inset: INSET },
  );
  withInset(fig as never, options);
  const copy = tracesOf(fig).find((t) => t.xaxis === "x2" && t.mode === "lines")!;
  ok(copy, "inset lines copy drawn");
  ok(copy.y.includes(null), "strand separator survives into the inset (strands must not join there)");
});
check("CONTROL inset: connectGaps on joins across the blank in main and inset alike", () => {
  const { fig, options } = build("xy-scatter", lineGap, { xyStyle: "line", connectGaps: true, inset: INSET });
  withInset(fig as never, options);
  const copy = tracesOf(fig).find((t) => t.xaxis === "x2")!;
  deepStrictEqual(copy.y, [10, 30, 40], "explicit connectgaps:true still joins in the copy");
});

// ── FIX 3: hostile bubbleMaxSize must not leak NaN marker sizes ──
check("FIX bubble: non-finite/non-positive bubbleMaxSize falls back to the default max", () => {
  const data = {
    columns: ["Title", "X", "Y", "S"],
    rows: [
      [null, "1", "10", "5"],
      [null, "2", "20", "10"],
    ],
  } as TableData;
  for (const bad of [NaN, Infinity, -50, 0]) {
    const { fig } = build("bubble-plot", data, { bubbleMaxSize: bad });
    const sizes = tracesOf(fig)[0]!.marker.size as number[];
    ok(
      sizes.every((s) => Number.isFinite(s) && s > 0),
      `sizes finite for bubbleMaxSize=${bad}: ${sizes}`,
    );
    strictEqual(Math.max(...sizes), 40, `default max size for bubbleMaxSize=${bad}`);
  }
});

// ── Adversarial clean probes (pass on base and head) ──
check("CONTROL log axis: break and inset both stay undrawn on a log Y", () => {
  const { fig, options } = build("xy-scatter", twoSets, {
    yScale: "log10",
    yBreak: { segments: 2, style: "/", gapPercent: 5, ranges: [{}, {}] },
    inset: INSET,
  });
  strictEqual(applyAxisBreaks(fig as never, options).y, false, "log axis takes no break");
  strictEqual((fig.layout as Trace).yaxis.type, "log");
  withInset(fig as never, options);
  ok(!tracesOf(fig).some((t) => t.xaxis === "x2"), "log axis hosts no inset");
});
check("CONTROL inset+break: main remaps, inset copy keeps true data coordinates", () => {
  const { fig, options } = build("xy-scatter", lineGap, {
    xyStyle: "points",
    inset: INSET,
    yBreak: {
      segments: 2,
      style: "/",
      gapPercent: 5,
      ranges: [
        { min: 0, max: 15 },
        { min: 25, max: 50 },
      ],
    },
  });
  withInset(fig as never, options);
  strictEqual(applyAxisBreaks(fig as never, options).y, true);
  const copy = tracesOf(fig).find((t) => t.xaxis === "x2")!;
  deepStrictEqual(copy.y, [10, 30, 40], "inset copy in data units (points mode: blank row draws no point)");
  const main = tracesOf(fig).find((t) => t.xaxis === undefined)!;
  ok(
    main.y.every((v: number) => v >= 0 && v <= 1),
    "main trace remapped to display",
  );
});
check("CONTROL bubble dense cap: 6001 hostile-count points stride-thin with full restore + note", () => {
  const rows = Array.from({ length: 6001 }, (_, i) => [null, String(i), String(i % 97), "1"]);
  const { fig } = build("bubble-plot", { columns: ["Title", "X", "Y", "S"], rows } as TableData);
  const t = tracesOf(fig)[0]!;
  strictEqual(t.x.length, 3001, "screen stride 2");
  strictEqual(t.meta.denseFullPoints.x.length, 6001, "export restore holds every point");
  ok(
    JSON.stringify((fig.layout as Trace).annotations ?? "").includes("Bubble plot point cap"),
    "cap is loud on screen",
  );
});
check("CONTROL legacy JSON round-trip: stored y2Break + options rebuild and break drawn", () => {
  const stored = JSON.parse(
    JSON.stringify({
      ...newGraphOptions("xy-scatter"),
      xyStyle: "points",
      rightYDataset: "B",
      y2Break,
    }),
  ) as GraphOptions;
  stored.y2Break = sanitizeAxisBreak(stored.y2Break);
  const ds = readTable(twoSets);
  const fig = GRAPHS["xy-scatter"].build(ds.columns, stored, paintOf(stored, 2), ds.titles);
  strictEqual(
    applyAxisBreaks(fig as never, stored).y2,
    true,
    "legacy-stored break still applies after JSON round-trip",
  );
});
check(
  "CONTROL right-axis spaghetti: right set's strands ride y2, left set joins across gaps only within a strand",
  () => {
    const { fig } = build(
      "xy-scatter",
      {
        columns: ["Title", "X", "A", "B"],
        rows: [
          [null, "1", "10", "100"],
          [null, "2", "", "200"],
          [null, "3", "30", ""],
        ],
      } as TableData,
      { xyStyle: "spaghetti", rightYDataset: "B" },
    );
    const bLines = tracesOf(fig).find((t) => t.name === "B" && t.mode === "lines")!;
    strictEqual(bLines.yaxis, "y2");
    deepStrictEqual(bLines.y, [100, 200, null], "single-strand right set gaps at its trailing blank (#247 semantics)");
  },
);

console.log(`\n${passed} passed / ${failed} failed`);
process.exit(failed ? 1 : 0);
