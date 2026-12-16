// "XY area": each Y data set drawn as a line with the area beneath it filled,
// against the shared X (replicates as each X's center, `xyDrawn`).
import type { GraphOptions } from "../../store/types";
import type { GraphModule, GraphFigure } from ".";
import { splitXY, type Column } from "../../lib/dataset";
import type { SummaryFormat } from "../../lib/summary-format";
import { errorBandTraces, rightYDataset, xErrorColumn, XY_AXES, xyDrawn, xyLayout, type Paint } from "./plot-helpers";

function build(columns: Column[], options: GraphOptions, paint: Paint, _titles?: (string | null)[], summary?: SummaryFormat): GraphFigure {
  const { x: xCol, ys: allYs } = splitXY(columns);
  // The X-error column, while X error bars are on, is the bars — not a series.
  const xErr = xCol && options.xError ? xErrorColumn(columns, xCol) : undefined;
  const ys = xErr ? allYs.filter((s) => s.name !== xErr.name) : allYs;
  if (!xCol || ys.length === 0) return { data: [], layout: xyLayout(options, columns[0]?.name ?? "X", 0) };

  const right = rightYDataset(options, ys.map((y) => y.name));
  const data = ys.flatMap((set, i) => {
    // An area joins one value per X: replicates as their center, whatever `xyReplicates`.
    const raw = xyDrawn(xCol, set, { ...options, xyReplicates: "mean" }, summary, xErr);
    // Filled in X order, not table row order: the fill must follow the trend.
    const order = raw.x.map((_, k) => k).sort((a, b) => raw.x[a] - raw.x[b]);
    const drawn = {
      x: order.map((k) => raw.x[k]),
      y: order.map((k) => raw.y[k]),
      ...(raw.errors ? { errors: order.map((k) => raw.errors![k]) } : {}),
      ...(raw.errorMinus ? { errorMinus: order.map((k) => raw.errorMinus![k]) } : {}),
      ...(raw.xErrors ? { xErrors: order.map((k) => raw.xErrors![k]) } : {}),
    };
    const over = paint.pattern(set.name, i);
    // The shaded envelope (seq 366) under the area, from the same errors
    // the whiskers draw; X errors stay whiskers, as on the scatter.
    const band = options.errorStyle === "band" && drawn.errors;
    const trace = {
      type: "scatter",
      mode: "lines",
      name: set.name,
      x: drawn.x,
      y: drawn.y,
      ...(set.name === right ? { yaxis: "y2" } : {}),
      line: paint.edge(set.name, i),
      fill: "tozeroy",
      fillcolor: paint.fill(set.name, i),
      ...(over && { fillpattern: over }),
      ...(drawn.errors && !band ? { error_y: paint.errorBars(set.name, i, drawn.errors, drawn.errorMinus) } : {}),
      ...(drawn.xErrors ? { error_x: paint.errorBars(set.name, i, drawn.xErrors) } : {}),
      // In band mode the band traces carry this legend group; the area
      // must share it or a legend click hides the area and leaves its
      // band drawn.
      ...(band ? { legendgroup: set.name } : {}),
      hoverinfo: "x+y",
    };
    return band
      ? [
          ...errorBandTraces(paint, options, set.name, i, drawn.x, drawn.y, drawn.errors!, drawn.errorMinus, {
            ...(set.name === right ? { yaxis: "y2" } : {}),
            legendgroup: set.name,
          }),
          trace,
        ]
      : [trace];
  });

  return { data, layout: xyLayout(options, xCol.name, ys.length, { zeroBase: true, seriesNames: ys.map((y) => y.name), rightY: right }) };
}

export const xyArea: GraphModule = {
  label: "Area",
  family: "xy",
  axes: XY_AXES,
  defaults: { fill: 0.5, outline: 2 },
  patterns: () => true,
  // An area joins one value per X: replicates as their center, whatever `xyReplicates`.
  summarizes: () => true,
  build,
};
