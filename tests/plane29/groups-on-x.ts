/// <reference types="node" />
// Seq 950 (plane29 lane C) — Groups on X: grouped categorical layout on X.
//
// Clean-room note: specified from public, user-visible behaviour only (a
// separated grouped graph repeats its row labels once per group block, so
// the block itself needs its name on the axis). No private source, text or
// fixtures were read or copied; every fixture here is re-derived.
//
// What is pinned (headless, simulated — figure data only, no native app):
//  - `groupBands: true` + the Separated arrangement draws one centred label
//    per group block below the tick labels, alternating block shading
//    behind the data, and reserves bottom margin for the label row — on
//    grouped bars, grouped scatter and grouped box/violin.
//  - The legend is untouched (same entries, still shown for >1 group): the
//    bands name blocks on the axis, the legend still keys the colours.
//  - Everything else is bit-identical: bands off/absent, interleaved and
//    superimposed arrangements, stacked bars, grouped lines, horizontal
//    bars, a single group, and ungrouped (column) graphs.
//  - The option round-trips through the project file; a non-boolean value
//    in a file reads as absent (off), like the other boolean options.
//
// Run: `node --import tsx tests/plane29/groups-on-x.ts`
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { readTable } from "../../src/lib/dataset";
import { parseProjectText, serializeProjectFile, type ProjectFilePayload } from "../../src/lib/project-file";
import { GRAPHS, newGraphOptions, type GraphFigure } from "../../src/views/graphs";
import { paintOf } from "../../src/views/graphs/plot-helpers";
import type { GraphOptions } from "../../src/store/types";

type BandsLayout = {
  annotations?: { text: string; x: number; y: number; xref: string; yref: string; yshift: number; showarrow: boolean; xanchor: string; yanchor: string; font: { size: number; color: string } }[];
  shapes?: { type: string; xref: string; yref: string; x0: number; x1: number; y0: number; y1: number; fillcolor: string; line: { width: number }; layer: string }[];
  margin?: { l: number; r: number; t: number; b: number };
  showlegend?: boolean;
};

const layoutOf = (fig: GraphFigure) => fig.layout as BandsLayout;
const build = (graphType: keyof typeof GRAPHS, columns: ReturnType<typeof readTable>["numeric"], options: GraphOptions, titles?: (string | null)[]) =>
  GRAPHS[graphType].build(columns, options, paintOf(options, 2), titles);

// A grouped table: 2 groups (Drug, Placebo) × 2 replicates over 3 rows (r1–r3).
const grouped = readTable({
  columns: ["Title", "Drug:Y1", "Drug:Y2", "Placebo:Y1", "Placebo:Y2"],
  rows: [
    ["r1", "1", "2", "3", "4"],
    ["r2", "2", "3", "4", "5"],
    ["r3", "3", "4", "5", "6"],
  ],
  groups: 2,
  replicates: 2,
});

// Separated blocks: block g starts at g * (rows + 1) — Drug at x 0..2, a
// 1-slot gap, Placebo at 4..6. Centres: Drug 1, Placebo 5.
const SEPARATED = { groupLayout: "separated" as const, groupBands: true };
const expectedAnnotations = [
  { text: "Drug", x: 1, y: 0, xref: "x", yref: "paper", yshift: -29, showarrow: false, xanchor: "center", yanchor: "top", font: { size: 13, color: "#111827" } },
  { text: "Placebo", x: 5, y: 0, xref: "x", yref: "paper", yshift: -29, showarrow: false, xanchor: "center", yanchor: "top", font: { size: 13, color: "#111827" } },
];
const expectedShapes = [
  { type: "rect", xref: "x", yref: "paper", x0: 3.5, x1: 6.5, y0: 0, y1: 1, fillcolor: "rgba(0,0,0,0.045)", line: { width: 0 }, layer: "below" },
];

// ── Bands on: grouped bars (separated) ─────────────────────────────────────
{
  const options: GraphOptions = { ...newGraphOptions("grouped-bars"), ...SEPARATED };
  const fig = build("grouped-bars", grouped.numeric, options, grouped.titles);
  const layout = layoutOf(fig);
  deepStrictEqual(layout.annotations, expectedAnnotations, "separated grouped bars: one centred label per group block");
  deepStrictEqual(layout.shapes, expectedShapes, "separated grouped bars: alternating block shading behind the data");
  strictEqual(layout.margin?.b, 52, "bands reserve a second label row under the ticks (16 + 36)");
  strictEqual(layout.showlegend, true, "legend interplay: bands do not replace the colour legend");
  deepStrictEqual(
    (fig.data as { name: string }[]).map((t) => t.name),
    ["Drug", "Placebo"],
    "legend entries stay the group names, in order",
  );
  // Export-data completeness: the exact annotations/shapes Plotly writes to
  // SVG/PNG are the layout data pinned above; names must ride along verbatim.
  ok(JSON.stringify(fig.layout).includes('"Drug"') && JSON.stringify(fig.layout).includes('"Placebo"'), "export carries the band names");
}

// Legend interplay: hiding the legend does not hide the bands (they are the
// axis's own labels), and bands do not force the legend back on.
{
  const layout = layoutOf(
    build("grouped-bars", grouped.numeric, { ...newGraphOptions("grouped-bars"), ...SEPARATED, showLegend: false }, grouped.titles),
  );
  strictEqual(layout.showlegend, false, "legend hidden stays hidden with bands on");
  deepStrictEqual(layout.annotations, expectedAnnotations, "bands still label the blocks with the legend hidden");
}

// Bands on: grouped scatter + grouped box (separated) draw the same bands.
for (const graphType of ["grouped-scatter", "grouped-box"] as const) {
  const options: GraphOptions = { ...newGraphOptions(graphType), ...SEPARATED };
  const layout = layoutOf(build(graphType, grouped.numeric, options, grouped.titles));
  deepStrictEqual(layout.annotations, expectedAnnotations, `${graphType} separated bands: same block labels`);
  deepStrictEqual(layout.shapes, expectedShapes, `${graphType} separated bands: same block shading`);
  strictEqual(layout.margin?.b, 52, `${graphType} separated bands: bottom margin reserved`);
  strictEqual(layout.showlegend, true, `${graphType} separated bands: legend still shown`);
}

// ── Bands off/absent: bit-identical to today ───────────────────────────────
{
  const on = JSON.stringify(build("grouped-bars", grouped.numeric, { ...newGraphOptions("grouped-bars"), groupLayout: "separated" }, grouped.titles));
  const off = JSON.stringify(build("grouped-bars", grouped.numeric, { ...newGraphOptions("grouped-bars"), groupLayout: "separated", groupBands: false }, grouped.titles));
  strictEqual(off, on, "bands off ≡ bands absent (separated grouped bars)");
  strictEqual(layoutOf(JSON.parse(on) as GraphFigure).annotations, undefined, "no band labels when off");
  strictEqual((layoutOf(JSON.parse(on) as GraphFigure).margin ?? {}).b, 16, "no extra bottom margin when off");
}
// Right margin (legend room) is the same with bands on and off.
{
  const offLayout = layoutOf(build("grouped-bars", grouped.numeric, { ...newGraphOptions("grouped-bars"), groupLayout: "separated" }, grouped.titles));
  const onLayout = layoutOf(build("grouped-bars", grouped.numeric, { ...newGraphOptions("grouped-bars"), ...SEPARATED }, grouped.titles));
  strictEqual(onLayout.margin?.r, offLayout.margin?.r, "bands do not eat the legend's right margin");
  strictEqual(onLayout.margin?.t, offLayout.margin?.t, "bands do not move the top margin");
}

// ── Bands are inert outside Separated blocks (paired on/off equality) ──────
{
  const pairs: [string, keyof typeof GRAPHS, GraphOptions, GraphOptions][] = [
    [
      "interleaved bars",
      "grouped-bars",
      { ...newGraphOptions("grouped-bars"), groupLayout: "interleaved", groupBands: true },
      { ...newGraphOptions("grouped-bars"), groupLayout: "interleaved" },
    ],
    [
      "superimposed bars",
      "grouped-bars",
      { ...newGraphOptions("grouped-bars"), groupLayout: "superimposed", groupBands: true },
      { ...newGraphOptions("grouped-bars"), groupLayout: "superimposed" },
    ],
    [
      "grouped lines",
      "grouped-lines",
      { ...newGraphOptions("grouped-lines"), groupBands: true },
      { ...newGraphOptions("grouped-lines") },
    ],
    [
      "horizontal bars (bands are an X-axis feature)",
      "grouped-hbars",
      { ...newGraphOptions("grouped-hbars"), groupLayout: "separated", groupBands: true },
      { ...newGraphOptions("grouped-hbars"), groupLayout: "separated" },
    ],
    [
      "stacked bars",
      "grouped-stacked",
      { ...newGraphOptions("grouped-stacked"), groupLayout: "separated", groupBands: true },
      { ...newGraphOptions("grouped-stacked"), groupLayout: "separated" },
    ],
  ];
  for (const [name, graphType, onOpts, offOpts] of pairs) {
    const on = JSON.stringify(GRAPHS[graphType].build(grouped.numeric, onOpts, paintOf(onOpts, 2), grouped.titles));
    const off = JSON.stringify(GRAPHS[graphType].build(grouped.numeric, offOpts, paintOf(offOpts, 2), grouped.titles));
    strictEqual(on, off, `${name}: bands on ≡ bands off`);
  }
}

// ── Ungrouped graphs: bit-identical with bands on ──────────────────────────
{
  const plain = readTable({
    columns: ["Title", "A", "B"],
    rows: [
      ["r1", "1", "2"],
      ["r2", "2", "3"],
      ["r3", "3", "4"],
    ],
  });
  const on = JSON.stringify(build("individual", plain.numeric, { ...newGraphOptions("individual"), groupBands: true }, plain.titles));
  const off = JSON.stringify(build("individual", plain.numeric, newGraphOptions("individual"), plain.titles));
  strictEqual(on, off, "ungrouped column graph: bands on ≡ off (bit-identical layout data)");
}

// ── One group: nothing to band ─────────────────────────────────────────────
{
  const single = readTable({
    columns: ["Title", "Drug:Y1", "Drug:Y2"],
    rows: [
      ["r1", "1", "2"],
      ["r2", "2", "3"],
    ],
    groups: 1,
    replicates: 2,
  });
  const on = build("grouped-bars", single.numeric, { ...newGraphOptions("grouped-bars"), ...SEPARATED }, single.titles);
  const off = build("grouped-bars", single.numeric, { ...newGraphOptions("grouped-bars"), groupLayout: "separated" }, single.titles);
  strictEqual(JSON.stringify(on), JSON.stringify(off), "single group: bands on ≡ off");
  strictEqual(layoutOf(on).annotations, undefined, "single group: no band label");
}

// ── Persistence: the option round-trips; junk reads as off ─────────────────
{
  const projectWith = (graphOptions: Record<string, unknown>): ProjectFilePayload => ({
    nodes: {
      t1: {
        id: "t1",
        type: "table",
        name: "Grouped",
        tableType: "grouped",
        parentId: null,
        data: { columns: ["Title", "Drug:Y1", "Drug:Y2"], rows: [["r1", "1", "2"]], groups: 1, replicates: 2 },
      },
      g1: {
        id: "g1",
        type: "graph",
        name: "Bars",
        graphType: "grouped-bars",
        parentId: "t1",
        graphOptions: graphOptions as unknown as GraphOptions,
      },
    },
    rootOrder: ["t1"],
    childOrder: { t1: ["g1"], g1: [] },
    activeNodeId: "g1",
  });
  const roundTrip = (p: ProjectFilePayload) => {
    const parsed = parseProjectText(serializeProjectFile(p));
    ok(!("error" in parsed), "serialized project parses");
    return parsed.project.nodes.g1.graphOptions;
  };
  strictEqual(roundTrip(projectWith({ groupBands: true, groupLayout: "separated" }))?.groupBands, true, "groupBands:true survives a save/open");
  strictEqual(roundTrip(projectWith({ groupBands: false }))?.groupBands, false, "groupBands:false survives a save/open");
  strictEqual(roundTrip(projectWith({}))?.groupBands, undefined, "absent groupBands (older file) reads as off");
  strictEqual(roundTrip(projectWith({ groupBands: "yes" }))?.groupBands, undefined, "non-boolean groupBands in a file reads as off");
}

console.log("plane29 groups-on-x: all pins pass (simulated figure data; no native app).");
