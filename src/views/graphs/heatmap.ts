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

/** A shown cell value (seq 357): the shared num() (4 significant figures)
 *  unless the user set decimal places, clamped to 0–10. Shared with the
 *  covariance heatmap, whose values format the same way. */
export function heatmapCellText(v: number, decimals?: number): string {
  if (decimals === undefined || !Number.isFinite(decimals)) return num(v);
  return v.toFixed(Math.max(0, Math.min(10, Math.round(decimals))));
}

/** The shown values' font size (seq 357): the user's, clamped to a
 *  readable 6–40 px, else the long-standing font-minus-3. */
export function heatmapCellSize(options: GraphOptions): number {
  const s = options.heatmapCellSize;
  return s !== undefined && Number.isFinite(s) ? Math.max(6, Math.min(40, s)) : Math.max(options.fontSize - 3, 8);
}

/** The heatmap-only trace fields the Format panel sets (seq 357): the
 *  cell gap and the colour limits, each only when set (and finite), so
 *  an untouched heatmap's trace is exactly what it was before. Shared
 *  with the covariance heatmap. */
export function heatmapTraceOptions(
  options: GraphOptions,
  dataRange?: { min: number; max: number },
): Record<string, unknown> {
  const gap = options.heatmapGap;
  const zmin = options.heatmapZMin;
  const zmax = options.heatmapZMax;
  // An inverted pair (min ≥ max) carries neither limit — Plotly needs
  // zmax > zmin; the data's own range stands instead (the covariance
  // heatmap's symmetric auto limits, which its builder sets after this).
  const inverted =
    zmin !== undefined && zmax !== undefined && Number.isFinite(zmin) && Number.isFinite(zmax) && zmin >= zmax;
  // A single-sided limit past the data's other end inverts/collapses
  // the scale Plotly completes from the data (zmin alone above the
  // data max, zmax alone below the data min) — drop that end, as an
  // inverted pair drops both (sweep 129 L12). A pair set together is
  // an explicit scale (comparing figures) and stands as set.
  const hasMin = zmin !== undefined && Number.isFinite(zmin);
  const hasMax = zmax !== undefined && Number.isFinite(zmax);
  const loneMinPastData = !hasMax && hasMin && dataRange !== undefined && zmin! >= dataRange.max;
  const loneMaxPastData = !hasMin && hasMax && dataRange !== undefined && zmax! <= dataRange.min;
  let emitMin = !inverted && !loneMinPastData && hasMin ? zmin : undefined;
  let emitMax = !inverted && !loneMaxPastData && hasMax ? zmax : undefined;
  // Plotly needs the limit pair together: a lone limit is discarded by
  // the renderer, configured minimum and all. Resolve the blank end
  // from the plotted data; with no data range to resolve from, the lone
  // end drops (automatic limits stand, as when both are blank).
  if (emitMin !== undefined && emitMax === undefined) {
    if (dataRange !== undefined) emitMax = dataRange.max;
    else emitMin = undefined;
  }
  if (emitMax !== undefined && emitMin === undefined) {
    if (dataRange !== undefined) emitMin = dataRange.min;
    else emitMax = undefined;
  }
  return {
    ...(gap !== undefined && Number.isFinite(gap) ? { xgap: Math.max(0, Math.min(40, gap)), ygap: Math.max(0, Math.min(40, gap)) } : {}),
    ...(emitMin !== undefined ? { zmin: emitMin } : {}),
    ...(emitMax !== undefined ? { zmax: emitMax } : {}),
  };
}

/** The colour legend's title (seq 357), when set; omitted otherwise. */
export function heatmapColorbar(options: GraphOptions): Record<string, unknown> {
  const title = options.heatmapColorbarTitle;
  return {
    exponentformat: "none",
    ...(title !== undefined && title.trim() ? { title: { text: title } } : {}),
    ...options.legend,
  };
}

/** Pairwise correlation between two columns (complete pairs only):
 *  Pearson on the values, Spearman on their ranks (average ranks for
 *  ties). Null with fewer than 3 pairs or a constant column — no
 *  correlation is defined there, and a fabricated 0 would lie. */
export function correlationOf(
  a: Column,
  b: Column,
  method: "pearson" | "spearman",
): number | null {
  const pairs: [number, number][] = [];
  const rows = Math.max(a.byRow.length, b.byRow.length);
  for (let r = 0; r < rows; r++) {
    const x = a.byRow[r];
    const y = b.byRow[r];
    if (x != null && y != null && Number.isFinite(x) && Number.isFinite(y)) pairs.push([x, y]);
  }
  if (pairs.length < 3) return null;
  const rank = (values: number[]): number[] => {
    const order = values.map((v, i) => [v, i] as const).sort((p, q) => p[0] - q[0]);
    const ranks = new Array<number>(values.length);
    for (let i = 0; i < order.length; ) {
      let j = i;
      while (j + 1 < order.length && order[j + 1][0] === order[i][0]) j++;
      const avg = (i + j) / 2 + 1;
      for (let k = i; k <= j; k++) ranks[order[k][1]] = avg;
      i = j + 1;
    }
    return ranks;
  };
  const rawXs = method === "spearman" ? rank(pairs.map((p) => p[0])) : pairs.map((p) => p[0]);
  const rawYs = method === "spearman" ? rank(pairs.map((p) => p[1])) : pairs.map((p) => p[1]);
  // Scale each side into [-1, 1] before centring (sweep 173 C4):
  // correlation is scale-invariant, and unscaled values near 1e308
  // overflow the mean and the squared deviations to Infinity/NaN,
  // which then rendered as a NaN cell. A constant side scales to a
  // constant, so the zero-variance null below still fires.
  const scaled = (values: number[]): number[] => {
    const peak = Math.max(...values.map((v) => Math.abs(v)));
    return peak > 0 && Number.isFinite(peak) ? values.map((v) => v / peak) : values;
  };
  const xs = scaled(rawXs);
  const ys = scaled(rawYs);
  const mx = xs.reduce((t, v) => t + v, 0) / xs.length;
  const my = ys.reduce((t, v) => t + v, 0) / ys.length;
  // Normalize deviations by their max magnitude before squaring: at
  // 1e80 scale sxx*syy overflows (r read 0 for a perfect line), and
  // sqrt(sxx)*sqrt(syy) alone loses exactness (0.9999999999999998).
  const dx = xs.map((v) => v - mx);
  const dy = ys.map((v) => v - my);
  const scaleX = Math.max(...dx.map(Math.abs));
  const scaleY = Math.max(...dy.map(Math.abs));
  if (scaleX === 0 || scaleY === 0) return null;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < xs.length; i++) {
    const a = dx[i] / scaleX;
    const b = dy[i] / scaleY;
    sxy += a * b;
    sxx += a * a;
    syy += b * b;
  }
  if (sxx === 0 || syy === 0) return null;
  const r = sxy / Math.sqrt(sxx * syy);
  // Never hand the renderer a non-finite cell: an undefined correlation
  // is null (blank), exactly like the constant/short cases above.
  return Number.isFinite(r) ? Math.max(-1, Math.min(1, r)) : null;
}

function build(columns: Column[], options: GraphOptions, _paint: Paint, titles?: (string | null)[]): GraphFigure {
  // Correlation-matrix mode (Prism's "Pearson r" result graph): each
  // cell is the correlation between the row and column variables, on
  // the fixed -1..1 scale (the user's own limits still win through
  // heatmapTraceOptions when set).
  const correlation = options.heatmapCorrelation;
  const rows = rowCountOf(columns);
  const y = correlation ? columns.map((c) => c.name) : rowLabels(rows, titles);
  const z: (number | null)[][] = [];
  if (correlation) {
    for (const rowCol of columns)
      // The diagonal goes through correlationOf like every other cell
      // (sweep 173 C4): a constant or short column has no defined
      // self-correlation, and painting it 1 contradicted the null
      // contract the off-diagonal cells honour.
      z.push(columns.map((col) => correlationOf(rowCol, col, correlation)));
  } else {
    for (let r = 0; r < rows; r++) {
      z.push(columns.map((c) => c.byRow[r] ?? null));
    }
  }
  let dataRange: { min: number; max: number } | undefined;
  for (const row of z)
    for (const v of row)
      if (v != null && Number.isFinite(v))
        dataRange = dataRange
          ? { min: Math.min(dataRange.min, v), max: Math.max(dataRange.max, v) }
          : { min: v, max: v };
  return {
    data: [
      {
        type: "heatmap",
        x: columns.map((c) => c.name),
        y,
        z,
        colorscale: colorscaleOf(paletteOf(options)),
        // Seq 357: the cell gap and colour limits the Format panel sets,
        // each only when set — an untouched heatmap carries neither.
        ...heatmapTraceOptions(options, dataRange),
        ...(correlation &&
        options.heatmapZMin === undefined &&
        options.heatmapZMax === undefined
          ? { zmin: -1, zmax: 1 }
          : {}),
        showscale: options.showLegend ?? options.heatmapShowScale,
        // Its color legend: right of the cells, or where it was moved; its numbers written
        // out, as the axes' (never "10µ").
        colorbar: heatmapColorbar(options),
        hoverongaps: false,
        ...(options.heatmapShowValues
          ? {
              // The values, formatted with the shared num() (4 sig figs) —
              // the raw %{z} printed every digit, so a long value overflowed
              // its narrow cell and overlapped its neighbours (G-F13). A
              // gap cell stays blank; hover still shows the raw value.
              // Seq 357: the user's decimals/size when set.
              text: z.map((row) => row.map((v) => (v == null ? "" : heatmapCellText(v, options.heatmapDecimals)))),
              texttemplate: "%{text}",
              textfont: { size: heatmapCellSize(options) },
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
