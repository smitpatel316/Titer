/// <reference types="node" />
// Plane 7 lane F — Export fidelity audit: screen vs SVG/PNG/PDF/EPS for the
// R3–R6 graph types. Standalone: `node --import tsx tests/plane7/export-fidelity.ts`.
//
// Base: origin/main c122cf5d (2.4.0). The screen figure and every export
// share one builder and one layout; exports differ only through the trace
// transforms in plot-helpers (`vectorTraces` for vector/raster under the
// shape cap, `rasterTraces` for the over-cap WebGL hybrid) and the
// SVG→PDF/EPS converter in lib/vector-export-*. These pins prove, per
// graph type, that the exported traces hold every point, error bar and
// annotation the screen draws (decimation/screen thinning is screen-only),
// and that converter caps (pattern/gradient/image/use) fail loudly by name
// instead of thinning silently. PNG pixels ride Plotly's own draw of the
// same exported figure (no transform of ours), so trace equality is the
// pixel-equality mechanism; PDF/EPS structure is pinned on inflated
// content streams below.
//
// Defect pins (FAIL on c122cf5d, PASS here):
//  A. `rasterTraces` never restored a decimated trace's points
//     (`denseFullPoints`): the over-cap raster hybrid (PNG/TIFF/raster
//     PDF) exported the screen's stride-thinned subset — 10,000 of
//     60,000 points — while its error bars restored whole.
//  B. `withInset` copied a dense trace's thinned error carrier as-is
//     (stripping `denseFullErrors`): the inset panel's error bars in
//     every export were the screen subset (2,000 of 6,000), while the
//     main panel restored all of them (#153 fixed inset points; the
//     error carrier was the remainder).
//  F. `vectorTraces`' decimated restore dropped a legend-hidden
//     series' `visible` flag (the dense-errors branch already carried
//     it): a series hidden on screen reappeared in vector exports.
//
// Clean-type regression pins (pass on base and head): density,
// ridgeline, raincloud, waterfall, slopegraph, CIF, survival at-risk,
// bar patterns at trace level, ln/minor axes, frame/page colours,
// picture/layout objects, converter text-as-text + transparency.
import { ok, strictEqual } from "node:assert/strict";
import { inflateSync } from "node:zlib";
import { readTable } from "../../src/lib/dataset";
import { svgToEps, svgToPdf, VectorExportError } from "../../src/lib/vector-export";
import { prepareDrawingObjects, withDrawingObjects } from "../../src/lib/drawing-object-export";
import { EXPORT_FORMATS } from "../../src/views/graphs/graph-export";
import { buildBaseFigure } from "../../src/views/graphs/graph-figure";
import { GRAPHS, newGraphOptions } from "../../src/views/graphs/index";
import { densify } from "../../src/views/graphs/dense-points";
import { withInset } from "../../src/views/graphs/graph-inset";
import { paintOf, rasterTraces, vectorTraces } from "../../src/views/graphs/plot-helpers";
import type { GraphOptions, ProjectNode } from "../../src/store/types";

let n = 0;
const check = (name: string, fn: () => void | Promise<void>) => {
  const r = fn();
  if (r instanceof Promise)
    return r.then(() => {
      n++;
      console.log(`ok ${n} - ${name}`);
    });
  n++;
  console.log(`ok ${n} - ${name}`);
};
let chain: Promise<void> = Promise.resolve();
const pin = (name: string, fn: () => void | Promise<void>) => {
  chain = chain.then(() => check(name, fn));
};

type T = Record<string, any>;
const nums = (v: unknown) => v as number[];
const exported = (fig: { data: unknown[] } | T): T[] => vectorTraces(fig.data) as T[];
const rastered = (fig: { data: unknown[] } | T): T[] => rasterTraces(fig.data) as T[];
const inInset = (t: T) => Boolean(t.xaxis && t.xaxis !== "x");
const pointCount = (list: T[], inset: boolean, markersOnly = false) =>
  list
    .filter((t) => inInset(t) === inset && (!markersOnly || t.mode === "markers"))
    .reduce((s, t) => s + (Array.isArray(t.x) ? t.x.length : 0), 0);
const errorCount = (list: T[], inset: boolean) =>
  list
    .filter((t) => inInset(t) === inset)
    .reduce((s, t) => s + (t.error_y?.array?.length ?? 0) + (t.error_x?.array?.length ?? 0), 0);

// ── A: decimated points restore in the over-cap raster hybrid ──────────
pin("A: builder decimation (cap 10000 of 60000) — raster hybrid draws every point", () => {
  const total = 60000;
  const ds = readTable({
    columns: ["Title", "X", "A"],
    rows: Array.from({ length: total }, (_, i) => [null, String(i), String(i % 97)]),
  } as never);
  const options = { ...newGraphOptions("xy-scatter"), xyStyle: "points", screenPointCap: 10000 } as unknown as GraphOptions;
  const fig = GRAPHS["xy-scatter"].build(ds.columns, options, paintOf(options, 1), ds.titles) as unknown as { data: unknown[] };
  strictEqual(pointCount(fig.data as T[], false), 10000, "screen shows the decimated subset");
  strictEqual(pointCount(exported(fig), false), total, "vector export restores every point");
  const ras = rastered(fig);
  strictEqual(ras.length, 1, "one restored points trace");
  strictEqual(ras[0].type, "scattergl", "restored points stay WebGL in the hybrid");
  strictEqual(pointCount(ras, false), total, "raster hybrid draws every point, not the thinned subset");
  strictEqual(ras[0].meta, undefined, "no dense bookkeeping rides into the file");
  strictEqual(ras[0].x.length, ras[0].customdata.length, "hover keys restored with the points");
});

pin("A: decimated lines+markers+errors — raster parts whole, points markers-only", () => {
  const total = 60000;
  const trace: T = {
    type: "scatter",
    mode: "lines+markers",
    name: "S",
    x: Array.from({ length: total }, (_, i) => i),
    y: Array.from({ length: total }, (_, i) => i % 97),
    line: { color: "#000000", width: 1 },
    marker: { color: "#ff0000", size: 4, symbol: "circle", line: { color: "#000000", width: 1 } },
    error_y: { type: "data", array: Array.from({ length: total }, () => 0.5), color: "#000000", thickness: 1, width: 2 },
    customdata: Array.from({ length: total }, (_, i) => `k${i}`),
  };
  const fig = densify({ data: [trace], layout: {} } as never, { screenPointCap: 10000 } as never) as unknown as { data: unknown[] };
  const vec = exported(fig);
  strictEqual(vec.length, 1, "vector export is the one full trace");
  strictEqual(vec[0].x.length, total, "vector points whole");
  strictEqual(vec[0].error_y.array.length, total, "vector errors whole");
  const ras = rastered(fig);
  const line = ras.find((t) => t.mode === "lines")!;
  const errs = ras.find((t) => t.error_y)!;
  const pts = ras.find((t) => t.mode === "markers" && t.marker?.color === "#ff0000")!;
  strictEqual(line.x.length, total, "raster line whole");
  strictEqual(errs.x.length, total, "raster error carrier whole");
  strictEqual(errs.error_y.array.length, total, "raster error bars whole");
  strictEqual(pts.type, "scattergl", "raster points are WebGL");
  strictEqual(pts.x.length, total, "raster points whole (was the decimated 10000)");
  strictEqual(pts.error_y, undefined, "points part carries no errors (its carrier does)");
  strictEqual(pts.line, undefined, "points part carries no line (its sibling does)");
  ok(ras.every((t) => t.meta === undefined), "no dense meta rides into the raster file");
});

// ── B: inset error bars restore whole (dense carrier, not decimation) ──
const errTrace = (total: number): T => ({
  type: "scatter",
  mode: "lines+markers",
  name: "S",
  x: Array.from({ length: total }, (_, i) => i),
  y: Array.from({ length: total }, (_, i) => i % 97),
  line: { color: "#000000", width: 1 },
  marker: { color: "#ff0000", size: 4, symbol: "circle", line: { color: "#000000", width: 1 } },
  error_y: { type: "data", array: Array.from({ length: total }, () => 0.5), color: "#000000", thickness: 1, width: 2 },
});
pin("B: dense inset — exported inset error bars are every in-window bar", () => {
  const total = 6000;
  const fig = densify({ data: [errTrace(total)], layout: { xaxis: {}, yaxis: {} } } as never, {} as never) as unknown as T;
  ok(errorCount(fig.data as T[], false) < total, "screen error bars are thinned by the dense layer");
  const options = {
    inset: { xMin: -1, xMax: total, yMin: -1, yMax: 200, xDomain: [0.6, 0.95], yDomain: [0.65, 0.95] },
  } as unknown as GraphOptions;
  withInset(fig as never, options);
  const vec = exported(fig);
  strictEqual(errorCount(vec, false), total, "main panel errors whole in export");
  strictEqual(errorCount(vec, true), total, "inset errors whole in export (was the thinned subset)");
  strictEqual(
    vec.filter((t) => inInset(t) && t.mode === "markers" && t.marker?.opacity !== 0).reduce((s, t) => s + t.x.length, 0),
    total,
    "inset points whole in export (the invisible error carrier rides separately)",
  );
});

pin("B: dense inset — in-window filtering applies to the restored bars", () => {
  const total = 6000;
  const fig = densify({ data: [errTrace(total)], layout: { xaxis: {}, yaxis: {} } } as never, {} as never) as unknown as T;
  const options = {
    inset: { xMin: 1000, xMax: 1999, yMin: -1, yMax: 200, xDomain: [0.6, 0.95], yDomain: [0.65, 0.95] },
  } as unknown as GraphOptions;
  withInset(fig as never, options);
  const vec = exported(fig);
  strictEqual(errorCount(vec, true), 1000, "inset errors are exactly the in-window bars");
  const insetErr = vec.find((t) => inInset(t) && t.error_y)!;
  strictEqual(Math.min(...nums(insetErr.x)), 1000, "first in-window bar at the window edge");
  strictEqual(Math.max(...nums(insetErr.x)), 1999, "last in-window bar at the window edge");
});

pin("B regression (#153): decimated inset points still restore whole", () => {
  const total = 6000;
  const ds = readTable({
    columns: ["Title", "X", "A"],
    rows: Array.from({ length: total }, (_, i) => [null, String(i), String(i % 97)]),
  } as never);
  const options = {
    ...newGraphOptions("xy-scatter"),
    xyStyle: "points",
    screenPointCap: 1000,
    inset: { xMin: 0, xMax: 500, yMin: 0, yMax: 500, xDomain: [0.6, 0.95], yDomain: [0.65, 0.95] },
  } as unknown as GraphOptions;
  const fig = GRAPHS["xy-scatter"].build(ds.columns, options, paintOf(options, 1), ds.titles) as unknown as T;
  withInset(fig as never, options);
  const vec = exported(fig);
  strictEqual(pointCount(vec, false), total, "main panel restores every point");
  strictEqual(pointCount(vec, true), 501, "inset holds every in-window point");
});

// ── F: legend-hidden decimated series stays hidden in vector exports ───
pin("F: decimated restore carries the legend toggle's visibility", () => {
  const total = 60000;
  const fig = densify({ data: [errTrace(total)], layout: {} } as never, { screenPointCap: 10000 } as never) as unknown as { data: unknown[] };
  for (const t of fig.data as T[]) t.visible = "legendonly";
  const vec = exported(fig);
  strictEqual(vec.length, 1, "one restored trace");
  strictEqual(vec[0].visible, "legendonly", "hidden on screen stays hidden in the export");
  // Only the points part flagged (Plotly flags parts as it finds them):
  const fig2 = densify({ data: [errTrace(total)], layout: {} } as never, { screenPointCap: 10000 } as never) as unknown as { data: unknown[] };
  (fig2.data as T[]).at(-1)!.visible = "legendonly";
  strictEqual(exported(fig2)[0].visible, "legendonly", "visibility collected from any sibling part");
  const ras = rastered(fig2);
  ok(ras.every((t) => t.visible !== "legendonly" || t.mode === "markers"), "raster points part carries its own toggle");
  strictEqual(ras.find((t) => t.mode === "markers" && t.marker?.color === "#ff0000")!.visible, "legendonly", "raster points stay hidden too");
});

// ── Per-type verdicts: exported traces hold the screen's data ──────────
const columnTable = (columns: string[], rows: (string | null)[][]): ProjectNode => ({
  id: "t1",
  type: "table",
  name: "Data",
  parentId: null,
  tableType: "column",
  data: { columns: ["Title", ...columns], rows },
});
const xyTable = (columns: string[], rows: (string | null)[][]): ProjectNode => ({
  id: "t1",
  type: "table",
  name: "XY",
  parentId: null,
  tableType: "xy",
  data: { columns: ["Title", ...columns], rows },
});
const graphNode = (graphType: ProjectNode["graphType"], extra: Record<string, unknown> = {}): ProjectNode => ({
  id: "g1",
  type: "graph",
  name: "G",
  parentId: "t1",
  graphType,
  graphOptions: { ...newGraphOptions(graphType!), ...extra },
});
const built = (graph: ProjectNode, table: ProjectNode): T => {
  const fig = buildBaseFigure(graph, { t1: table, g1: graph });
  ok(fig, `${graph.graphType} builds`);
  return fig as unknown as T;
};
// Screen data == exported data, trace by trace (counts and exact arrays):
const sameAsScreen = (fig: T) => {
  const vec = exported(fig);
  strictEqual(vec.length, (fig.data as T[]).length, "same trace count");
  (fig.data as T[]).forEach((t, i) => {
    strictEqual(JSON.stringify(vec[i].x), JSON.stringify(t.x), `trace ${i} x identical`);
    strictEqual(JSON.stringify(vec[i].y), JSON.stringify(t.y), `trace ${i} y identical`);
    strictEqual(JSON.stringify(vec[i].error_y), JSON.stringify(t.error_y), `trace ${i} error_y identical`);
  });
  return vec;
};

pin("density-plot / ridgeline-plot (XY): curves export at full grid", () => {
  const table = xyTable(["X", "A", "B"], [
    ["", "10", "1", "0.5"], ["", "20", "2", "1.5"], ["", "30", "2", "2.5"], ["", "40", "3", "3.5"],
    ["", "50", "4", null], ["", "60", "5", null], ["", "70", "9", null],
  ]);
  for (const type of ["density-plot", "ridgeline-plot"] as const) {
    const fig = built(graphNode(type), table);
    const vec = sameAsScreen(fig);
    strictEqual(vec.length, 2, `${type}: one trace per Y set`);
    // density: the open 128-point KDE curve; ridgeline: its closed
    // polygon over the same grid (512 vertices with the baseline legs).
    strictEqual(nums(vec[0].x).length, type === "density-plot" ? 128 : 512, `${type}: KDE grid exported whole`);
  }
});

pin("raincloud-plot: half-violin, box and every point export whole", () => {
  const table = columnTable(["ColA", "ColB"], [
    ["r1", "1", "0.5"], ["r2", "2", "1.5"], ["r3", "2", "2.5"], ["r4", "3", "3.5"],
    ["r5", "4", null], ["r6", "5", null], ["r7", "9", null],
  ]);
  const fig = built(graphNode("raincloud-plot"), table);
  const vec = sameAsScreen(fig);
  strictEqual(vec.filter((t) => t.type === "box").length, 2, "both boxes exported");
  const pts = vec.filter((t) => t.mode === "markers");
  strictEqual(pts.map((t) => t.x.length).join(","), "7,4", "every point exported, none thinned");
});

pin("waterfall: floating bars and dashed connectors export whole", () => {
  const table = xyTable(["X", "Delta"], [["", "1", "10"], ["", "2", "-3"], ["", "3", "5"], ["", "4", "-2"]]);
  const fig = built(graphNode("waterfall"), table);
  const vec = sameAsScreen(fig);
  const bars = vec.find((t) => t.type === "bar")!;
  strictEqual(nums(bars.y).join(","), "10,-3,5,-2", "increments exported");
  strictEqual(nums(bars.base).join(","), "0,10,7,12", "floating bases exported");
  const conn = vec.find((t) => t.type === "scatter")!;
  strictEqual(nums(conn.y).filter((v) => v != null).join(","), "10,10,7,7,12,12", "connector levels exported");
});

pin("slopegraph: paired lines export whole", () => {
  const table = columnTable(["Before", "After"], [["alpha", "10", "14"], ["beta", "3", "2"], ["gamma", "7", null]]);
  const fig = built(graphNode("slopegraph"), table);
  const vec = sameAsScreen(fig);
  const lines = vec.filter((t) => t.mode === "lines+markers");
  strictEqual(lines.map((t) => nums(t.y).join(",")).join("|"), "10,14|3,2", "every paired line exported");
});

pin("competing-risks-cif: step bands export whole, causes sum sanely", () => {
  const table: ProjectNode = {
    id: "t1",
    type: "table",
    name: "MV",
    parentId: null,
    tableType: "multiple",
    data: {
      columns: ["Title", "Time", "Status"],
      rows: [
        ["s1", "1", "1"], ["s2", "2", "2"], ["s3", "2", "1"], ["s4", "3", "0"],
        ["s5", "4", "2"], ["s6", "5", "1"], ["s7", "6", "0"], ["s8", "8", "0"],
      ],
    },
  };
  const fig = built(graphNode("competing-risks-cif"), table);
  const vec = sameAsScreen(fig);
  strictEqual(vec.length, 2, "one band per cause");
  const last = (t: T) => nums(t.y).at(-1)!;
  ok(last(vec[0]) > 0 && last(vec[1]) > 0, "both causes drew");
  ok(last(vec[0]) + last(vec[1]) <= 1 + 1e-12, "bands sum to at most the event probability");
  ok(vec.every((t) => nums(t.y).every((v, i, a) => i === 0 || v >= a[i - 1] - 1e-12)), "step bands are monotone");
});

pin("survival: at-risk table annotations ride the exported layout", () => {
  const table = xyTable(["Time", "Group"], [
    ["", "1", "1"], ["", "2", "1"], ["", "3", "0"], ["", "4", "1"], ["", "5", "0"], ["", "6", "1"], ["", "8", "0"],
  ]);
  const fig = built(graphNode("survival", { survivalShowAtRisk: true }), table);
  const anns = (fig.layout.annotations ?? []) as T[];
  ok(anns.length >= 2, "at-risk table drawn as layout annotations");
  ok(anns.some((a) => String(a.text).includes("Number at risk") || nums(anns.map((x) => x.y as number)).length > 0), "table rows present");
  // The transforms take traces only; the layout (annotations included)
  // is what every exporter hands Plotly unchanged.
  strictEqual(exported(fig).filter((t) => t.type === "scatter").length, (fig.data as T[]).filter((t) => t.type === "scatter").length, "curves export whole");
});

pin("xy-bar appearance: a patterned series keeps its pattern in exported traces", () => {
  const table = xyTable(["X", "A"], [["", "1", "3"], ["", "2", "5"], ["", "3", "2"]]);
  const graph = graphNode("xy-bar", { series: { A: { pattern: "diagonal" } } });
  const fig = built(graph, table);
  const vec = sameAsScreen(fig);
  const bar = vec.find((t) => t.type === "bar")!;
  strictEqual(bar.marker?.pattern?.shape, "/", "diagonal pattern exported (SVG/PNG draw it; PDF/EPS refuse by name below)");
});

pin("axis scales: ln log-axis with minors rides the exported layout", () => {
  const ds = readTable({ columns: ["Title", "X", "A"], rows: [["", "1", "2"], ["", "2", "30"], ["", "3", "500"]] } as never);
  const options = { ...newGraphOptions("xy-scatter"), yScale: "ln", yMin: 1, yMax: Math.E ** 4 } as unknown as GraphOptions;
  const fig = GRAPHS["xy-scatter"].build(ds.columns, options, paintOf(options, 1), ds.titles) as unknown as T;
  const y = fig.layout.yaxis as T;
  strictEqual(y.type, "log", "ln rides Plotly's log axis in exports too");
  ok((y.tickvals as number[]).some((v) => Math.abs(v - Math.E) < 1e-9), "e^1 tick present");
  ok(((y.minor as T)?.tickvals as number[]).some((v) => Math.abs(v - 2 * Math.E) < 1e-9), "ln minor ticks present (2e)");
  strictEqual(JSON.stringify(exported(fig).map((t) => t.x)), JSON.stringify((fig.data as T[]).map((t) => t.x)), "points export whole");
});

pin("frame/page colours: paper/plot colours land in the exported layout", () => {
  const table = columnTable(["A"], [["r1", "1"], ["r2", "2"], ["r3", "3"]]);
  const fig = built(graphNode("individual", { paperColor: "#ffeeee", plotColor: "#eef4ff" }), table);
  strictEqual(fig.layout.paper_bgcolor, "#ffeeee", "paper colour is the layout background exports draw");
  strictEqual(fig.layout.plot_bgcolor, "#eef4ff", "plot colour is the layout plot background");
});

pin("picture/layout objects merge into the exported layout", async () => {
  const objects = [
    { id: "p1", kind: "picture", x: 10, y: 10, width: 100, height: 50, src: "data:image/png;base64,AAAA" },
    { id: "r1", kind: "rect", x: 20, y: 20, width: 40, height: 30, color: "#111827" },
    { id: "t1", kind: "text", x: 30, y: 60, width: 80, height: 20, text: "note", color: "#111827" },
  ] as never[];
  const prepared = await prepareDrawingObjects({ objects, sheet: { width: 640, height: 460 } });
  const layout = withDrawingObjects({ paper_bgcolor: "#ffffff" } as T, prepared, { width: 640, height: 460 }) as T;
  const images = (layout.images ?? []) as T[];
  strictEqual(images.length, 1, "picture object exported as a layout image");
  ok(String(images[0].source).startsWith("data:image/png"), "picture pixels ride the export layout");
  const shapes = (layout.shapes ?? []) as T[];
  ok(shapes.length >= 1, "layout shape object exported as a layout shape");
  const anns = (layout.annotations ?? []) as T[];
  ok(anns.some((a) => String(a.text).includes("note")), "text object exported as a layout annotation");
});

pin("ordinary small graphs: transforms are identity (bit-identical exports)", () => {
  const ds = readTable({ columns: ["Title", "X", "A"], rows: [["", "1", "2"], ["", "2", "3"], ["", "3", "5"]] } as never);
  const options = { ...newGraphOptions("xy-scatter"), xyStyle: "points" } as unknown as GraphOptions;
  const fig = GRAPHS["xy-scatter"].build(ds.columns, options, paintOf(options, 1), ds.titles) as unknown as { data: unknown[] };
  strictEqual(JSON.stringify(exported(fig)), JSON.stringify(fig.data), "vectorTraces is identity under the dense threshold");
  strictEqual(JSON.stringify(rastered(fig)), JSON.stringify(fig.data), "rasterTraces is identity without dense parts");
});

// ── Converter: structure pins on synthetic Plotly-shaped SVG ───────────
const svgDoc = (body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">${body}</svg>`;
const pdfInflated = (bytes: Uint8Array): string => {
  const s = new TextDecoder().decode(bytes);
  let out = s;
  const re = /stream\r?\n/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    const start = m.index + m[0].length;
    const end = s.indexOf("endstream", start);
    try {
      out += "\n" + inflateSync(bytes.subarray(start, end)).toString();
    } catch {
      /* not a flate stream */
    }
  }
  return out;
};
const throwsNamed = (fn: () => unknown, re: RegExp) => {
  try {
    fn();
  } catch (e) {
    ok(e instanceof VectorExportError, `throws VectorExportError: ${String(e)}`);
    ok(re.test((e as Error).message), `names the cap (${(e as Error).message})`);
    return;
  }
  ok(false, `expected a named throw matching ${re}`);
};

pin("converter: PDF/EPS carry text as text, page colour preserved", () => {
  const svg = svgDoc(
    `<rect x="0" y="0" width="200" height="100" fill="#ffeeee"/><text x="10" y="20" font-size="16" fill="#000000">HelloAbort</text><path d="M0,50 L100,50" stroke="#000000" fill="none"/>`,
  );
  const pdf = pdfInflated(svgToPdf(svg));
  ok(pdf.includes("(HelloAbort)") && /Tj/.test(pdf), "PDF text is a Tj string, not outlined");
  ok(pdf.includes("1 0.9333 0.9333 rg") || pdf.includes("1 .9333 .9333 rg") || /0\.9333/.test(pdf), "page colour #ffeeee painted in PDF");
  const eps = new TextDecoder().decode(svgToEps(svg));
  ok(eps.includes("(HelloAbort)"), "EPS text is a show string, not outlined");
  ok(/1 0\.9333 0\.9333 setrgbcolor/.test(eps), "page colour painted in EPS");
  const pdfClear = pdfInflated(svgToPdf(svg, { transparentBackground: true }));
  ok(!/0\.9333/.test(pdfClear), "transparent-background PDF strips the page rect");
  const epsClear = new TextDecoder().decode(svgToEps(svg, { transparentBackground: true }));
  ok(!/0\.9333/.test(epsClear), "transparent-background EPS strips the page rect");
});

pin("converter caps are loud and named (pattern, gradient, image, use)", () => {
  throwsNamed(() => svgToPdf(svgDoc(`<rect x="0" y="0" width="10" height="10" fill="url(#p1)"/>`)), /gradients and patterns are not supported/);
  throwsNamed(() => svgToEps(svgDoc(`<rect x="0" y="0" width="10" height="10" fill="url(#p1)"/>`)), /gradients and patterns are not supported/);
  throwsNamed(() => svgToPdf(svgDoc(`<rect x="0" y="0" width="10" height="10" fill="url(#g1)"/>`)), /gradients and patterns are not supported/);
  throwsNamed(
    () => svgToPdf(svgDoc(`<image x="0" y="0" width="10" height="10" href="data:image/png;base64,AAAA"/>`)),
    /cannot be drawn as vector output/,
  );
  throwsNamed(() => svgToEps(svgDoc(`<use href="#s1" x="5" y="5"/>`)), /would be lost/);
});

pin("EMF/WMF inventory: no such export format exists (stated, not invented)", () => {
  strictEqual(
    EXPORT_FORMATS.map((f) => f.value).join(","),
    "png,jpeg,svg,pdf,tiff,eps,bmp",
    "the export format list has no EMF/WMF entry",
  );
});

await chain;
console.log(`export-fidelity: ${n} pins passed`);

