// "Horizontal bars" for a Column table (seq 720, Helix 1.1.5 compat): each
// column's center (mean or median) as a bar lying across, with its error
// whiskers along X — the horizontal twin of Mean or median and error's bars.
// Each column is its own trace so it can carry its own series color; with
// showPoints the individual values overlay their column's bar, jittered
// across it. Clean-room: built from the file-format description of the
// graph type, not from upstream code.
import type { GraphOptions } from "../../store/types";
import type { GraphModule, GraphFigure } from ".";
import type { Column } from "../../lib/dataset";
import { barBaseOf, barLabelParts, barValuesOf, centers, errorsForColumns, horizontalBaseLayout, scatterOffsets, seriesPoints, type Paint } from "./plot-helpers";
import type { SummaryFormat } from "../../lib/summary-format";
import { pointKeyOf } from "../../lib/columns";

function build(
  columns: Column[],
  options: GraphOptions,
  paint: Paint,
  _titles?: (string | null)[],
  summary?: SummaryFormat,
): GraphFigure {
  const center = centers(columns, options.center, options.series);
  const errs = errorsForColumns(columns, options.error, center, options.series, summary);
  // A summary table holds no individual values to overlay (seq 722).
  const showPoints = options.showPoints && (summary === undefined || summary === "replicates");
  const data: unknown[] = [];

  columns.forEach((c, i) => {
    data.push({
      type: "bar",
      orientation: "h",
      width: 0.6,
      offsetgroup: "column",
      x: barValuesOf(options, [center[i]]),
      y: [i],
      marker: paint.bars(c.name, i),
      error_x: errs
        ? paint.errorBars(c.name, i, [errs.error[i]], errs.errorMinus ? [errs.errorMinus[i]] : undefined)
        : { visible: false },
      ...barBaseOf(options),
      ...barLabelParts(options, [center[i]]),
      hoverinfo: "x",
      ...(options.showLegend ? { name: c.name } : {}),
    });
    if (showPoints) {
      const offs = scatterOffsets(c.values, options.scatterStyle, i);
      data.push({
        type: "scatter",
        mode: "markers",
        x: c.values,
        y: c.values.map((_, vi) => i + offs[vi]),
        ...seriesPoints(
          paint,
          c.name,
          i,
          c.rows.map((r) => pointKeyOf(c.name, r)),
        ),
        hoverinfo: "x",
        showlegend: false,
      });
    }
  });

  return {
    data,
    layout: horizontalBaseLayout(
      options,
      columns.map((c) => c.name),
    ),
  };
}

export const columnHbars: GraphModule = {
  label: "Horizontal bars",
  family: "column",
  axes: () => ({ x: "scale", y: "labels" }),
  horizontal: true,
  patterns: () => true,
  points: (options) => options.showPoints,
  summarizes: () => true,
  build,
};
