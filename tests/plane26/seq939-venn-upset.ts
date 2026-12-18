/// <reference types="node" />
// Pins for seq 939 (lane B, round 26): Venn + UpSet set diagrams.
//
// Geometry pins are against closed-form lens areas; membership pins are
// against a hand-counted grouped fixture (regions counted by hand in the
// comments). Builder pins read the Plotly figure the SVG/PNG export draws:
// circles as layout shapes, counts and set names as annotations (Venn), and
// bar/scatter traces plus set-name annotations (UpSet).
// Run: `node --import tsx tests/plane26/seq939-venn-upset.ts`
import { ok, strictEqual } from "node:assert/strict";
import {
  circleIntersectionArea,
  distanceForOverlap,
  layoutFromCounts,
  normalizeVennRect,
  vennRectOverflowArea,
  vennRectOverlapArea,
  vennRectsOverlap,
} from "../../src/lib/venn-geometry";
import { readTable } from "../../src/lib/dataset";
import type { ProjectNode, TableData } from "../../src/store/types";
import { GRAPHS, graphOptions, hasValueAxis, newGraphOptions, type GraphFigure } from "../../src/views/graphs";
import { buildBaseFigure, buildGraphFigure } from "../../src/views/graphs/graph-figure";
import { paintOf } from "../../src/views/graphs/plot-helpers";
import { membershipModel, regionSize, sortRegions, type SetRegion } from "../../src/views/graphs/venn-upset";
import { parseProjectFile, serializeProjectFile } from "../../src/lib/project-file";

const queue: [string, () => void | Promise<void>][] = [];
const check = (name: string, fn: () => void | Promise<void>) => queue.push([name, fn]);
const close = (actual: number, expected: number, tol: number, what: string) =>
  ok(Math.abs(actual - expected) <= tol, `${what}: got ${actual}, want ${expected} ±${tol}`);

// ── Geometry (ported Graphitix vennGeometryModel, MIT) ─────────────────────

check("lens area: separated, contained, and the unit lens", () => {
  strictEqual(circleIntersectionArea(1, 2, 3), 0); // d = r1+r2
  strictEqual(circleIntersectionArea(1, 2, 5), 0);
  close(circleIntersectionArea(1, 2, 0.5), Math.PI, 1e-12, "contained = pi*min^2");
  close(circleIntersectionArea(2, 2, 0), Math.PI * 4, 1e-12, "concentric = pi*r^2");
  // Two unit circles 1 apart: 2*acos(1/2) - sin(2*acos(1/2))/2 * ... = 1.2283696986...
  close(circleIntersectionArea(1, 1, 1), 1.2283696986087568, 1e-12, "unit lens");
});

check("distanceForOverlap inverts the lens area", () => {
  for (const [r1, r2, target] of [
    [2, 1, 1.5],
    [3, 3, 5],
    [1, 4, 2],
    [2.5, 0.7, 0.3],
  ] as const) {
    const d = distanceForOverlap(r1, r2, target);
    close(circleIntersectionArea(r1, r2, d), target, 1e-6, `lens at solved distance (${r1},${r2},${target})`);
  }
  // Targets clamp like the upstream: over-max gives the smaller circle, 0 gives touching.
  close(circleIntersectionArea(2, 1, distanceForOverlap(2, 1, 999)), Math.PI, 1e-9, "clamped to contained");
  close(circleIntersectionArea(2, 1, distanceForOverlap(2, 1, 0)), 0, 1e-9, "zero overlap touches");
  close(distanceForOverlap(0, 3, 0), 3, 1e-12, "zero-radius distance");
});

check("layoutFromCounts: radii are set areas, distances are pair lenses", () => {
  // Symmetric 3-set: totals 100, pairwise totals 30 (realizable: equal distances).
  const L = layoutFromCounts(100, 100, 100, 30, 30, 30);
  for (const r of [L.rA, L.rB, L.rC]) close(Math.PI * r * r, 100, 1e-9, "circle area = set total");
  close(circleIntersectionArea(L.rA, L.rB, L.dAB), 30, 1e-6, "AB lens");
  close(circleIntersectionArea(L.rA, L.rC, Math.hypot(L.Cx - L.Ax, L.Cy - L.Ay)), 30, 1e-6, "AC lens");
  close(circleIntersectionArea(L.rB, L.rC, Math.hypot(L.Cx - L.Bx, L.Cy - L.By)), 30, 1e-6, "BC lens");
  strictEqual(L.Ax, 0);
  strictEqual(L.Ay, 0);
  strictEqual(L.By, 0);
  ok(L.Cy > 0, "C sits above AB");
  // Containment: B (25) wholly inside A (100) touches from inside.
  const K = layoutFromCounts(100, 25, 0, 25, 0, 0);
  close(K.dAB, Math.abs(K.rA - K.rB), 1e-9, "contained distance");
  close(circleIntersectionArea(K.rA, K.rB, K.dAB), 25, 1e-6, "contained lens = small set");
});

check("layoutFromCounts: degenerate and inconsistent counts stay finite", () => {
  for (const args of [
    [0, 0, 0, 0, 0, 0],
    [10, 0, 5, 0, 0, 0],
    [50, 50, 50, 49, 1, 1], // pairwise demands three circles cannot all meet
    [100, 1, 100, 1, 99, 1],
  ] as const) {
    const [a, b, c, d, e, f] = args;
    const L = layoutFromCounts(a, b, c, d, e, f);
    for (const v of [L.Ax, L.Ay, L.Bx, L.By, L.Cx, L.Cy, L.rA, L.rB, L.rC, L.dAB, L.dAC, L.dBC])
      ok(Number.isFinite(v), `finite for ${args.join(",")}, got ${v}`);
  }
});

check("rect helpers: normalize, overlap, gap, overflow", () => {
  strictEqual(normalizeVennRect(null), null);
  strictEqual(normalizeVennRect({ x: NaN, y: 0, width: 1, height: 1 }), null);
  strictEqual(normalizeVennRect({ x: 1, y: 2, width: -3, height: 4 })?.width, 0);
  strictEqual(vennRectOverlapArea({ x: 0, y: 0, width: 4, height: 4 }, { x: 2, y: 2, width: 4, height: 4 }), 4);
  strictEqual(vennRectOverlapArea({ x: 0, y: 0, width: 1, height: 1 }, { x: 2, y: 2, width: 1, height: 1 }), 0);
  strictEqual(vennRectsOverlap({ x: 0, y: 0, width: 2, height: 2 }, { x: 2.5, y: 0, width: 2, height: 2 }), false);
  strictEqual(vennRectsOverlap({ x: 0, y: 0, width: 2, height: 2 }, { x: 2.5, y: 0, width: 2, height: 2 }, 1), true);
  strictEqual(vennRectOverflowArea({ x: -1, y: 0, width: 4, height: 2 }, { x: 0, y: 0, width: 4, height: 2 }), 2);
  strictEqual(vennRectOverflowArea({ x: 1, y: 1, width: 1, height: 1 }, { x: 0, y: 0, width: 4, height: 4 }), 0);
});

// ── Membership model ───────────────────────────────────────────────────────

// Hand-counted fixture (grouped, 1 replicate per group):
//   rows: A | A | AB | B | BC | C | ABC | none | A(2)
//   sets: A=5 (r1,r2,r3,r7,r9)  B=4 (r3,r4,r5,r7)  C=3 (r5,r6,r7)
//   exact regions: A=3, AB=1, B=1, BC=1, C=1, ABC=1, AC=0; one row in no set.
const groupedTable = (groups: number, replicates: number, columns: string[], rows: string[][]): TableData => ({
  columns,
  rows,
  groups,
  replicates,
});
const mainTable = groupedTable(3, 1, ["Title", "A:Y1", "B:Y1", "C:Y1"], [
  ["r1", "1", "0", "0"],
  ["r2", "1", "0", "0"],
  ["r3", "1", "1", "0"],
  ["r4", "0", "1", "0"],
  ["r5", "0", "1", "1"],
  ["r6", "0", "0", "1"],
  ["r7", "1", "1", "1"],
  ["r8", "0", "0", "0"],
  ["r9", "2", "0", "0"],
]);

check("membershipModel: set sizes and exact regions from a grouped table", () => {
  const ds = readTable(mainTable);
  const m = membershipModel(ds.numeric, "grouped");
  strictEqual(m.sets.map((s) => s.name).join(","), "A,B,C");
  strictEqual(m.sets.map((s) => s.size).join(","), "5,4,3");
  strictEqual(regionSize(m, 0b001), 3, "A only");
  strictEqual(regionSize(m, 0b011), 1, "AB only");
  strictEqual(regionSize(m, 0b010), 1, "B only");
  strictEqual(regionSize(m, 0b110), 1, "BC only");
  strictEqual(regionSize(m, 0b100), 1, "C only");
  strictEqual(regionSize(m, 0b111), 1, "ABC");
  strictEqual(regionSize(m, 0b101), 0, "AC only is empty");
  strictEqual(m.rowsInNoSet, 1);
  strictEqual(m.magnitudeIgnored, true, "the r9 value 2 is magnitude the binary reading ignores");
  strictEqual(m.negativeCells, 0);
  // Region sizes partition the drawn elements: 5+4+3 - overlaps = 8 elements in some set.
  strictEqual(m.regions.reduce((s, r) => s + r.size, 0), 8);
});

check("membershipModel: replicates, blanks and negatives", () => {
  const t = groupedTable(2, 2, ["Title", "A:Y1", "A:Y2", "B:Y1", "B:Y2"], [
    ["e1", "1", "0", "0", "1"], // AB (second replicates carry it)
    ["e2", "0", "0", "1", ""], // B only; blank is non-membership
    ["e3", "0", "2", "0", "0"], // A only via Y2, magnitude 2 ignored
    ["e4", "-1", "0", "0", "0"], // negative reads as out
  ]);
  const m = membershipModel(readTable(t).numeric, "grouped");
  strictEqual(m.sets.map((s) => [s.name, s.size].join("=")).join(","), "A=2,B=2");
  strictEqual(regionSize(m, 0b11), 1);
  strictEqual(regionSize(m, 0b10), 1);
  strictEqual(regionSize(m, 0b01), 1);
  strictEqual(m.rowsInNoSet, 1);
  strictEqual(m.negativeCells, 1);
  strictEqual(m.magnitudeIgnored, true);
});

check("sortRegions: every UpSet ordering mode", () => {
  const m = membershipModel(readTable(mainTable).numeric, "grouped");
  const masks = (rs: SetRegion[]) => rs.map((r) => r.mask).join(",");
  strictEqual(sortRegions(m.regions, "size-desc")[0].mask, 0b001, "size-desc leads with A-only (3)");
  strictEqual(sortRegions(m.regions, "size-asc")[0].size, 1, "size-asc leads with a 1");
  strictEqual(sortRegions(m.regions, "degree-desc")[0].mask, 0b111, "degree-desc leads with ABC");
  strictEqual(sortRegions(m.regions, "degree-asc")[0].mask, 0b001, "degree-asc leads with a singleton");
  strictEqual(sortRegions(m.regions, "input")[0].mask, 0b001, "input = mask/table order, A-only first");
  ok(masks(sortRegions(m.regions, "size-desc")).startsWith("1,"), "size-desc order is deterministic");
});

// ── Builders ───────────────────────────────────────────────────────────────

const figOf = (graphType: "venn" | "upset", data: TableData, tableType: "grouped" | "column", patch = {}) => {
  const ds = readTable(data);
  const options = { ...newGraphOptions(graphType), ...patch };
  const fig: GraphFigure = GRAPHS[graphType].build(ds.numeric, options, paintOf(options, 4), ds.titles, ds.summary, tableType);
  return { fig, options };
};
const shapesOf = (fig: GraphFigure) => (fig.layout.shapes as Record<string, number>[]) ?? [];
const textsOf = (fig: GraphFigure) =>
  ((fig.layout.annotations as Record<string, unknown>[]) ?? []).map((a) => String(a.text ?? ""));
const joinedTexts = (fig: GraphFigure) => textsOf(fig).join(" | ");

check("venn build: three circles, area ratios follow set sizes, counts labelled", () => {
  const { fig } = figOf("venn", mainTable, "grouped");
  const shapes = shapesOf(fig);
  strictEqual(shapes.length, 3, "one circle per set");
  for (const s of shapes) {
    strictEqual(s.type, "circle");
    close(s.x1 - s.x0, s.y1 - s.y0, 1e-12, "circle is round (equal width/height)");
    ok([s.x0, s.y0, s.x1, s.y1].every(Number.isFinite), "finite shape coords");
  }
  const r = shapes.map((s) => (s.x1 - s.x0) / 2);
  close((r[0] / r[1]) ** 2, 5 / 4, 1e-9, "area ratio A:B = 5:4");
  close((r[0] / r[2]) ** 2, 5 / 3, 1e-9, "area ratio A:C = 5:3");
  // Pairwise lenses in figure units, back-scaled by the A circle's area share.
  const centre = shapes.map((s) => [(s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2]);
  const lens = (i: number, j: number) =>
    circleIntersectionArea(r[i], r[j], Math.hypot(centre[i][0] - centre[j][0], centre[i][1] - centre[j][1]));
  const perCount = (Math.PI * r[0] ** 2) / 5; // figure area per element, from A's known total
  close(lens(0, 1) / perCount, 2, 0.05, "AB lens holds AB+ABC = 2 elements");
  close(lens(0, 2) / perCount, 1, 0.05, "AC lens holds AC+ABC = 1 element");
  close(lens(1, 2) / perCount, 2, 0.05, "BC lens holds BC+ABC = 2 elements");
  const texts = joinedTexts(fig);
  for (const t of ["A", "B", "C"]) ok(texts.includes(t), `set label ${t} drawn`);
  ok(texts.includes("3"), "A-only count 3 labelled");
  ok(texts.includes("1"), "singleton regions labelled 1");
  ok(texts.includes("not drawn"), "the no-set row is named on the figure");
  ok(texts.includes("binary"), "magnitude note present (r9 = 2)");
});

check("venn build: two sets, hidden counts, and the axis-less family", () => {
  const two = groupedTable(2, 1, ["Title", "A:Y1", "B:Y1"], [
    ["a", "1", "0"],
    ["b", "1", "0"],
    ["c", "1", "1"],
    ["d", "0", "1"],
  ]);
  const { fig } = figOf("venn", two, "grouped");
  strictEqual(shapesOf(fig).length, 2);
  const texts = joinedTexts(fig);
  ok(texts.includes("2") && texts.includes("1"), "A-only 2 and the overlap/singleton 1s labelled");
  const hidden = figOf("venn", two, "grouped", { setShowCounts: false }).fig;
  const hiddenTexts = joinedTexts(hidden);
  ok(!/(^| )2( |$)/.test(hiddenTexts.replace(/\|/g, " ")), "counts hidden when setShowCounts is off");
  ok(hiddenTexts.includes("A") && hiddenTexts.includes("B"), "set names still labelled");
  strictEqual(GRAPHS.venn.family, "sets");
  strictEqual(hasValueAxis(GRAPHS.venn.family), false);
  strictEqual(newGraphOptions("venn").fill, 0.45, "venn default fill is translucent for overlaps");
});

check("venn build: too few sets, too many sets, empty sets", () => {
  const one = groupedTable(1, 1, ["Title", "A:Y1"], [["a", "1"]]);
  const oneFig = figOf("venn", one, "grouped").fig;
  strictEqual(shapesOf(oneFig).length, 0);
  ok(joinedTexts(oneFig).includes("at least two"), "one-set note explains the minimum");

  const four = groupedTable(4, 1, ["Title", "A:Y1", "B:Y1", "C:Y1", "D:Y1"], [
    ["a", "1", "0", "0", "1"],
    ["b", "0", "1", "1", "0"],
    ["c", "1", "1", "1", "1"],
  ]);
  const fourFig = figOf("venn", four, "grouped").fig;
  strictEqual(shapesOf(fourFig).length, 3, "venn caps at three circles");
  ok(joinedTexts(fourFig).includes("“D”"), "the omitted set is named in the note");

  const zeros = groupedTable(2, 1, ["Title", "A:Y1", "B:Y1"], [
    ["a", "0", "0"],
    ["b", "0", "0"],
  ]);
  const zeroFig = figOf("venn", zeros, "grouped").fig;
  for (const s of shapesOf(zeroFig)) ok([s.x0, s.y0, s.x1, s.y1].every(Number.isFinite), "zero sets stay finite");
  ok(joinedTexts(zeroFig).includes("empty"), "zero-size sets are named");

  const emptyFig = figOf("venn", groupedTable(0, 0, ["Title"], []), "grouped").fig;
  ok(Number.isFinite(shapesOf(emptyFig).length), "no columns at all does not throw");
  ok(joinedTexts(emptyFig).includes("at least two"), "empty table explains itself");
});

check("upset build: bars, set sizes, matrix and labels", () => {
  const { fig } = figOf("upset", mainTable, "grouped");
  const traces = fig.data as Record<string, unknown>[];
  const setBars = traces.find((t) => t.type === "bar" && t.orientation === "h")!;
  strictEqual((setBars.customdata as number[]).join(","), "5,4,3", "set-size bars carry the set totals, table order");
  strictEqual((setBars.y as number[]).join(","), "0,1,2", "one bar per matrix row");
  close((setBars.x as number[])[0] / (setBars.x as number[])[1], 5 / 4, 1e-12, "bar widths scale with set size");
  const bars = traces.find((t) => t.type === "bar" && t.orientation !== "h")!;
  strictEqual((bars.y as number[]).join(","), "3,1,1,1,1,1", "intersection bars size-desc by default");
  strictEqual((bars.customdata as string[])[0], "A", "its members name the leading intersection");
  ok((bars.customdata as string[]).includes("A & B & C"), "the triple intersection is present");
  strictEqual((bars.text as string[])[0], "3", "counts labelled by default");
  const matrix = traces.filter((t) => t.type === "scatter" && t.mode === "lines+markers");
  strictEqual(matrix.length, 6, "one membership column per non-empty intersection");
  const triple = matrix.find((t) => (t.y as number[]).join(",") === "0,1,2")!;
  ok(triple, "ABC column connects all three sets");
  const inactive = traces.find((t) => t.type === "scatter" && t.mode === "markers" && t.hoverinfo === "skip")!;
  // 6 intersections x 3 sets - (1+2+1+2+1+3 members) = 18-10 inactive dots.
  strictEqual((inactive.x as number[]).length, 8, "inactive dots fill the rest of the matrix");
  const layout = fig.layout as unknown as { xaxis: { title: { text: string } } };
  strictEqual(layout.xaxis.title.text, "Intersection", "x enumerates intersections; sizes are the y axis (sweep 138)");
  {
    const lay = fig.layout as unknown as { yaxis: { domain: number[]; range: number[] }; yaxis2: { domain: number[]; range: number[] } };
    ok(lay.yaxis.domain[0] > lay.yaxis2.domain[1], "intersection axis stacks above the matrix axis");
    strictEqual(lay.yaxis2.range.join(","), "2.5,-0.5", "matrix rows run top-down over the sets");
    ok(lay.yaxis.range[1] >= 3, "intersection value axis covers the largest intersection");
  }
  ok(textsOf(fig).includes("Set size"), "set-size band is captioned");
  ok(textsOf(fig).includes("A"), "set names annotate their rows");
  const texts = joinedTexts(fig);
  for (const t of ["A", "B", "C"]) ok(texts.includes(t), `set name annotation ${t}`);
});

check("upset build: sort modes, hidden counts, 12-set cap", () => {
  const asc = figOf("upset", mainTable, "grouped", { upsetSort: "size-asc" }).fig;
  const ascBars = (asc.data as Record<string, unknown>[]).find((t) => t.type === "bar" && t.orientation !== "h")!;
  strictEqual((ascBars.y as number[])[0], 1, "size-asc leads with a singleton intersection");
  strictEqual((ascBars.y as number[]).at(-1), 3, "and ends with the largest");
  const deg = figOf("upset", mainTable, "grouped", { upsetSort: "degree-desc" }).fig;
  const degBars = (deg.data as Record<string, unknown>[]).find((t) => t.type === "bar" && t.orientation !== "h")!;
  strictEqual((degBars.customdata as string[])[0], "A & B & C", "degree-desc leads with the triple");
  const hidden = figOf("upset", mainTable, "grouped", { setShowCounts: false }).fig;
  const hiddenBars = (hidden.data as Record<string, unknown>[]).find((t) => t.type === "bar" && t.orientation !== "h")!;
  strictEqual(hiddenBars.text, undefined, "no bar labels when counts off");

  const cols = ["Title", ...Array.from({ length: 13 }, (_, i) => `S${i + 1}:Y1`)];
  const rows = [["e1", ...Array.from({ length: 13 }, (_, i) => (i < 2 ? "1" : "0"))], ["e2", ...Array.from({ length: 13 }, () => "1")]];
  const many = figOf("upset", groupedTable(13, 1, cols, rows), "grouped").fig;
  const setAnnotations = ((many.layout.annotations as Record<string, unknown>[]) ?? []).filter((a) => a.xref === "x" && /^S\d+$/.test(String(a.text)));
  strictEqual(setAnnotations.length, 12, "at most 12 set rows draw");
  ok(joinedTexts(many).includes("S13"), "the 13th set is named in the note");
});

check("upset build: too few sets and no members", () => {
  const one = groupedTable(1, 1, ["Title", "A:Y1"], [["a", "1"]]);
  const oneFig = figOf("upset", one, "grouped").fig;
  strictEqual(oneFig.data.length, 0);
  ok(joinedTexts(oneFig).includes("at least two"));
  const zeros = groupedTable(2, 1, ["Title", "A:Y1", "B:Y1"], [["a", "0", "0"]]);
  const zeroFig = figOf("upset", zeros, "grouped").fig;
  ok(joinedTexts(zeroFig).includes("no intersection"), "all-zero membership explains itself");
});

check("venn build: pairwise demands three circles cannot all meet still draw", () => {
  // B and C both inside A but disjoint: no three-circle placement meets all
  // three pair lenses at once. The drawing must stay finite and labelled.
  const rows = [
    ...Array.from({ length: 5 }, (_, i) => [`ab${i}`, "1", "1", "0"]),
    ...Array.from({ length: 5 }, (_, i) => [`ac${i}`, "1", "0", "1"]),
  ];
  const { fig } = figOf("venn", groupedTable(3, 1, ["Title", "A:Y1", "B:Y1", "C:Y1"], rows), "grouped");
  strictEqual(shapesOf(fig).length, 3);
  for (const s of shapesOf(fig)) ok([s.x0, s.y0, s.x1, s.y1].every(Number.isFinite), "finite circle");
  ok(joinedTexts(fig).includes("5"), "AB region count still labelled");
});

check("column table: each column is a set (same reading, no groups)", () => {
  const t: TableData = {
    columns: ["Title", "Alpha", "Beta"],
    rows: [
      ["e1", "1", "1"],
      ["e2", "1", "0"],
      ["e3", "0", "1"],
    ],
  };
  const m = membershipModel(readTable(t).numeric, "column");
  strictEqual(m.sets.map((s) => `${s.name}=${s.size}`).join(","), "Alpha=2,Beta=2");
  const { fig } = figOf("venn", t, "column");
  strictEqual(shapesOf(fig).length, 2);
  ok(joinedTexts(fig).includes("Alpha") && joinedTexts(fig).includes("Beta"), "column names label the circles");
});

check("offerings and defaults: pickers offer both, sensible starts", () => {
  for (const tt of ["grouped", "column"] as const) {
    const offered = graphOptions(tt).map((o) => o.value);
    ok(offered.includes("venn") && offered.includes("upset"), `${tt} offers venn + upset`);
  }
  strictEqual(graphOptions("contingency").some((o) => o.value === "venn"), false, "contingency does not offer venn");
  strictEqual(newGraphOptions("upset").upsetSort, "size-desc");
  strictEqual(newGraphOptions("venn").setShowCounts, true);
  strictEqual(GRAPHS.upset.label, "UpSet plot");
  strictEqual(GRAPHS.venn.label, "Venn diagram");
});

check("headless figure builder: base and full figures carry the drawing", async () => {
  const nodes: Record<string, ProjectNode> = {
    t1: { id: "t1", type: "table", name: "Sets", parentId: null, tableType: "grouped", data: mainTable },
    g1: { id: "g1", type: "graph", name: "Venn", parentId: "t1", graphType: "venn" },
    g2: { id: "g2", type: "graph", name: "UpSet", parentId: "t1", graphType: "upset" },
  };
  const base = buildBaseFigure(nodes.g1, nodes);
  ok(base, "venn base figure builds headlessly");
  strictEqual(shapesOf(base!).length, 3, "base figure carries the circles the SVG export draws");
  const full = await buildGraphFigure(nodes.g2, nodes, {
    run: async () => ({ error: "no analysis runs for a set diagram" }),
  });
  ok(full.figure, "upset full figure builds headlessly (the export path)");
  // Circles/labels the SVG export contains: shapes in layout, names in annotations.
  const vennTexts = joinedTexts(base!);
  for (const t of ["A", "B", "C"]) ok(vennTexts.includes(t), `export annotation ${t}`);
  ok(JSON.stringify(full.figure!.layout).includes("Intersection size"), "upset y-axis title text exports");
});

check("absent options read as defaults; bogus stored values drop", () => {
  // A graph saved before upsetSort/setShowCounts existed (or with them
  // deleted) draws size-desc with counts shown — and its file opens clean.
  const bare = { ...newGraphOptions("upset") };
  delete bare.upsetSort;
  delete bare.setShowCounts;
  const ds = readTable(mainTable);
  const fig: GraphFigure = GRAPHS.upset.build(ds.numeric, bare, paintOf(bare, 3), ds.titles, ds.summary, "grouped");
  const bars = (fig.data as Record<string, unknown>[]).find((t) => t.type === "bar" && t.orientation !== "h")!;
  strictEqual((bars.y as number[])[0], 3, "absent upsetSort = size-desc");
  strictEqual((bars.text as string[])[0], "3", "absent setShowCounts = shown");

  const payload = {
    nodes: {
      t1: { id: "t1", type: "table", name: "Sets", parentId: null, tableType: "grouped", data: mainTable },
      g1: {
        id: "g1",
        type: "graph",
        name: "UpSet",
        parentId: "t1",
        graphType: "upset",
        graphOptions: { upsetSort: "bogus-mode", setShowCounts: "yes" },
      },
    },
    rootOrder: ["t1"],
    childOrder: { t1: ["g1"] },
    activeNodeId: "g1",
  } as unknown as Parameters<typeof serializeProjectFile>[0];
  const read = parseProjectFile(JSON.parse(serializeProjectFile(payload)) as never);
  if ("error" in read) throw new Error(read.error);
  const opts = read.project.nodes.g1.graphOptions as unknown as Record<string, unknown>;
  strictEqual(opts.upsetSort, undefined, "a bogus stored order drops to absent (= size-desc)");
  strictEqual(opts.setShowCounts, undefined, "a non-boolean stored flag drops to absent (= shown)");
});

let passed = 0;
for (const [name, fn] of queue) {
  await fn();
  passed++;
  console.log(`ok - ${name}`);
}
console.log(`\nseq939: ${passed} checks passed`);

