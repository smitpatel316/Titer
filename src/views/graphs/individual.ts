// "Individual values": every data point, jittered, with a mean/median line per
// column, optional bars behind, and optional error bars.
// Each column is its own trace so it can carry its own series color.
import type { GraphOptions } from "../../store/types";
import type { GraphModule, GraphFigure } from ".";
import type { Column } from "../../lib/dataset";
import type { SummaryFormat } from "../../lib/summary-format";
import { baseLayout, CATEGORY_AXES, centers, COLUMN_BAR, errors, scatterOffsets, seriesPoints, type Paint } from "./plot-helpers";
import { pointKeyOf } from "../../lib/columns";
import { densify } from "./dense-points";

function build(
  columns: Column[],
  options: GraphOptions,
  paint: Paint,
  _titles?: (string | null)[],
  summary?: SummaryFormat,
): GraphFigure {
  const center = centers(columns, options.center, options.series);
  const errs = errors(columns, options.error, center, options.series, summary);
  const data: unknown[] = [];

  columns.forEach((c, i) => {
    // Optional bar at the center value, behind the points.
    if (options.bars) {
      data.push({
        ...COLUMN_BAR,
        x: [i],
        y: [center[i]],
        marker: paint.bars(c.name, i),
        hoverinfo: "skip",
        ...(options.showLegend ? { showlegend: false } : {}),
      });
    }

    // Short horizontal line at this column's center value.
    data.push({
      type: "scatter",
      mode: "lines",
      x: [i - 0.28, i + 0.28],
      y: [center[i], center[i]],
      line: paint.centerLine(c.name, i),
      hoverinfo: "skip",
      ...(options.showLegend ? { showlegend: false } : {}),
    });

    // Error whiskers on an invisible marker at the center.
    if (errs) {
      data.push({
        type: "scatter",
        mode: "markers",
        x: [i],
        y: [center[i]],
        marker: { opacity: 0 },
        error_y: paint.errorBars(c.name, i, [errs.error[i]], errs.errorMinus ? [errs.errorMinus[i]] : undefined),
        hoverinfo: "skip",
        ...(options.showLegend ? { showlegend: false } : {}),
      });
    }

    // This column's individual points, spread sideways per the scatter style.
    const offs = scatterOffsets(c.values, options.scatterStyle, i);
    data.push({
      type: "scatter",
      mode: "markers",
      x: c.values.map((_, vi) => i + offs[vi]),
      y: c.values,
      ...seriesPoints(
        paint,
        c.name,
        i,
        c.rows.map((r) => pointKeyOf(c.name, r)),
      ),
      hoverinfo: "y",
      ...(options.showLegend ? { name: c.name } : {}),
    });
  });

  return densify(
    {
      data,
      layout: baseLayout(
        options,
        columns.map((c) => c.name),
        { zeroBase: options.bars },
      ),
    },
    options,
  );
}

export const individual: GraphModule = {
  label: "Individual values",
  family: "column",
  axes: CATEGORY_AXES,
  defaults: { fill: 0.5 },
  points: () => true,
  patterns: (options) => options.bars,
  summarizes: () => true,
  build,
};
