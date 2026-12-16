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
// export (`errorTrace`). A line-only trace's error bars thin the same
// way — the line alone never needed the layer, its bars did. Hover,
// click and drag-selection keep working on the WebGL trace
// (`customdata` rides along), as the volcano's do.
import type { GraphOptions } from "../../store/types";
import type { GraphFigure } from ".";
import { addNote, DENSE_NOTE_NAME } from "./plot-helpers";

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
  legendgroup?: string;
  connectgaps?: boolean;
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

/** Whether a trace carries error bars the carrier split can thin. */
const hasErrors = (t: PointsTrace): boolean => !!(t.error_y?.array?.length || t.error_x?.array?.length);

/** A line-only trace whose error bars need the dense layer (sweep 121
 *  L7): the line itself is one SVG path however many points it holds,
 *  but its error bars are one shape each — 100k of them freeze exactly
 *  as a points trace's do. Such a trace counts toward the dense
 *  threshold and splits into its whole line plus a thinned error
 *  carrier; a pure line (no error arrays) is never counted or touched. */
function lineErrorEligible(t: PointsTrace): boolean {
  return (
    t.type === "scatter" &&
    !!t.mode?.includes("lines") &&
    !t.mode.includes("markers") &&
    !t.mode.includes("text") &&
    Array.isArray(t.x) &&
    Array.isArray(t.y) &&
    t.x.length > 0 &&
    t.text === undefined &&
    !t.fill &&
    hasErrors(t)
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

/** The error-bar budget a dense figure shares: how many bars the screen
 *  may still draw, and the shown/total counts the thinning note reads.
 *  Every error trace counts toward shown/total, thinned or not, so the
 *  note never understates either side (sweep 121 L6). */
interface ErrorBudget {
  left: number;
  shown: number;
  total: number;
}

/** A trace's error bars on their own invisible-marker SVG trace (the
 *  shape the builders already use for a center's whiskers), thinned for
 *  the screen with the full data in `meta` for export — unless an axis
 *  break is set, whose remap would move the thinned bars but not the
 *  stored full ones, so then they stay whole and slow rather than wrong.
 *  Every array is a copy: the axis-break remap rewrites value and error
 *  arrays in place, and a carrier sharing its line's (or the original
 *  trace's) array would be remapped twice, the second pass reading
 *  display coordinates as data and nulling the shared array (sweep 121
 *  M1). The carrier is tagged `meta.denseAux` so the off-scale alert
 *  does not recount its subset of the points (sweep 121 L5). */
function errorTrace(
  t: PointsTrace,
  options: GraphOptions,
  budget: ErrorBudget,
  legendgroup: string,
): Record<string, unknown> | null {
  const errors: Record<string, ErrorBars> = {};
  if (t.error_y?.array?.length) errors.error_y = t.error_y;
  if (t.error_x?.array?.length) errors.error_x = t.error_x;
  if (!Object.keys(errors).length) return null;
  const n = t.x!.length;
  const breaks = options.xBreak || options.yBreak || options.y2Break;
  // The indices the screen draws: all of them (null), a stride-thinned
  // subset, or none once the budget is spent — a spent budget shows no
  // bars rather than one per trace over budget (sweep 121 L6).
  let idx: number[] | null = null;
  if (!breaks && budget.left <= 0) idx = [];
  else if (!breaks && n > budget.left) {
    const stride = Math.ceil(n / budget.left);
    idx = Array.from({ length: Math.ceil(n / stride) }, (_, k) => k * stride);
  }
  const shown = idx ? idx.length : n;
  budget.left = Math.max(0, budget.left - shown);
  budget.shown += shown;
  budget.total += n;
  const pick = <T>(v: T[] | undefined): T[] | undefined =>
    v === undefined ? undefined : idx ? idx.map((i) => v[i]) : [...v];
  const cloneErr = (e: ErrorBars): ErrorBars => ({
    ...e,
    array: e.array ? [...e.array] : e.array,
    ...(e.arrayminus ? { arrayminus: [...e.arrayminus] } : {}),
  });
  const thinErr = (e: ErrorBars): ErrorBars => ({
    ...e,
    array: pick(e.array),
    ...(e.arrayminus ? { arrayminus: pick(e.arrayminus) } : {}),
  });
  const full = {
    type: "scatter",
    mode: "markers",
    x: [...t.x!],
    y: [...t.y!],
    ...(t.xaxis ? { xaxis: t.xaxis } : {}),
    ...(t.yaxis ? { yaxis: t.yaxis } : {}),
    marker: { opacity: 0 },
    ...(errors.error_y ? { error_y: cloneErr(errors.error_y) } : {}),
    ...(errors.error_x ? { error_x: cloneErr(errors.error_x) } : {}),
    hoverinfo: "skip",
    showlegend: false,
    legendgroup,
  };
  return {
    ...full,
    x: pick(t.x as number[]),
    y: pick(t.y as number[]),
    ...(errors.error_y ? { error_y: thinErr(errors.error_y) } : {}),
    ...(errors.error_x ? { error_x: thinErr(errors.error_x) } : {}),
    meta: { denseAux: "errors", ...(idx ? { denseFullErrors: full } : {}) },
  };
}

/** One eligible trace as its dense parts: [line?, error paths?, WebGL
 *  points, styled points?]. Every point and value is kept. All parts
 *  share one `legendgroup` (unique per original trace, so duplicate
 *  series names stay separate) with only the main points in the legend,
 *  so a legend click hides the whole series, not just its WebGL points
 *  (sweep 121 L4). The line's arrays are copies, never the original's
 *  or the carrier's (sweep 121 M1), and the line is tagged
 *  `meta.denseAux` so the off-scale alert does not recount it (L5). */
function densifyTrace(
  t: PointsTrace,
  options: GraphOptions,
  budget: ErrorBudget,
  legendgroup: string,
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
      x: [...t.x!],
      y: [...t.y!],
      ...axes,
      line: t.line,
      ...(t.connectgaps !== undefined ? { connectgaps: t.connectgaps } : {}),
      hoverinfo: "skip",
      showlegend: false,
      legendgroup,
      meta: { denseAux: "line" },
    });
  }
  const errors = errorTrace(t, options, budget, legendgroup);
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
    legendgroup,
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
      legendgroup,
    });
  }
  return parts;
}

/** One line-only trace with error bars as its dense parts (sweep 121
 *  L7): the line whole as one SVG path — keeping its hover, legend
 *  entry and keys, since no points trace carries them — and its error
 *  bars on the thinned carrier, grouped with it in the legend. */
function densifyLineErrors(
  t: PointsTrace,
  options: GraphOptions,
  budget: ErrorBudget,
  legendgroup: string,
): unknown[] {
  const axes = { ...(t.xaxis ? { xaxis: t.xaxis } : {}), ...(t.yaxis ? { yaxis: t.yaxis } : {}) };
  const parts: unknown[] = [
    {
      type: "scatter",
      mode: "lines",
      name: t.name,
      x: [...t.x!],
      y: [...t.y!],
      ...axes,
      ...(t.line ? { line: t.line } : {}),
      ...(t.connectgaps !== undefined ? { connectgaps: t.connectgaps } : {}),
      ...(t.customdata ? { customdata: [...t.customdata] } : {}),
      hoverinfo: t.hoverinfo,
      ...(t.showlegend !== undefined ? { showlegend: t.showlegend } : {}),
      legendgroup,
    },
  ];
  const errors = errorTrace(t, options, budget, legendgroup);
  if (errors) parts.push(errors);
  return parts;
}

/** `fig` with its point traces on the dense layer when they hold more
 *  than `DENSE_POINTS` points between them; untouched at or under it,
 *  so a small graph's figure is exactly what its builder made. A
 *  line-only trace with error bars counts toward the same threshold
 *  (its bars are the freeze, sweep 121 L7); a pure line never does.
 *  The thinning note is tagged so exports, which draw every error
 *  bar, strip it (`withoutDenseNote`, sweep 121 L6). */
/** The full trace a decimated screen trace restores at export (seq 371):
 *  every array copied, so the axis-break remap's in-place rewrites of the
 *  screen traces (and of the line part) cannot corrupt the restore. */
function fullTraceCopy(t: PointsTrace): Record<string, unknown> {
  const full: Record<string, unknown> = { ...t, x: [...t.x!], y: [...t.y!] };
  delete full.meta;
  if (t.customdata) full.customdata = [...t.customdata];
  if (t.marker) {
    const m: Record<string, unknown> = { ...t.marker };
    for (const k of ["color", "size", "symbol"] as const)
      if (Array.isArray(m[k])) m[k] = [...(m[k] as unknown[])];
    if (t.marker.line) {
      const ml = t.marker.line;
      m.line = {
        ...ml,
        ...(Array.isArray(ml.color) ? { color: [...ml.color] } : {}),
        ...(Array.isArray(ml.width) ? { width: [...ml.width] } : {}),
      };
    }
    full.marker = m;
  }
  for (const k of ["error_x", "error_y"] as const) {
    const e = t[k];
    if (e) full[k] = { ...e, ...(e.array ? { array: [...e.array] } : {}), ...(e.arrayminus ? { arrayminus: [...e.arrayminus] } : {}) };
  }
  if (t.line) full.line = { ...t.line };
  return full;
}

/** One eligible trace decimated for the screen (seq 371): its line whole
 *  (one path), its error bars on the usual thinned carrier, and its points
 *  stride-thinned onto one trace carrying the full trace in
 *  `meta.denseFullPoints` for `vectorTraces` to restore at export. The
 *  markers part keeps the legend entry and hover keys. */
function decimateTrace(
  t: PointsTrace,
  options: GraphOptions,
  budget: ErrorBudget,
  legendgroup: string,
  stride: number,
  shown: { n: number },
  phase: { n: number },
): unknown[] {
  const n = t.x!.length;
  const parts: unknown[] = [];
  // One shared full-trace object across every part: `vectorTraces` restores
  // it once and drops the sibling parts whose pieces it already carries.
  const full = fullTraceCopy(t);
  const axes = { ...(t.xaxis ? { xaxis: t.xaxis } : {}), ...(t.yaxis ? { yaxis: t.yaxis } : {}) };
  if (t.mode!.includes("lines") && t.line) {
    parts.push({
      type: "scatter",
      mode: "lines",
      name: t.name,
      x: [...t.x!],
      y: [...t.y!],
      ...axes,
      line: t.line,
      ...(t.connectgaps !== undefined ? { connectgaps: t.connectgaps } : {}),
      hoverinfo: "skip",
      showlegend: false,
      legendgroup,
      meta: { denseAux: "line", denseFullPoints: full },
    });
  }
  const errors = errorTrace(t, options, budget, legendgroup);
  if (errors) {
    (errors as { meta: Record<string, unknown> }).meta = {
      ...(errors as { meta: Record<string, unknown> }).meta,
      denseFullPoints: full,
    };
    parts.push(errors);
  }
  // The stride phase carries across traces: the cap is a total budget,
  // so sampling restarts at each trace's phase, not at its first point —
  // four 2-point series under a cap of 3 show 3 markers, not 4.
  const idx: number[] = [];
  for (let i = 0; i < n; i++) if ((phase.n + i) % stride === 0) idx.push(i);
  phase.n += n;
  shown.n += idx.length;
  const pick = <T>(v: T[] | undefined) => (v ? idx.map((i) => v[i]) : undefined);
  const m = t.marker!;
  parts.push({
    type: idx.length > DENSE_POINTS ? "scattergl" : "scatter",
    mode: "markers",
    name: t.name,
    x: pick(t.x as number[]),
    y: pick(t.y as number[]),
    ...axes,
    ...(t.customdata ? { customdata: pick(t.customdata) } : {}),
    marker: {
      color: subset(m.color as PerPoint<string>, idx),
      size: subset(m.size, idx),
      symbol: subset(m.symbol, idx),
      ...(m.opacity !== undefined ? { opacity: m.opacity } : {}),
      line: { color: subset(m.line?.color, idx), width: subset(m.line?.width, idx) },
    },
    hoverinfo: t.hoverinfo,
    ...(t.showlegend !== undefined ? { showlegend: t.showlegend } : {}),
    legendgroup,
    meta: { denseFullPoints: full },
  });
  return parts;
}

export function densify(fig: GraphFigure, options: GraphOptions): GraphFigure {
  const traces = fig.data as PointsTrace[];
  const total = traces.reduce(
    (sum, t) => sum + (eligible(t) || lineErrorEligible(t) ? t.x!.length : 0),
    0,
  );
  // The points the screen cap can thin: eligible marker traces only. A
  // line-only error trace's values are never decimated (its line draws
  // whole), so counting them in the cap — and in the note's total —
  // thinned the points far past the cap and understated what is shown
  // (sweep 129 L7).
  const pointTotal = traces.reduce((sum, t) => sum + (eligible(t) ? t.x!.length : 0), 0);
  // The user's screen cap (seq 371) engages the layer below the dense
  // threshold too: absent/0 changes nothing, past the cap the screen
  // stride-thins points (saying so) and exports restore them whole.
  const cap = options.screenPointCap;
  const decimating = cap !== undefined && cap > 0 && pointTotal > cap;
  if (total <= DENSE_POINTS && !decimating) return fig;
  const stride = decimating ? Math.ceil(pointTotal / cap) : 1;
  const shown = { n: 0 };
  const phase = { n: 0 };
  const budget: ErrorBudget = { left: DENSE_ERROR_BARS, shown: 0, total: 0 };
  fig.data = traces.flatMap((t, i) => {
    // One legend group per original trace: its own if it had one, else
    // unique by place, so duplicate series names never merge (L4).
    const legendgroup = t.legendgroup ?? `dense:${i}:${t.name ?? ""}`;
    if (decimating && eligible(t)) return decimateTrace(t, options, budget, legendgroup, stride, shown, phase);
    if (eligible(t)) return densifyTrace(t, options, budget, legendgroup);
    if (lineErrorEligible(t)) return densifyLineErrors(t, options, budget, legendgroup);
    return [t];
  });
  if (decimating)
    addNote(
      fig,
      `Screen point cap: showing ${shown.n} of ${pointTotal} points on screen (an export draws every point).`,
      options,
      DENSE_NOTE_NAME,
    );
  if (budget.shown < budget.total)
    addNote(
      fig,
      `Error bars thinned for speed on screen: showing ${budget.shown} of ${budget.total} (every point is drawn, and an export draws every error bar).`,
      options,
      DENSE_NOTE_NAME,
    );
  return fig;
}
