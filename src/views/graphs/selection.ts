// Points picked on a graph (by their key, see `pointKeyOf`): the ring drawn round
// them, never exported; the style set on them; and the names of the points that
// show theirs. The selection itself is the graph view's, never saved.
import { clamp, GRAPH_LIMITS, type GraphOptions, type PointShape, type PointStyle } from "../../store/types";
import { parsePointKey } from "../../lib/columns";
import { colorscaleColor, hexOf, opacityOf } from "../../lib/palettes";
import { INK, maxOf, minOf, plotAreaPx, pointName, textWidth } from "./plot-helpers";

/** A trace of individual points, as `seriesPoints` (or the volcano) makes it: a style
 *  field is one value for all, or one per point. */
type PerPoint<T> = T | T[];
interface PointsTrace {
  x: number[];
  y: number[];
  customdata?: unknown;
  marker?: {
    // A numeric color variable (the bubble plot's) colors per point by value,
    // on `colorscale` between `cmin`/`cmax` — never a string per point.
    color?: PerPoint<string> | number[];
    colorscale?: [number, string][];
    cmin?: number;
    cmax?: number;
    size?: PerPoint<number>;
    symbol?: PerPoint<PointShape>;
    line?: { width?: PerPoint<number> };
  };
}

const RING = "selection"; // the ring trace's `meta`, which export leaves out
const at = <T>(v: PerPoint<T> | undefined, i: number, fallback: T) => (Array.isArray(v) ? v[i] : (v ?? fallback));

/** One trace's per-point style builder, shared by drawnPoints and the
 *  ring's key scan (which builds styles only for the points it rings). */
function tracePointStyle(t: PointsTrace) {
  // A numeric `marker.color` is a value per point, not a color: map it
  // through the trace's own colorscale, the way Plotly draws it — a
  // `hexOf` on a number would throw and abort the whole draw.
  const values = Array.isArray(t.marker?.color) && t.marker.color.every((c) => typeof c === "number")
    ? (t.marker.color as number[])
    : null;
  const scale = values && t.marker?.colorscale?.length ? t.marker.colorscale : null;
  const lo = t.marker?.cmin ?? (values?.length ? minOf(values) : 0);
  const hi = t.marker?.cmax ?? (values?.length ? maxOf(values) : 0);
  const colorAt = (i: number) =>
    scale
      ? colorscaleColor(scale, values![i], lo, hi)
      : values
        ? INK // numeric colors, no scale to map them on: the series' ink
        : hexOf(at(t.marker?.color as PerPoint<string> | undefined, i, INK));
  const fillAt = (i: number) =>
    values ? 1 : opacityOf(at(t.marker?.color as PerPoint<string> | undefined, i, INK));
  return (i: number): { color: string; size: number; shape: PointShape; fill: number; outline: number } => ({
    color: colorAt(i),
    size: at(t.marker?.size, i, 7),
    shape: at(t.marker?.symbol, i, "circle" as PointShape),
    fill: fillAt(i),
    outline: at(t.marker?.line?.width, i, 0),
  });
}

/** Every keyed point the figure draws: where, and how (its color, and apart its fill's opacity).
 *  With `only`, only those keys are styled — callers that need a handful
 *  of points (the selection ring, one point's style, the labelled
 *  points) must not pay a full styled pass over every drawn point on
 *  every redraw (measured ~0.4 s at 500k points). A trace holding none
 *  of `only` never builds its style reader at all. */
function drawnPoints(data: unknown[], only?: ReadonlySet<string>) {
  return (data as PointsTrace[]).flatMap((t) => {
    if (!Array.isArray(t.customdata)) return [];
    const cd = t.customdata as string[];
    if (only && !cd.some((key) => only.has(key))) return [];
    const styleAt = tracePointStyle(t);
    const out: {
      key: string;
      x: number;
      y: number;
      style: { color: string; size: number; shape: PointShape; fill: number; outline: number };
    }[] = [];
    for (let i = 0; i < cd.length; i++) {
      if (!(i in cd)) continue; // a hole is not a point
      const key = cd[i];
      if (only && !only.has(key)) continue;
      out.push({ key, x: t.x[i], y: t.y[i], style: styleAt(i) });
    }
    return out;
  });
}

/** How the figure draws the point `key`, if it does. */
export const drawnStyle = (data: unknown[], key: string) =>
  drawnPoints(data, new Set([key])).find((p) => p.key === key)?.style;

/** The keys of every point the figure draws. Keys only: a trace's `customdata`
 *  carries them, so no point's style is computed for a caller that needs keys
 *  alone (the graph view prunes the selection to drawn keys on every draw —
 *  at 100k points the styled reading cost ~50 ms a draw for nothing). */
export const drawnKeys = (data: unknown[]) => {
  const keys = new Set<string>();
  for (const t of data as PointsTrace[]) {
    const cd = t.customdata;
    if (!Array.isArray(cd)) continue;
    // Index loop with a hole guard: `drawnPoints` reads keys through `map`,
    // which skips holes in a sparse array — a hole is not a key. (`for..of`
    // would yield `undefined` for holes and invent one.) A null entry is
    // the merged before-after trace's subject separator, not a key either
    // (sweep 128); only null is skipped, so an explicit undefined keeps
    // its existing reading.
    for (let i = 0; i < cd.length; i++) if (i in cd && cd[i] !== null) keys.add(cd[i] as string);
  }
  return keys;
};

/** The keys of the points Plotly reports (a click, a dragged rectangle): only drawn
 *  points carry one. */
export const keysOf = (points: { customdata?: unknown }[]) =>
  points.map((p) => p.customdata).filter((k): k is string => typeof k === "string");

/** The selection after picking `keys`: them alone, or (`add`) added to it. */
export const picked = (selected: ReadonlySet<string>, keys: string[], add: boolean): ReadonlySet<string> =>
  new Set(add ? [...selected, ...keys] : keys);

/** A ring in `color` round each selected point, over the rest; none when nothing is. */
export function selectionRing(data: unknown[], selected: ReadonlySet<string>, color: string) {
  if (!selected.size) return null; // most draws select nothing: never build every point's style to learn that
  // Find the selected points by their keys and build styles only for them
  // (a trace with no selected point never reads its marker at all). The
  // order is drawnPoints' order — trace order, then point index — holes
  // skipped, duplicate keys ringed wherever they appear.
  const xs: number[] = [];
  const ys: number[] = [];
  const sizes: number[] = [];
  for (const t of data as PointsTrace[]) {
    const cd = t.customdata;
    if (!Array.isArray(cd)) continue;
    let styleAt: ReturnType<typeof tracePointStyle> | null = null;
    for (let i = 0; i < cd.length; i++) {
      if (!(i in cd) || !selected.has(cd[i] as string)) continue;
      styleAt ??= tracePointStyle(t);
      xs.push(t.x[i]);
      ys.push(t.y[i]);
      sizes.push(styleAt(i).size + 8);
    }
  }
  if (!xs.length) return null;
  return {
    type: "scatter",
    mode: "markers",
    x: xs,
    y: ys,
    marker: { symbol: "circle-open", size: sizes, color, line: { width: 2, color } },
    hoverinfo: "skip",
    showlegend: false,
    meta: RING,
  };
}

/** A figure's traces without the selection ring: what gets exported. */
export const withoutSelection = (data: unknown[]) => data.filter((t) => (t as { meta?: unknown }).meta !== RING);

/** `points` with `style` merged into each of `keys` (an undefined field unset), or
 *  (null) their styles removed; a point left with no style leaves the list. */
export function stylePoints(
  points: Record<string, PointStyle> | undefined,
  keys: Iterable<string>,
  style: PointStyle | null,
): Record<string, PointStyle> | undefined {
  const next = { ...points };
  for (const key of keys) {
    const merged = Object.fromEntries(Object.entries({ ...next[key], ...style }).filter(([, v]) => v !== undefined));
    if (style && Object.keys(merged).length) next[key] = merged;
    else delete next[key];
  }
  return Object.keys(next).length ? next : undefined;
}

/** `points` with each of `keys` made `by` pixels bigger (or smaller) than the figure
 *  draws it, within `GRAPH_LIMITS.pointSize`: points of different sizes keep their difference. */
export function resizePoints(
  points: Record<string, PointStyle> | undefined,
  data: unknown[],
  keys: Iterable<string>,
  by: number,
) {
  const keySet = keys instanceof Set ? keys : new Set(keys);
  const sizes = new Map(drawnPoints(data, keySet).map((p) => [p.key, p.style.size]));
  const next = { ...points };
  for (const key of keys) {
    const size = sizes.get(key);
    if (size !== undefined) next[key] = { ...next[key], size: clamp(size + by, GRAPH_LIMITS.pointSize) };
  }
  return Object.keys(next).length ? next : undefined;
}

/** `points` with each of `keys` made `by` pixels bigger (or smaller) than its own size,
 *  else `size` (the graph's): how a table's menu resizes points it doesn't see drawn. */
export function growPoints(
  points: Record<string, PointStyle> | undefined,
  keys: Iterable<string>,
  by: number,
  size: number,
) {
  const next = { ...points };
  for (const key of keys)
    next[key] = { ...next[key], size: clamp((next[key]?.size ?? size) + by, GRAPH_LIMITS.pointSize) };
  return Object.keys(next).length ? next : undefined;
}

/** The plot geometry a label is clamped against: the axis ranges in data
 *  units and the plot area's size in px. */
export interface LabelPlot {
  x: [number, number];
  y: [number, number];
  width: number;
  height: number;
}

/** The extent of every keyed point the figure draws, read straight off
 *  the traces' arrays (no styled point objects). Shared by the label
 *  geometry and the no-geometry label fallback, whose ranges must span
 *  ALL drawn points — a labelled subset's own extent would put every
 *  label mid-plot and never flip it at the edge (G-F4). */
function keyedExtent(data: unknown[]): { x: [number, number] | null; y: [number, number] | null } {
  // Straight from the traces' x/y at their customdata indices — the same
  // points drawnPoints reads, holes skipped — with no arrays or style
  // objects built. Math.min/max over the raw values reproduces extent()
  // exactly, NaN poisoning included (a customdata longer than x/y reads
  // undefined there, and Math.min with undefined is NaN). A null
  // customdata entry is the merged before-after trace's subject
  // separator (its x/y are null too, and Math.min would coerce them to
  // 0, dragging the extent to zero — sweep 128), so separators are
  // skipped; genuine keyed points keep the NaN poisoning above.
  let xLo = Infinity;
  let xHi = -Infinity;
  let yLo = Infinity;
  let yHi = -Infinity;
  let n = 0;
  for (const t of data as PointsTrace[]) {
    const cd = t.customdata;
    if (!Array.isArray(cd)) continue;
    for (let i = 0; i < cd.length; i++) {
      if (!(i in cd) || cd[i] === null) continue;
      xLo = Math.min(xLo, t.x[i]);
      xHi = Math.max(xHi, t.x[i]);
      yLo = Math.min(yLo, t.y[i]);
      yHi = Math.max(yHi, t.y[i]);
      n++;
    }
  }
  return n ? { x: [xLo, xHi], y: [yLo, yHi] } : { x: null, y: null };
}

/** The plot geometry for a figure's labels: the layout's explicit ranges
 *  where set, else the drawn points' extent padded the way Plotly's
 *  autorange pads it; the plot area's px size from the figure's options.
 *  (On a log axis the ranges are in the plotted units and the labels are
 *  placed in linear ones, so the flip is by relative position — the right
 *  answer in direction, approximate in px.) */
export function labelPlotGeometry(
  data: unknown[],
  layout: Record<string, unknown>,
  options: Pick<GraphOptions, "width" | "height">,
): LabelPlot {
  const axisRange = (axis: unknown): [number, number] | undefined => {
    const range = (axis as { range?: unknown } | undefined)?.range;
    return Array.isArray(range) && range.length === 2 && range.every((v) => typeof v === "number")
      ? (range as [number, number])
      : undefined;
  };
  const { x: xs, y: ys } = keyedExtent(data);
  const rangeOf = (ext: [number, number] | null, set?: [number, number]): [number, number] => {
    if (set) return set;
    if (!ext) return [0, 1];
    const pad = (ext[1] - ext[0]) * 0.05 || 1;
    return [ext[0] - pad, ext[1] + pad];
  };
  const { width, height } = plotAreaPx(options as GraphOptions);
  return {
    x: rangeOf(xs, axisRange((layout as { xaxis?: unknown }).xaxis)),
    y: rangeOf(ys, axisRange((layout as { yaxis?: unknown }).yaxis)),
    width,
    height,
  };
}

/** The names of the points that show theirs (`label`): each its row's title, else
 *  "Row N", just right of it or where it was moved. The default offset (right
 *  of the point, centred on it) is clamped to the plot edge — flipped left
 *  past the right edge, shifted below/above past the top/bottom edge, the
 *  way the volcano places its gene names — so a label on an edge point is
 *  never cut. A label the user moved by hand (`labelOffset`) is never
 *  touched. Without `plot` the ranges are the drawn points' extent and the
 *  size the default figure's plot area, which still flips the edge points. */
export function pointLabels(
  data: unknown[],
  points: Record<string, PointStyle> | undefined,
  titles: (string | null)[] = [],
  fontSize: number,
  plot?: LabelPlot,
) {
  // No point shows its name: no styled reading at all (the common case on
  // every draw of a large graph).
  if (!points || !Object.values(points).some((p) => p?.label)) return [];
  const textSize = Math.max(fontSize - 2, 8);
  // No point shows its name: no labels, and no styled pass over every
  // drawn point to learn that (this runs on every redraw; measured
  // ~1 s at 500k points with the geometry included).
  const labelled = new Set(Object.keys(points ?? {}).filter((k) => points?.[k]?.label));
  if (!labelled.size) return [];
  const pts = drawnPoints(data, labelled);
  // Without geometry the ranges span every drawn point (not just the
  // labelled subset above), as before the only-filter: an edge point's
  // label flips because the full extent puts it at the edge (G-F4).
  const fallback = plot ? null : keyedExtent(data);
  const [x0, x1] = plot?.x ?? fallback?.x ?? [0, 0];
  const [y0, y1] = plot?.y ?? fallback?.y ?? [0, 0];
  const plotW = plot?.width ?? 564;
  const plotH = plot?.height ?? 392;
  const labelH = textSize + 4;
  return pts
    .filter((p) => points?.[p.key]?.label)
    .map((p) => {
      const { row } = parsePointKey(p.key);
      const text = titles[row]?.trim() || `Row ${row + 1}`;
      const moved = points?.[p.key]?.labelOffset;
      let offset = moved ?? { x: p.style.size / 2 + 3 + textWidth(text, textSize) / 2, y: 0 };
      if (!moved) {
        // The label's box in px, centred on its tail (point + offset).
        const w = textWidth(text, textSize);
        const px = ((p.x - x0) / (x1 - x0 || 1)) * plotW;
        const py = plotH - ((p.y - y0) / (y1 - y0 || 1)) * plotH;
        const half = w / 2;
        if (px + offset.x + half > plotW) offset = { ...offset, x: -(p.style.size / 2 + 3 + half) };
        if (py + offset.y - labelH / 2 < 0) offset = { ...offset, y: labelH / 2 + 2 };
        else if (py + offset.y + labelH / 2 > plotH) offset = { ...offset, y: -(labelH / 2 + 2) };
      }
      return pointName(p.key, p.x, p.y, text, offset, p.style.size, textSize);
    });
}
