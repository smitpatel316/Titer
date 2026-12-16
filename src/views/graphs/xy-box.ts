// "Box at X" (seq 362): a box plot at each distinct X value on a numeric X
// axis — the XY twin of Box and violin (which stands its boxes at category
// places). Each Y data set is one trace holding its boxes at their X values
// (quartiles and whiskers per `options.whisker`, via `boxTrace`, as the
// column/grouped boxes compute them); a set's box width comes from the X
// spacing (the closest pair of distinct X values, at 60%), so boxes at
// unevenly spaced X values keep readable widths. With a single distinct X
// there is no spacing to read, so the width is 1 data unit. Individual
// points overlay when asked (`showPoints`, or the min-max-all whiskers),
// jittered within the box width; values past the whiskers draw as points
// of their own while points are hidden, as on Box and violin.
import type { GraphOptions } from "../../store/types";
import type { GraphModule, GraphFigure } from ".";
import { splitXY, xyPoints, type Column } from "../../lib/dataset";
import { pointKeyOf } from "../../lib/columns";
import type { SummaryFormat } from "../../lib/summary-format";
import { addNote, boxTrace, jitter, rightYDataset, seriesPoints, whiskerBounds, xErrorColumn, XY_AXES, xyLayout, type Paint } from "./plot-helpers";
import { densify } from "./dense-points";

function build(columns: Column[], options: GraphOptions, paint: Paint, _titles?: (string | null)[], summary?: SummaryFormat): GraphFigure {
  // A summary table's Y sets are Mean/SD/N sub-columns, not replicates
  // to box: creation is restricted to raw tables, but a table switched
  // to a summary format after the graph was made (or a file) would
  // pool Mean+SD+N into each box — note and refuse, as density/
  // raincloud do (sweep 129 L3).
  if (summary && summary !== "replicates") {
    const fig: GraphFigure = { data: [], layout: xyLayout(options, columns[0]?.name ?? "X", 0) };
    addNote(fig, "A box at X needs the raw values — this table holds summaries (means and errors).", options);
    return fig;
  }
  const { x: xCol, ys: allYs } = splitXY(columns);
  // The X-error column, while X error bars are on, is metadata — not a series
  // to box (as on the XY bar graph).
  const xErr = xCol && options.xError ? xErrorColumn(columns, xCol) : undefined;
  const ys = xErr ? allYs.filter((s) => s.name !== xErr.name) : allYs;
  if (!xCol || ys.length === 0) return { data: [], layout: xyLayout(options, columns[0]?.name ?? "X", 0) };

  const right = rightYDataset(options, ys.map((y) => y.name));
  const showPoints = options.showPoints || options.whisker === "min-max-all";
  const data: unknown[] = [];

  ys.forEach((set, i) => {
    const pts = xyPoints(xCol, set);
    // Values at each distinct X, X ascending so the boxes read left to right.
    const byX = new Map<number, { y: number; row: number; col: string }[]>();
    pts.x.forEach((xv, k) => {
      const list = byX.get(xv) ?? [];
      list.push({ y: pts.y[k], row: pts.rows[k], col: pts.columns[k] });
      byX.set(xv, list);
    });
    const distinct = [...byX.keys()].sort((a, b) => a - b);
    if (!distinct.length) return;
    const gaps = distinct.slice(1).map((xv, k) => xv - distinct[k]).filter((g) => g > 0);
    // Loop, not Math.min(...gaps): spreading ~125k+ gaps throws RangeError
    // on the argument limit, and a table may hold far more distinct X.
    let minGap = Infinity;
    for (const g of gaps) if (g < minGap) minGap = g;
    const width = gaps.length ? minGap * 0.6 : 1;

    data.push({
      type: "box",
      name: set.name,
      ...(set.name === right ? { yaxis: "y2" } : {}),
      fillcolor: paint.fill(set.name, i),
      line: paint.edge(set.name, i),
      hoverinfo: "y",
      width,
      boxpoints: false,
      whiskerwidth: options.whiskerWidth ?? 0.5,
      ...boxTrace(
        distinct,
        distinct.map((xv) => byX.get(xv)!.map((p) => p.y)),
        options.whisker,
      ),
    });

    if (showPoints) {
      const keys = pts.rows.map((r, k) => pointKeyOf(pts.columns[k], r));
      data.push({
        type: "scatter",
        mode: "markers",
        name: set.name,
        ...(set.name === right ? { yaxis: "y2" } : {}),
        x: pts.x.map((xv, k) => xv + jitter(i, k) * width),
        y: pts.y,
        ...seriesPoints(paint, set.name, i, keys),
        hoverinfo: "x+y",
        showlegend: false,
      });
    } else {
      // Values past the whiskers, at their X — drawn as points of their own
      // while the points are hidden, as on Box and violin.
      const ox: number[] = [];
      const oy: number[] = [];
      const okeys: string[] = [];
      for (const xv of distinct) {
        const list = byX.get(xv)!;
        const { outliers } = whiskerBounds(list.map((p) => p.y), options.whisker);
        if (!outliers.length) continue;
        for (const p of list) {
          if (!outliers.includes(p.y)) continue;
          ox.push(xv);
          oy.push(p.y);
          okeys.push(pointKeyOf(p.col, p.row));
        }
      }
      if (oy.length)
        data.push({
          type: "scatter",
          mode: "markers",
          ...(set.name === right ? { yaxis: "y2" } : {}),
          x: ox,
          y: oy,
          ...seriesPoints(paint, set.name, i, okeys),
          hoverinfo: "x+y",
          showlegend: false,
        });
    }
  });

  return densify(
    {
      data,
      layout: xyLayout(options, xCol.name, ys.length, {
        seriesNames: ys.map((y) => y.name),
        rightY: right,
        yName: ys.length === 1 ? ys[0].name : "",
      }),
    },
    options,
  );
}

export const xyBox: GraphModule = {
  label: "Box at X",
  family: "xy",
  axes: XY_AXES,
  defaults: { fill: 0.5, pointSize: 5, outline: 2 },
  points: (options) => options.showPoints || options.whisker === "min-max-all",
  build,
};
