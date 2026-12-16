// "XY scatter": each Y data set plotted against the shared X, as points, a
// connecting line, or both (Prism's Scatter / Scatter+line / Line-only icons
// collapsed into one graph type via a style toggle). Replicates are drawn each, or
// as each X's center with its error bars (`xyDrawn`).
import type { GraphOptions } from "../../store/types";
import type { GraphModule, GraphFigure } from ".";
import { splitXY, xyPoints, type Column } from "../../lib/dataset";
import { pointKeyOf } from "../../lib/columns";
import type { SummaryFormat } from "../../lib/summary-format";
import { errorBandTraces, pointOffsetOf, rightYDataset, seriesMarker, seriesPoints, xErrorColumn, XY_AXES, xyDrawn, xyLayout, type Paint } from "./plot-helpers";
import { densify, DENSE_POINTS } from "./dense-points";

/** The bubble plot's cap, which shares this number: its per-point sizes
 *  and colors cannot scalarize onto the dense layer (`dense-points.ts`),
 *  so it still stride-thins and says so. The XY scatter itself no longer
 *  thins — above `DENSE_POINTS` its points draw on WebGL, all of them. */
export const XY_SCATTER_MAX_POINTS = DENSE_POINTS;

function build(columns: Column[], options: GraphOptions, paint: Paint, _titles?: (string | null)[], summary?: SummaryFormat): GraphFigure {
  const { x: xCol, ys: allYs } = splitXY(columns);
  // The X-error column, while X error bars are on, is the bars — not a series.
  const xErr = xCol && options.xError ? xErrorColumn(columns, xCol) : undefined;
  const ys = xErr ? allYs.filter((s) => s.name !== xErr.name) : allYs;
  if (!xCol || ys.length === 0) return { data: [], layout: xyLayout(options, columns[0]?.name ?? "X", 0) };

  // Spaghetti (seq 362): one connecting line per replicate across X — the k-th
  // value at each X joins the k-th at the next — over every point. A set with
  // no repeated X has a single replicate, so it reads as one line through its
  // points sorted by X. Nulls between replicates break the one lines trace
  // into separate strands. Replicates are each value, whatever `xyReplicates`
  // says (a summary table's stored Means carry no replicates to strand).
  if (options.xyStyle === "spaghetti") {
    const right = rightYDataset(options, ys.map((y) => y.name));
    const data = ys.flatMap((set, i) => {
      const pts = xyPoints(xCol, set);
      const keys = pts.rows.map((r, k) => pointKeyOf(pts.columns[k], r));
      const xs = [...pts.x];
      const ysv = [...pts.y];
      const nudgeAt = (k: number) => {
        const o = pointOffsetOf(options, keys[k]);
        if (o) {
          xs[k] += o.x;
          ysv[k] += o.y;
        }
      };
      pts.x.forEach((_, k) => nudgeAt(k));
      // the k-th point at each X starts replicate k's strand
      const seen = new Map<number, number>();
      const strands = new Map<number, number[]>();
      pts.x.forEach((xv, k) => {
        const occ = seen.get(xv) ?? 0;
        seen.set(xv, occ + 1);
        const strand = strands.get(occ) ?? [];
        strand.push(k);
        strands.set(occ, strand);
      });
      const lineX: (number | null)[] = [];
      const lineY: (number | null)[] = [];
      // Low#319 spaghetti sub-scope, provable case only: when every present
      // point sits on one strand, a blank row's strand is not a choice —
      // it is that strand. The row (numeric X, no value in this set) joins
      // the line as a missing entry at its X, so the line breaks there
      // with connectGaps off and joins across it with the flag on (safe
      // here: a single strand has no separators for connectgaps to jump).
      // With several strands, which strand a blank belongs to stays
      // undecided (#242) and blanks keep the paired-points assignment.
      const singleStrand = strands.size === 1 ? [...strands.values()][0] : undefined;
      if (singleStrand) {
        const gaps = xCol.rows.filter((r) => set.columns.every((c) => c.byRow[r] == null));
        const entries = [
          ...singleStrand.map((k) => ({ sx: pts.x[k]!, x: xs[k]!, y: ysv[k]! as number | null })),
          ...gaps.map((r) => ({ sx: xCol.byRow[r]!, x: xCol.byRow[r]!, y: null as number | null })),
        ].sort((a, b) => a.sx - b.sx);
        for (const e of entries) {
          lineX.push(e.x);
          lineY.push(e.y);
        }
      } else {
        for (const idxs of strands.values()) {
          const sorted = [...idxs].sort((a, b) => pts.x[a] - pts.x[b]);
          if (lineX.length) {
            lineX.push(null);
            lineY.push(null);
          }
          for (const k of sorted) {
            lineX.push(xs[k]);
            lineY.push(ysv[k]);
          }
        }
      }
      return [
        {
          type: "scatter",
          mode: "lines",
          name: set.name,
          x: lineX,
          y: lineY,
          ...(set.name === right ? { yaxis: "y2" } : {}),
          // Single-strand gaps join across when connectGaps is on, as in
          // the normal branch; multi-strand separators must stay breaks.
          ...(singleStrand && options.connectGaps ? { connectgaps: true } : {}),
          line: paint.line(set.name, i),
          hoverinfo: "skip",
        },
        {
          type: "scatter",
          mode: "markers",
          name: set.name,
          x: xs,
          y: ysv,
          ...(set.name === right ? { yaxis: "y2" } : {}),
          ...seriesPoints(paint, set.name, i, keys),
          // X error bars ride the points in spaghetti too, as in the
          // normal branch; the X-error column stays out of the series.
          ...(xErr ? { error_x: paint.errorBars(set.name, i, pts.rows.map((r) => xErr.byRow[r] ?? 0)) } : {}),
          hoverinfo: "x+y",
          showlegend: false,
        },
      ];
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

  // Replicates as their center (or each value) per `xyReplicates`.
  const drawn = ys.map((set) => xyDrawn(xCol, set, options, summary, xErr));
  const right = rightYDataset(options, ys.map((y) => y.name));
  const band = options.errorStyle === "band";
  const data = ys.flatMap((set, i) => {
    const d = drawn[i];
    // A series' own draw mode (seq 368) mixes points/line/both within one
    // graph; unset, the graph's `xyStyle` governs every series alike.
    const style = options.series?.[set.name]?.xyStyle ?? options.xyStyle;
    const mode = style === "line" ? "lines" : style === "points+line" ? "lines+markers" : "markers";
    // Sort by X only when the mode draws a line: the line must follow the
    // trend, not the table's row order. Markers-only has no connecting line,
    // so the points keep table row order (the reference golden for Height vs
    // Weight is recorded that way).
    const order =
      mode !== "markers" ? d.x.map((_, k) => k).sort((a, b) => d.x[a] - d.x[b]) : d.x.map((_, k) => k);
    const pick = <T>(v: T[] | undefined) => (v ? order.map((k) => v[k]) : undefined);
    const px = pick(d.x)!;
    const py = pick(d.y)!;
    const pkeys = pick(d.keys);
    // Hand-nudged points (seq 365) stand where they were moved; their error
    // bars (relative lengths) and any band follow them.
    if (pkeys)
      for (let k = 0; k < pkeys.length; k++) {
        const o = pointOffsetOf(options, pkeys[k]);
        if (o) {
          px[k] += o.x;
          py[k] += o.y;
        }
      }
    const perr = pick(d.errors);
    const perrm = pick(d.errorMinus);
    const pxerr = pick(d.xErrors);
    const trace = {
      type: "scatter",
      mode,
      name: set.name,
      x: px,
      y: py,
      ...(set.name === right ? { yaxis: "y2" } : {}),
      ...(mode !== "lines"
        ? pkeys
          ? seriesPoints(paint, set.name, i, pkeys)
          : { marker: seriesMarker(paint, set.name, i) }
        : {}),
      ...(mode !== "markers" ? { line: paint.line(set.name, i) } : {}),
      // Join across missing values (seq 367); absent keeps Plotly's break.
      ...(options.connectGaps && mode !== "markers" ? { connectgaps: true } : {}),
      ...(perr && !band ? { error_y: paint.errorBars(set.name, i, perr, perrm) } : {}),
      ...(pxerr ? { error_x: paint.errorBars(set.name, i, pxerr) } : {}),
      hoverinfo: "x+y",
    };
    // The band under its line/points (seq 721); X errors stay whiskers.
    return band && perr
      ? [
          ...errorBandTraces(paint, options, set.name, i, px, py, perr, perrm, {
            ...(set.name === right ? { yaxis: "y2" } : {}),
            legendgroup: set.name,
          }),
          trace,
        ]
      : [trace];
  });

  const fig: GraphFigure = {
    data,
    layout: xyLayout(options, xCol.name, ys.length, {
      seriesNames: ys.map((y) => y.name),
      rightY: right,
      yName: ys.length === 1 ? ys[0].name : "",
    }),
  };
  // A line-only series is one SVG path however many points it holds
  // (~0.2 s at 100k), so the line never needs the dense layer — but its
  // error bars are one shape each and freeze like a points trace's, so
  // a line carrying them counts toward the threshold and splits into
  // its whole line plus a thinned carrier (sweep 121 L7); a pure line
  // is left alone. Points (with or without their line and error bars)
  // go to WebGL above the threshold, every one of them.
  return densify(fig, options);
}

/** The graph options with every series' own draw mode removed: the
 *  fitted-curve wrappers force `xyStyle: "points"` for their raw
 *  observations, and a loaded series override must not replace that. */
export function withoutSeriesXyStyle(options: GraphOptions): GraphOptions {
  if (!options.series) return options;
  return {
    ...options,
    series: Object.fromEntries(
      Object.entries(options.series).map(([k, v]) => [k, { ...v, xyStyle: undefined }]),
    ),
  };
}

const seriesXyStyles = (options: GraphOptions) =>
  Object.values(options.series ?? {}).map((s) => s?.xyStyle);

export const xyScatter: GraphModule = {
  label: "Scatter or line",
  family: "xy",
  axes: XY_AXES,
  // A series' own draw mode can draw what the graph's forbids (seq 368),
  // so the capability predicates read the effective modes, not just the
  // graph's: a "line" series under a points graph still offers Lines.
  points: (options) =>
    options.xyStyle !== "line" ||
    seriesXyStyles(options).some((s) => s === "points" || s === "points+line" || s === "spaghetti"),
  lines: (options) =>
    options.xyStyle !== "points" ||
    seriesXyStyles(options).some((s) => s === "line" || s === "points+line"),
  // Replicates are summarized only when shown as their center (spaghetti
  // strands each value, so it never summarizes).
  summarizes: (options) => options.xyReplicates === "mean" && options.xyStyle !== "spaghetti",
  build,
};
