/// <reference types="node" />
// Round 14 Lane A pins (graphs/export remainder after #234): seeds
// Low#308 (bars-on-top zorder + tonexty pairing, PR152 r4938047609),
// Low#319 (blank-Y gap entries, PR153 r4938033386), Low#55 (script-hook
// effect surfacing, PR49 review 6341135409), plus next unclaimed routed
// rows Low#20 (PR32 r4908972503), Low#272/#273 (PR144, routed by #232),
// Low#274 graph twin (PR144 r4937508740; figure half fixed by #232),
// Low#328 (PR154 r4938168530), Low#329 (PR154 r4938168537) — derived from
// the #216 table minus #217–#237 dispositions, re-verified on 6458ce43.
// Standalone: node --import tsx tests/plane14/a.ts
// FIX checks fail on base, PASS on head; CONTROL/PIN-STILL pass on both.
// test:plane14 wiring into `npm test` is deferred to the drain (Atlas).
import { readFileSync } from "node:fs";
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { readTable } from "../../src/lib/dataset";
import type { DrawingObject, GraphOptions, TableData } from "../../src/store/types";
import { GRAPHS, newGraphOptions, type GraphFigure } from "../../src/views/graphs";
import { applyPlotOrder, paintOf, pointsOverAxes, vectorTraces, withCaps } from "../../src/views/graphs/plot-helpers";
import { densify, DENSE_POINTS } from "../../src/views/graphs/dense-points";
import { clampPlacementPatch } from "../../src/lib/layout-objects";
import { createThumbnailCache } from "../../src/lib/navigator-zoom";
import { drawingObjectsSvg, withDrawingObjects } from "../../src/lib/drawing-object-export";
import { ZOOM_LIMITS, zoomOutStep } from "../../src/store/use-zoom";
import * as useDocument from "../../src/store/use-document";

let passed = 0;
let failed = 0;
const check = async (name: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    passed++;
    console.log(`ok - ${name}`);
  } catch (err) {
    failed++;
    console.log(`FAIL - ${name}: ${err instanceof Error ? err.message : String(err)}`);
  }
};
const src = (rel: string) => readFileSync(new URL(`../../src/${rel}`, import.meta.url), "utf8");
type Trace = Record<string, any>;
const figOf = (data: Trace[]): GraphFigure => ({ data, layout: {} }) as unknown as GraphFigure;

// ── Low#308 (PR152 r4938047609): bars-on-top needs zorder, not just order ──
await check("Low308: bars-on-top puts bars last with zorder above points", () => {
  const fig = figOf([
    { type: "scatter", name: "pts", mode: "markers", x: [1], y: [1] },
    { type: "bar", name: "bars", x: [1], y: [2] },
  ]);
  applyPlotOrder(fig, { ...newGraphOptions("xy-scatter"), plotOrder: "bars-on-top" } as GraphOptions);
  const [pts, bars] = fig.data as Trace[];
  strictEqual(bars!.name, "bars", "bar traces move last in data order (legend follows)");
  strictEqual(bars!.zorder, -1);
  strictEqual(pts!.zorder, -2);
  ok((bars!.zorder as number) > (pts!.zorder as number), "bar layer over points layer");
  ok((bars!.zorder as number) < 0 && (pts!.zorder as number) < 0, "overlays appended at default 0 stay on top");
});
await check("Low308: points-on-top mirrors the zorder with scatter last", () => {
  const fig = figOf([
    { type: "bar", name: "bars", x: [1], y: [2] },
    { type: "scatter", name: "pts", mode: "markers", x: [1], y: [1] },
  ]);
  applyPlotOrder(fig, { ...newGraphOptions("xy-scatter"), plotOrder: "points-on-top" } as GraphOptions);
  const [bars, pts] = fig.data as Trace[];
  strictEqual(pts!.name, "pts");
  strictEqual(pts!.zorder, -1);
  strictEqual(bars!.zorder, -2);
});
await check("Low308 CONTROL: default order untouched, no zorder written", () => {
  const fig = figOf([
    { type: "scatter", name: "pts", mode: "markers", x: [1], y: [1] },
    { type: "bar", name: "bars", x: [1], y: [2] },
  ]);
  applyPlotOrder(fig, newGraphOptions("xy-scatter"));
  deepStrictEqual((fig.data as Trace[]).map((t) => t.name), ["pts", "bars"]);
  ok((fig.data as Trace[]).every((t) => t.zorder === undefined), "no zorder key on default graphs");
});
await check("Low308: zorder only on trace types that accept it (pie/scattergl skipped)", () => {
  const fig = figOf([
    { type: "scattergl", name: "gl", mode: "markers", x: [1], y: [1] },
    { type: "pie", name: "pie", values: [1] },
    { type: "bar", name: "bars", x: [1], y: [2] },
  ]);
  applyPlotOrder(fig, { ...newGraphOptions("xy-scatter"), plotOrder: "bars-on-top" } as GraphOptions);
  const byName = new Map((fig.data as Trace[]).map((t) => [t.name, t]));
  strictEqual(byName.get("bars")!.zorder, -1);
  strictEqual(byName.get("pie")!.zorder, undefined, "pie takes no zorder in Plotly 4.1.2");
  strictEqual(byName.get("gl")!.zorder, undefined, "scattergl takes no zorder");
});
// The tonexty sub-finding in the same thread (r4938047609): a band's upper
// bound fills to the trace before it, so the pair must move as one unit.
await check("Low308 tonexty: band pair stays together under bars-on-top", () => {
  const fig = figOf([
    { type: "scatter", name: "lower", mode: "lines", x: [0, 1], y: [1, 1] },
    { type: "scatter", name: "upper", mode: "lines", fill: "tonexty", x: [0, 1], y: [2, 2] },
    { type: "scatter", name: "curve", mode: "lines", x: [0, 1], y: [3, 3] },
    { type: "bar", name: "bars", x: [1], y: [2] },
  ]);
  applyPlotOrder(fig, { ...newGraphOptions("xy-scatter"), plotOrder: "bars-on-top" } as GraphOptions);
  const names = (fig.data as Trace[]).map((t) => t.name);
  strictEqual(names.indexOf("upper"), names.indexOf("lower") + 1, `upper follows lower: ${names}`);
  strictEqual((fig.data as Trace[]).find((t) => t.name === "upper")!.zorder, -1, "pair classified by upper (fill)");
  strictEqual((fig.data as Trace[]).find((t) => t.name === "lower")!.zorder, -1, "lower rides the pair's zorder");
});
await check("Low308 tonexty: band pair stays together under lines-on-top", () => {
  const fig = figOf([
    { type: "scatter", name: "lower", mode: "lines", x: [0, 1], y: [1, 1] },
    { type: "scatter", name: "upper", mode: "lines", fill: "tonexty", x: [0, 1], y: [2, 2] },
    { type: "scatter", name: "curve", mode: "lines", x: [0, 1], y: [3, 3] },
  ]);
  applyPlotOrder(fig, { ...newGraphOptions("xy-scatter"), plotOrder: "lines-on-top" } as GraphOptions);
  const names = (fig.data as Trace[]).map((t) => t.name);
  strictEqual(names.indexOf("upper"), names.indexOf("lower") + 1, `upper follows lower: ${names}`);
  strictEqual(names[names.length - 1], "curve", "the plain line moved on top");
});

// ── Low#319 (PR153 r4938033386): blank Y rows reach the line as gaps ──────
const gapXY = (): TableData => ({
  columns: ["Title", "X", "A", "B"],
  rows: [
    ["r1", "3", "30", "300"],
    ["r2", "1", "10", "100"],
    ["r3", "2", "", "200"],
    ["r4", "4", "40", "400"],
  ],
});
await check("Low319: blank Y is a missing entry (default breaks there)", () => {
  const ds = readTable(gapXY());
  const options = { ...newGraphOptions("xy-scatter"), xyStyle: "points+line" as const };
  const fig = GRAPHS["xy-scatter"].build(ds.columns, options, paintOf(options, 2), ds.titles);
  const a = (fig.data as Trace[]).find((t) => t.name === "A")!;
  deepStrictEqual(a.x, [1, 2, 3, 4]);
  deepStrictEqual(a.y, [10, null, 30, 40]);
  const b = (fig.data as Trace[]).find((t) => t.name === "B")!;
  deepStrictEqual(b.y, [100, 200, 300, 400], "complete series unchanged");
});
await check("Low319: connectGaps joins across the same gap entry", () => {
  const ds = readTable(gapXY());
  const options = { ...newGraphOptions("xy-scatter"), xyStyle: "points+line" as const, connectGaps: true };
  const fig = GRAPHS["xy-scatter"].build(ds.columns, options, paintOf(options, 2), ds.titles);
  const a = (fig.data as Trace[]).find((t) => t.name === "A")!;
  strictEqual(a.connectgaps, true);
  deepStrictEqual(a.x, [1, 2, 3, 4]);
  deepStrictEqual(a.y, [10, null, 30, 40]);
});
await check("Low319 CONTROL: markers-only keeps paired points only", () => {
  const ds = readTable(gapXY());
  const options = { ...newGraphOptions("xy-scatter"), xyStyle: "points" as const };
  const fig = GRAPHS["xy-scatter"].build(ds.columns, options, paintOf(options, 2), ds.titles);
  const a = (fig.data as Trace[]).find((t) => t.name === "A")!;
  deepStrictEqual(a.x, [3, 1, 4], "table row order, no gap entry");
  deepStrictEqual(a.y, [30, 10, 40]);
});
await check("Low319: summarized replicates gap when every replicate is blank", () => {
  const ds = readTable({
    columns: ["Title", "X", "A:Y1", "A:Y2"],
    rows: [
      [null, "1", "10", "12"],
      [null, "2", "", ""],
      [null, "3", "20", "22"],
    ],
    groups: 1,
    replicates: 2,
  } as TableData);
  const options = { ...newGraphOptions("xy-scatter"), xyStyle: "points+line" as const, xyReplicates: "mean" as const };
  const fig = GRAPHS["xy-scatter"].build(ds.columns, options, paintOf(options, 1), ds.titles);
  const a = (fig.data as Trace[]).find((t) => t.name === "A")!;
  deepStrictEqual(a.x, [1, 2, 3]);
  strictEqual(a.y[1], null, "all-blank X breaks the center line");
  strictEqual(a.y[0], 11);
  strictEqual(a.y[2], 21);
});
await check("Low319: summary Mean gap breaks the line and its band", () => {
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
  const options = { ...newGraphOptions("xy-scatter"), xyStyle: "points+line" as const, errorStyle: "band" as const };
  const fig = GRAPHS["xy-scatter"].build(ds.columns, options, paintOf(options, 1), ds.titles, "mean-plus-minus");
  const traces = fig.data as Trace[];
  const line = traces.find((t) => t.name === "A" && t.mode === "lines+markers")!;
  deepStrictEqual(line.x, [1, 2, 3]);
  deepStrictEqual(line.y, [5, null, 7]);
  ok(!traces.some((t) => t.fill === "toself"), "the band breaks at the gap instead of bridging it");
});

// ── Low#55 (PR49 review 6341135409): hook surfaces effect failures ────────
await check("Low55: effect failure lines extracted, warnings left alone", () => {
  const failing = (useDocument as Record<string, unknown>).scriptEffectFailureLines as
    | ((log: string[]) => string[])
    | undefined;
  ok(typeof failing === "function", "scriptEffectFailureLines is exported from use-document");
  const lines = failing!([
    "Couldn't run export-graph: the image is gone",
    "“G” has content that can't be drawn as vectors, so it was exported as a raster PDF instead of a vector one.",
    "Couldn't export “G1”: no such file — the batch continues with the other sheets.\n2 of the 5 sheets could not be exported.",
    "Couldn't run the gambit: a script echoing similar words is not an effect failure",
    "a plain log line",
  ]);
  deepStrictEqual(lines, [
    "Couldn't run export-graph: the image is gone",
    "Couldn't export “G1”: no such file — the batch continues with the other sheets.",
    "2 of the 5 sheets could not be exported.",
  ]);
  deepStrictEqual(failing!([]), []);
});
await check("Low55: runSavedScripts alerts on effect failure and calls the close off (source contract)", () => {
  const s = src("store/use-document.ts");
  const hook = s.indexOf("const runSavedScripts");
  ok(hook >= 0, "runSavedScripts found");
  const body = s.slice(hook, hook + 4000);
  ok(body.includes("scriptEffectFailureLines(result.log)"), "hook reads effect failures after the stopped gate");
  ok(body.includes("Did Not Complete"), "hook alerts effect failure distinctly from stopped");
  const stoppedAt = body.indexOf("result.stopped");
  const failuresAt = body.indexOf("scriptEffectFailureLines(result.log)");
  ok(stoppedAt >= 0 && failuresAt > stoppedAt, "stopped handling still comes first");
});

// ── Low#20 (PR32 r4908972503): caps hide with their hidden source point ───
await check("Low20: dense export hides the cap whose point is out of range", () => {
  type Trace = { type: string; x: (number | null)[]; y: (number | null)[]; error_y?: { array: number[]; width: number } };
  const options = { ...newGraphOptions("xy-scatter"), errorDirection: "above" as const };
  const n = DENSE_POINTS + 1_000;
  const x = Array.from({ length: n }, (_, i) => i);
  const fig = densify(
    {
      data: [
        {
          type: "scatter",
          mode: "markers",
          name: "Y",
          x,
          y: x.map((i) => (i === n - 1 ? -0.25 : i === n - 2 ? 100 : i % 10)),
          marker: { color: "#2563eb" },
          error_y: { type: "data", array: x.map(() => 0.5), symmetric: false, arrayminus: x.map(() => 0), color: "#2563eb", thickness: 1, width: 0 },
          hoverinfo: "x+y",
        },
      ],
      layout: { xaxis: {}, yaxis: { range: [0, 10] } },
    },
    options,
  );
  fig.data = withCaps(fig.data, options);
  pointsOverAxes(fig);
  const exported = vectorTraces(fig.data) as Trace[];
  const carrier = exported.find((t) => t.error_y?.width === 0)!;
  const twin = exported.find((t) => t.error_y?.width === options.errorCaps)!;
  strictEqual(carrier.y[n - 1], null, "hidden point has no bar");
  strictEqual(twin.y[n - 1], null, "its cap tip (0.25, in range) still hides with the point");
  strictEqual(twin.y[n - 2], null, "cap above the range hides (control)");
  strictEqual(twin.y[9], 9.5, "in-range caps export at their tips (control)");
});
await check("Low20: non-dense caps twin hides with its source point", () => {
  const options = { ...newGraphOptions("xy-scatter"), errorDirection: "above" as const };
  const fig = {
    data: [
      {
        type: "scatter",
        mode: "markers",
        name: "Y",
        x: [0, 1, 2],
        y: [5, -0.25, 9],
        marker: { color: "#2563eb" },
        error_y: { type: "data", array: [0.5, 0.5, 0.5], color: "#2563eb", thickness: 1, width: 0 },
        hoverinfo: "x+y",
      },
    ],
    layout: { xaxis: {}, yaxis: { range: [0, 10] } },
  } as unknown as GraphFigure;
  fig.data = withCaps(fig.data, options);
  pointsOverAxes(fig);
  const twin = (fig.data as Trace[]).find((t) => t.error_y?.width === options.errorCaps)!;
  ok(twin, "caps twin exists");
  strictEqual(twin.y[1], null, "cap at 0.25 hides with its -0.25 point");
  strictEqual(twin.y[0], 5.5);
  strictEqual(twin.y[2], 9.5);
});

// ── Low#274 graph twin (PR144 r4937508740; figure half by #232) ────────────
await check("Low274 twin CONTROL: zoomOutStep jumps up below the minimum (the hazard)", () => {
  strictEqual(zoomOutStep(0.2), ZOOM_LIMITS.min, "0.2 fit -> 0.25 explicit: zooming out enlarges");
  strictEqual(zoomOutStep(0.5), 0.33, "ordinary downward step unchanged");
});
await check("Low274 twin: graph keyboard out applies the button's minimum guard (source contract)", () => {
  const s = src("views/graphs/graph-view.tsx");
  ok(
    s.includes('action === "out" && zoomRef.current > ZOOM_LIMITS.min'),
    "graph-view keyboard zoom-out is guarded at the minimum",
  );
});

// ── Low#328 (PR154 r4938168530): clockwise textangle, centre pivot ────────
await check("Low328: rotated text exports clockwise angle about the box centre", () => {
  const objects: DrawingObject[] = [
    { id: "t", kind: "text", x: 100, y: 100, width: 200, height: 100, text: "Hi", rotation: 90 },
  ];
  const layout = withDrawingObjects({}, { objects, sheet: { width: 800, height: 600 } }, { width: 800, height: 600 }) as {
    annotations?: Trace[];
  };
  const ann = layout.annotations!.find((a) => a.name === "drawing-object:t")!;
  strictEqual(ann.textangle, 90, "rotation 90 exports as textangle 90 (SVG rotate is clockwise)");
  strictEqual(ann.x, 0.25, "anchor x at box centre (100+100)/800");
  strictEqual(ann.y, 0.75, "anchor y at box centre (1 - 150/600)");
  strictEqual(ann.xanchor, "center");
  strictEqual(ann.yanchor, "middle");
});
await check("Low328 CONTROL: unrotated text placement unchanged", () => {
  const objects: DrawingObject[] = [
    { id: "t", kind: "text", x: 100, y: 100, width: 200, height: 100, text: "Hi" },
  ];
  const layout = withDrawingObjects({}, { objects, sheet: { width: 800, height: 600 } }, { width: 800, height: 600 }) as {
    annotations?: Trace[];
  };
  const ann = layout.annotations!.find((a) => a.name === "drawing-object:t")!;
  strictEqual(ann.textangle, undefined);
  strictEqual(ann.x, 0.125);
  strictEqual(ann.xanchor, "left");
  strictEqual(ann.yanchor, "top");
});

// ── Low#272/#273 (PR144): thumbnail cache (already fixed by sweep 129 —
// pinned here as controls against current main) ──────────────────────────
await check("Low272 CONTROL: changed refs chain a fresh load instead of sharing stale pending", async () => {
  let calls = 0;
  const resolvers: Array<() => void> = [];
  const load = () =>
    new Promise<string>((resolve) => {
      calls++;
      const mine = calls;
      resolvers.push(() => resolve(`url-${mine}`));
    });
  const cache = createThumbnailCache(load, () => {});
  const refA = {};
  const refB = {};
  const p1 = cache.get("g", [refA]);
  const p2 = cache.get("g", [refB]);
  ok(p2 !== p1, "changed refs do not share the pending promise");
  resolvers[0]!();
  strictEqual(await p1, "url-1");
  await new Promise((r) => setTimeout(r, 10));
  strictEqual(calls, 2, "a fresh load runs for the new refs once the stale one settles");
  resolvers[1]!();
  strictEqual(await p2, "url-2");
});
await check("Low272/273 CONTROL: same refs share one load; replacement revokes the old URL once", async () => {
  let calls = 0;
  const revoked: string[] = [];
  const cache = createThumbnailCache(
    async (key) => `thumb-${key}-${++calls}`,
    (url) => revoked.push(url),
  );
  const refs = [{}];
  strictEqual(await cache.get("a", refs), "thumb-a-1");
  strictEqual(await cache.get("a", refs), "thumb-a-1", "same refs serve the cache");
  strictEqual(calls, 1);
  strictEqual(await cache.get("a", [{}]), "thumb-a-2", "new refs reload");
  deepStrictEqual(revoked, ["thumb-a-1"], "the replaced URL is revoked exactly once");
  ok(cache.evict("a"), "evict frees the current entry");
  deepStrictEqual(revoked, ["thumb-a-1", "thumb-a-2"]);
  strictEqual(cache.evict("a"), false, "second evict is a no-op");
});
await check("Low273 CONTROL: dispose revokes a late load and never caches it", async () => {
  const revoked: string[] = [];
  let resolveLoad: ((u: string) => void) | undefined;
  const cache = createThumbnailCache(
    () => new Promise<string>((r) => { resolveLoad = r; }),
    (url) => revoked.push(url),
  );
  const pending = cache.get("late", [{}]);
  cache.dispose();
  resolveLoad!("late-url");
  let rejected = "";
  try {
    await pending;
  } catch (err) {
    rejected = err instanceof Error ? err.message : String(err);
  }
  ok(/evicted/.test(rejected), `late load rejects after dispose: ${rejected}`);
  deepStrictEqual(revoked, ["late-url"], "the late URL is revoked as it lands");
  strictEqual(cache.size, 0);
});
await check("Low273 CONTROL: sidebar disposes and prunes the cache (source contract)", () => {
  const s = src("components/project-sidebar.tsx");
  ok(s.includes("thumbCache.current?.dispose()"), "sidebar disposes the cache on unmount");
  ok(s.includes("cache.evict(key)"), "sidebar prunes evicted graph keys");
});

// ── Low#329 (PR154): clip IDs (already fixed by sweep 129; pinned control) ─
await check("Low329 CONTROL: cropped pictures a.b / a-b get distinct clip ids", () => {
  const pic = (id: string, y: number): DrawingObject => ({
    id,
    kind: "picture",
    x: 0,
    y,
    width: 100,
    height: 100,
    src: "data:image/png;base64,AAAA",
    crop: { left: 0.1, top: 0.1, width: 0.5, height: 0.5 },
  });
  const svg = drawingObjectsSvg([pic("a.b", 0), pic("a-b", 200)], {
    scale: 1,
    offsetX: 0,
    offsetY: 0,
    fontFamily: "sans-serif",
  });
  const ids = [...svg.matchAll(/<clipPath id="([^"]+)"/g)].map((m) => m[1]);
  strictEqual(ids.length, 2, `two clip definitions: ${svg.slice(0, 200)}`);
  ok(ids[0] !== ids[1], `distinct clip ids: ${ids.join(", ")}`);
  for (const id of ids) ok(svg.includes(`url(#${id})`), `reference matches definition ${id}`);
});

// ── Low#335 (PR154): PIN-STILL — store/MCP clamp interplay is cross-lane ──
await check("Low335 PIN-STILL: clampPlacementPatch still floors at 8 (cross-lane remainder)", () => {
  deepStrictEqual(clampPlacementPatch({ width: 2, height: 3 }), { width: 8, height: 8 });
  deepStrictEqual(clampPlacementPatch({ x: -1 }), { x: 0 });
});

console.log(`\nplane14/a: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);


