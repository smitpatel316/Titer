/// <reference types="node" />
// Pins for plane31 lane A (venn-upset): Venn + UpSet already ship on
// e1e0b77a (seq 939, 2.8.0 — plane26 pins the core geometry/builders).
// This file pins the remainders the lane acceptance names that seq 939
// did not: disjoint/subset/empty builder geometry decoded back to
// element counts, an honest on-figure note when three circles cannot
// realise the pairwise overlaps (never silent wrong areas), UpSet
// disjoint/subset exactness, Multiple Variables tables as a source
// (each variable a set; a label variable never a set), and the
// Graphitix MIT attribution chain. Ordinary stats are untouched.
// Run: `node --import tsx tests/plane31/venn-upset.ts`
import { ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  circleIntersectionArea,
  layoutFromCounts,
} from "../../src/lib/venn-geometry";
import { readTable } from "../../src/lib/dataset";
import type { ProjectNode, TableData } from "../../src/store/types";
import {
  GRAPHS,
  choosableSets,
  graphOptions,
  graphSeriesDataset,
  newGraphOptions,
  plotColumns,
  type GraphFigure,
} from "../../src/views/graphs";
import { buildBaseFigure, buildGraphFigure } from "../../src/views/graphs/graph-figure";
import { paintOf } from "../../src/views/graphs/plot-helpers";
import { membershipModel } from "../../src/views/graphs/venn-upset";

const queue: [string, () => void | Promise<void>][] = [];
const check = (name: string, fn: () => void | Promise<void>) => queue.push([name, fn]);
const close = (actual: number, expected: number, tol: number, what: string) =>
  ok(Math.abs(actual - expected) <= tol, `${what}: got ${actual}, want ${expected} ±${tol}`);

const groupedTable = (groups: number, columns: string[], rows: string[][]): TableData => ({
  columns,
  rows,
  groups,
  replicates: 1,
});

// ── Geometry: disjoint and subset layouts ────────────────────────────────

check("geometry: pairwise-disjoint sets touch, areas exact", () => {
  const L = layoutFromCounts(9, 4, 16, 0, 0, 0);
  close(Math.PI * L.rA ** 2, 9, 1e-9, "A area");
  close(Math.PI * L.rB ** 2, 4, 1e-9, "B area");
  close(Math.PI * L.rC ** 2, 16, 1e-9, "C area");
  const lens = [
    circleIntersectionArea(L.rA, L.rB, L.dAB),
    circleIntersectionArea(L.rA, L.rC, Math.hypot(L.Cx - L.Ax, L.Cy - L.Ay)),
    circleIntersectionArea(L.rB, L.rC, Math.hypot(L.Cx - L.Bx, L.Cy - L.By)),
  ];
  for (const v of lens) ok(v < 1e-6, `disjoint lens ~0, got ${v}`);
  ok(L.dAB >= L.rA + L.rB - 1e-9, "AB centres apart by the radii sum");
});

check("geometry: a subset set sits wholly inside its superset", () => {
  // B (4) wholly inside A (16); C (9) disjoint from both.
  const L = layoutFromCounts(16, 4, 9, 4, 0, 0);
  close(circleIntersectionArea(L.rA, L.rB, L.dAB), 4, 1e-6, "AB lens = the whole of B");
  close(L.dAB, Math.abs(L.rA - L.rB), 1e-9, "contained distance = |rA - rB|");
  ok(Math.hypot(L.Cx - L.Ax, L.Cy - L.Ay) >= L.rA + L.rC - 1e-9, "C touches A from outside");
  ok(Math.hypot(L.Cx - L.Bx, L.Cy - L.By) >= L.rB + L.rC - 1e-9, "C touches B from outside");
});

// ── Builders: disjoint / subset / empty decoded to elements ─────────────

const figOf = (graphType: "venn" | "upset", data: TableData, tableType: "grouped" | "column" | "multiple", patch = {}) => {
  const ds = readTable(data);
  const options = { ...newGraphOptions(graphType), ...patch };
  const fig: GraphFigure = GRAPHS[graphType].build(ds.numeric, options, paintOf(options, 4), ds.titles, ds.summary, tableType);
  return { fig, options, ds };
};
const shapesOf = (fig: GraphFigure) => (fig.layout.shapes as Record<string, number>[]) ?? [];
const textsOf = (fig: GraphFigure) =>
  ((fig.layout.annotations as Record<string, unknown>[]) ?? []).map((a) => String(a.text ?? ""));
const joinedTexts = (fig: GraphFigure) => textsOf(fig).join(" | ");
/** Pairwise lens areas of a built Venn, in element units (per-count area
 *  taken from a named set's known total, as the seq 939 pin does). */
const lensInElements = (fig: GraphFigure, totalIdx: number, totalCount: number) => {
  const shapes = shapesOf(fig);
  const r = shapes.map((s) => (s.x1 - s.x0) / 2);
  const centre = shapes.map((s) => [(s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2]);
  const perCount = Math.PI * r[totalIdx] ** 2 / totalCount;
  const lens = (i: number, j: number) =>
    circleIntersectionArea(r[i], r[j], Math.hypot(centre[i][0] - centre[j][0], centre[i][1] - centre[j][1])) / perCount;
  return { r, centre, lens };
};
const UNREALISABLE = "cannot show all pairwise overlaps exactly";

check("venn build: pairwise-disjoint sets draw touching circles, no warning", () => {
  const rows = [
    ...Array.from({ length: 2 }, (_, i) => [`a${i}`, "1", "0", "0"]),
    ...Array.from({ length: 3 }, (_, i) => [`b${i}`, "0", "1", "0"]),
    ...Array.from({ length: 4 }, (_, i) => [`c${i}`, "0", "0", "1"]),
  ];
  const { fig } = figOf("venn", groupedTable(3, ["Title", "A:Y1", "B:Y1", "C:Y1"], rows), "grouped");
  strictEqual(shapesOf(fig).length, 3);
  const { lens } = lensInElements(fig, 0, 2);
  for (const [i, j] of [[0, 1], [0, 2], [1, 2]] as const)
    ok(lens(i, j) < 0.05, `disjoint lens ${i}${j} ~0 elements, got ${lens(i, j)}`);
  const texts = joinedTexts(fig);
  ok(!texts.includes(UNREALISABLE), "disjoint is realisable: no approximate-overlaps note");
  for (const t of ["2", "3", "4"]) ok(texts.includes(t), `singleton count ${t} labelled`);
  // Export extents: every circle shape inside the fixed axis range.
  for (const s of shapesOf(fig))
    ok(s.x0 >= -1.3 && s.x1 <= 1.3 && s.y0 >= -1.3 && s.y1 <= 1.3, "circle shape within axis range");
});

check("venn build: subset B inside A (two sets) — lens is the whole of B", () => {
  const rows = [
    ...Array.from({ length: 2 }, (_, i) => [`a${i}`, "1", "0"]),
    ...Array.from({ length: 4 }, (_, i) => [`ab${i}`, "1", "1"]),
  ];
  const { fig } = figOf("venn", groupedTable(2, ["Title", "A:Y1", "B:Y1"], rows), "grouped");
  strictEqual(shapesOf(fig).length, 2);
  const { r, centre, lens } = lensInElements(fig, 0, 6);
  close(lens(0, 1), 4, 0.05, "AB lens holds all 4 of B");
  close(
    Math.hypot(centre[0][0] - centre[1][0], centre[0][1] - centre[1][1]),
    Math.abs(r[0] - r[1]),
    0.02 * r[0],
    "B centre at |rA - rB|",
  );
  ok(!joinedTexts(fig).includes(UNREALISABLE), "two sets always realise their one overlap");
});

check("venn build: subset plus a disjoint third set stays exact and unwarned", () => {
  const rows = [
    ...Array.from({ length: 4 }, (_, i) => [`ab${i}`, "1", "1", "0"]),
    ...Array.from({ length: 2 }, (_, i) => [`a${i}`, "1", "0", "0"]),
    ...Array.from({ length: 3 }, (_, i) => [`c${i}`, "0", "0", "1"]),
  ];
  const { fig } = figOf("venn", groupedTable(3, ["Title", "A:Y1", "B:Y1", "C:Y1"], rows), "grouped");
  const { lens } = lensInElements(fig, 0, 6);
  close(lens(0, 1), 4, 0.05, "AB lens = B");
  close(lens(0, 2), 0, 0.05, "AC lens = 0");
  close(lens(1, 2), 0, 0.05, "BC lens = 0");
  ok(!joinedTexts(fig).includes(UNREALISABLE), "realisable subset drawing carries no warning");
});

check("venn build: empty middle set draws at zero size and is named", () => {
  const rows = [
    ["a1", "1", "0", "0"],
    ["a2", "1", "0", "0"],
    ["c1", "0", "0", "1"],
    ["c2", "0", "0", "1"],
  ];
  const { fig } = figOf("venn", groupedTable(3, ["Title", "A:Y1", "B:Y1", "C:Y1"], rows), "grouped");
  const shapes = shapesOf(fig);
  strictEqual(shapes.length, 3);
  strictEqual(shapes[1].x1 - shapes[1].x0, 0, "empty B circle has zero width");
  strictEqual(shapes[1].y1 - shapes[1].y0, 0, "empty B circle has zero height");
  for (const s of shapes) ok([s.x0, s.y0, s.x1, s.y1].every(Number.isFinite), "finite shape coords");
  const texts = joinedTexts(fig);
  ok(texts.includes("empty"), "the empty set is named on the figure");
  ok(!texts.includes(UNREALISABLE), "touching zero-overlaps are realisable");
});

// ── The honest-note remainder: unrealisable pairwise demands ────────────

check("venn build: overlaps three circles cannot meet are flagged on the figure", () => {
  // B and C are each wholly inside A but disjoint from each other:
  // A=10, B=5, C=5, AB=5, AC=5, BC=0 — no three-circle placement meets
  // all three lenses (trilateration clamps and the drawn AC lens comes
  // out 0, not 5). The drawing must say so instead of lying silently.
  const rows = [
    ...Array.from({ length: 5 }, (_, i) => [`ab${i}`, "1", "1", "0"]),
    ...Array.from({ length: 5 }, (_, i) => [`ac${i}`, "1", "0", "1"]),
  ];
  const { fig } = figOf("venn", groupedTable(3, ["Title", "A:Y1", "B:Y1", "C:Y1"], rows), "grouped");
  strictEqual(shapesOf(fig).length, 3, "circles still draw");
  for (const s of shapesOf(fig)) ok([s.x0, s.y0, s.x1, s.y1].every(Number.isFinite), "finite circle");
  const texts = joinedTexts(fig);
  ok(texts.includes(UNREALISABLE), "approximate-overlap note is on the figure");
  ok(texts.includes("overlap areas are approximate"), "note says the areas are approximate");
  ok(texts.includes("5"), "exact region counts are still labelled");
});

check("venn build: the seq 939 fixture counts are realisable — no warning", () => {
  const main = groupedTable(3, ["Title", "A:Y1", "B:Y1", "C:Y1"], [
    ["r1", "1", "0", "0"],
    ["r2", "1", "0", "0"],
    ["r3", "1", "1", "0"],
    ["r4", "0", "1", "0"],
    ["r5", "0", "1", "1"],
    ["r6", "0", "0", "1"],
    ["r7", "1", "1", "1"],
    ["r9", "1", "0", "0"],
  ]);
  const { fig } = figOf("venn", main, "grouped");
  ok(!joinedTexts(fig).includes(UNREALISABLE), "realisable counts carry no warning");
});

// ── UpSet: disjoint / subset exactness ───────────────────────────────────

check("upset build: pairwise-disjoint sets are all singletons", () => {
  const rows = [
    ...Array.from({ length: 2 }, (_, i) => [`a${i}`, "1", "0", "0"]),
    ...Array.from({ length: 3 }, (_, i) => [`b${i}`, "0", "1", "0"]),
    ...Array.from({ length: 4 }, (_, i) => [`c${i}`, "0", "0", "1"]),
  ];
  const { fig } = figOf("upset", groupedTable(3, ["Title", "A:Y1", "B:Y1", "C:Y1"], rows), "grouped");
  const traces = fig.data as Record<string, unknown>[];
  const bars = traces.find((t) => t.type === "bar" && t.orientation !== "h")!;
  strictEqual((bars.y as number[]).join(","), "4,3,2", "singleton intersections size-desc");
  strictEqual((bars.customdata as string[]).join(","), "C,B,A", "each intersection is one set");
  const setBars = traces.find((t) => t.type === "bar" && t.orientation === "h")!;
  strictEqual((setBars.customdata as number[]).join(","), "2,3,4", "set sizes in table order");
});

check("upset build: subset B inside A — intersections are AB and A-only", () => {
  const rows = [
    ...Array.from({ length: 4 }, (_, i) => [`ab${i}`, "1", "1"]),
    ...Array.from({ length: 2 }, (_, i) => [`a${i}`, "1", "0"]),
  ];
  const { fig } = figOf("upset", groupedTable(2, ["Title", "A:Y1", "B:Y1"], rows), "grouped");
  const traces = fig.data as Record<string, unknown>[];
  const bars = traces.find((t) => t.type === "bar" && t.orientation !== "h")!;
  strictEqual((bars.y as number[]).join(","), "4,2", "AB then A-only, size-desc");
  strictEqual((bars.customdata as string[]).join(","), "A & B,A", "membership exact");
});

// ── Multiple Variables tables as a source ────────────────────────────────

const mvTable = (extra: Partial<TableData> = {}): TableData => ({
  columns: ["Title", "Alpha", "Beta", "Gamma"],
  rows: [
    ["r1", "1", "0", "0"],
    ["r2", "1", "1", "0"],
    ["r3", "0", "1", "1"],
    ["r4", "0", "0", "1"],
    ["r5", "1", "1", "1"],
  ],
  ...extra,
});

check("multiple-variables table: pickers offer venn + upset, variables are sets", () => {
  const offered = graphOptions("multiple").map((o) => o.value);
  ok(offered.includes("venn"), "multiple offers venn");
  ok(offered.includes("upset"), "multiple offers upset");
  const m = membershipModel(readTable(mvTable()).numeric, "multiple");
  strictEqual(m.sets.map((s) => `${s.name}=${s.size}`).join(","), "Alpha=3,Beta=3,Gamma=3");
  const { fig } = figOf("venn", mvTable(), "multiple");
  strictEqual(shapesOf(fig).length, 3, "one circle per variable");
  for (const t of ["Alpha", "Beta", "Gamma"]) ok(joinedTexts(fig).includes(t), `variable ${t} labels its circle`);
});

check("multiple-variables table: full headless figures build for both kinds", async () => {
  const nodes: Record<string, ProjectNode> = {
    t1: { id: "t1", type: "table", name: "MV sets", parentId: null, tableType: "multiple", data: mvTable() },
    g1: { id: "g1", type: "graph", name: "Venn", parentId: "t1", graphType: "venn" },
    g2: { id: "g2", type: "graph", name: "UpSet", parentId: "t1", graphType: "upset" },
  };
  const base = buildBaseFigure(nodes.g1, nodes);
  ok(base, "venn base figure builds from an MV table");
  strictEqual(shapesOf(base!).length, 3);
  const full = await buildGraphFigure(nodes.g2, nodes, { run: async () => ({ error: "no analysis runs for a set diagram" }) });
  ok(full.figure, "upset full figure builds from an MV table (the export path)");
  ok(JSON.stringify(full.figure!.layout).includes("Intersection size"), "upset axis title exports");
});

check("multiple-variables table: a label variable is never a set", () => {
  const data = mvTable({ variableTypes: { Beta: { type: "label", manual: true } } });
  const ds = readTable(data);
  const options = newGraphOptions("venn");
  const cols = plotColumns(ds, "venn", options, "multiple").map((c) => c.name);
  ok(!cols.includes("Beta"), `label variable absent from drawn columns (got ${cols.join(",")})`);
  ok(cols.includes("Alpha") && cols.includes("Gamma"), "data variables still drawn");
  ok(!choosableSets("venn", ds, "multiple").includes("Beta"), "label set not choosable");
  ok(!graphSeriesDataset("venn", ds, "multiple", options).includes("Beta"), "label set not a series");
  const nodes: Record<string, ProjectNode> = {
    t1: { id: "t1", type: "table", name: "MV sets", parentId: null, tableType: "multiple", data },
    g1: { id: "g1", type: "graph", name: "Venn", parentId: "t1", graphType: "venn" },
  };
  const base = buildBaseFigure(nodes.g1, nodes);
  ok(base, "venn builds with a label variable present");
  strictEqual(shapesOf(base!).length, 2, "only the two data variables draw circles");
  ok(!textsOf(base!).includes("Beta"), "the label variable names no set");
});

// ── Attribution chain (Graphitix MIT port) ───────────────────────────────

check("attribution: geometry header and THIRD-PARTY-NOTICES carry the Graphitix MIT entry", () => {
  const geom = readFileSync(new URL("../../src/lib/venn-geometry.ts", import.meta.url), "utf8");
  ok(geom.includes("Graphitix"), "geometry header names Graphitix");
  ok(geom.includes("MIT"), "geometry header states the MIT licence");
  ok(geom.includes("6cd6fe88f7b9cd31f741fef3007a01912e0b64fa"), "geometry header pins the upstream commit");
  const notices = readFileSync(new URL("../../THIRD-PARTY-NOTICES.md", import.meta.url), "utf8");
  ok(notices.includes("Graphitix"), "NOTICE file names Graphitix");
  ok(notices.includes("MIT, © 2026 Michel Wassef"), "NOTICE carries licence + copyright");
  ok(notices.includes("src/lib/venn-geometry.ts"), "NOTICE maps the entry to the ported file");
});

let passed = 0;
for (const [name, fn] of queue) {
  await fn();
  passed++;
  console.log(`ok - ${name}`);
}
console.log(`\nplane31 venn-upset: ${passed} checks passed`);
