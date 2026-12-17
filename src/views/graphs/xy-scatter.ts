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
      // The k-th point at each X starts replicate k's strand. For a wide
      // set (several replicate columns) the replicate IS the column, so
      // strands key by column identity and a blank cell is that strand's
      // missing entry at its X (Low#319 multi-strand, provable case):
      // occurrence over present points alone would join the next column's
      // value into this strand across the blank. With connectGaps the
      // missing entries are omitted instead (the strand joins across the
      // X gap while the null separators still break strands apart — a
      // trace-level `connectgaps` would join the separators too).
      // A single-column (long) set keeps occurrence strands: which
      // strand a blank row belongs to there is not in the data.
      const colIndex = new Map(set.columns.map((c, ci) => [c.name, ci]));
      const wide = set.columns.length > 1 && colIndex.size === set.columns.length;
      const seen = new Map<number, number>();
      const strands = new Map<number, number[]>();
      pts.x.forEach((xv, k) => {
        const occ = wide ? colIndex.get(pts.columns[k]!)! : (seen.get(xv) ?? 0);
        if (!wide) seen.set(xv, occ + 1);
        const strand = strands.get(occ) ?? [];
        strand.push(k);
        strands.set(occ, strand);
      });
      const lineX: (number | null)[] = [];
      const lineY: (number | null)[] = [];
      // Low#319 spaghetti, union of #247 (single strand) and #259 (wide
      // multi-strand): when every present point sits on one strand, a
      // blank row's strand is not a choice -- it is that strand, and the
      // row joins the line as a missing entry at its X (#247). With
      // several strands in wide shape, each blank cell is its own
      // strand's missing entry (#259); long-format multi-strand stays
      // occurrence-assigned (blank slot indistinguishable from spacer).
      const singleStrand = strands.size === 1 ? [...strands.values()][0] : undefined;
      if (singleStrand) {
        // A blank row at an X that already has a drawn point is not a
        // gap in the line (sweep 132 M2): inserting a null there broke
        // the segment past a present point (and a blank beside a
        // valued duplicate may be a second strand, undecided above).
        const drawnX = new Set(pts.x);
        const gaps = xCol.rows.filter(
          (r) => !drawnX.has(xCol.byRow[r]!) && set.columns.every((c) => c.byRow[r] == null),
        );
        const entries = [
          ...singleStrand.map((k) => ({ sx: pts.x[k]!, x: xs[k]!, y: ysv[k]! as number | null })),
          ...gaps.map((r) => ({ sx: xCol.byRow[r]!, x: xCol.byRow[r]!, y: null as number | null })),
        ].sort((a, b) => a.sx - b.sx);
        for (const e of entries) {
          lineX.push(e.x);
          lineY.push(e.y);
        }
      } else {
        for (const [occ, idxs] of [...strands.entries()].sort((a, b) => a[0] - b[0])) {
          let entries: { x: number; y: number | null }[];
          if (wide && !options.connectGaps) {
            // A blank beside this strand's own valued duplicate X is not
            // a gap (sweep 133, M2 residual): the null broke the strand
            // past a present point, as in the single/normal branches.
            const drawnX = new Set(idxs.map((k) => pts.x[k]!));
            const merged = [
              ...idxs.map((k) => ({ sx: pts.x[k]!, x: xs[k]!, y: ysv[k]! as number | null })),
              ...xCol.rows
                .filter((r) => !drawnX.has(xCol.byRow[r]!) && set.columns[occ]!.byRow[r] == null)
                .map((r) => ({ sx: xCol.byRow[r]!, x: xCol.byRow[r]!, y: null as number | null })),
            ].sort((a, b) => a.sx - b.sx);
            // A gap before the strand's first or after its last point draws
            // nothing (the separator breaks there anyway): keep the span
            // from the first point to the last, internal gaps included.
            const first = merged.findIndex((e) => e.y !== null);
            let last = -1;
            for (let k = merged.length - 1; k >= 0; k--)
              if (merged[k].y !== null) { last = k; break; }
            entries = merged.slice(first, last + 1);
          } else {
            entries = [...idxs]
              .sort((a, b) => pts.x[a] - pts.x[b])
              .map((k) => ({ x: xs[k]!, y: ysv[k]! as number | null }));
          }
          if (lineX.length) {
            lineX.push(null);
            lineY.push(null);
          }
          for (const e of entries) {
            lineX.push(e.x);
            lineY.push(e.y);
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
    // A blank Y row stays in the line data as a missing entry at its X, so
    // `connectGaps` can break there (off) or join across it (on): without
    // the entry both settings draw one continuous line. The gap rows are
    // the X rows holding no value of this set (a summary set's Mean column,
    // looked up as `xyDrawn` looks it up); the entries ride at the end of
    // the drawn arrays and the X sort below puts each at its place. Only
    // line modes take gaps — markers draw nothing at a null either way.
    // (The spaghetti branch above keeps its strand assignment from paired
    // points only; which strand a blank belongs to is left undecided.)
    let dx = d.x;
    let dy: (number | null)[] = d.y;
    let dkeys = d.keys;
    let derr = d.errors;
    let derrm = d.errorMinus;
    let dxerr = d.xErrors;
    if (mode !== "markers" && d.x.length) {
      const meanCol =
        summary !== undefined && summary !== "replicates"
          ? (set.columns.find((c) => c.name.slice(c.name.lastIndexOf(":") + 1) === "Mean") ??
            set.columns.find((c) => c.spread))
          : undefined;
      const gapCols = meanCol ? [meanCol] : set.columns;
      // A blank row at an X with a drawn point (a blank replicate
      // beside a valued one, whose center stands) is not a gap
      // (sweep 132 M2): the null broke the line past a present point.
      const drawnX = new Set(d.x);
      const gaps = xCol.rows.filter(
        (r) => !drawnX.has(xCol.byRow[r]!) && gapCols.every((c) => c.byRow[r] == null),
      );
      if (gaps.length) {
        dx = [...d.x, ...gaps.map((r) => xCol.byRow[r]!)];
        dy = [...d.y, ...gaps.map(() => null)];
        if (dkeys) dkeys = [...dkeys, ...gaps.map((r) => pointKeyOf(set.columns[0]!.name, r))];
        if (derr) derr = [...derr, ...gaps.map(() => NaN)];
        if (derrm) derrm = [...derrm, ...gaps.map(() => NaN)];
        if (dxerr) dxerr = [...dxerr, ...gaps.map((r) => xErr?.byRow[r] ?? 0)];
      }
    }
    // Sort by X only when the mode draws a line: the line must follow the
    // trend, not the table's row order. Markers-only has no connecting line,
    // so the points keep table row order (the reference golden for Height vs
    // Weight is recorded that way).
    const order =
      mode !== "markers" ? dx.map((_, k) => k).sort((a, b) => dx[a] - dx[b]) : dx.map((_, k) => k);
    const pick = <T>(v: T[] | undefined) => (v ? order.map((k) => v[k]) : undefined);
    const px = pick(dx)!;
    const py = pick(dy)!;
    const pkeys = pick(dkeys);
    // Hand-nudged points (seq 365) stand where they were moved; their error
    // bars (relative lengths) and any band follow them. A gap entry has no
    // point to nudge (and must not gain a y from the offset).
    if (pkeys)
      for (let k = 0; k < pkeys.length; k++) {
        const o = pointOffsetOf(options, pkeys[k]);
        const yv = py[k];
        if (o && yv != null) {
          px[k] += o.x;
          py[k] = yv + o.y;
        }
      }
    const perr = pick(derr);
    const perrm = pick(derrm);
    const pxerr = pick(dxerr);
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
    // With connectGaps the line joins across a blank, so the band
    // takes the gap-free arrays and joins too (sweep 132 L1); a
    // present point with no error still breaks it (its NaN stays).
    const bandAt = options.connectGaps ? px.map((_, k) => k).filter((k) => py[k] != null) : null;
    const bandPick = <T,>(v: T[] | undefined) => (bandAt && v ? bandAt.map((k) => v[k]) : v);
    return band && perr
      ? [
          ...errorBandTraces(paint, options, set.name, i, bandPick(px)!, bandPick(py)!, bandPick(perr)!, bandPick(perrm), {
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
