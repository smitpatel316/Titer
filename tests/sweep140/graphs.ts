/// <reference types="node" />
// Sweep 140 lane B pins (graphs): window e2fc5b48..23729c29 — radar,
// group bands, axis number formats, drawn-text emphasis, unified
// selection. Run: node --import tsx tests/sweep140/graphs.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readTable } from "../../src/lib/dataset";
import { formatFigureLabels, formatLabelForPlotly } from "../../src/lib/label-format";
import type { Drawing, GraphOptions } from "../../src/store/types";
import { GRAPHS, newGraphOptions, type GraphFigure } from "../../src/views/graphs";
import { drawingParts } from "../../src/views/graphs/drawings/drawings";
import { withInset } from "../../src/views/graphs/graph-inset";
import { paintOf } from "../../src/views/graphs/plot-helpers";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel: string) => readFileSync(resolve(root, rel), "utf8");

let passed = 0;
async function test(name: string, fn: () => Promise<void> | void) {
  await fn();
  passed++;
  console.log(`ok   ${name}`);
}

// ── Underlined text with a subscript showed literal <u> tags ─────────
// Seq 952 added <u> to FORMATTED_TAG and SAFE_TAG but not to the
// FORMATTED_PART splitter, so an already-formatted label carrying
// <u> plus a raw ^/_/> had its underline escaped to &lt;u&gt;.
await test("underlined label with a subscript keeps its underline", () => {
  assert.equal(formatLabelForPlotly("<u>H_2O</u>"), "<u>H<sub>2</sub>O</u>");
  assert.equal(formatLabelForPlotly("<b><u>a>b</u></b>"), "<b><u>a&gt;b</u></b>");
  // Idempotent: the formatted output is a fixed point.
  assert.equal(formatLabelForPlotly("<u>H<sub>2</sub>O</u>"), "<u>H<sub>2</sub>O</u>");
  // A drawn text with underline emphasis rides the same path.
  const drawing: Drawing = {
    kind: "text",
    x0: 0,
    y0: 0,
    width: 1,
    dash: "solid",
    text: "H_2O",
    underline: true,
  };
  const { annotations } = drawingParts([drawing], { x: false, y: false }, 13);
  const fig = formatFigureLabels({ data: [], layout: { annotations } });
  const text = (fig.layout.annotations as { text: string }[])[0]!.text;
  assert.equal(text, "<u>H<sub>2</sub>O</u>");
});

// ── Radar: plain radial figures, finite radial range ────────────────
const radarFig = (patch: Partial<GraphOptions> = {}, cell = "100000") => {
  const ds = readTable({
    columns: ["Title", "Control:Y1", "Drug:Y1"],
    rows: [
      ["Speed", cell, "2"],
      ["Strength", "4", "2"],
      ["Endurance", "3", "8"],
    ],
    groups: 2,
    replicates: 1,
  });
  const options = { ...newGraphOptions("radar"), ...patch };
  return GRAPHS.radar.build(ds.numeric, options, paintOf(options, 2), ds.titles, ds.summary, "grouped");
};

await test("radar radial axis writes plain figures like other automatic axes", () => {
  const polar = radarFig().layout.polar as { radialaxis: Record<string, unknown> };
  assert.equal(polar.radialaxis.tickformat, "~r");
  assert.equal(polar.radialaxis.exponentformat, "none");
});

await test("radar radial range stays finite at the double limit", () => {
  const polar = radarFig({}, "1.79e308").layout.polar as { radialaxis: { range: number[] } };
  assert.ok(Number.isFinite(polar.radialaxis.range[1]), `range ${polar.radialaxis.range}`);
});

// ── Group bands: margin/yshift grow with font and X title ───────────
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
const bandsLayout = (patch: Partial<GraphOptions>) => {
  const options: GraphOptions = {
    ...newGraphOptions("grouped-bars"),
    groupLayout: "separated",
    groupBands: true,
    ...patch,
  };
  const fig = GRAPHS["grouped-bars"].build(grouped.numeric, options, paintOf(options, 2), grouped.titles);
  return fig.layout as {
    margin: { b: number };
    annotations: { text: string; yshift: number }[];
  };
};

await test("group bands keep the seq 950 geometry at the default font", () => {
  const layout = bandsLayout({});
  assert.equal(layout.margin.b, 52);
  assert.equal(layout.annotations[0]!.yshift, -29);
});

await test("group bands reserve margin for a large font instead of clipping", () => {
  const layout = bandsLayout({ fontSize: 28 });
  assert.equal(layout.annotations[0]!.yshift, -44);
  // Band-name bottom sits 44 + ~34px below the plot edge.
  assert.ok(layout.margin.b >= 78, `margin.b ${layout.margin.b}`);
});

await test("group bands step past an X-axis title instead of printing over it", () => {
  const layout = bandsLayout({ xLabel: "Condition" });
  assert.ok(layout.annotations[0]!.yshift < -29, `yshift ${layout.annotations[0]!.yshift}`);
  assert.ok(layout.margin.b > 52, `margin.b ${layout.margin.b}`);
});

// ── Inset axes keep the chosen number format ─────────────────────────
const insetFig = (patch: Partial<GraphOptions>): GraphFigure => {
  const fig: GraphFigure = {
    data: [{ type: "scatter", x: [0, 1], y: [0, 1] }],
    layout: { xaxis: { type: "linear" }, yaxis: { type: "linear" } },
  };
  const options: GraphOptions = {
    ...newGraphOptions("xy-scatter"),
    inset: { xMin: 0, xMax: 1, yMin: 0, yMax: 1, xDomain: [0.6, 0.95], yDomain: [0.65, 0.95] },
    ...patch,
  };
  return withInset(fig, options);
};
const axisOf = (fig: GraphFigure, key: string) => fig.layout[key] as Record<string, unknown>;

await test("inset axes take the explicit axis number formats", () => {
  const fig = insetFig({
    xNumberFormat: { format: "decimal", decimals: 2 },
    yNumberFormat: { format: "scientific", decimals: 1 },
  });
  assert.equal(axisOf(fig, "xaxis2").tickformat, ".2f");
  assert.equal(axisOf(fig, "yaxis2").tickformat, ".1e");
  const power = insetFig({ yNumberFormat: { format: "power" } });
  assert.equal(axisOf(power, "yaxis2").exponentformat, "power");
  assert.equal(axisOf(power, "yaxis2").tickformat, undefined);
  // Automatic stays plain figures (seq 951).
  const auto = insetFig({});
  assert.equal(axisOf(auto, "xaxis2").tickformat, "~r");
  assert.equal(axisOf(auto, "yaxis2").tickformat, "~r");
});

// ── A reflected selection is not republished as the graph's own ─────
// The ring holds only drawn points in the published rows; republishing
// shrank the shared rows and flipped the origin to the graph.
await test("graph view guards the unified-selection publish against reflections", () => {
  const src = read("src/views/graphs/graph-view.tsx");
  assert.ok(src.includes("const reflectedSelection = React.useRef(false)"));
  assert.ok(
    src.includes("if (!reflectedSelection.current)\n        setUnifiedFromGraph("),
    "publish is guarded",
  );
  assert.ok(src.includes("reflectedSelection.current = true;"), "reflection sets the guard");
  const clears = src.split("reflectedSelection.current = false;").length - 1;
  assert.ok(clears >= 4, `every hand pick clears the guard (found ${clears})`);
});

console.log(`\nsweep140 graphs: ${passed} checks passed`);
