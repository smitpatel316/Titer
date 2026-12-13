// The dense point layer (2.0.40): a figure whose point traces hold more
// than `DENSE_POINTS` points in total draws those points as WebGL
// (`scattergl`) instead of SVG shapes — one DOM node per point made a
// 100k-point individual/box/grouped graph freeze for seconds, and the XY
// scatter stride-thinned to 5,000, silently dropping points from the
// screen and the export alike. WebGL draws every point, and an export
// turns the trace back into plain shapes (`vectorTraces`), so the
// exported file still holds the full data.
//
// Measured (headless Chromium, fresh trace arrays per redraw as the app
// rebuilds them, 640×480): SVG per-point markers redraw 10k in ~2.3 s and
// 100k scalar markers in ~18.7 s; a custom canvas overlay redraws 100k
// outlined circles in ~4.5 s but would need its own axis mapping (log,
// breaks, right axis, categories), hit-testing for hover/selection, and
// re-injection into every export path; `scattergl` with a scalar marker
// redraws 100k in ~1.9 s at plotGlPixelRatio 1 (~8 s at ratio 2 under
// software GL; a real GPU is far faster — the volcano already ships it
// for tens of thousands of genes). The per-point marker arrays
// `seriesPoints` builds are the slow part the volcano's 3.9 s/10k came
// from, so a dense trace is scalarized: points in the trace's common
// (modal) style go to the WebGL trace with one marker, and the points
// styled one by one keep their own style on a small SVG trace over it —
// the volcano's split, generalized.
//
// Two parts of a point trace do not go to WebGL, measured just as badly
// there: its connecting line (gl-line tessellation of a 100k zigzag took
// ~55 s) and its error bars (~1.3 s per 10k redraw, worse in SVG). The
// line splits onto an SVG trace of its own, still holding every value
// (one path, 100k points redraw in ~0.2 s); the error bars thin for
// the screen with a note on the figure, their full arrays restored at
// export (`errorTrace`). Hover, click and drag-selection keep working
// on the WebGL trace (`customdata` rides along), as the volcano's do.
import type { GraphOptions } from "../../store/types";
import type { GraphFigure } from ".";
import { addNote } from "./plot-helpers";

/** The most points a figure draws as SVG shapes, in total across its
 *  point traces. Above it the points go to WebGL, all of them. The old
 *  XY cap, kept as the switch-over so small graphs render bit-identically. */
export const DENSE_POINTS = 5000;

type PerPoint<T> = T | T[] | undefined;

interface ErrorBars {
  array?: number[];
  arrayminus?: number[];
  color?: string;
  thickness?: number;
  width?: number;
  [key: string]: unknown;
}

interface PointsTrace {
  type?: string;
  mode?: string;
  name?: string;
  x?: (number | null)[];
  y?: (number | null)[];
  xaxis?: string;
  yaxis?: string;
  customdata?: unknown[];
  text?: unknown;
  fill?: string;
  hoverinfo?: string;
  showlegend?: boolean;
  marker?: {
    color?: PerPoint<string> | number[];
    colorscale?: unknown;
    size?: PerPoint<number>;
    symbol?: PerPoint<string>;
    opacity?: number;
    line?: { color?: PerPoint<string>; width?: PerPoint<number> };
  };
  line?: { color?: string; width?: number; dash?: string };
  error_x?: ErrorBars;
  error_y?: ErrorBars;
  [key: string]: unknown;
}

const at = <T>(v: PerPoint<T>, i: number): T | undefined => (Array.isArray(v) ? v[i] : v);

/** A trace the dense layer can take: plain markers (a line may ride
 *  along; it splits off), numeric places, no per-point text or numeric
 *  color scale (the bubble plot's — it keeps its cap), and a visible
 *  marker (an invisible one is an error-bar carrier, not points). */
function eligible(t: PointsTrace): boolean {
  return (
    t.type === "scatter" &&
    !!t.mode?.includes("markers") &&
    Array.isArray(t.x) &&
    Array.isArray(t.y) &&
    t.x.length > 0 &&
    t.text === undefined &&
    !t.fill &&
    t.marker !== undefined &&
    t.marker.opacity !== 0 &&
    t.marker.colorscale === undefined &&
    !(Array.isArray(t.marker.color) && t.marker.color.some((c) => typeof c === "number"))
  );
}

/** One point's style as a comparable key, and the scalar marker it means. */
function styleOf(t: PointsTrace, i: number) {
  const m = t.marker!;
  const color = at(m.color as PerPoint<string>, i);
  const size = at(m.size, i);
  const symbol = at(m.symbol, i);
  const lineColor = at(m.line?.color, i);
  const lineWidth = at(m.line?.width, i);
  return {
    key: [color, size, symbol, lineColor, lineWidth].join("\n"),
    marker: {
      ...(color !== undefined ? { color } : {}),
      ...(size !== undefined ? { size } : {}),
      ...(symbol !== undefined ? { symbol } : {}),
      ...(m.opacity !== undefined ? { opacity: m.opacity } : {}),
      ...(lineColor !== undefined || lineWidth !== undefined
        ? {
            line: {
              ...(lineColor !== undefined ? { color: lineColor } : {}),
              ...(lineWidth !== undefined ? { width: lineWidth } : {}),
            },
          }
        : {}),
    },
  };
}

/** The subset of a per-point field at `idx`, scalar fields as they are. */
const subset = <T>(v: PerPoint<T>, idx: number[]): PerPoint<T> => (Array.isArray(v) ? idx.map((i) => v[i]) : v);

/** The most error bars a dense figure draws on screen, in total. Error
 *  bars are the one part neither layer draws fast at scale (Plotly's
 *  SVG bars ~2 s per 10k redraw, WebGL's ~1.3 s per 10k, a baked
 *  null-separated path worse than both), and past a few thousand they
 *  are visual mush anyway — so on screen they stride-thin to this many
 *  and the figure says so, while the full arrays ride in the trace's
 *  `meta` and `vectorTraces` restores them for every export. */
export const DENSE_ERROR_BARS = 2500;

/** A trace's error bars on their own invisible-marker SVG trace (the
 *  shape the builders already use for a center's whiskers), thinned for
 *  the screen with the full data in `meta` for export — unless an axis
 *  break is set, whose remap would move the thinned bars but not the
 *  stored full ones, so then they stay whole and slow rather than wrong. */
function errorTrace(
  t: PointsTrace,
  options: GraphOptions,
  budget: { left: number; thinned: number; total: number },
): Record<string, unknown> | null {
  const errors: Record<string, ErrorBars> = {};
  if (t.error_y?.array?.length) errors.error_y = t.error_y;
  if (t.error_x?.array?.length) errors.error_x = t.error_x;
  if (!Object.keys(errors).length) return null;
  const n = t.x!.length;
  const breaks = options.xBreak || options.yBreak || options.y2Break;
  const stride = !breaks && n > budget.left ? Math.ceil(n / Math.max(budget.left, 1)) : 1;
  budget.left = Math.max(0, budget.left - Math.ceil(n / stride));
  const idx = stride === 1 ? null : Array.from({ length: Math.ceil(n / stride) }, (_, k) => k * stride);
  if (idx) {
    budget.thinned += idx.length;
    budget.total += n;
  }
  const pick = <T>(v: T[] | undefined) => (v && idx ? idx.map((i) => v[i]) : v);
  const thinErr = (e: ErrorBars): ErrorBars => ({
    ...e,
    array: pick(e.array),
    ...(e.arrayminus ? { arrayminus: pick(e.arrayminus) } : {}),
  });
  const full = {
    type: "scatter",
    mode: "markers",
    x: t.x,
    y: t.y,
    ...(t.xaxis ? { xaxis: t.xaxis } : {}),
    ...(t.yaxis ? { yaxis: t.yaxis } : {}),
    marker: { opacity: 0 },
    ...errors,
    hoverinfo: "skip",
    showlegend: false,
  };
  return {
    ...full,
    x: pick(t.x as number[]),
    y: pick(t.y as number[]),
    ...(errors.error_y ? { error_y: thinErr(errors.error_y) } : {}),
    ...(errors.error_x ? { error_x: thinErr(errors.error_x) } : {}),
    ...(idx ? { meta: { denseFullErrors: full } } : {}),
  };
}

/** One eligible trace as its dense parts: [line?, error paths?, WebGL
 *  points, styled points?]. Every point and value is kept. */
function densifyTrace(
  t: PointsTrace,
  options: GraphOptions,
  budget: { left: number; thinned: number; total: number },
): unknown[] {
  const n = t.x!.length;
  const parts: unknown[] = [];
  const axes = { ...(t.xaxis ? { xaxis: t.xaxis } : {}), ...(t.yaxis ? { yaxis: t.yaxis } : {}) };
  // The connecting line, whole, as one SVG path under the points.
  if (t.mode!.includes("lines") && t.line) {
    parts.push({
      type: "scatter",
      mode: "lines",
      name: t.name,
      x: t.x,
      y: t.y,
      ...axes,
      line: t.line,
      hoverinfo: "skip",
      showlegend: false,
    });
  }
  const errors = errorTrace(t, options, budget);
  if (errors) parts.push(errors);
  // The common style and the points that differ from it.
  const counts = new Map<string, number>();
  const styles = new Array<string>(n);
  for (let i = 0; i < n; i++) {
    styles[i] = styleOf(t, i).key;
    counts.set(styles[i], (counts.get(styles[i]) ?? 0) + 1);
  }
  let modal = styles[0];
  for (const [key, count] of counts) if (count > (counts.get(modal) ?? 0)) modal = key;
  const main: number[] = [];
  const styled: number[] = [];
  for (let i = 0; i < n; i++) (styles[i] === modal ? main : styled).push(i);
  const pick = <T>(v: T[] | undefined, idx: number[]) => (v ? idx.map((i) => v[i]) : undefined);
  parts.push({
    type: "scattergl",
    mode: "markers",
    name: t.name,
    x: pick(t.x as number[], main),
    y: pick(t.y as number[], main),
    ...axes,
    ...(t.customdata ? { customdata: pick(t.customdata, main) } : {}),
    marker: styleOf(t, main[0]).marker,
    hoverinfo: t.hoverinfo,
    ...(t.showlegend !== undefined ? { showlegend: t.showlegend } : {}),
  });
  if (styled.length) {
    const m = t.marker!;
    parts.push({
      // A handful of hand-styled points stay crisp SVG over the WebGL
      // layer; a second dense crowd of them goes to WebGL too, with
      // its per-point arrays, rather than freezing as shapes.
      type: styled.length > DENSE_POINTS ? "scattergl" : "scatter",
      mode: "markers",
      name: t.name,
      x: pick(t.x as number[], styled),
      y: pick(t.y as number[], styled),
      ...axes,
      ...(t.customdata ? { customdata: pick(t.customdata, styled) } : {}),
      marker: {
        color: subset(m.color as PerPoint<string>, styled),
        size: subset(m.size, styled),
        symbol: subset(m.symbol, styled),
        ...(m.opacity !== undefined ? { opacity: m.opacity } : {}),
        line: { color: subset(m.line?.color, styled), width: subset(m.line?.width, styled) },
      },
      hoverinfo: t.hoverinfo,
      showlegend: false,
    });
  }
  return parts;
}

/** `fig` with its point traces on the dense layer when they hold more
 *  than `DENSE_POINTS` points between them; untouched at or under it,
 *  so a small graph's figure is exactly what its builder made. */
export function densify(fig: GraphFigure, options: GraphOptions): GraphFigure {
  const traces = fig.data as PointsTrace[];
  const total = traces.reduce((sum, t) => sum + (eligible(t) ? t.x!.length : 0), 0);
  if (total <= DENSE_POINTS) return fig;
  const budget = { left: DENSE_ERROR_BARS, thinned: 0, total: 0 };
  fig.data = traces.flatMap((t) => (eligible(t) ? densifyTrace(t, options, budget) : [t]));
  if (budget.total > 0)
    addNote(
      fig,
      `Error bars thinned for speed on screen: showing ${budget.thinned} of ${budget.total} (every point is drawn, and an export draws every error bar).`,
      options,
    );
  return fig;
}
