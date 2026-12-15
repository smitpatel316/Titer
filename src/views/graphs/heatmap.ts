// "Heatmap": one cell per value — on a Multiple Variables table each column is a
// variable and each row a subject, on a Contingency table each cell a count, on a
// Grouped table each cell a group's mean or median on that row (`plotColumns`). Cell
// color encodes magnitude along the graph's palette; row order matches the table
// (Y axis reversed).
import type { GraphOptions } from "../../store/types";
import type { GraphModule, GraphFigure } from ".";
import type { Column } from "../../lib/dataset";
import { num } from "../../lib/format";
import { colorscaleOf, paletteOf } from "../../lib/palettes";
import { heatmapLayout, rowCountOf, rowLabels, type Paint } from "./plot-helpers";

function build(columns: Column[], options: GraphOptions, _paint: Paint, titles?: (string | null)[]): GraphFigure {
  const rows = rowCountOf(columns);
  const y = rowLabels(rows, titles);
  const z: (number | null)[][] = [];
  for (let r = 0; r < rows; r++) {
    z.push(columns.map((c) => c.byRow[r] ?? null));
  }
  return {
    data: [
      {
        type: "heatmap",
        x: columns.map((c) => c.name),
        y,
        z,
        colorscale: colorscaleOf(paletteOf(options)),
        showscale: options.showLegend ?? options.heatmapShowScale,
        // Its color legend: right of the cells, or where it was moved; its numbers written
        // out, as the axes' (never "10µ").
        colorbar: { exponentformat: "none", ...options.legend },
        hoverongaps: false,
        ...(options.heatmapShowValues
          ? {
              // The values, formatted with the shared num() (4 sig figs) —
              // the raw %{z} printed every digit, so a long value overflowed
              // its narrow cell and overlapped its neighbours (G-F13). A
              // gap cell stays blank; hover still shows the raw value.
              text: z.map((row) => row.map((v) => (v == null ? "" : num(v)))),
              texttemplate: "%{text}",
              textfont: { size: Math.max(options.fontSize - 3, 8) },
            }
          : {}),
      },
    ],
    layout: heatmapLayout(
      options,
      columns.map((c) => c.name),
      y,
    ),
  };
}

export const heatmap: GraphModule = {
  label: "Heatmap",
  family: "heatmap",
  axes: () => ({ x: "labels", y: "labels" }),
  palette: "viridis",
  build,
};
