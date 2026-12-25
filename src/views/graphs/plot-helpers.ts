// What every graph shares: how its series are painted (`Paint`), the statistics it
// draws (centers, errors), and the Plotly layout of each family.
import {
  clamp,
  GRAPH_LIMITS,
  SAME_AS_FILL,
  type AxisNumberFormat,
  type FillPattern,
  type GraphOptions,
  type GraphType,
  type LineDash,
  type Place,
  type PointShape,
  type PointStyle,
  type RefLabelPlace,
  type RefLine,
  type ScaleBar,
  type SeriesStyle,
  type TextStyle,
} from "../../store/types";
import { num } from "../../lib/format";
import { fontOverrides, styledPlotlyText } from "./selected-text";
import { xyPoints, xyRows, type Column, type DataSet } from "../../lib/dataset";
import { pointKeyOf } from "../../lib/columns";
import type { GraphFigure } from ".";
import { dateAxisTicksForValues, elapsedAxisTicksForValues } from "../../lib/axis-dates";
import type { XConversion } from "../../lib/date-time";
import { paletteColor, paletteOf, withOpacity } from "../../lib/palettes";
import { boxOf, geometricCi, geometricMean, geometricSdFactor, mean, median, quantile, sd, sem } from "../../lib/summary";
import { summaryFormatDef, type SummaryFormat } from "../../lib/summary-format";
import { tCrit95 } from "../../lib/student-t";
import { parseCell } from "../../lib/numeric";
import { defaultFontFamily, loadDefaultFont } from "../../lib/preferences";
import type { RegressionCoefficient } from "../../stats/types";

/** The axes of most graphs: categories along X, values up Y; of XY graphs, values on both. */
export const CATEGORY_AXES = () => ({ x: "labels", y: "scale" }) as const;
export const XY_AXES = () => ({ x: "scale", y: "scale" }) as const;

/** A regression coefficient's estimate by term name, or `NaN` if absent. */
export function coef(coefficients: RegressionCoefficient[], term: string): number {
  return coefficients.find((c) => c.term === term)?.estimate ?? NaN;
}

export const INK = "#111827"; // axes + titles only
export const GUIDE = "#9CA3AF"; // what guides the eye: threshold lines, a name's leader line

/** Whether a graph's legend shows (seq 723): the user's toggle when set,
 *  else the automatic rule the layout passes (`auto` — more than one
 *  series, as before). */
export const legendShown = (options: GraphOptions, auto: boolean): boolean => options.showLegend ?? auto;

/** The legend toggle's hide half, applied over a finished figure (seq
 *  723): an overlay may switch the legend on for its own traces
 *  (scree, choosing-k…), and the user's "hide" wins over that. The
 *  show half lives in the layouts (`legendShown`), where the margin
 *  for it is reserved. */
export function applyShowLegend(fig: GraphFigure, options: GraphOptions): void {
  if (options.showLegend === false) fig.layout.showlegend = false;
}

/** A guide line's style (seq 726): volcano cutoffs, a residual plot's
 *  zero line, a QQ identity line. Absent options draw as each always
 *  has — the caller passes its own defaults. */
export const guideLine = (
  options: GraphOptions,
  defaults: { color: string; width: number; dash: LineDash },
): { color: string; width: number; dash: LineDash } => ({
  color: options.guideColor ?? defaults.color,
  width: options.guideWidth ?? defaults.width,
  dash: options.guideDash ?? defaults.dash,
});

/** How a graph paints its series (a column, or a Grouped-family group, by name). */
export interface Paint {
  /** The series' color: its lines, and what its fills and outlines start from. */
  color: (key: string, index: number) => string;
  /** The outline of its bars, boxes, violins, areas and slices (Plotly's `line`). */
  edge: (key: string, index: number) => { color: string; width: number };
  /** Its line (Plotly's `line`): its dashes, else the graph's. */
  line: (key: string, index: number) => { color: string; width: number; dash: LineDash };
  /** The bars of a series: their fill, outline and pattern (Plotly's bar `marker`). */
  bars: (key: string, index: number) => Record<string, unknown>;
  /** The pattern over its fill, if it has one (Plotly's `pattern` / `fillpattern`). */
  pattern: (key: string, index: number) => { shape: string; fgcolor: string; bgcolor: string } | undefined;
  /** Its error bars of `array` (Plotly's `error_y` or `error_x`), with an
   *  optional `arrayminus` for asymmetric errors (a summary table's +error /
   *  −error, or upper / lower limits, which differ above and below the mean). */
  errorBars: (key: string, index: number, array: number[], arrayminus?: number[]) => Record<string, unknown>;
  /** Its mean or median line, drawn like its error bars (Plotly's `line`). */
  centerLine: (key: string, index: number) => { color: string; width: number };
  /** The fill of its bars, boxes, violins and areas. */
  fill: (key: string, index: number) => string;
  /** The fill of its points. */
  dot: (key: string, index: number) => string;
  /** Its points' shape: the series' own, else the graph's. */
  shape: (key: string) => PointShape;
  /** One point's style (`pointKey`, see `pointKeyOf`): its own, else its series'. */
  point: (pointKey: string, key: string, index: number) => Required<Omit<PointStyle, "label" | "labelOffset">>;
  /** Whether `pointKey` carries its own marker style (any of color/size/shape/
   *  fill/outline/outlineColor — a label-only entry draws no marker of its own).
   *  Optional so a hand-built `Paint` keeps the per-point path (see
   *  `seriesPoints`). */
  hasOwnStyle?: (pointKey: string) => boolean;
  /** Every point's size and outline thickness (px). */
  size: number;
  outline: number;
  /** The outline color of a point colored `color`: `own` (its own choice), else the graph's. */
  outlineColor: (color: string, own?: string) => string;
}

/** How fine a pattern is drawn (`replace`: its own background shows between its lines). */
export const PATTERN_LOOK = { fillmode: "replace", size: 8, solidity: 0.3 };
/** How strong a patterned fill's tint is, of the fill's opacity. */
export const TINT = 0.4;

/** Each fill pattern as Plotly draws it. */
const PATTERN_SHAPES: Record<FillPattern, string> = {
  diagonal: "/",
  "back-diagonal": "\\",
  crosshatch: "x",
  horizontal: "-",
  vertical: "|",
  grid: "+",
  dots: ".",
};

/** The thickness an outline of none (0) takes when given a color, so the color shows. */
export const visibleOutline = (width: number, color: string) =>
  width === 0 && color !== SAME_AS_FILL ? 1.5 : undefined;

/** An outline's color: `chosen`, or with none (or `SAME_AS_FILL`) that of what it outlines. */
const outlineOf = (chosen: string | undefined, color: string) => (!chosen || chosen === SAME_AS_FILL ? color : chosen);

/** A series takes its color picked by hand, else the palette's for its place
 *  (`index` among `count`). */
export function paintOf(options: GraphOptions, count: number, order?: string[]): Paint {
  const palette = paletteOf(options);
  // A series takes its place in `order` (the table's series), so it keeps its color in a
  // graph showing only some of them; else its place in the graph.
  const place = (key: string, index: number) => {
    const at = order?.indexOf(key) ?? -1;
    return at >= 0 ? at : index;
  };
  const color = (key: string, index: number) =>
    options.series?.[key]?.color ?? paletteColor(palette, place(key, index), count);
  const shape = (key: string) => options.series?.[key]?.shape ?? options.pointShape;
  const outlineColor = (c: string, own?: string) => outlineOf(own ?? options.pointOutlineColor, c);
  const errorColor = (key: string, index: number) => options.errorColor ?? color(key, index);
  const fill = (key: string, index: number) => withOpacity(color(key, index), options.fill);
  const edge = (key: string, index: number) => ({
    color: outlineOf(options.outlineColor, color(key, index)),
    width: options.outline,
  });
  // Lines in the series' color over a light tint of it (its fill's strength), so they show.
  const pattern = (key: string, index: number) => {
    const name = options.series?.[key]?.pattern;
    const c = color(key, index);
    return (
      name && { shape: PATTERN_SHAPES[name], fgcolor: c, bgcolor: withOpacity(c, options.fill * TINT), ...PATTERN_LOOK }
    );
  };
  return {
    color,
    edge,
    line: (key, index) => ({
      color: color(key, index),
      // A series' own line width (seq 367) wins over the graph's.
      width: options.series?.[key]?.lineWidth ?? options.lineWidth,
      dash: options.series?.[key]?.dash ?? options.lineDash,
    }),
    bars: (key, index) => {
      const over = pattern(key, index);
      return { color: fill(key, index), line: edge(key, index), ...(over && { pattern: over }) };
    },
    pattern,
    errorBars: (key, index, array, arrayminus?) => {
      // Only above (or right of) the value: none below, and no cap at its foot (`withCaps`).
      // An asymmetric error keeps its own lower side instead — unless the bars
      // go one way only, which has no lower side at all.
      const above = options.errorDirection === "above";
      return {
        type: "data",
        array,
        ...(above
          ? { symmetric: false, arrayminus: array.map(() => 0) }
          : arrayminus
            ? { symmetric: false, arrayminus }
            : {}),
        color: errorColor(key, index),
        thickness: options.errorWidth,
        width: above ? 0 : options.errorCaps,
      };
    },
    centerLine: (key, index) => ({ color: errorColor(key, index), width: options.errorWidth }),
    fill,
    dot: (key, index) => withOpacity(color(key, index), options.pointFill),
    shape,
    point: (pointKey, key, index) => {
      const own = options.points?.[pointKey];
      const c = own?.color ?? color(key, index);
      return {
        color: c,
        size: own?.size ?? options.pointSize,
        shape: own?.shape ?? shape(key),
        fill: own?.fill ?? options.pointFill,
        outline: own?.outline ?? options.pointOutline,
        outlineColor: outlineColor(c, own?.outlineColor),
      };
    },
    hasOwnStyle: (pointKey) => {
      const own = options.points?.[pointKey];
      return (
        own !== undefined &&
        (own.color !== undefined ||
          own.size !== undefined ||
          own.shape !== undefined ||
          own.fill !== undefined ||
          own.outline !== undefined ||
          own.outlineColor !== undefined)
      );
    },
    size: options.pointSize,
    outline: options.pointOutline,
    outlineColor,
  };
}

/** The shaded error band around a line of centers (seq 721): one filled
 *  polygon per run of at least two finite points (a gap breaks the band,
 *  as it breaks the line), upper edge forward and lower edge back.
 *  `error` is the upper side, `errorMinus` the lower (absent: symmetric);
 *  errorDirection "above" bands only above the line. The fill is
 *  `errorFill`, else the error color, else the series color, at
 *  `errorBandOpacity` (0.25). No legend entry, no hover — the line and
 *  its points carry both. `extra` rides onto each trace (a right-axis
 *  assignment, a legend group). */
export function errorBandTraces(
  paint: Paint,
  options: GraphOptions,
  key: string,
  index: number,
  x: (number | null)[],
  y: (number | null)[],
  error: (number | null)[],
  errorMinus?: (number | null)[],
  extra: Record<string, unknown> = {},
): Record<string, unknown>[] {
  const color = options.errorFill ?? options.errorColor ?? paint.color(key, index);
  const fillcolor = withOpacity(color, options.errorBandOpacity ?? 0.25);
  const aboveOnly = options.errorDirection === "above";
  const traces: Record<string, unknown>[] = [];
  let run: { x: number; hi: number; lo: number }[] = [];
  const flush = () => {
    if (run.length >= 2)
      traces.push({
        type: "scatter",
        mode: "lines",
        name: key,
        x: [...run.map((p) => p.x), ...run.map((p) => p.x).reverse()],
        y: [...run.map((p) => p.hi), ...run.map((p) => p.lo).reverse()],
        fill: "toself",
        fillcolor,
        line: { color: "rgba(0,0,0,0)", width: 0 },
        hoverinfo: "skip",
        showlegend: false,
        ...extra,
      });
    run = [];
  };
  x.forEach((xv, i) => {
    const yv = y[i];
    const e = error[i];
    const em = errorMinus?.[i];
    if (xv == null || yv == null || e == null || !Number.isFinite(xv) || !Number.isFinite(yv) || !Number.isFinite(e)) {
      flush();
      return;
    }
    const lo = aboveOnly ? yv : yv - (em != null && Number.isFinite(em) ? em : e);
    run.push({ x: xv, hi: yv + e, lo });
  });
  flush();
  return traces;
}

/** A series' point marker: its fill, shape, size and outline. */
export const seriesMarker = (paint: Paint, key: string, index: number) => ({
  color: paint.dot(key, index),
  size: paint.size,
  symbol: paint.shape(key),
  line: { color: paint.outlineColor(paint.color(key, index)), width: paint.outline },
});

/** A series' individual points, each (`pointKeys[i]`) with its own style — Plotly's
 *  marker color, size, symbol and outline accept a same-length array — and its key, so
 *  a click tells which point it was (`customdata`). */
export function seriesPoints(paint: Paint, key: string, index: number, pointKeys: string[]) {
  // No point carries its own marker style: the series' scalar marker draws
  // every point identically (Plotly's scalar ≡ a constant array, and the
  // view's readers already handle both), so skip building one style object
  // and five same-length arrays per point — at 100k points that was ~18ms
  // of every graph draw spent on arrays of a single repeated value.
  const hasOwnStyle = paint.hasOwnStyle;
  if (hasOwnStyle && !pointKeys.some((k) => hasOwnStyle(k)))
    return { customdata: pointKeys, marker: seriesMarker(paint, key, index) };
  const styles = pointKeys.map((k) => paint.point(k, key, index));
  return {
    customdata: pointKeys,
    marker: {
      color: styles.map((s) => withOpacity(s.color, s.fill)),
      size: styles.map((s) => s.size),
      symbol: styles.map((s) => s.shape),
      line: { color: styles.map((s) => s.outlineColor), width: styles.map((s) => s.outline) },
    },
  };
}

/** A column's individual points at its place `i` on the axis, jittered, each styled. */
/** A column's individual points, spread sideways per `style` (classic = the
 *  legacy jitter exactly). */
export function columnPoints(
  paint: Paint,
  c: Column,
  i: number,
  style: GraphOptions["scatterStyle"] = "classic",
) {
  // The classic jitter, with equal values stood side by side (upstream 1.1.3) —
  // the other styles spread equal values their own way already.
  const offs =
    style === "classic"
      ? sideBySide(c.values, scatterOffsets(c.values, style, i))
      : scatterOffsets(c.values, style, i);
  return {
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
  };
}

/** A trace as `withCaps` reads it. */
interface ErrorTrace {
  type: string;
  x: (number | string | null)[];
  y: (number | string | null)[];
  xaxis?: string;
  yaxis?: string;
  orientation?: string;
  width?: number;
  offsetgroup?: string;
  legendgroup?: string;
  error_x?: { array: number[]; color: string; thickness: number };
  error_y?: { array: number[]; color: string; thickness: number };
  meta?: { denseAux?: string; denseFullErrors?: ErrorTrace };
}

/** The traces as an exported image draws them: WebGL ones (the volcano's genes, fast on
 *  screen) as plain shapes, sharp at any resolution and true vectors in an SVG; and a
 *  dense figure's error bars, thinned on screen, whole again from the full arrays the
 *  dense layer stored in their `meta` (`dense-points.ts`). The dense layer's
 *  `denseAux` tag is screen bookkeeping and does not ride into the file. */
export function vectorTraces(data: unknown[]): unknown[] {
  // A decimated trace's parts (seq 371) share one full-trace object: the
  // markers part restores it whole (points, line and error bars), and its
  // line/error sibling parts — whose pieces the restored trace already
  // carries — drop out instead of drawing twice.
  const restored = new Set<object>();
  // A legend-hidden decimated series stays hidden: the stored full trace
  // predates the toggle, and whichever sibling part restores it (the
  // line part usually comes first) may not be the part Plotly flagged,
  // so the parts' visibility is collected per full trace first.
  const visibleOfFull = new Map<object, boolean | string>();
  for (const trace of data as { meta?: { denseFullPoints?: object }; visible?: boolean | string }[]) {
    const full = trace?.meta?.denseFullPoints;
    if (full && trace.visible !== undefined && (visibleOfFull.get(full) !== "legendonly" || trace.visible === "legendonly"))
      visibleOfFull.set(full, trace.visible);
  }
  return data.flatMap((trace) => {
    const t = trace as {
      type?: string;
      meta?: { denseAux?: string; denseFullErrors?: object; denseFullPoints?: object };
      cliponaxis?: boolean;
      visible?: boolean | string;
    };
    if (t.meta?.denseFullPoints) {
      if (restored.has(t.meta.denseFullPoints)) return [];
      restored.add(t.meta.denseFullPoints);
      const visible = visibleOfFull.get(t.meta.denseFullPoints);
      return [{
        ...t.meta.denseFullPoints,
        ...(t.cliponaxis !== undefined ? { cliponaxis: t.cliponaxis } : {}),
        ...(visible !== undefined ? { visible } : {}),
      }];
    }
    if (t.meta?.denseFullErrors)
      return [{
        ...t.meta.denseFullErrors,
        ...(t.cliponaxis !== undefined ? { cliponaxis: t.cliponaxis } : {}),
        // A legend-hidden series stays hidden: the stored full carrier
        // predates the toggle, the screen carrier carries it.
        ...(t.visible !== undefined ? { visible: t.visible } : {}),
      }];
    if (t.meta?.denseAux) {
      const { meta, ...rest } = trace as { meta: Record<string, unknown> } & Record<string, unknown>;
      const metaRest = { ...meta };
      delete metaRest.denseAux;
      const kept = Object.keys(metaRest).length ? { ...rest, meta: metaRest } : rest;
      return [t.type === "scattergl" ? { ...kept, type: "scatter" } : kept];
    }
    return [t.type === "scattergl" ? { ...(trace as object), type: "scatter" } : trace];
  });
}

/** The traces as an over-cap raster export draws them (sweep 128 #1): the
 *  hybrid `vectorTraces` cannot be — the points stay WebGL (fast, every
 *  one drawn) while a dense figure's error bars, stride-thinned on screen,
 *  come back whole from `meta.denseFullErrors`, their carrier itself
 *  WebGL so restoring tens of thousands of bars does not rebuild the SVG
 *  shapes the cap exists to avoid. (A bar caps twin stays a bar: its caps
 *  are bar error bars, and its bars were never thinned.) Exporting the
 *  screen traces as they stand drew only the thinned subset under a note
 *  claiming the export draws every error bar. The `denseAux` tag is
 *  screen bookkeeping and does not ride into the file, as in
 *  `vectorTraces`.
 *
 *  A screen-capped trace (seq 371: the user's point cap, the bubble cap)
 *  restores whole the same way (sweep 129 H1): its parts share one
 *  `meta.denseFullPoints`, restored once — as WebGL markers, with a
 *  connecting line split back onto its own SVG path (gl-line
 *  tessellation of a dense zigzag is the freeze `dense-points.ts`
 *  measured) — and the thinned sibling parts drop out. Without this an
 *  over-cap raster export drew only the stride-thinned subset while the
 *  stripped screen note had promised every point. */
export function rasterTraces(data: unknown[]): unknown[] {
  type Part = {
    type?: string;
    mode?: string;
    meta?: {
      denseAux?: string;
      denseFullErrors?: { type?: string };
      denseFullPoints?: Record<string, unknown>;
    };
    cliponaxis?: boolean;
    visible?: boolean | string;
  };
  // A capped trace's first part on screen is its line or error sibling,
  // which may not carry the legend toggle the markers part does — collect
  // clip/visibility from every part sharing the full trace, so restoring
  // at the first part never resurrects a hidden series.
  const partState = new Map<object, { cliponaxis?: boolean; visible?: boolean | string }>();
  for (const trace of data) {
    const t = trace as Part;
    const full = t.meta?.denseFullPoints;
    if (!full) continue;
    const state = partState.get(full) ?? {};
    if (t.cliponaxis !== undefined) state.cliponaxis = t.cliponaxis;
    if (t.visible !== undefined) state.visible = t.visible;
    partState.set(full, state);
  }
  const restored = new Set<object>();
  return data.flatMap((trace) => {
    const t = trace as Part;
    if (t.meta?.denseFullPoints) {
      const full = t.meta.denseFullPoints;
      if (restored.has(full)) return [];
      restored.add(full);
      const state = partState.get(full) ?? {};
      const { meta: _meta, ...rest } = full as { meta?: unknown } & Record<string, unknown>;
      const whole: Record<string, unknown> = {
        ...rest,
        ...(state.cliponaxis !== undefined ? { cliponaxis: state.cliponaxis } : {}),
        ...(state.visible !== undefined ? { visible: state.visible } : {}),
      };
      const mode = typeof whole.mode === "string" ? whole.mode : "";
      if (whole.type !== "scatter" || !mode.includes("markers")) return [whole];
      const markers: Record<string, unknown> = { ...whole, type: "scattergl", mode: mode.replace("lines+", "").replace("+lines", "") };
      // The line rides its own SVG sibling below; a dense error carrier
      // (denseFullErrors) restores the error bars whole beside the
      // points — keeping either on the markers part would draw twice.
      delete markers.line;
      // A screen error carrier sharing this full trace restores the
      // error bars whole as its own part (below); the markers part
      // then carries none, or every bar draws twice.
      const carrier = data.find(
        (tr) => (tr as Part).meta?.denseFullPoints === full && (tr as Part).meta?.denseFullErrors,
      ) as Part | undefined;
      if (carrier) {
        delete markers.error_x;
        delete markers.error_y;
      }
      if (!mode.includes("lines") || whole.fill) {
        if (!carrier?.meta?.denseFullErrors) return [markers];
        const fullErr = carrier.meta.denseFullErrors as Record<string, unknown>;
        return [
          {
            ...fullErr,
            ...(fullErr.type === "scatter" ? { type: "scattergl" } : {}),
            ...(state.cliponaxis !== undefined ? { cliponaxis: state.cliponaxis } : {}),
            // Sweep 131: the carrier predates the legend toggle — a
            // hidden series' error bars must not resurrect beside
            // its hidden markers.
            ...(state.visible !== undefined ? { visible: state.visible } : {}),
          },
          markers,
        ];
      }
      // The line whole as one SVG path under the WebGL points, as the
      // dense layer draws it on screen; the markers keep the legend
      // entry, hover text/keys and error bars.
      const { marker: _marker, error_x: _ex, error_y: _ey, text: _text, customdata: _keys, visible: _vis, ...lineRest } = whole;
      const parts: Record<string, unknown>[] = [
        {
          ...lineRest,
          type: "scatter",
          mode: "lines",
          hoverinfo: "skip",
          showlegend: false,
          // Sweep 131: `whole`'s visibility was stripped above with
          // the markers' furniture — put the parts' collected state
          // back, or a legend-hidden series' line resurrects.
          ...(state.visible !== undefined ? { visible: state.visible } : {}),
        },
      ];
      if (carrier?.meta?.denseFullErrors) {
        const fullErr = carrier.meta.denseFullErrors as Record<string, unknown>;
        parts.push({
          ...fullErr,
          ...(fullErr.type === "scatter" ? { type: "scattergl" } : {}),
          ...(state.cliponaxis !== undefined ? { cliponaxis: state.cliponaxis } : {}),
          ...(state.visible !== undefined ? { visible: state.visible } : {}),
        });
      }
      parts.push(markers);
      return parts;
    }
    if (t.meta?.denseFullErrors) {
      const full = t.meta.denseFullErrors;
      return [
        {
          ...full,
          ...(full.type === "scatter" ? { type: "scattergl" } : {}),
          ...(t.cliponaxis !== undefined ? { cliponaxis: t.cliponaxis } : {}),
          ...(t.visible !== undefined ? { visible: t.visible } : {}),
        },
      ];
    }
    if (t.meta?.denseAux) {
      const { meta, ...rest } = trace as { meta: Record<string, unknown> } & Record<string, unknown>;
      const metaRest = { ...meta };
      delete metaRest.denseAux;
      delete metaRest.denseFullErrors;
      delete metaRest.denseFullPoints;
      return [Object.keys(metaRest).length ? { ...rest, meta: metaRest } : rest];
    }
    return [trace];
  });
}

/** The most plotted shapes (points, bars, cells and error bars, weighted
 *  — see `exportShapeCount`) a vector export (SVG/PDF/EPS) will build.
 *  One SVG node per point makes a 500k-point vector export take ~90 s and
 *  ~148 MB on a fast machine (measured headlessly), with no progress —
 *  past this cap the export refuses loudly, naming the count and the
 *  raster alternative, instead of hanging. A raster export past the cap
 *  keeps the screen's WebGL points when the figure has them and restores
 *  the full error bars beside them (`rasterTraces`), so every point and
 *  every error bar is drawn and the cap costs no data; without WebGL
 *  points it draws `vectorTraces` whole, as under the cap. */
export const VECTOR_EXPORT_SHAPE_CAP = 50_000;

/** How much a trace costs a vector export, in shapes: one per point, bar,
 *  box/violin body and heatmap cell; error bars count one each (their
 *  SVG shapes were the slowest measured: 100k error bars took ~80 s to
 *  draw). A lines-only trace is one path however many points it holds,
 *  so its points weigh 1/20 — still counted, because its path string
 *  and the PDF/EPS conversion grow with them. A contour grid likewise
 *  weighs 1/20 per cell: its SVG is contour paths, not one shape per
 *  cell (sweep 128 #9 — a 256×256 flow contour was refused as 65,536
 *  shapes). Pure, so the checks pin the counting without a DOM. */
export function exportShapeCount(data: unknown[]): number {
  let shapes = 0;
  // A decimated trace's parts share one full trace (seq 371): the export
  // draws that one restored trace, so count it once — from the full
  // arrays — and skip its screen sibling parts.
  // A capped trace's visibility lives on its screen parts, not on the
  // stored full trace (which predates the legend toggle): collect it
  // per full trace first, as `vectorTraces` does (sweep 131 — counting
  // the full trace's stale visibility capped hidden series).
  const visibleOfFull = new Map<object, boolean | string>();
  for (const raw of data as Record<string, unknown>[]) {
    const full = (raw?.meta as { denseFullPoints?: object } | undefined)?.denseFullPoints;
    const visible = raw?.visible as boolean | string | undefined;
    if (full && visible !== undefined && (visibleOfFull.get(full) !== "legendonly" || visible === "legendonly"))
      visibleOfFull.set(full, visible);
  }
  const restored = new Set<object>();
  for (const raw of data as Record<string, unknown>[]) {
    if (!raw || typeof raw !== "object") continue;
    const full = (raw.meta as { denseFullPoints?: Record<string, unknown> } | undefined)?.denseFullPoints;
    if (full) {
      if (restored.has(full)) continue;
      restored.add(full);
    }
    const trace = full ?? raw;
    // A legend-hidden series draws no shapes in a vector export (its
    // legend entry alone rides along in `vectorTraces`), so it must not
    // count toward the cap — or name a refusal count — either.
    const visible = full ? (visibleOfFull.get(full) ?? trace.visible) : trace.visible;
    if (visible === false || visible === "legendonly") continue;
    const z = trace.z;
    if (Array.isArray(z)) {
      // A heatmap grid: every cell is a shape in an SVG export. A contour
      // grid is paths over the cells, weighted like a line's points; any
      // other z trace keeps the per-cell count, conservatively.
      let cells = 0;
      for (const row of z) cells += Array.isArray(row) ? row.length : 1;
      shapes += trace.type === "contour" ? Math.ceil(cells / 20) : cells;
      continue;
    }
    const x = Array.isArray(trace.x) ? trace.x.length : 0;
    const y = Array.isArray(trace.y) ? trace.y.length : 0;
    const labels = Array.isArray(trace.labels) ? trace.labels.length : 0;
    const n = Math.max(x, y, trace.type === "pie" || trace.type === "donut" ? labels : 0);
    if (!n && !trace.error_x && !trace.error_y) continue;
    const mode = typeof trace.mode === "string" ? trace.mode : "";
    const linesOnly = mode.includes("lines") && !mode.includes("markers") && !mode.includes("text");
    shapes += n === 0 ? 0 : linesOnly ? Math.ceil(n / 20) : n;
    for (const err of [trace.error_x, trace.error_y] as Record<string, unknown>[]) {
      if (err && Array.isArray(err.array)) shapes += err.array.length;
      if (err && Array.isArray(err.arrayminus)) shapes += err.arrayminus.length;
    }
  }
  return shapes;
}

/** Whether the (screen) traces hold WebGL points a raster export can draw
 *  whole and fast, keeping `scattergl` instead of building SVG shapes. */
export function hasWebglPoints(data: unknown[]): boolean {
  return (data as Record<string, unknown>[]).some(
    (t) => t?.type === "scattergl" && Array.isArray(t.x) && (t.x as unknown[]).length > 0,
  );
}

/** What a refused vector export says: the count, the cap, and the way out
 *  that still draws every point. Shared by every export path (GUI,
 *  figure, script, MCP) so the refusal reads the same everywhere. */
export function vectorExportTooLarge(shapes: number, formatLabel: string): string {
  return (
    `This graph has ${shapes.toLocaleString("en-US")} plotted shapes (points, bars and error bars), ` +
    `over the ${VECTOR_EXPORT_SHAPE_CAP.toLocaleString("en-US")} limit for a vector ${formatLabel} export — ` +
    `a file that size would take minutes to build. Export as PNG or TIFF instead: every point is still drawn.`
  );
}

/** The dense layer's error-thinning note, by annotation name: a screen
 *  note (an export draws every error bar), so export layouts strip it
 *  while every other note — a fit's equation, an alert — stays. */
export const DENSE_NOTE_NAME = "dense-error-note";

/** `layout` without the dense layer's screen-only thinning note
 *  (sweep 121 L6); the layout itself when the note is not there. */
export function withoutDenseNote<T extends object>(layout: T): T {
  const annotations = (layout as { annotations?: unknown }).annotations;
  if (!Array.isArray(annotations)) return layout;
  if (!annotations.some((a) => (a as { name?: string } | null)?.name === DENSE_NOTE_NAME)) return layout;
  return {
    ...layout,
    annotations: annotations.filter((a) => (a as { name?: string } | null)?.name !== DENSE_NOTE_NAME),
  };
}

/** A column's bar (its own trace, at its own x): every one in the same `offsetgroup`, so
 *  Plotly draws each at its x instead of setting them side by side (with their caps'
 *  twins, which share it). */
export const COLUMN_BAR = { type: "bar", width: 0.6, offsetgroup: "column" } as const;

/** The caps of error bars that go one way only: Plotly caps both ends, so those bars
 *  have none, and each such trace gets an invisible twin whose zero-long error bars, at
 *  their tips, are the caps. A bar's twin shares its place (`offsetgroup`). The twin's
 *  arrays are copies — sharing the trace's other axis would let the axis-break remap
 *  rewrite it twice (sweep 121 M1) — and it joins the trace's legend group, so a
 *  legend click hides the caps with their series (L4). A dense carrier's twin is
 *  built from its thinned screen arrays but carries a full twin in its own `meta`,
 *  so `vectorTraces` restores every cap at export, not just the thinned subset (M2);
 *  it is tagged `denseAux` like the carrier, so the off-scale alert never counts
 *  cap tips as points (L5). */
export function withCaps(data: unknown[], options: GraphOptions): unknown[] {
  if (options.errorDirection !== "above" || !options.errorCaps) return data;
  return (data as ErrorTrace[]).flatMap((trace, i) => {
    const key = trace.error_y ? "error_y" : trace.error_x ? "error_x" : null;
    if (!key) return [trace];
    const along = key === "error_y" ? "y" : "x";
    const bar = trace.type === "bar";
    const group = trace.offsetgroup ?? String(i);
    const makeTwin = (src: ErrorTrace): Record<string, unknown> => {
      const { array, color, thickness } = src[key]!;
      const tips = src[along].map((v, j) =>
        typeof v === "number" && typeof array[j] === "number" ? v + array[j] : null,
      );
      return {
        type: src.type,
        orientation: src.orientation,
        x: [...src.x],
        y: [...src.y],
        ...(src.xaxis ? { xaxis: src.xaxis } : {}),
        ...(src.yaxis ? { yaxis: src.yaxis } : {}),
        [along]: tips,
        width: src.width,
        ...(bar ? { offsetgroup: group } : { mode: "markers" }),
        marker: { color: "rgba(0,0,0,0)" },
        [key]: { type: "data", array: tips.map(() => 0), color, thickness, width: options.errorCaps },
        hoverinfo: "skip",
        showlegend: false,
        ...((src.legendgroup ?? trace.legendgroup)
          ? { legendgroup: src.legendgroup ?? trace.legendgroup }
          : {}),
      };
    };
    const twin = makeTwin(trace);
    const full = trace.meta?.denseFullErrors;
    if (full) twin.meta = { denseAux: "caps", denseFullErrors: makeTwin(full) };
    else if (trace.meta?.denseAux) twin.meta = { denseAux: "caps" };
    return [bar ? { ...trace, offsetgroup: group } : trace, twin];
  });
}

/** The plot area's size in px, as the volcano's label placement estimates
 *  it: the figure minus the usual room for tick labels and axis titles.
 *  Label-placement fixes (Bland-Altman, biplot) convert data gaps to px
 *  with this instead of guessing the plot size. */
export const plotAreaPx = (options: GraphOptions) => ({
  width: options.width - 76,
  height: options.height - (options.title ? 44 : 16) - 52,
});

/** Smallest and largest value (a loop, safe for any number of points). */
export const extent = (v: number[]): [number, number] => [
  v.reduce((a, b) => Math.min(a, b), Infinity),
  v.reduce((a, b) => Math.max(a, b), -Infinity),
];

/** Smallest value (a loop, safe for any number of points). */
export const minOf = (v: number[]): number => v.reduce((a, b) => Math.min(a, b), Infinity);

/** Largest value (a loop, safe for any number of points). */
export const maxOf = (v: number[]): number => v.reduce((a, b) => Math.max(a, b), -Infinity);

/** The graphs' font. */
export const FONT = "system-ui, -apple-system, sans-serif";

/** The graphs' font as the Default font preference sets it (bug 140):
 *  re-read on every call, so a changed preference moves open graphs once
 *  their view redraws. Arial until the user picks another. */
export function graphFontFamily(): string {
  return defaultFontFamily(loadDefaultFont());
}

/** A graph's font (seq 352): its own face when it sets one, else the
 *  Default font preference — the one place the choice resolves, so the
 *  layout and every annotation that names a family agree. */
export function graphFamilyOf(options: GraphOptions): string {
  return options.fontFamily ?? graphFontFamily();
}

/** A bottom-left corner drag (seq 356): dragging left grows the width and
 *  dragging down grows the height, in screen px divided by the view zoom,
 *  clamped to the graph size limits like every other resize. */
export function resizeBoth(
  start: { width: number; height: number },
  dx: number,
  dy: number,
  zoom: number,
): { width: number; height: number } {
  return {
    width: clamp(Math.round(start.width - dx / zoom), GRAPH_LIMITS.width),
    height: clamp(Math.round(start.height + dy / zoom), GRAPH_LIMITS.height),
  };
}
// Texts are measured in it before drawing; where there is no page (the tests), estimated.
const measure = typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");

/** The width a text of `fontSize` takes in the graphs' font, with a little room. */
export function textWidth(text: string, fontSize: number): number {
  if (!measure) return text.length * fontSize * 0.6 + 4;
  measure.font = `${fontSize}px ${graphFontFamily()}`;
  return measure.measureText(text).width + 4;
}

// The texts that can be moved by hand: those with an arrow (the note's is invisible),
// so significance labels, which have none, stay on their brackets. Plotly reports where
// each was dropped; graph-view keeps it by the annotation's `name`.
export const MOVABLE = { annotationTail: true, legendPosition: true, colorbarPosition: true };

/** Which text Plotly says was moved (`moved`: its new place, by attribute, as
 *  "legend.x" or "annotations[2].ax"; `names`: each annotation's), and to where. */
export function movedText(moved: Record<string, number | undefined>, names: (string | undefined)[]) {
  const x = moved["legend.x"] ?? moved["colorbar.x"];
  const y = moved["legend.y"] ?? moved["colorbar.y"];
  if (x !== undefined && y !== undefined) return { name: "legend", at: { x, y } };
  const [, index] = Object.keys(moved)[0]?.match(/^annotations\[(\d+)\]\.a[xy]$/) ?? [];
  const name = index && names[Number(index)];
  const ax = moved[`annotations[${index}].ax`];
  const ay = moved[`annotations[${index}].ay`];
  return name && ax !== undefined && ay !== undefined ? { name, at: { x: ax, y: ay } } : null;
}

/** Adds a text note in the plot's emptiest corner (a fit's equation), or where it was moved.
 *  The corner is picked from the plotted points: the quadrant with the fewest
 *  of them, so a note up to ~7 lines long doesn't sit over the data. With
 *  nothing plotted (a "run the analysis first" prompt) every corner is empty
 *  and it stays top-left, as before. A fitted curve's dense grid counts the
 *  same as the points, so it can't by itself push the note into a corner the
 *  data fills. `name` tags the annotation: "note" for a note the export
 *  keeps, `DENSE_NOTE_NAME` for the dense layer's screen-only one. */
export function addNote(fig: GraphFigure, text: string, options: GraphOptions, name = "note") {
  const corners = [
    { x: 0.02, y: 0.98, xanchor: "left", yanchor: "top" },
    { x: 0.98, y: 0.98, xanchor: "right", yanchor: "top" },
    { x: 0.02, y: 0.02, xanchor: "left", yanchor: "bottom" },
    { x: 0.98, y: 0.02, xanchor: "right", yanchor: "bottom" },
  ];
  let corner = corners[0];
  const pts: [number, number][] = [];
  for (const t of fig.data as { x?: unknown; y?: unknown }[]) {
    if (!Array.isArray(t.x) || !Array.isArray(t.y)) continue;
    for (let i = 0; i < Math.min(t.x.length, t.y.length); i++) {
      const x = t.x[i];
      const y = t.y[i];
      if (typeof x === "number" && typeof y === "number" && Number.isFinite(x) && Number.isFinite(y)) pts.push([x, y]);
    }
  }
  if (pts.length) {
    const [x0, x1] = extent(pts.map((p) => p[0]));
    const [y0, y1] = extent(pts.map((p) => p[1]));
    const mx = (x0 + x1) / 2;
    const my = (y0 + y1) / 2;
    const counts = [0, 0, 0, 0];
    for (const [x, y] of pts) counts[y >= my ? (x < mx ? 0 : 1) : (x < mx ? 2 : 3)]++;
    let best = 0;
    for (let i = 1; i < 4; i++) if (counts[i] < counts[best]) best = i;
    corner = corners[best];
  }
  // Stacking (plane5 lane B, from the axis-scales visual proof): the corner
  // is chosen from the data alone, so a second note on the same figure —
  // the two graph alerts, say — landed exactly on the first and printed
  // over it into illegibility. Notes already standing in this corner step
  // aside by one line each (down from a top corner, up from a bottom one);
  // a lone note keeps its exact old position.
  const standing = ((fig.layout.annotations as { name?: string; xref?: string; x?: number; y?: number }[] | undefined) ?? []).filter(
    (a) => a.name === name && a.xref === "paper" && a.x === corner.x && typeof a.y === "number" && (a.y < 0.5) === (corner.y < 0.5),
  ).length;
  const NOTE_LINE = 0.045;
  const noteY = corner.y + (corner.yanchor === "top" ? -standing : standing) * NOTE_LINE;
  fig.layout.annotations = [
    ...((fig.layout.annotations as unknown[]) ?? []),
    {
      name,
      xref: "paper",
      yref: "paper",
      x: corner.x,
      y: noteY,
      xanchor: corner.xanchor,
      yanchor: corner.yanchor,
      align: "left",
      showarrow: true,
      arrowcolor: "rgba(0,0,0,0)",
      ax: options.note?.x ?? 0,
      ay: options.note?.y ?? 0,
      // A note style of its own (2.0.19 F13): its font, its emphasis in the text.
      // Only the fields the style names — an unset style changes nothing.
      text: styledPlotlyText(text, options.noteStyle),
      font: { color: INK, size: Math.max(options.fontSize - 1, 8), ...fontOverrides(options.noteStyle) },
    },
  ];
}

/** The on-canvas prompt for a graph whose sibling analysis isn't linked: what
 *  to run to draw it, instead of bare axes (G-F7). Null for a graph that
 *  draws from its table alone — it never needs a sibling analysis. */
export function unlinkedAnalysisNote(graphType: GraphType): string | null {
  switch (graphType) {
    case "schild-plot":
      return "Run a Gaddum/Schild analysis on this table to draw the Schild plot.";
    case "smooth-curve":
      return "Run a Spline and Lowess analysis on this table to draw the smooth curve.";
    case "forest-plot":
      return "Run a Cox proportional hazards analysis on this table to draw the forest plot.";
    case "estimation-plot":
      return "Run a Compare two groups analysis on this table to draw the difference between means with its 95% CI.";
    case "observed-fitted":
      return "Run a Poisson, multiple logistic or multiple linear regression on this table and link it in the Format panel to draw the observed-vs-fitted plot.";
    case "residuals":
      return "Run a Multiple linear regression on this table and link it in the Format panel to draw its residuals.";
    case "covariance-heatmap":
      return "Run a Multiple regression on this table to draw the covariance heatmap.";
    case "scree-plot":
      return "Run a Principal component analysis on this table to draw the scree plot.";
    case "monte-carlo-histogram":
      return "Run a Monte Carlo simulation on this table to draw the histogram.";
    case "pca-biplot":
      return "Run a Principal component analysis on this table to draw the scores biplot.";
    case "kmeans-scatter":
      return "Run a K-means clustering on this table to draw the cluster scatter.";
    case "dendrogram":
      return "Run a Hierarchical clustering on this table to draw the dendrogram.";
    case "elbow-plot":
      return "Run a Hierarchical clustering on this table to draw the Elbow plot.";
    case "silhouette-plot":
      return "Run a Hierarchical clustering on this table to draw the Silhouette plot.";
    case "gap-plot":
      return "Run a Hierarchical clustering on this table to draw the Gap plot.";
    default:
      return null;
  }
}

/** Which Axes-section range rows the Format panel offers for a graph: a
 *  categorical axis takes no min/max (G-F8) — the scree plot's X is its
 *  components, the forest plot's Y its covariates — so the row is not
 *  offered at all instead of silently ignoring what the user types. Every
 *  other graph offers both rows; whether a typed bound takes effect is the
 *  builder's business (fixed-range graphs honour it, see roc-curve.ts). */
export function axesRangeInputs(graphType: GraphType): { x: boolean; y: boolean } {
  if (graphType === "scree-plot") return { x: false, y: true };
  if (graphType === "dendrogram") return { x: false, y: true };
  if (graphType === "forest-plot") return { x: true, y: false };
  return { x: true, y: true };
}

/** Whether the Format panel offers a Linear/Log10/Log2 Scale row for each
 *  axis of this graph. An ROC curve lives on [0, 1] on both axes, where a
 *  log scale is meaningless (#151): on a log axis the forced [0, 1] range
 *  reads as [1, 10] in data values, so the whole curve falls outside the
 *  window — and the (0,0)/(1,1) anchors have no log at all. A stacked bar's
 *  Y stays linear (BUG-REPORT #100, seq 572): on a log scale a slice's
 *  height no longer says its value (nor its percent); a residuals plot's Y
 *  stays linear too (residuals cross zero). Both builders force yScale
 *  linear, so the panel offers no Log Y row for them. A scree plot's Y
 *  (percentages, 0–100) and a silhouette plot's Y (widths on [−1, 1]) stay
 *  linear for the same reason (BUG-REPORT #132): both cross zero, and the
 *  builders' fixed linear-unit ranges would read as log10 exponents on a
 *  log axis. Every other graph offers both rows (the Y row is further gated
 *  in the panel: a volcano has no Y scale, and a graph whose Y draws no
 *  values — a genuine heatmap, a pie — offers none either, via
 *  `graphHasValueAxis`; BUG-REPORT #131: a flow density / contour plot is
 *  family "heatmap" yet draws values on Y, so the heatmap family alone no
 *  longer gates it). */
export function logScaleOffered(graphType: GraphType): { x: boolean; y: boolean } {
  if (graphType === "roc-curve") return { x: false, y: false };
  // A scree plot's Y is percentages on a labels X: no log scale on either axis.
  if (graphType === "scree-plot") return { x: false, y: false };
  // A forest plot's Y is its covariate names, not values: no log scale there.
  if (graphType === "forest-plot") return { x: true, y: false };
  // A stacked bar's Y, a residuals plot's Y, and a silhouette plot's Y stay
  // linear (see above).
  if (graphType === "grouped-stacked" || graphType === "residuals" || graphType === "silhouette-plot")
    return { x: true, y: false };
  return { x: true, y: true };
}

/** A point's name (`key`, see `pointKeyOf`) at `offset` px from it, joined to it by a
 *  thin line once it's moved away from a point `size` px wide. */
export const pointName = (
  key: string,
  x: number,
  y: number,
  text: string,
  offset: Place,
  size: number,
  fontSize: number,
) => ({
  name: key,
  x,
  y,
  xref: "x",
  yref: "y",
  text,
  showarrow: true,
  arrowhead: 0,
  arrowwidth: 0.5,
  arrowcolor: GUIDE,
  standoff: size / 2,
  ax: offset.x,
  ay: offset.y,
  font: { color: INK, size: fontSize },
});

/** One group's center value: mean, median, or geometric mean. An undefined
 *  geometric mean (a zero or negative value) is NaN, like `mean([])` — the
 *  graph draws no point there, never a wrong one. */
export const centerOf = (v: number[], center: GraphOptions["center"]) =>
  center === "median" ? median(v) : center === "geomean" ? (geometricMean(v) ?? NaN) : mean(v);

/** A series' center choice: its own, else the graph's (seq 375). */
export const seriesCenter = (
  styles: Record<string, SeriesStyle> | undefined,
  key: string,
  fallback: GraphOptions["center"],
): GraphOptions["center"] => styles?.[key]?.center ?? fallback;

/** A series' error choice: its own, else the graph's (seq 375). */
export const seriesError = (
  styles: Record<string, SeriesStyle> | undefined,
  key: string,
  fallback: GraphOptions["error"],
): GraphOptions["error"] => styles?.[key]?.error ?? fallback;

/** Center value per column (mean, median or geometric mean) — each column taking
 *  its series' override when it has one, else the graph's choice. */
export const centers = (
  cols: Column[],
  center: GraphOptions["center"],
  styles?: Record<string, SeriesStyle>,
) => cols.map((c) => centerOf(c.values, seriesCenter(styles, c.name, center)));

/** The error of `v` around its `center` value, as the two sides Plotly draws:
 *  `error` above the center, `errorMinus` below it (null for the symmetric
 *  kinds). SD, SEM and the 95% CI half-width are symmetric; range is
 *  max−center above and center−min below; IQR is Q3−center above and
 *  center−Q1 below (Titer's type-6 quartiles, as the boxes draw them);
 *  the geometric SD factor multiplies/divides the geometric mean, and the
 *  geometric 95% CI back-transforms the log-scale interval. The geometric
 *  kinds are undefined on a zero or negative value — both sides null, so
 *  the bar blanks instead of plotting a wrong value. "none" is null on both
 *  sides; callers that already guard "none" never see it. */
export const errorOf = (
  v: number[],
  kind: GraphOptions["error"],
  center: number,
): { error: number | null; errorMinus: number | null } => {
  if (kind === "none") return { error: null, errorMinus: null };
  if (kind === "sem") return { error: sem(v), errorMinus: null };
  if (kind === "ci") return { error: v.length < 2 ? 0 : tCrit95(v.length - 1) * sem(v), errorMinus: null };
  if (kind === "sd") return { error: sd(v), errorMinus: null };
  if (kind === "range") return { error: maxOf(v) - center, errorMinus: center - minOf(v) };
  if (kind === "iqr") return { error: quantile(v, 0.75) - center, errorMinus: center - quantile(v, 0.25) };
  const factor = geometricSdFactor(v);
  if (kind === "geosd")
    return factor == null
      ? { error: null, errorMinus: null }
      : { error: center * factor - center, errorMinus: center - center / factor };
  const ci = geometricCi(v, v.length < 2 ? 0 : tCrit95(v.length - 1));
  return ci == null ? { error: null, errorMinus: null } : { error: ci.high - center, errorMinus: center - ci.low };
};

/** An XY table's X-error column, if one was imported: Prism's X-error
 *  subcolumn arrives as a column named "<X> error" (see pzfx.ts) — a Y
 *  series by the table's shape, but metadata about X, not a data set. */
export function xErrorColumn(columns: Column[], x: Column): Column | undefined {
  return columns.find((c) => c.name === `${x.name} error`);
}

/** A Y data set of an XY graph, as drawn: each value where X has one, keyed so it can be
 *  picked and styled; or, for replicates shown as their center (`xyReplicates`), each X's
 *  center (mean or median) and its error (none when error bars are off). `xErrorCol` is
 *  the table's X-error column (see `xErrorColumn`): while `options.xError` is on, each
 *  point also carries its row's X error, aligned by row — the same value for every
 *  replicate of that row, 0 where the column holds none. */
export function xyDrawn(
  x: Column,
  set: DataSet,
  options: GraphOptions,
  summary: SummaryFormat = "replicates",
  xErrorCol?: Column,
): {
  x: number[];
  y: number[];
  keys?: string[];
  errors?: number[];
  errorMinus?: number[];
  xErrors?: number[];
} {
  const xErrors = (rows: number[]): number[] | undefined =>
    options.xError && xErrorCol ? rows.map((r) => xErrorCol.byRow[r] ?? 0) : undefined;
  // A summary table's Y set holds its stored Mean (and error) columns, not
  // replicates: the drawn points are the Means, with the stored error
  // converted to the graph's error kind — averaging Mean/SD/N as replicates
  // would be silently wrong. This holds whatever `xyReplicates` says.
  if (summary !== "replicates") {
    // A collapsed summary column is its set's Mean, its SD/N in `spread`.
    const meanCol =
      set.columns.find((c) => summarySuffix(c.name) === "Mean") ?? set.columns.find((c) => c.spread);
    if (!meanCol) return { x: [], y: [] };
    const rows = x.rows.filter((r) => meanCol.byRow[r] != null);
    const xErrs = xErrors(rows);
    // The stored errors, converted once per row — including the lower side
    // for the asymmetric formats, which the callers plot as errorMinus.
    const errs =
      options.error === "none" ? null : rows.map((r) => summaryErrorAt(set.columns, r, summary, options.error));
    return {
      x: rows.map((r) => x.byRow[r]!),
      y: rows.map((r) => meanCol.byRow[r]!),
      ...(errs
        ? {
            errors: errs.map((e) => e.error ?? 0),
            ...(errs.some((e) => e.errorMinus != null)
              ? { errorMinus: errs.map((e) => e.errorMinus ?? NaN) }
              : {}),
          }
        : {}),
      // Only present when there really are X errors: the return's shape is
      // pinned (seq 208), and an `xErrors: undefined` key would change it.
      ...(xErrs ? { xErrors: xErrs } : {}),
    };
  }
  if (set.columns.length === 1 || options.xyReplicates === "each") {
    const points = xyPoints(x, set);
    return {
      x: points.x,
      y: points.y,
      keys: points.rows.map((r, i) => pointKeyOf(points.columns[i], r)),
      xErrors: xErrors(points.rows),
    };
  }
  const rows = xyRows(x, set);
  // One dataset, one series: its center/error override (seq 375) governs every X.
  const sCenter = seriesCenter(options.series, set.name, options.center);
  const sError = seriesError(options.series, set.name, options.error);
  const y = rows.values.map((v) => centerOf(v, sCenter));
  const errs =
    sError === "none"
      ? null
      : rows.values.map((v, i) => (v.length < 2 ? { error: 0, errorMinus: null } : errorOf(v, sError, y[i])));
  return {
    x: rows.x,
    y,
    ...(errs
      ? {
          errors: errs.map((e) => e.error ?? NaN),
          ...(errs.some((e) => e.errorMinus != null)
            ? { errorMinus: errs.map((e) => e.errorMinus ?? NaN) }
            : {}),
        }
      : {}),
    xErrors: xErrors(rows.rows),
  };
}

/** Error magnitude per column, with the lower side for the asymmetric kinds
 *  (range, IQR, geometric SD/CI) — or null when error is off. `center` is
 *  the columns' plotted centers, one per column: the asymmetric kinds are
 *  measured from them. A null side becomes NaN ("no error bar", the grouped
 *  builders' convention); `errorMinus` is null outright when the kind is
 *  symmetric, so callers pass it only where it exists. Each column takes its
 *  series' error override when it has one, else the graph's kind — and off
 *  stays off unless a series overrides to a real kind.
 *
 *  On a summary table (`summary` given and not "replicates"), a collapsed
 *  summary column (`spread`: a table of summaries' one Mean per data set,
 *  its stored SD/N beside it) reads its error from that stored spread via
 *  `summaryErrorAt` — the SD/SEM column typed on the table, converted to
 *  the graph's kind exactly via N — never from the SD of its Mean values
 *  (a single typed Mean would give a zero bar). A spread column holding
 *  several values keeps the replicates reading, as the centers do. */
export const errors = (
  cols: Column[],
  kind: GraphOptions["error"],
  center: number[],
  styles?: Record<string, SeriesStyle>,
  summary?: SummaryFormat,
): { error: number[]; errorMinus: number[] | null } | null => {
  if (kind === "none" && !cols.some((c) => seriesError(styles, c.name, kind) !== "none")) return null;
  const pairs = cols.map((c, i) => {
    const k = seriesError(styles, c.name, kind);
    return summary !== undefined && summary !== "replicates" && c.spread && c.values.length === 1
      ? summaryErrorAt([c], c.rows[0]!, summary, k)
      : errorOf(c.values, k, center[i]);
  });
  const minus = pairs.map((p) => p.errorMinus);
  return {
    error: pairs.map((p) => p.error ?? NaN),
    errorMinus: minus.every((m) => m == null) ? null : minus.map((m) => m ?? NaN),
  };
};

/** `errors`, but a collapsed summary column (its Mean in `values`, its
 *  SD/N in `spread`) takes its stored error, converted to the graph's
 *  kind — the SD of its single stored Mean is not its error (seq 722).
 *  `summary` is the table's format; without it, plain `errors`. */
export function errorsForColumns(
  cols: Column[],
  kind: GraphOptions["error"],
  center: number[],
  styles?: Record<string, SeriesStyle>,
  summary?: SummaryFormat,
): { error: number[]; errorMinus: number[] | null } | null {
  if (!summary || summary === "replicates" || !cols.some((c) => c.spread))
    return errors(cols, kind, center, styles);
  if (kind === "none" && !cols.some((c) => seriesError(styles, c.name, kind) !== "none")) return null;
  const pairs = cols.map((c, i) => {
    const k = seriesError(styles, c.name, kind);
    return c.spread ? summaryErrorAt([c], 0, summary, k) : errorOf(c.values, k, center[i]);
  });
  const minus = pairs.map((p) => p.errorMinus);
  return {
    error: pairs.map((p) => p.error ?? NaN),
    errorMinus: minus.every((m) => m == null) ? null : minus.map((m) => m ?? NaN),
  };
}

/** Deterministic jitter in [-0.15, 0.15] so points don't jump on option changes. */
export const jitter = (col: number, i: number) => {
  const s = Math.sin(col * 131.7 + i * 977.3) * 43758.5453;
  return (s - Math.floor(s) - 0.5) * 0.3;
};

/** Where points at one place stand across it: each value its `jitters`' (within ± `half`),
 *  except equal values, side by side, centered, about a point apart, so none hides another. */
export function sideBySide(values: (number | null)[], jitters: number[], half = 0.15) {
  const count = new Map<number, number>();
  for (const v of values) if (v != null) count.set(v, (count.get(v) ?? 0) + 1);
  const seen = new Map<number, number>();
  return values.map((v, i) => {
    if (v == null) return jitters[i];
    const k = count.get(v)!;
    if (k < 2) return jitters[i];
    const j = seen.get(v) ?? 0;
    seen.set(v, j + 1);
    return (j - (k - 1) / 2) * Math.min(0.07, (2 * half) / (k - 1));
  });
}

/** How far sideways each scatter point sits from its column/row, one offset
 *  per value (nulls get 0 — the caller never draws them). "classic" is the
 *  legacy `jitter` exactly (same seed and index, so existing graphs render
 *  unchanged); "aligned" is 0 everywhere — dots stacked in a column, Prism's
 *  aligned dot plot; "standard" spreads points in proportion to how many
 *  share their Y (a lone point sits centered, the densest Y gets the full
 *  width); "expanded" is a low-discrepancy (golden-ratio) spread, which
 *  breaks the visual banding a single hash can leave. `indexBase` lets the
 *  grouped builders keep their legacy per-point index (row × 10 + replicate)
 *  so classic stays bit-identical there too. */
export function scatterOffsets(
  values: (number | null)[],
  style: GraphOptions["scatterStyle"],
  seed: number,
  indexBase = 0,
): number[] {
  if (style === "aligned") return values.map(() => 0);
  if (style === "classic") return values.map((_, i) => jitter(seed, indexBase + i));
  if (style === "expanded") {
    return values.map((_, i) => {
      const f = (indexBase + i) * 0.6180339887498949 + seed * 0.3183098861837907;
      return (f - Math.floor(f) - 0.5) * 0.3;
    });
  }
  const counts = new Map<number, number>();
  let maxCount = 1;
  for (const value of values) {
    if (value == null) continue;
    const count = (counts.get(value) ?? 0) + 1;
    counts.set(value, count);
    maxCount = Math.max(maxCount, count);
  }
  const seen = new Map<number, number>();
  return values.map((v) => {
    if (v == null) return 0;
    const k = counts.get(v)!;
    const j = seen.get(v) ?? 0;
    seen.set(v, j + 1);
    if (k === 1) return 0;
    const w = 0.15 * (k / maxCount);
    return -w + (2 * w * j) / (k - 1);
  });
}

/** The least space around the plot area. Every axis has `automargin`, so Plotly
 *  widens it just enough for tick labels and axis titles — but automargin does
 *  NOT cover a legend or colorbar placed outside the plot area, so those
 *  reserve their own room (see `legendRightMargin`) instead of relying on it. */
export const marginsFor = (options: GraphOptions) => ({ l: 16, r: 16, t: options.title ? 44 : 16, b: 16 });

/** Width in px a legend needs past the plot's right edge: its marker + gap
 *  plus the longest series name at the graph's font size. Capped so one very
 *  long name doesn't eat the plot — the user can still drag the legend inside. */
const LEGEND_MARKER_PX = 24;
const LEGEND_MAX_PX = 260;
export const legendWidthPx = (names: string[], fontSize: number): number =>
  names.length === 0
    ? 0
    : Math.min(
        LEGEND_MARKER_PX + Math.ceil(Math.max(...names.map((n) => n.length)) * fontSize * 0.6) + 8,
        LEGEND_MAX_PX,
      );

/** The right margin a layout needs when its legend is shown outside the plot
 *  at its default spot: the 1.02 offset (~2% of the plot, ~12 px at usual
 *  widths) plus the legend's own width. A legend the user dragged inside
 *  (x < 1) needs no room. With no names to measure, reserve a typical
 *  legend's width rather than clipping. */
const LEGEND_OFFSET_PX = 12;
export const legendRightMargin = (options: GraphOptions, names: string[]): number => {
  const x = options.legend?.x ?? 1.02;
  if (x < 1) return 16;
  return Math.max(16, LEGEND_OFFSET_PX + (names.length ? legendWidthPx(names, options.fontSize) : 120));
};

/** Page skeleton shared by every graph family (background, static-chart dragmode,
 *  font, margins, title) — only the axis shape differs per family. `rightMargin`
 *  overrides the right margin where a legend or colorbar needs the room (M13). */
export function chromeLayout(options: GraphOptions, rightMargin?: number): Record<string, unknown> {
  const background = options.background === "transparent" ? "rgba(0,0,0,0)" : "#ffffff";
  return {
    paper_bgcolor: background,
    plot_bgcolor: background,
    // Static chart (Prism-style): no box-zoom, no pan. Resizing the graph box
    // rescales the whole plot, so the axes/bars resize instead of adding space.
    dragmode: false,
    font: { color: INK, family: graphFamilyOf(options), size: options.fontSize },
    margin: rightMargin == null ? marginsFor(options) : { ...marginsFor(options), r: rightMargin },
    // xref: "paper" centers over the plot area (inside the margins), matching where the
    // X-axis title centers — the default "container" ref centers over the whole figure
    // width instead, which drifts off-center since the Y labels widen the left margin.
    ...(options.title
      ? {
          title: {
            // A title style of its own (2.0.19 F13): its font overrides the
            // size-only font, its emphasis wraps the text in markup.
            text: styledPlotlyText(options.title, options.titleStyle),
            font: { size: options.fontSize + 3, ...fontOverrides(options.titleStyle) },
            xref: "paper",
            x: 0.5,
            xanchor: "center",
          },
        }
      : {}),
  };
}

/** The legend, right of the plot, or where it was moved — in the legend's
 *  own font when it has one (2.0.19 F13); otherwise Plotly takes the
 *  graph's font, as before. */
export const legendOf = (options: GraphOptions) => {
  const font = fontOverrides(options.legendStyle);
  return { x: 1.02, y: 1, xanchor: "left", ...(Object.keys(font).length ? { font } : {}), ...options.legend };
};

/** An axis's title, `gap` px from its tick labels; none without text. A
 *  style of its own (2.0.19 F13) sets its font and wraps its emphasis. */
const axisTitle = (text: string, gap: number, style?: TextStyle) => {
  if (!text) return {};
  const font = fontOverrides(style);
  return { title: { text: styledPlotlyText(text, style), standoff: gap, ...(Object.keys(font).length ? { font } : {}) } };
};

/** Axis min/max/step config shared by every graph family/axis. Full explicit range when
 *  both bounds are set; otherwise let Plotly keep auto-scaling the unset side while
 *  `autorangeoptions` clamps the set one — so typing just a Max (or just a Min) takes
 *  effect immediately, independently. */
function axisRange(min?: number, max?: number, step?: number, zeroBase?: boolean): Record<string, unknown> {
  const hasMin = min != null;
  const hasMax = max != null;
  const range =
    hasMin && hasMax
      ? { range: [min, max], autorange: false }
      : {
          ...(zeroBase ? { rangemode: "tozero" } : {}),
          ...(hasMin || hasMax
            ? {
                autorangeoptions: {
                  ...(hasMin ? { minallowed: min } : {}),
                  ...(hasMax ? { maxallowed: max } : {}),
                },
              }
            : {}),
        };
  return { ...range, ...(step != null ? { dtick: step, tick0: min ?? 0 } : {}) };
}

/** Shared axis chrome spread into every family's axes: a minimalist spine +
 *  outward ticks (gridlines off unless the axis asks for them), non-interactive,
 *  at the user's Appearance thickness — so changing thickness affects every
 *  axis line and every tick uniformly. `grid` is that axis's gridlines choice. */
export const GRID_MAJOR_COLOR = "#E5E7EB";
export const GRID_MINOR_COLOR = "#F3F4F6";
export function axisChrome(options: GraphOptions, grid: GraphOptions["gridX"] = "none"): Record<string, unknown> {
  const ticks = options.tickDirection === "none" ? "" : options.tickDirection;
  return {
    showgrid: grid !== "none",
    ...(grid !== "none" ? { gridcolor: GRID_MAJOR_COLOR, gridwidth: 1 } : {}),
    ...(grid === "major-minor"
      ? {
          minor: {
            showgrid: true,
            gridcolor: GRID_MINOR_COLOR,
            gridwidth: 1,
            ticks,
            ticklen: Math.max(options.tickLength - 2, 0),
          },
        }
      : {}),
    zeroline: false,
    linecolor: INK,
    linewidth: options.axisWidth,
    ticks,
    ticklen: options.tickLength,
    tickwidth: options.axisWidth,
    // Numbers written out plain (100000; 0.00001), never Plotly's SI suffixes: "0.1M" reads as
    // molar, "10µ" as micro. Thousands grouping is removed by the automatic
    // tickformat in applyNumberFormats (seq 951).
    exponentformat: "none",
    fixedrange: true,
    automargin: true,
  };
}

/** An axis of categories (columns, rows) at `positions`, a label each; those that would
 *  overlap are thinned once the graph is drawn (`fitLabels`). Labels turn straight to
 *  vertical as the graph narrows: at Plotly's 30° step the last one would slip off the
 *  right edge and be dropped. */
const categoryTicks = (labels: string[], positions: number[]) => ({
  tickmode: "array",
  tickvals: positions,
  ticktext: labels,
  autotickangles: [0, 90],
});

/** The places in `positions` (in order) kept at least `gap` apart, from the first. */
function spaced(positions: number[], gap: number): number[] {
  const kept: number[] = [];
  positions.forEach((p, i) => {
    if (!kept.length || Math.abs(p - positions[kept.at(-1)!]) >= gap - 1e-9) kept.push(i);
  });
  return kept;
}

/** An axis as Plotly drew it: its length in px, its range (log10 of the values on a log
 *  axis, places on an axis of categories), and its ticks, each at such a place. */
type DrawnAxis = { _length?: number; range?: number[]; type?: string; _vals?: { x: number; text: string }[] };

/** What spaces the labels of any axis that overlap once drawn (`layout` as given, `drawn`
 *  as Plotly resolved it), never closer than Plotly's own spacing for categories (1.2 × the
 *  font size): an axis whose ticks are listed (categories, a log axis's powers) keeps only
 *  some, an axis of numbers whose step was typed too small for its length (Plotly draws a
 *  thousand ticks at most, then none) takes the smallest round multiple of it that fits
 *  (1 on 0 to 1000000: every 100000). Null when every label fits. */
export function fitLabels(
  layout: Record<string, unknown>,
  drawn: Record<string, DrawnAxis | undefined>,
  fontSize: number,
): Record<string, unknown> | null {
  const update: Record<string, unknown> = {};
  for (const name of ["xaxis", "yaxis"] as const) {
    const { _length, range, type, _vals } = drawn[name] ?? {};
    if (!_length || !range || !_vals || _vals.length < 2) continue;
    const gap = (Math.round(1.2 * fontSize) * Math.abs(range[1] - range[0])) / _length;
    const at = _vals.map((v) => v.x);
    const kept = spaced(at, gap);
    if (kept.length === at.length) continue;
    if ((layout[name] as { tickvals?: unknown } | undefined)?.tickvals) {
      update[`${name}.tickvals`] = kept.map((i) => (type === "log" ? 10 ** at[i] : at[i]));
      update[`${name}.ticktext`] = kept.map((i) => _vals[i].text);
    } else {
      const step = Math.abs(at[1] - at[0]);
      // Coincident adjacent ticks (step 0) make the step a degenerate 0/NaN
      // dtick — leave the axis alone rather than relayouting a broken step.
      if (!(step > 0) || !Number.isFinite(gap)) continue;
      const round = [1, 2, 5].map((m) => m * 10 ** Math.floor(Math.log10(gap / step)));
      update[`${name}.dtick`] = step * ([...round, round[0] * 10].find((k) => step * k >= gap) ?? 1);
    }
  }
  return Object.keys(update).length ? update : null;
}

/** A numeric X axis: its scale, range and step (`xScale`, `xMin`…), titled `xName` until
 *  titled by hand. */
const valueXAxis = (options: GraphOptions, xName = "") => ({
  type: "linear",
  ...axisChrome(options, options.gridX),
  ...xAxisRange(options, undefined, options.gridX), // type "log" when X is on a log scale
  ...axisTitle(titleOf(options, "x", xName), options.xTitleGap, options.xLabelStyle),
});

/** A power's tick label: written out from 0.000001 to 1000000 while short (8 characters
 *  at most), so an axis is all figures or, beyond, all powers, never a mix in practice.
 *  Powers of e are the exception (plane5 lane B, from the axis-scales visual
 *  proof): their plain decimals are never short — e^1 at full precision reads
 *  2.71828, e^8 reads 2980.96 — so inside the window they round to 3
 *  significant figures (2.72, 2980), the same figures-not-powers reading
 *  log10's exact integers get, without the noise. Beyond the window they
 *  read as e^k, as before. */
function powerLabel(v: number, base: number): string {
  const k = Math.round(Math.log(v) / Math.log(base));
  const plain = String(Number(v.toPrecision(base === Math.E ? 3 : 6)));
  if (v >= 1e-6 && v <= 1e6 && plain.length <= 8) return plain;
  // Powers of e read as e^k, not the long decimal base.
  return base === Math.E ? `e<sup>${k}</sup>` : `${base}<sup>${k}</sup>`;
}

const POWERS = Array.from({ length: 81 }, (_, i) => i - 40);

/** `steps + 1` X values from `lo` to `hi` for drawing a curve: evenly spaced, or evenly
 *  spaced in log on a log X axis (from the smallest X above 0), so it stays smooth there. */
export function curveXs(xs: number[], scale: GraphOptions["xScale"], steps: number): number[] {
  const positive = xs.filter((x) => x > 0);
  const log = scale !== "linear" && positive.length > 0;
  const [lo, hi] = log ? extent(positive).map(Math.log10) : extent(xs);
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = lo + ((hi - lo) * i) / steps;
    return log ? 10 ** t : t;
  });
}

/** The tickformat an automatic (or absent) numeric axis draws with
 *  (seq 951, #21): d3 decimal notation, trimmed — Plotly's own tick values
 *  written plain at every magnitude (0.0000000005 and 1000000000000 alike),
 *  with no thousands grouping, so axes write large numbers as tables do
 *  (100000, not 100,000). A fixed-decimal format would collapse tiny ticks
 *  to 0 and an exponent-switching one would print 1e+6; "~r" (six
 *  significant figures, trailing zeros trimmed) does neither (probed
 *  against the bundled Plotly across 1e-9…1e12). */
export const AUTO_TICKFORMAT = "~r";

/** An axis number format as a Plotly `tickformat` string: fixed decimals
 *  (".2f") or scientific (".2e"); automatic (or absent) draws Plotly's own
 *  ticks. The power (10⁶) and E (1E+6) formats (seq 946) have no tickformat
 *  — Plotly writes them from `exponentformat` (see `numberExponentformat`).
 *  `decimals` clamps to 0–15 — beyond that Plotly would print noise. */
export function numberTickformat(fmt: AxisNumberFormat | undefined): string | undefined {
  if (!fmt || fmt.format === "auto" || fmt.format === "power" || fmt.format === "scientificE") return undefined;
  const decimals = Math.max(0, Math.min(15, Math.floor(fmt.decimals ?? 2)));
  return `.${decimals}${fmt.format === "decimal" ? "f" : "e"}`;
}

/** The Plotly `exponentformat` an axis number format takes (seq 946):
 *  powers of 10 and uppercase-E notation, which no d3 `tickformat` writes
 *  (".2e" is lowercase only). Undefined for every other format — those keep
 *  the builder's exponent format (written out in full, never SI suffixes)
 *  alongside their tickformat. */
export function numberExponentformat(fmt: AxisNumberFormat | undefined): string | undefined {
  if (fmt?.format === "power") return "power";
  if (fmt?.format === "scientificE") return "E";
  return undefined;
}

/** Applies each axis's number format to a built figure's numeric axes
 *  (see `numberTickformat`). Linear axes take the chosen format's
 *  `tickformat`, or AUTO_TICKFORMAT when the format is automatic/absent
 *  (seq 951: plain figures like tables, no thousands separators); log
 *  axes (seq 404) have their listed power tickvals relabelled in an
 *  explicitly chosen format instead of the powers' own labels, so
 *  "Decimal places" on a log axis writes 1000.0 where Automatic wrote
 *  1000 (and a power label beyond) — automatic log labels are already
 *  separator-free and stay untouched. Category/date axes and linear axes
 *  with custom tick placement keep their own labels, so a format never
 *  fights a builder's ticks. Mutates the figure in place — builders
 *  return a fresh figure per draw, and the graph view already mutates it. */
export function applyNumberFormats(fig: GraphFigure, options: GraphOptions, horizontal = false): void {
  // Horizontal graphs (sweep 117): the value axis is physical X but
  // its settings stay in the y keys — the "Y number format" control
  // must land on xaxis, not on the category yaxis (skipped below as
  // tickmode-array, so the control did nothing).
  const axes: [string, AxisNumberFormat | undefined][] = horizontal
    ? [
        ["xaxis", options.yNumberFormat],
        ["yaxis", options.xNumberFormat],
        ["yaxis2", options.y2NumberFormat],
      ]
    : [
        ["xaxis", options.xNumberFormat],
        ["yaxis", options.yNumberFormat],
        ["yaxis2", options.y2NumberFormat],
      ];
  for (const [key, fmt] of axes) {
    const tickformat = numberTickformat(fmt);
    const exponentformat = numberExponentformat(fmt);
    const axis = fig.layout[key] as Record<string, unknown> | undefined;
    if (!axis || typeof axis !== "object") continue;
    if (axis.type === "category" || axis.type === "date") continue;
    if (axis.type === "log") {
      // Power/E formats have no tickformat (seq 946) but still relabel
      // log powers; only automatic/absent leaves log labels untouched.
      if (!fmt || fmt.format === "auto") continue;
      // Seq 404: relabel the listed powers in the chosen format. Runs
      // before seq 402's added ticks, which preserve these labels.
      const vals = axis.tickvals;
      if (Array.isArray(vals) && vals.length)
        axis.ticktext = vals.map((v) => (typeof v === "number" && Number.isFinite(v) ? addedTickLabel(v, fmt) : String(v)));
      continue;
    }
    if (axis.tickmode === "array") continue;
    if (exponentformat) {
      // Seq 946: powers of 10 / uppercase E ride Plotly's exponent format.
      // A builder-set tickformat would fight it (Plotly applies the
      // tickformat as written), so the exponent format replaces it.
      axis.exponentformat = exponentformat;
      delete axis.tickformat;
    } else if (tickformat) {
      axis.tickformat = tickformat;
    } else if (!fmt || fmt.format === "auto") {
      // Seq 951: automatic/absent writes plain figures (AUTO_TICKFORMAT).
      axis.tickformat = AUTO_TICKFORMAT;
    }
  }
}

/** A tick label for a user-added tick (seq 402): the axis's number format
 *  when one is set, else the shared num() (4 significant figures) the
 *  other labels use. */
function addedTickLabel(v: number, fmt: AxisNumberFormat | undefined): string {
  if (fmt && fmt.format !== "auto") {
    const decimals = Math.max(0, Math.min(15, Math.floor(fmt.decimals ?? 2)));
    if (fmt.format === "power") return powerLabel(v, 10);
    if (fmt.format === "scientific") return v.toExponential(decimals);
    if (fmt.format === "scientificE") return v.toExponential(decimals).replace("e", "E");
    return v.toFixed(decimals);
  }
  return num(v);
}

/** User-added tick positions (seq 402) as drawn: the finite ones, each
 *  once, in axis order. */
function cleanTicks(values: number[] | undefined): number[] {
  if (!values?.length) return [];
  return [...new Set(values.filter((v) => Number.isFinite(v)))].sort((a, b) => a - b);
}

/** One physical axis's seq 401/402 options, in the physical keys the
 *  layout carries. Horizontal graphs keep their value-axis settings in
 *  the y keys (see applyNumberFormats), so X and Y swap there; the
 *  right axis never swaps. */
interface AxisOptionRow {
  key: string;
  hidden?: boolean;
  ticks?: number[];
  minorTicks?: number[];
  scaleBar?: ScaleBar;
  broken: boolean;
  format?: AxisNumberFormat;
  reversed?: boolean;
  showMinorTicks?: boolean;
  tickPrefix?: string;
  tickSuffix?: string;
  tickAngle?: number;
}

function axisOptionRows(options: GraphOptions, horizontal: boolean): AxisOptionRow[] {
  // A stored break only "breaks" when it is drawn: on a log scale
  // applyAxisBreaks skips it, so it must not suppress the reverse and
  // minor-tick controls (or the additional-tick pass) either.
  const x = {
    hidden: options.xHidden,
    ticks: options.xTicks,
    minorTicks: options.xMinorTicks,
    scaleBar: options.xScaleBar,
    broken: !!options.xBreak && options.xScale === "linear",
    format: options.xNumberFormat,
    reversed: options.xReversed,
    showMinorTicks: options.xShowMinorTicks,
    tickPrefix: options.xTickPrefix,
    tickSuffix: options.xTickSuffix,
    tickAngle: options.xTickAngle,
  };
  const y = {
    hidden: options.yHidden,
    ticks: options.yTicks,
    minorTicks: options.yMinorTicks,
    scaleBar: options.yScaleBar,
    broken: !!options.yBreak && options.yScale === "linear",
    format: options.yNumberFormat,
    reversed: options.yReversed,
    showMinorTicks: options.yShowMinorTicks,
    tickPrefix: options.yTickPrefix,
    tickSuffix: options.yTickSuffix,
    tickAngle: options.yTickAngle,
  };
  return [
    { key: "xaxis", ...(horizontal ? y : x) },
    { key: "yaxis", ...(horizontal ? x : y) },
    {
      key: "yaxis2",
      hidden: options.y2Hidden,
      ticks: options.y2Ticks,
      minorTicks: options.y2MinorTicks,
      scaleBar: options.y2ScaleBar,
      broken: !!options.y2Break && options.y2Scale === "linear",
      format: options.y2NumberFormat,
      reversed: options.y2Reversed,
      showMinorTicks: options.y2ShowMinorTicks,
      tickPrefix: options.y2TickPrefix,
      tickSuffix: options.y2TickSuffix,
      tickAngle: options.y2TickAngle,
    },
  ];
}

/** Hides an axis's furniture (seq 401): spine, tick marks, tick labels,
 *  gridlines and title go; the axis's range and the data stay, so the
 *  plot is unchanged underneath. Mutates the figure in place, like
 *  applyNumberFormats. */
export function applyAxisVisibility(fig: GraphFigure, options: GraphOptions, horizontal = false): void {
  for (const row of axisOptionRows(options, horizontal)) {
    if (!row.hidden) continue;
    const axis = fig.layout[row.key] as Record<string, unknown> | undefined;
    if (!axis || typeof axis !== "object") continue;
    axis.showline = false;
    axis.showticklabels = false;
    axis.ticks = "";
    axis.showgrid = false;
    // Create the minor object when absent: the additional/computed tick
    // passes run after this one and preserve an existing `ticks: ""`,
    // while a missing object would be created with marks showing.
    const minor = (
      axis.minor && typeof axis.minor === "object" ? axis.minor : {}
    ) as Record<string, unknown>;
    minor.showgrid = false;
    minor.ticks = "";
    axis.minor = minor;
    if (axis.title && typeof axis.title === "object") (axis.title as Record<string, unknown>).text = "";
  }
}

/** Whether an axis is a category axis in substance: Plotly-typed
 *  `category`, or listed positions whose labels are not the numbers
 *  themselves (the individual/grouped-lines builders space categories
 *  by number without the category type; year-named categories carry
 *  numeric-looking labels at index positions, which still are not the
 *  plotted values). Log axes list powers with formatted labels and are
 *  numeric by type. Exported for the axis-frame pass's same guard. */
export function isSemanticCategoryAxis(axis: Record<string, unknown>): boolean {
  if (axis.type === "category") return true;
  if (axis.type === "log") return false;
  const text = axis.ticktext;
  const vals = axis.tickvals;
  if (axis.tickmode !== "array" || !Array.isArray(text) || !text.length) return false;
  if (Array.isArray(vals) && vals.length === text.length && vals.length > 0) {
    // Labels equal their values up to display rounding (num()'s 4
    // significant figures on a broken axis's ticktext) still read as
    // the values themselves.
    const labelsAreValues = text.every((t, i) => {
      const v = vals[i];
      return (
        typeof t === "string" &&
        typeof v === "number" &&
        Number.isFinite(Number(t)) &&
        Math.abs(Number(t) - v) <= 1e-3 * Math.max(1, Math.abs(v))
      );
    });
    if (!labelsAreValues) return true;
    return false;
  }
  return text.every((t) => typeof t !== "string" || t.trim() === "" || !Number.isFinite(Number(t)));
}

/** Draws the user-added ticks (seq 402). Major ticks are added to an
 *  axis that already lists its ticks (a log axis's powers); on an
 *  automatic axis they become the tick set, replacing the automatic
 *  spacing. Minor ticks always add to the axis's own minor ticks.
 *  Category axes, a broken axis (the break owns its ticks) and a date
 *  X axis take none — the Format panel says so. Mutates in place. */
export function applyAdditionalTicks(
  fig: GraphFigure,
  options: GraphOptions,
  horizontal = false,
  opts: { dateX?: boolean } = {},
): void {
  for (const row of axisOptionRows(options, horizontal)) {
    const majors = cleanTicks(row.ticks);
    const minors = cleanTicks(row.minorTicks);
    if (!majors.length && !minors.length) continue;
    if (opts.dateX && row.key === "xaxis") continue;
    if (row.broken) continue;
    const axis = fig.layout[row.key] as Record<string, unknown> | undefined;
    if (!axis || typeof axis !== "object" || isSemanticCategoryAxis(axis)) continue;
    if (majors.length) {
      if (axis.tickmode === "array" && Array.isArray(axis.tickvals)) {
        const labelByVal = new Map<number, string>();
        const existingText = Array.isArray(axis.ticktext) ? (axis.ticktext as unknown[]) : [];
        (axis.tickvals as unknown[]).forEach((v, i) => {
          if (typeof v === "number" && Number.isFinite(v))
            labelByVal.set(v, typeof existingText[i] === "string" ? (existingText[i] as string) : addedTickLabel(v, row.format));
        });
        for (const v of majors) {
          // A listed power (10^k) and the user's decimal for it are the
          // same tick at float precision — one tick, labelled once. The
          // tolerance is relative to v (no unit floor), or a tiny-scale
          // axis (log10 1e-12…1e-9) merges distinct positions.
          const dup = [...labelByVal.keys()].some((k) => Math.abs(k - v) <= 1e-9 * Math.abs(v));
          if (!dup) labelByVal.set(v, addedTickLabel(v, row.format));
        }
        const merged = [...labelByVal.keys()].sort((a, b) => a - b);
        axis.tickvals = merged;
        axis.ticktext = merged.map((v) => labelByVal.get(v)!);
      } else {
        axis.tickmode = "array";
        axis.tickvals = majors;
        axis.ticktext = majors.map((v) => addedTickLabel(v, row.format));
      }
    }
    if (minors.length) {
      const minor =
        axis.minor && typeof axis.minor === "object" ? (axis.minor as Record<string, unknown>) : {};
      // Minor ticks add to the axis's own (sweep 129 M9): a log axis's
      // listed subdivisions survive the user's hand-listed minors
      // instead of being replaced by them. A float twin of a listed
      // subdivision is the same tick, as with the majors above.
      const existing = Array.isArray(minor.tickvals)
        ? (minor.tickvals as unknown[]).filter((v): v is number => typeof v === "number" && Number.isFinite(v))
        : [];
      const merged = [...existing];
      for (const v of minors)
        if (!merged.some((k) => Math.abs(k - v) <= 1e-9 * Math.abs(v))) merged.push(v);
      minor.tickmode = "array";
      minor.tickvals = merged.sort((a, b) => a - b);
      if (minor.ticks === undefined) minor.ticks = options.tickDirection === "none" ? "" : options.tickDirection;
      if (minor.ticklen === undefined) minor.ticklen = Math.max(options.tickLength - 2, 0);
      axis.minor = minor;
    }
  }
}

/** The axis span a scale bar can anchor to (seq 401), in data units: its
 *  set range, else the span of its listed ticks. A log axis's range is
 *  in log10 units (see `logAxis`), so it converts back — reading it as
 *  data units put the bar at log-space coordinates, off the plot
 *  (sweep 129 M2); its listed ticks already are data values. Null when
 *  the axis is automatic and lists nothing — the bar's data-unit length
 *  has nothing honest to anchor to before Plotly draws. */
function scaleBarSpan(axis: Record<string, unknown>): [number, number] | null {
  const range = axis.range;
  if (Array.isArray(range) && range.length === 2 && range.every((v) => typeof v === "number" && Number.isFinite(v))) {
    const lo = Math.min(range[0] as number, range[1] as number);
    const hi = Math.max(range[0] as number, range[1] as number);
    return axis.type === "log" ? [10 ** lo, 10 ** hi] : [lo, hi];
  }
  if (Array.isArray(axis.tickvals)) {
    const vals = (axis.tickvals as unknown[]).filter(
      (v): v is number => typeof v === "number" && Number.isFinite(v) && (axis.type !== "log" || v > 0),
    );
    if (vals.length >= 2) return [Math.min(...vals), Math.max(...vals)];
  }
  return null;
}

/** Draws each axis's scale bar (seq 401): a bar of the stated data-unit
 *  length inside the plot along its axis, end caps and all, with its
 *  label (its own, else the length written out). A bar longer than the
 *  axis span is not drawn — a clipped bar would lie about its length.
 *  Runs before applyAxisBreaks in both pipelines, so a bar on a broken
 *  axis remaps with the axis like every other anchored shape. */
export function applyScaleBars(fig: GraphFigure, options: GraphOptions, horizontal = false): void {
  const shapes: Record<string, unknown>[] = [];
  const annotations: Record<string, unknown>[] = [];
  for (const row of axisOptionRows(options, horizontal)) {
    const bar = row.scaleBar;
    // A hidden axis's furniture goes with it (seq 401): its scale bar
    // measures that axis, so hiding the axis hides the bar and label.
    if (row.hidden) continue;
    if (!bar || !Number.isFinite(bar.length) || bar.length <= 0) continue;
    const axis = fig.layout[row.key] as Record<string, unknown> | undefined;
    if (!axis || typeof axis !== "object" || axis.type === "category") continue;
    const span = scaleBarSpan(axis);
    if (!span) continue;
    const [lo, hi] = span;
    const width = hi - lo;
    if (!(width > 0) || !Number.isFinite(width)) continue;
    const log = axis.type === "log";
    if (log && lo <= 0) continue;
    if (bar.length > width * 0.96) continue;
    const color = bar.color ?? INK;
    const label = bar.label?.trim() ? bar.label : addedTickLabel(bar.length, row.format);
    // Anchored 2% in from the axis start — in log space on a log axis,
    // so the bar starts near the low end it is measured from (its length
    // is in data units from there, as the option states).
    const start = log ? lo * (hi / lo) ** 0.02 : lo + width * 0.02;
    const end = start + bar.length;
    // Shapes take data values; an annotation on a log axis takes the
    // log10 of its value (`onAxis`'s convention).
    const mid = log ? Math.log10(start + bar.length / 2) : start + bar.length / 2;
    const font = { size: Math.max(options.fontSize - 2, 9), color };
    if (row.key === "xaxis") {
      shapes.push(
        { type: "line", xref: "x", yref: "paper", x0: start, x1: end, y0: 0.04, y1: 0.04, line: { color, width: 2.5 } },
        { type: "line", xref: "x", yref: "paper", x0: start, x1: start, y0: 0.028, y1: 0.052, line: { color, width: 2.5 } },
        { type: "line", xref: "x", yref: "paper", x0: end, x1: end, y0: 0.028, y1: 0.052, line: { color, width: 2.5 } },
      );
      annotations.push({
        xref: "x", yref: "paper", x: mid, y: 0.08, text: label,
        showarrow: false, xanchor: "middle", yanchor: "bottom", font,
      });
    } else {
      const atRight = row.key === "yaxis2";
      const barX = atRight ? 0.96 : 0.04;
      // The right axis's bar measures in right-axis units (sweep 129 M1).
      const yref = atRight ? "y2" : "y";
      shapes.push(
        { type: "line", xref: "paper", yref, x0: barX, x1: barX, y0: start, y1: end, line: { color, width: 2.5 } },
        { type: "line", xref: "paper", yref, x0: barX - 0.012, x1: barX + 0.012, y0: start, y1: start, line: { color, width: 2.5 } },
        { type: "line", xref: "paper", yref, x0: barX - 0.012, x1: barX + 0.012, y0: end, y1: end, line: { color, width: 2.5 } },
      );
      annotations.push({
        xref: "paper", yref,
        x: atRight ? barX - 0.02 : barX + 0.02, y: mid, text: label,
        showarrow: false, xanchor: atRight ? "right" : "left", yanchor: "middle", font,
      });
    }
  }
  if (shapes.length) fig.layout.shapes = [...((fig.layout.shapes as unknown[]) ?? []), ...shapes];
  if (annotations.length) fig.layout.annotations = [...((fig.layout.annotations as unknown[]) ?? []), ...annotations];
}

/** The minor tick positions an axis's own ticks imply (seq 405), in data
 *  units. A log axis subdivides each interval between consecutive listed
 *  powers by the scale's own steps (×2…×9 for base 10, ×1.5/×2/×2.5 for
 *  e, ×1.5 for base 2 — read off the tickvals' ratio, so any log axis
 *  works). A linear axis subdivides its step (`dtick` over its range) or
 *  its listed tick intervals fivefold; with neither known there is
 *  nothing honest to compute and the axis keeps Plotly's own minors.
 *  Capped: a step tiny over a wide span computes nothing rather than
 *  flooding the axis. */
export function computedMinorTickvals(
  axis: Record<string, unknown>,
  extent?: readonly [number, number],
): number[] {
  const nums = (v: unknown): number[] =>
    Array.isArray(v) ? v.filter((n): n is number => typeof n === "number" && Number.isFinite(n)) : [];
  const out: number[] = [];
  if (axis.type === "log") {
    const ticks = nums(axis.tickvals).filter((v) => v > 0).sort((a, b) => a - b);
    const stepsFor = (ratio: number): number[] | null =>
      Math.abs(ratio - 10) < 0.01 * 10
        ? [2, 3, 4, 5, 6, 7, 8, 9]
        : Math.abs(ratio - Math.E) < 0.01 * Math.E
          ? [1.5, 2, 2.5]
          : Math.abs(ratio - 2) < 0.01 * 2
            ? [1.5]
            : null;
    for (let i = 0; i + 1 < ticks.length; i++) {
      const a = ticks[i];
      let steps = stepsFor(ticks[i + 1] / a);
      if (!steps && i + 2 < ticks.length) {
        // A hand-added major between two powers (2.5 between 2 and 4 on
        // a log2 axis) splits the power interval into unrecognized
        // ratios; subdivide the power interval itself across it.
        steps = stepsFor(ticks[i + 2] / a);
        if (steps) for (const s of steps) out.push(a * s);
        continue;
      }
      if (steps) for (const s of steps) out.push(a * s);
    }
  } else if (axis.type === "linear" || axis.type === undefined) {
    const dtick = typeof axis.dtick === "number" && axis.dtick > 0 ? axis.dtick : undefined;
    const range = nums(axis.range);
    if (dtick && range.length === 2) {
      const [lo, hi] = [Math.min(range[0], range[1]), Math.max(range[0], range[1])];
      const tick0 = typeof axis.tick0 === "number" && Number.isFinite(axis.tick0) ? axis.tick0 : lo;
      const first = Math.ceil((lo - tick0) / dtick - 1e-9);
      const last = Math.floor((hi - tick0) / dtick + 1e-9);
      if (last - first + 1 <= 1000)
        for (let k = first; k <= last; k++)
          for (const f of [0.2, 0.4, 0.6, 0.8]) {
            const v = tick0 + (k + f) * dtick;
            if (v > lo && v < hi) out.push(v);
          }
    } else if (dtick) {
      // Step set, limits automatic: the majors still stand at
      // tick0 + k·dtick. Anchor the subdivided window to the data
      // extent when the caller knows it (sweep 131): a window around
      // tick0 alone holds no minors at all when the data stands far
      // from the anchor (tick0 defaults to 0, the data at 10^6), so
      // the minors vanished. Without an extent, keep the bounded
      // window around the anchor.
      const tick0 = typeof axis.tick0 === "number" && Number.isFinite(axis.tick0) ? axis.tick0 : 0;
      if (extent && extent.every((v) => Number.isFinite(v))) {
        // Pad past the data (sweep 132 L4): Plotly's autorange shows
        // roughly 5% of span beyond the data at each end, and an
        // overlay can extend the axis further, so a one-dtick window
        // left the edge major intervals bare. 10% of span (at least
        // one dtick) covers the padding; the 1000-major cap below
        // still bounds the count.
        const pad = Math.max(dtick, Math.abs(extent[1] - extent[0]) * 0.1);
        // The pad must not push the window over the 1000-major cap and
        // delete every minor (sweep 133: extent [0,9000], dtick 10 —
        // 901 majors unpadded, 1081 padded): shrink it toward one
        // dtick, then none, until the window fits the cap. An extent
        // itself over the cap still computes nothing.
        for (const p of [pad, dtick, 0]) {
          const lo = Math.min(extent[0], extent[1]) - p;
          const hi = Math.max(extent[0], extent[1]) + p;
          const first = Math.ceil((lo - tick0) / dtick - 1e-9);
          const last = Math.floor((hi - tick0) / dtick + 1e-9);
          // !(<= cap), not (> cap): a subnormal dtick overflows the
          // indices to Infinity and the count to NaN, which a > test
          // admits into a non-progressing loop (CodeRabbit, PR #295).
          if (!(last - first + 1 <= 1000)) continue;
          for (let k = first; k <= last; k++)
            for (const f of [0.2, 0.4, 0.6, 0.8]) {
              const v = tick0 + (k + f) * dtick;
              if (v > lo && v < hi) out.push(v);
            }
          break;
        }
      } else {
        for (let k = -100; k <= 100; k++)
          for (const f of [0.2, 0.4, 0.6, 0.8]) out.push(tick0 + (k + f) * dtick);
      }
    } else {
      const ticks = nums(axis.tickvals).sort((a, b) => a - b);
      for (let i = 0; i + 1 < ticks.length; i++)
        for (let j = 1; j < 5; j++) out.push(ticks[i] + ((ticks[i + 1] - ticks[i]) * j) / 5);
    }
  }
  return out.length > 5000 ? [] : out;
}

/** Computed minor ticks on/off (seq 405), composing with seq 402: when
 *  the mode is on, the axis's computed minors join whatever minor
 *  tickvals already stand (a log axis's own subdivisions, the user's
 *  hand-listed minors); when off, only the computed ones go — hand-listed
 *  minors (`xMinorTicks`…) stay, as they were typed by hand. Runs after
 *  applyAdditionalTicks in both pipelines. Category and broken axes take
 *  none (the break owns its ticks), and a date X takes none. Mutates in
 *  place, like the other apply passes. */
export function applyMinorTicks(
  fig: GraphFigure,
  options: GraphOptions,
  horizontal = false,
  opts: { dateX?: boolean } = {},
): void {
  for (const row of axisOptionRows(options, horizontal)) {
    if (row.showMinorTicks === undefined || row.broken) continue;
    if (opts.dateX && row.key === "xaxis") continue;
    const axis = fig.layout[row.key] as Record<string, unknown> | undefined;
    if (!axis || typeof axis !== "object" || axis.type === "category") continue;
    const userMinors = cleanTicks(row.minorTicks);
    const keepUser = (vals: number[]) =>
      vals.filter((v) => userMinors.some((u) => Math.abs(u - v) <= 1e-9 * Math.abs(v)));
    if (row.showMinorTicks) {
      // The drawn data's extent on this physical axis, so a dtick
      // axis with automatic limits anchors its minors to the data
      // (sweep 131), not to a possibly distant tick0.
      const letter = row.key.startsWith("x") ? "x" : "y";
      const ref = row.key === "xaxis" ? "x" : row.key === "yaxis" ? "y" : row.key.replace("axis", "");
      let lo = Infinity;
      let hi = -Infinity;
      for (const t of fig.data as Record<string, unknown>[]) {
        if (((t[`${letter}axis`] as string | undefined) ?? letter) !== ref) continue;
        const vals = t[letter];
        if (!Array.isArray(vals)) continue;
        for (const v of vals)
          if (typeof v === "number" && Number.isFinite(v)) {
            if (v < lo) lo = v;
            if (v > hi) hi = v;
          }
      }
      const computed = computedMinorTickvals(axis, lo <= hi ? [lo, hi] : undefined);
      if (!computed.length) continue;
      const minor =
        axis.minor && typeof axis.minor === "object" ? (axis.minor as Record<string, unknown>) : {};
      const existing = Array.isArray(minor.tickvals)
        ? (minor.tickvals as unknown[]).filter((v): v is number => typeof v === "number" && Number.isFinite(v))
        : [];
      const merged = [...new Set([...existing, ...computed, ...userMinors])].sort((a, b) => a - b);
      minor.tickmode = "array";
      minor.tickvals = merged;
      if (minor.ticks === undefined) minor.ticks = options.tickDirection === "none" ? "" : options.tickDirection;
      if (minor.ticklen === undefined) minor.ticklen = Math.max(options.tickLength - 2, 0);
      axis.minor = minor;
    } else {
      const minor = axis.minor as Record<string, unknown> | undefined;
      if (!minor || typeof minor !== "object") continue;
      if (Array.isArray(minor.tickvals)) {
        const kept = keepUser(
          (minor.tickvals as unknown[]).filter((v): v is number => typeof v === "number" && Number.isFinite(v)),
        );
        if (kept.length) {
          minor.tickvals = kept;
          continue;
        }
        delete minor.tickvals;
        delete minor.tickmode;
      }
      minor.ticks = "";
      minor.showgrid = false;
    }
  }
}

/** Reversed axes (seq 406): an explicit range swaps its ends; an automatic
 *  axis (with or without a one-sided clamp) takes Plotly's reversed
 *  autorange, keeping any autorangeoptions. Limits already high-to-low
 *  XOR with the toggle: the swap flips them back to ascending. Broken
 *  axes are skipped here — applyAxisBreaks composes the toggle with the
 *  break itself (segments ascending, display range flipped). Mutates in
 *  place, like the other apply passes. */
export function applyAxisReversal(fig: GraphFigure, options: GraphOptions, horizontal = false): void {
  for (const row of axisOptionRows(options, horizontal)) {
    if (!row.reversed || row.broken) continue;
    const axis = fig.layout[row.key] as Record<string, unknown> | undefined;
    if (!axis || typeof axis !== "object") continue;
    const range = axis.range;
    if (
      Array.isArray(range) &&
      range.length === 2 &&
      range.every((v) => typeof v === "number" && Number.isFinite(v))
    ) {
      axis.range = [range[1], range[0]];
    } else {
      axis.autorange = "reversed";
    }
  }
}

/** Tick-label extras (seq 407): a prefix/suffix wrapped around numeric
 *  tick labels and a rotation in degrees (−180…180, clamped). On an axis
 *  that lists its ticks the labels are rewritten textually; on an
 *  automatic axis Plotly's tickprefix/ticksuffix carry the wrapping (and
 *  compose with its tickformat). Category labels are names, not numbers:
 *  they never take a prefix/suffix, but rotation is mostly for them.
 *  A date X takes no prefix/suffix (its labels are dates). Runs after
 *  the number-format and additional-tick passes, so it wraps the final
 *  labels. Mutates in place, like the other apply passes. */
export function applyAxisLabelExtras(
  fig: GraphFigure,
  options: GraphOptions,
  horizontal = false,
  opts: { dateX?: boolean } = {},
): void {
  for (const row of axisOptionRows(options, horizontal)) {
    const prefix = row.tickPrefix ?? "";
    const suffix = row.tickSuffix ?? "";
    const hasWrap = prefix !== "" || suffix !== "";
    const angle =
      row.tickAngle !== undefined && Number.isFinite(row.tickAngle)
        ? Math.max(-180, Math.min(180, row.tickAngle))
        : undefined;
    if (!hasWrap && angle === undefined) continue;
    const axis = fig.layout[row.key] as Record<string, unknown> | undefined;
    if (!axis || typeof axis !== "object") continue;
    if (angle !== undefined) axis.tickangle = angle;
    if (!hasWrap || isSemanticCategoryAxis(axis)) continue;
    if (opts.dateX && row.key === "xaxis") continue;
    if (Array.isArray(axis.ticktext) && axis.ticktext.length) {
      axis.ticktext = axis.ticktext.map((t) => `${prefix}${typeof t === "string" ? t : String(t)}${suffix}`);
    } else {
      if (prefix) axis.tickprefix = prefix;
      if (suffix) axis.ticksuffix = suffix;
    }
  }
}

/** The graph types whose X axis is the table's X column (seq 332 part D):
 *  the core XY plots and the curves plotted against X. Every other xy-family
 *  type plots something else on X — a survival curve's time, a volcano's
 *  effect size, a ROC curve's 1 − specificity, a residual plot's predicted Y
 *  (or actual residual, or row number) — so no date axis applies. The one
 *  exception is a residuals graph in the legacy "x" mode (see hasTableXAxis). */
export const TABLE_X_GRAPH_TYPES = [
  "xy-scatter",
  "xy-bar",
  "xy-area",
  "xy-spikes",
  "xy-bar-scatter",
  "smooth-curve",
  "logistic-curve",
] as const;

/** Whether this graph's X axis is the table's X column, so a date/elapsed
 *  X deserves date/elapsed tick labels on it. A residuals graph plots the
 *  table's X only in the legacy "x" mode; the four Prism modes plot the
 *  predicted Y, a residual, or a row number. */
export function hasTableXAxis(type: GraphType, options: GraphOptions): boolean {
  if (type === "residuals") return options.residualsAs === "x";
  return (TABLE_X_GRAPH_TYPES as readonly string[]).includes(type);
}

/** What a date/elapsed X axis needs: the table's format + conversion, and
 *  the conversion's zero (xZeroMs) for dates. */
export interface DateAxisInfo {
  format: "date" | "elapsed";
  conversion: XConversion;
  zeroMs: number | null;
}

/**
 * Draws a date/elapsed X axis on a built figure (seq 332 part D): the
 * axis's numeric range becomes date labels (smart spacing) or elapsed
 * labels, at the display format the Format Axes dialog chose. Runs after
 * applyNumberFormats — a date axis replaces the number format, so any
 * tickformat on X is dropped. Skips log axes (dates have no log scale),
 * category axes, and figures with no X data to span; the manual min/max
 * still bound the range, and a date step (xStep) is ignored — the smart
 * spacing picks the step. Mutates the figure in place.
 */
export function applyDateAxis(fig: GraphFigure, options: GraphOptions, info: DateAxisInfo | null): void {
  if (!info || options.xScale !== "linear") return;
  const axis = fig.layout.xaxis as Record<string, unknown> | undefined;
  if (!axis || typeof axis !== "object") return;
  if (axis.type === "category" || axis.type === "log") return;
  // The visible range: the manual min/max when set, else the plotted X.
  let lo: number | undefined;
  let hi: number | undefined;
  const range = axis.range as unknown;
  if (
    Array.isArray(range) &&
    range.length === 2 &&
    typeof range[0] === "number" &&
    typeof range[1] === "number"
  ) {
    [lo, hi] = range;
  } else {
    lo = Infinity;
    hi = -Infinity;
    for (const trace of fig.data as { x?: unknown }[]) {
      if (!Array.isArray(trace.x)) continue;
      for (const value of trace.x) {
        if (typeof value !== "number" || !Number.isFinite(value)) continue;
        lo = Math.min(lo, value);
        hi = Math.max(hi, value);
      }
    }
  }
  if (lo === undefined || hi === undefined || !Number.isFinite(lo) || !Number.isFinite(hi)) return;
  const ticks =
    info.format === "date"
      ? info.zeroMs === null
        ? null
        : dateAxisTicksForValues(lo, hi, info.conversion, info.zeroMs, options.xDateFormat)
      : elapsedAxisTicksForValues(lo, hi, info.conversion, options.xElapsedFormat);
  if (!ticks || ticks.tickvals.length === 0) return;
  axis.tickmode = "array";
  axis.tickvals = ticks.tickvals;
  axis.ticktext = ticks.ticktext;
  delete axis.tickformat;
}

/** A logarithmic axis: ticks at the powers of `base` (only those in range show), small
 *  ticks between the powers of 10, and its range typed in real values (above 0). Values
 *  at or under 0 have no place on it: Plotly leaves them out (the Format panel says how
 *  many). No step: the ticks are the powers. With `major-minor` gridlines, the minor
 *  gridlines follow the small ticks (base 10 only — base 2 has no minor ticks).
 *  The natural-log scale (seq 403, "ln") ticks at e^k — computed in ln space
 *  and carried on Plotly's log10 axis like log2's powers — and subdivides
 *  each interval at 1.5×, 2× and 2.5× the lower power (the next power is
 *  only e ≈ 2.718× up). A ≤0 range bound has no logarithm: it drops out
 *  here (the other bound still constrains) rather than poisoning the range. */
function logAxis(
  scale: "log10" | "log2" | "ln",
  min?: number,
  max?: number,
  grid: GraphOptions["gridX"] = "none",
  tickDirection: GraphOptions["tickDirection"] = "outside",
): Record<string, unknown> {
  const base = scale === "log2" ? 2 : scale === "ln" ? Math.E : 10;
  const ticks = POWERS.map((k) => base ** k);
  const at = (v?: number) => (v != null && v > 0 ? Math.log10(v) : undefined);
  const [lo, hi] = [at(min), at(max)];
  return {
    type: "log",
    tickmode: "array",
    tickvals: ticks,
    ticktext: ticks.map((v) => powerLabel(v, base)),
    ...(base === 10 || scale === "ln"
      ? {
          minor: {
            tickvals:
              scale === "ln"
                ? POWERS.flatMap((k) => [1.5, 2, 2.5].map((d) => d * Math.E ** k))
                : POWERS.flatMap((k) => [2, 3, 4, 5, 6, 7, 8, 9].map((d) => d * 10 ** k)),
            ticklen: 3,
            // The minor object replaces axisChrome's (spread later), so it must
            // carry the tick direction itself — otherwise "none" still draws them.
            ticks: tickDirection === "none" ? "" : tickDirection,
            ...(grid === "major-minor" ? { showgrid: true, gridcolor: GRID_MINOR_COLOR, gridwidth: 1 } : {}),
          },
        }
      : {}),
    ...(lo != null && hi != null
      ? { range: [lo, hi], autorange: false }
      : lo != null || hi != null
        ? { autorangeoptions: { ...(lo != null ? { minallowed: lo } : {}), ...(hi != null ? { maxallowed: hi } : {}) } }
        : {}),
  };
}

/** The value axis's scale and range: linear (from 0 when `zeroBase`, for bars), or log. */
export const yAxisRange = (options: GraphOptions, zeroBase?: boolean, grid: GraphOptions["gridX"] = "none") =>
  options.yScale === "linear"
    ? axisRange(options.yMin, options.yMax, options.yStep, zeroBase)
    : logAxis(options.yScale, options.yMin, options.yMax, grid, options.tickDirection);
/** The right axis's scale and range, independent of the left's. */
const y2AxisRange = (options: GraphOptions, zeroBase?: boolean) =>
  options.y2Scale === "linear"
    ? axisRange(options.y2Min, options.y2Max, options.y2Step, zeroBase)
    : logAxis(options.y2Scale, options.y2Min, options.y2Max);
export const xAxisRange = (options: GraphOptions, zeroBase?: boolean, grid: GraphOptions["gridX"] = "none") =>
  options.xScale === "linear"
    ? axisRange(options.xMin, options.xMax, options.xStep, zeroBase)
    : logAxis(options.xScale, options.xMin, options.xMax, grid, options.tickDirection);

/** Where a label goes on an axis of this scale: Plotly places shapes and traces at
 *  their values, but texts (annotations) at the log10 of them on a log axis. */
export const onAxis = (v: number, scale: GraphOptions["xScale"]) => (scale === "linear" ? v : Math.log10(v));

/** Where a point label sits on the figure's axes (BUG-REPORT #101, seq 573):
 *  a label carries physical Plotly coordinates, but `scaled` is keyed by
 *  option — on a horizontal graph the value axis lies across (option y →
 *  physical x) and the category axis down (option x → physical y), so the
 *  log transform follows the physical axis, not the option key. The old
 *  mapping transformed label.x with the category scale and label.y with
 *  the value scale: a log value axis left label.x untransformed (10^v,
 *  off-canvas) and log10 of row 0's place came out NaN. */
export const labelOnAxes = (
  label: { x: number; y: number },
  scaled: { x: boolean; y: boolean },
  options: Pick<GraphOptions, "xScale" | "yScale">,
  horizontal: boolean,
): { x: number; y: number } => ({
  ...label,
  x: onAxis(label.x, (horizontal ? scaled.y : scaled.x) ? (horizontal ? options.yScale : options.xScale) : "linear"),
  y: onAxis(label.y, (horizontal ? scaled.x : scaled.y) ? (horizontal ? options.xScale : options.yScale) : "linear"),
});

/** Axis `k`'s title: the one typed, else `auto` (its column's name…); none once deleted. */
export const titleOf = (options: GraphOptions, k: "x" | "y" | "y2", auto = "") =>
  options.noTitles?.includes(k) ? "" : options[`${k}Label`] || auto;

/** The options titling axis `k` with `text`, as typed in its field or on the plot:
 *  emptied, the axis has no title, not even the one it has by default. */
export function withTitle(options: GraphOptions, k: "x" | "y" | "y2", text: string): Partial<GraphOptions> {
  const others = (options.noTitles ?? []).filter((a) => a !== k);
  const noTitles = text ? others : [...others, k];
  return { [`${k}Label`]: text, noTitles: noTitles.length ? noTitles : undefined };
}

/** A trace as `pointsOverAxes` reads it. */
interface MarkersTrace {
  type?: string;
  mode?: string;
  fill?: string;
  x?: (number | null)[];
  y?: (number | null)[];
  xaxis?: string;
  yaxis?: string;
  cliponaxis?: boolean;
  showlegend?: boolean;
  hoverinfo?: string;
  marker?: unknown;
  orientation?: string;
  error_y?: { array?: unknown[] };
  error_x?: { array?: unknown[] };
  meta?: { denseAux?: string; denseFullErrors?: MarkersTrace; denseFullPoints?: MarkersTrace };
}

/** Whether `t` is `prev`'s caps twin (`withCaps`): it follows its
 *  carrier directly, tagged `denseAux: "caps"` for a dense carrier and
 *  told by its zero-length error bars + transparent markers otherwise.
 *  Shared by `pointsOverAxes` (masking) and `applyPlotOrder` (the pair
 *  moves as one unit, sweep 132 L3). */
function isCapsTwin(t: MarkersTrace, prev: MarkersTrace | undefined): boolean {
  if (!prev || prev.type !== t.type) return false;
  if (t.meta?.denseAux === "caps") return true;
  const err = t.error_y ?? t.error_x;
  const marker = t.marker as { color?: unknown } | undefined;
  return (
    t.showlegend === false &&
    t.hoverinfo === "skip" &&
    t.xaxis === prev.xaxis &&
    t.yaxis === prev.yaxis &&
    Array.isArray(err?.array) &&
    err.array.length > 0 &&
    err.array.every((v) => v === 0) &&
    marker?.color === "rgba(0,0,0,0)" &&
    t.x?.length === prev.x?.length
  );
}

/** `fig` with its points drawn whole over the axes, as a figure shows them: a point at an
 *  axis's end (100 on an axis to 100) or on an axis (0) is not cut in half, nor hidden
 *  behind its line. Plotly cuts them at the plot's edge (`cliponaxis`) and draws the axes
 *  over the traces; a graph of bars, areas or cells keeps its axes over them, its
 *  baseline. A point beyond a range typed isn't drawn, as Plotly cut it away before.
 *  A dense carrier's stored full arrays take the same nulling, so an export
 *  restoring them does not resurrect error bars (or caps) for points the
 *  typed range hid (sweep 121 M3). */
export function pointsOverAxes(fig: { data: unknown[]; layout: Record<string, unknown> }) {
  const traces = fig.data as MarkersTrace[];
  // Where an axis's range ends, as its layout fixes it (in log10 on a log axis): none on its own.
  const limits = (key: string) => {
    const axis = fig.layout[key] as
      | { range?: number[]; type?: string; autorangeoptions?: { minallowed?: number; maxallowed?: number } }
      | undefined;
    if (!axis) return undefined;
    const [lo, hi] = axis.range ?? [axis.autorangeoptions?.minallowed, axis.autorangeoptions?.maxallowed];
    if (lo == null && hi == null) return undefined;
    const log = axis.type === "log";
    return (v: number) => {
      const at = log ? Math.log10(v) : v;
      return (lo == null || at >= Math.min(lo, hi ?? lo)) && (hi == null || at <= Math.max(hi, lo ?? hi));
    };
  };
  const axisKey = (ref: string | undefined, letter: "x" | "y") => `${letter}axis${(ref ?? letter).slice(1)}`;
  // A trace's y with the points outside its axes' typed ranges nulled,
  // or undefined when none fall outside.
  const keptMask = (t: MarkersTrace): boolean[] | undefined => {
    const [inX, inY] = [limits(axisKey(t.xaxis, "x")), limits(axisKey(t.yaxis, "y"))];
    if (!inX && !inY) return undefined;
    return (t.y ?? []).map((_, i) => {
      const [x, y] = [t.x?.[i], t.y?.[i]];
      return (x == null || !inX || inX(x)) && (y == null || !inY || inY(y));
    });
  };
  const nulledY = (t: MarkersTrace): (number | null)[] | undefined => {
    const mask = keptMask(t);
    return mask?.some((k) => !k) ? t.y!.map((y, i) => (mask[i] ? y : null)) : undefined;
  };
  // A caps twin (`withCaps`) draws each cap at its tip, so its own values
  // can sit inside the range while the point they cap is hidden outside
  // it: a floating cap with no bar. The twin follows its carrier directly
  // (the `withCaps` flatMap order; `applyPlotOrder` moves the pair as
  // one unit, sweep 132 L3, so the adjacency holds). Its caps hide
  // wherever the carrier's points hide, on screen and in the stored
  // full arrays alike.
  const capSourceMask = (t: MarkersTrace, prev: MarkersTrace | undefined): boolean[] | undefined => {
    if (!isCapsTwin(t, prev)) return undefined;
    const mask = keptMask(prev!);
    return mask && t.y && mask.length === t.y.length ? mask : undefined;
  };
  // A bar caps twin's mask (sweep 132 L2): the carrier's value-axis
  // entries against that axis's typed range alone — the category axis
  // carries names/places a range check would misread, and a cap at a
  // clipped category is clipped with its bar anyway.
  const barCapMask = (
    carrier: MarkersTrace,
    along: "x" | "y",
  ): boolean[] | undefined => {
    const inRange = limits(axisKey(carrier[along === "x" ? "xaxis" : "yaxis"], along));
    if (!inRange) return undefined;
    return (carrier[along] ?? []).map((v) => typeof v !== "number" || inRange(v));
  };
  // A shared full-points restore (seq 371) filters once: every screen
  // part carries the same object, and vectorTraces restores it whole —
  // unfiltered it would resurrect points the typed range hid, drawn
  // past the plot edge under the copied `cliponaxis: false`.
  const fullPointsY = new Map<MarkersTrace, (number | null)[] | undefined>();
  const nulledFullPointsY = (t: MarkersTrace, full: MarkersTrace) => {
    if (!fullPointsY.has(full))
      fullPointsY.set(full, nulledY({ ...full, xaxis: full.xaxis ?? t.xaxis, yaxis: full.yaxis ?? t.yaxis }));
    return fullPointsY.get(full);
  };
  // One filtered wrapper per original full trace (sweep 131): the
  // export restorers dedupe parts by the wrapper's identity, so a
  // fresh `{ ...fullPoints, y }` per part restored the same trace
  // once per part (and split its collected visibility).
  const fullPointsWrapper = new Map<MarkersTrace, MarkersTrace>();
  const wrappedFullPoints = (full: MarkersTrace, y: (number | null)[]) => {
    if (!fullPointsWrapper.has(full)) fullPointsWrapper.set(full, { ...full, y });
    return fullPointsWrapper.get(full)!;
  };
  fig.data = traces.map((t, idx) => {
    if ((t.type !== "scatter" && t.type !== "scattergl") || !t.mode?.includes("markers")) {
      // A non-marker part still carries the shared restore: it must
      // carry the same filtered wrapper as its marker siblings, or
      // the export restorer dedupes by identity and draws it twice.
      const fp = t.meta?.denseFullPoints;
      const fy = fp ? nulledFullPointsY(t, fp) : undefined;
      const withFp = fp && fy ? { ...t, meta: { ...t.meta, denseFullPoints: wrappedFullPoints(fp, fy) } } : t;
      // A bar's caps twin is a bar with no mode, so it landed here
      // unmasked (sweep 132 L2): its cap floated over a bar the typed
      // range clipped away. Null its value-axis entries wherever the
      // carrier bar stands outside that range (horizontal twins'
      // error_x likewise), in the stored full twin alike.
      const prev = traces[idx - 1];
      if (t.type !== "bar" || !isCapsTwin(t, prev)) return withFp;
      const along = t.error_y ? "y" : "x";
      const mask = barCapMask(prev!, along);
      const values = t[along];
      const masked =
        mask?.some((k) => !k) && values && mask.length === values.length
          ? values.map((v, i) => (mask[i] ? v : null))
          : undefined;
      const full = t.meta?.denseFullErrors;
      const srcFull = prev!.meta?.denseFullErrors;
      let fullMasked: (number | null)[] | undefined;
      if (full?.[along] && srcFull) {
        const srcMask = barCapMask(
          { ...srcFull, xaxis: srcFull.xaxis ?? prev!.xaxis, yaxis: srcFull.yaxis ?? prev!.yaxis },
          along,
        );
        if (srcMask?.some((k) => !k) && srcMask.length === full[along]!.length)
          fullMasked = full[along]!.map((v, i) => (srcMask[i] ? v : null));
      }
      if (!masked && !fullMasked) return withFp;
      return {
        ...withFp,
        ...(masked ? { [along]: masked } : {}),
        ...(fullMasked
          ? { meta: { ...withFp.meta, denseFullErrors: { ...full, [along]: fullMasked } } }
          : {}),
      };
    }
    const prev = traces[idx - 1];
    const hideWhere = (mask: boolean[] | undefined, values: (number | null)[] | undefined) =>
      mask?.some((k) => !k) && values ? values.map((v, i) => (mask[i] ? v : null)) : values;
    const y = hideWhere(capSourceMask(t, prev), nulledY(t) ?? t.y);
    const full = t.meta?.denseFullErrors;
    let fullY = full ? nulledY({ ...full, xaxis: full.xaxis ?? t.xaxis, yaxis: full.yaxis ?? t.yaxis }) : undefined;
    if (full && prev?.meta?.denseFullErrors && full.y) {
      const srcFull = prev.meta.denseFullErrors;
      const srcMask = keptMask({ ...srcFull, xaxis: srcFull.xaxis ?? prev.xaxis, yaxis: srcFull.yaxis ?? prev.yaxis });
      if (srcMask && srcMask.length === full.y.length && capSourceMask(t, prev))
        fullY = hideWhere(srcMask, fullY ?? full.y);
    }
    const fullPoints = t.meta?.denseFullPoints;
    const fullPointsFilteredY = fullPoints ? nulledFullPointsY(t, fullPoints) : undefined;
    const meta = { ...t.meta };
    if (full && fullY) meta.denseFullErrors = { ...full, y: fullY };
    if (fullPoints && fullPointsFilteredY)
      meta.denseFullPoints = wrappedFullPoints(fullPoints, fullPointsFilteredY);
    return {
      ...t,
      cliponaxis: false,
      ...(y && { y }),
      ...(meta.denseFullErrors || meta.denseFullPoints ? { meta } : {}),
    };
  });
  const under = !traces.some((t) => t.type === "bar" || t.type === "heatmap" || (t.fill && t.fill !== "none"));
  if (under)
    for (const key of Object.keys(fig.layout))
      if (/^[xy]axis\d*$/.test(key)) fig.layout[key] = { ...(fig.layout[key] as object), layer: "below traces" };
}

/** Where a box's whiskers end, and which values lie past them (Prism's whisker
 *  choices, FAQ 1481): min to max (no outliers), Tukey's 1.5×IQR fences — the
 *  whiskers end at an observed data point, values beyond are outliers — or a
 *  percentile pair, with values outside the pair as outliers. "min-max-all"
 *  is min to max with all points drawn (its outliers list is empty; the
 *  builders draw the points instead). Percentiles use Titer's `quantile`
 *  (R type 6), the same method as the box's quartiles. */
export function whiskerBounds(
  values: number[],
  whisker: GraphOptions["whisker"],
): { low: number; high: number; outliers: number[] } {
  const lo = minOf(values);
  const hi = maxOf(values);
  if (whisker === "min-max" || whisker === "min-max-all") return { low: lo, high: hi, outliers: [] };
  if (whisker === "tukey") {
    const q1 = quantile(values, 0.25);
    const q3 = quantile(values, 0.75);
    const iqr = q3 - q1;
    const lowFence = q1 - 1.5 * iqr;
    const highFence = q3 + 1.5 * iqr;
    const inside = values.filter((v) => v >= lowFence && v <= highFence);
    return {
      low: minOf(inside),
      high: maxOf(inside),
      outliers: values.filter((v) => v < lowFence || v > highFence),
    };
  }
  const [p, q] =
    whisker === "p10-90"
      ? [0.1, 0.9]
      : whisker === "p5-95"
        ? [0.05, 0.95]
        : whisker === "p2.5-97.5"
          ? [0.025, 0.975]
          : [0.01, 0.99];
  const low = quantile(values, p);
  const high = quantile(values, q);
  return { low, high, outliers: values.filter((v) => v < low || v > high) };
}

/** Boxes at `x`, one per list of values, as Helix computes them (`boxOf`: the quartiles of
 *  Descriptive statistics, whiskers to the minimum and maximum): Plotly only draws them.
 *  `whisker` moves the fences (Tukey, percentiles); the quartiles never move. */
export function boxTrace(x: number[], values: number[][], whisker: GraphOptions["whisker"] = "min-max") {
  const boxes = values.map((v) => boxOf(v));
  const fences = values.map((v) => whiskerBounds(v, whisker));
  const field = (k: keyof (typeof boxes)[number]) => boxes.map((b) => b[k]);
  return {
    x,
    q1: field("q1"),
    median: field("median"),
    q3: field("q3"),
    lowerfence: fences.map((f) => f.low),
    upperfence: fences.map((f) => f.high),
  };
}

/** Where a reference line's text sits: at the line's end (`place`'s right or left: the
 *  plot's right or left edge; on a vertical line, its top or bottom), on the side the
 *  place says (top: above a horizontal line, right of a vertical one), at `at` on the axis. */
function labelAt(place: RefLabelPlace, at: number, vertical: boolean) {
  const [top, right] = [place.startsWith("top"), place.endsWith("right")];
  return vertical
    ? {
        x: at,
        y: top ? 1 : 0,
        xanchor: right ? "left" : "right",
        yanchor: top ? "top" : "bottom",
        xshift: right ? 3 : -3,
      }
    : {
        x: right ? 1 : 0,
        y: at,
        xanchor: right ? "right" : "left",
        yanchor: top ? "bottom" : "top",
        yshift: top ? 1 : -1,
      };
}

/** Graph types whose builder forces the value axis linear whatever the stored
 *  scale says (see `logScaleOffered`): a residuals plot's Y crosses zero, a
 *  stacked bar's slice heights are values, a scree plot's percentages and a
 *  silhouette width cross zero. A stale saved `yScale: "log10"` on one of
 *  these (Match Graph, MCP, an older file) must not filter its reference
 *  lines or log-place their labels on the linear axis actually drawn.
 *  Sweep 105: roc-curve, qq-plot and forest-plot force linear too
 *  (roc-curve.ts, qq-plot.ts, forest-plot.ts) and were missing here. */
const FORCED_LINEAR_VALUE_AXIS: readonly GraphType[] = [
  "grouped-stacked",
  "residuals",
  "scree-plot",
  "silhouette-plot",
  "roc-curve",
  "qq-plot",
  "forest-plot",
];

/** Reference lines across the plot at values of its value axis (Y; X when `horizontal`):
 *  Plotly shapes at their values, their texts at their end, at the log10 of the value on a
 *  log axis (`onAxis`); a value a log axis can't show (0 and under) isn't drawn. `graphType`
 *  names the builder-forced scale when the stored one was overridden (above).
 *  `bandHalf` (seq 947) resolves a line's band half-width from the graph's table;
 *  a banded line draws its shaded rect under the line (layer below the traces,
 *  so the data stays readable over it), skipped when it cannot be resolved or
 *  when a log axis would cut it at zero — the line itself still draws. */
export function refLineParts(
  options: GraphOptions,
  horizontal: boolean,
  graphType?: GraphType,
  bandHalf?: (line: RefLine) => number | undefined,
): { shapes: unknown[]; annotations: unknown[] } {
  const yScale =
    graphType !== undefined && FORCED_LINEAR_VALUE_AXIS.includes(graphType) ? "linear" : options.yScale;
  const lines = (options.refLines ?? []).filter((l) => yScale === "linear" || l.value > 0);
  const [value, across] = horizontal ? (["x", "y"] as const) : (["y", "x"] as const);
  const bandShapes = (lines ?? []).flatMap((l) => {
    const half = l.band && bandHalf ? bandHalf(l) : undefined;
    // A non-finite half or edge (a typed amount near the double limit)
    // is no band at all — an Infinity coordinate is not a shape Plotly
    // can draw, and it serializes to null in an export (sweep 139).
    if (
      half === undefined ||
      !Number.isFinite(half) ||
      !(half > 0) ||
      !Number.isFinite(l.value - half) ||
      !Number.isFinite(l.value + half) ||
      (yScale !== "linear" && l.value - half <= 0)
    )
      return [];
    // `withOpacity` reads hex: a fill or line colour that isn't
    // #rrggbb (a named colour an older MCP call stored) must fall back
    // to the ink, never be misread as hex digits (sweep 139).
    const hex = (c: string | undefined) => (c && /^#[0-9a-f]{6}$/i.test(c) ? c : undefined);
    const ink = hex(l.band?.fill) ?? hex(l.color) ?? INK;
    const opacity =
      l.band?.opacity !== undefined && Number.isFinite(l.band.opacity)
        ? Math.min(1, Math.max(0, l.band.opacity))
        : 0.25;
    return [
      {
        type: "rect",
        [`${across}ref`]: "paper",
        [`${across}0`]: 0,
        [`${across}1`]: 1,
        [`${value}ref`]: value,
        [`${value}0`]: l.value - half,
        [`${value}1`]: l.value + half,
        fillcolor: withOpacity(ink, opacity),
        line: { color: ink, width: 0 },
        layer: "below",
      },
    ];
  });
  return {
    shapes: [
      ...bandShapes,
      ...lines.map((l) => ({
        type: "line",
        [`${across}ref`]: "paper",
        [`${across}0`]: 0,
        [`${across}1`]: 1,
        [`${value}ref`]: value,
        [`${value}0`]: l.value,
        [`${value}1`]: l.value,
        line: { color: l.color ?? INK, width: l.width, dash: l.dash },
        layer: "above",
      })),
    ],
    annotations: lines
      .filter((l) => l.label)
      .map((l) => ({
        text: l.label,
        showarrow: false,
        font: { family: graphFamilyOf(options), size: options.fontSize, color: l.color ?? INK },
        [`${across}ref`]: "paper",
        [`${value}ref`]: value,
        ...labelAt(l.labelPlace ?? "top-right", onAxis(l.value, yScale), horizontal),
      })),
  };
}

/** Bar value annotations (seq 360): each bar's value as its Plotly text — written as
 *  the axes write numbers (`num`), outside or inside the bar per `barLabels`. Empty
 *  when labels are off/absent, so an ordinary bar trace is unchanged. A missing bar
 *  (null center) gets empty text. Inside labels take white ink (they stand on the
 *  fill); outside labels take the graph ink. */
export function barLabelParts(
  options: GraphOptions,
  values: readonly (number | null | undefined)[],
): { text: string[]; textposition: "outside" | "inside"; textfont: { family: string; size: number; color: string } } | Record<string, never> {
  const where = options.barLabels;
  if (where !== "outside" && where !== "inside") return {};
  return {
    text: values.map((v) => (v == null || Number.isNaN(v) ? "" : num(v))),
    textposition: where,
    textfont: { family: graphFamilyOf(options), size: options.fontSize, color: where === "inside" ? "#ffffff" : INK },
  };
}

/** Bars' baseline (seq 364) as Plotly's `base`: present only when `barBaseline` is
 *  set and non-zero, so an ordinary bar trace is unchanged. */
export function barBaseOf(options: GraphOptions): { base: number } | Record<string, never> {
  return options.barBaseline ? { base: options.barBaseline } : {};
}

/** Bar sizes for a moved baseline: Plotly adds `base` to each supplied size,
 *  so the size that lands on value `v` from baseline `b` is `v - b` (without
 *  this, baseline 5 with value 11 draws to 16). Labels and hover keep the
 *  original values; only the size axis passes through here. No baseline (or
 *  a zero one) returns the values unchanged, so ordinary traces are identical. */
export function barValuesOf<V extends number | null>(options: GraphOptions, values: readonly V[]): V[] {
  const base = options.barBaseline ?? 0;
  if (!base) return [...values];
  return values.map((v) => (v == null ? v : ((v - base) as V)));
}

/** Bar hover with a moved baseline (sweep 131): the size Plotly holds
 *  is `v - base`, so its default hover names that, not the bar's
 *  value. Every bar trace standing on a non-zero `base` without its
 *  own hovertemplate gets the original values as `customdata` (any
 *  customdata it already carries rides along as the second element)
 *  and a template naming them. Ordinary bars (no base, or a hover
 *  already specified/skipped) are untouched, so the pass is
 *  idempotent and both pipelines can run it. Mutates in place, like
 *  the other apply passes. */
export function applyBarHover(fig: { data: unknown[] }): void {
  fig.data = fig.data.map((raw) => {
    const t = raw as Record<string, unknown>;
    if (!t || t.type !== "bar") return raw;
    const base = typeof t.base === "number" && Number.isFinite(t.base) ? t.base : 0;
    if (!base || t.hovertemplate || t.hoverinfo === "skip" || t.hoverinfo === "none") return raw;
    const horizontal = t.orientation === "h";
    const sizes = t[horizontal ? "x" : "y"];
    if (!Array.isArray(sizes)) return raw;
    const values = sizes.map((v) => (typeof v === "number" && Number.isFinite(v) ? v + base : null));
    const prior = Array.isArray(t.customdata) ? t.customdata : undefined;
    return {
      ...t,
      customdata: prior ? values.map((v, i) => [v, prior[i]]) : values,
      hovertemplate: horizontal
        ? `(%{customdata${prior ? "[0]" : ""}}, %{y})<extra>%{fullData.name}</extra>`
        : `(%{x}, %{customdata${prior ? "[0]" : ""}})<extra>%{fullData.name}</extra>`,
    };
  });
}

/** A point's hand nudge (seq 365), in data units, or undefined when it stands at its
 *  value. XY scatter builders apply it to the keyed points' x/y. */
export function pointOffsetOf(options: GraphOptions, key: string | undefined): Place | undefined {
  return key ? options.pointOffsets?.[key] : undefined;
}

/** Plotting order (seq 363): the trace kind drawn last (on top), stably — traces of
 *  other kinds keep their relative order, so a legend grouping stays intact apart
 *  from the kinds moved. Absent/"default": untouched. Only the base chart's traces
 *  are reordered (the callers apply it before analysis overlays are appended, and
 *  overlays stay on top). A filled scatter (an error band, an area) counts as a
 *  fill; a lines+markers trace counts as points.
 *
 *  Array order alone does not settle cross-type layering: Plotly draws each
 *  trace type in its own layer (bars before scatter), so a moved bar still sat
 *  under the points. Bar traces accept `zorder` in Plotly 4.1.2 (verified in
 *  the bundled schema: BarData/BoxData/ViolinData/ScatterData all carry it,
 *  and a headless render puts a higher-zorder bar layer over scatter), so the
 *  moved kind gets zorder -1 and the rest -2: the moved kind wins across
 *  layers, and overlays appended later (no zorder, i.e. 0) still draw over
 *  every base trace. WebGL (`scattergl`) traces take no zorder there, so they
 *  keep the array-order behavior only. A `tonexty`/`tonextx` band trace pairs
 *  with the trace before it (Plotly fills to the preceding trace): the pair
 *  moves as one unit, classified by the upper trace's kind, or a non-default
 *  order would fill the band against the wrong curve — or none at all. A caps
 *  twin likewise pairs with its carrier, classified by the carrier's kind
 *  (sweep 132 L3): a lines-only carrier's markers twin otherwise parted from
 *  it under lines-on-top, and `pointsOverAxes`' adjacency masking of the
 *  twin's caps silently stopped (or read an unrelated trace's mask). */
export function applyPlotOrder(fig: GraphFigure, options: GraphOptions): void {
  const order = options.plotOrder;
  if (!order || order === "default" || fig.data.length < 2) return;
  const kindOf = (t: Record<string, unknown>): "fill" | "points" | "lines" | "other" => {
    if (t.type === "bar" || t.type === "box" || t.type === "violin" || t.type === "pie") return "fill";
    if (t.type === "scatter" || t.type === "scattergl") {
      const mode = typeof t.mode === "string" ? t.mode : "";
      if (mode.includes("markers")) return "points";
      if (mode.includes("lines")) return t.fill && t.fill !== "none" ? "fill" : "lines";
      if (t.fill && t.fill !== "none") return "fill";
    }
    return "other";
  };
  const want = order === "points-on-top" ? "points" : order === "bars-on-top" ? "fill" : "lines";
  const traces = fig.data as Record<string, unknown>[];
  type Unit = { traces: Record<string, unknown>[]; kind: ReturnType<typeof kindOf> };
  const units: Unit[] = [];
  for (const t of traces) {
    const fill = typeof t.fill === "string" ? t.fill : "";
    const prev = units.length ? units[units.length - 1]!.traces[units[units.length - 1]!.traces.length - 1] : undefined;
    if ((fill === "tonexty" || fill === "tonextx") && units.length) {
      const unit = units[units.length - 1]!;
      unit.traces.push(t);
      unit.kind = kindOf(t);
    } else if (units.length && isCapsTwin(t as MarkersTrace, prev as MarkersTrace | undefined)) {
      // The carrier's kind stands: the twin is its caps, not a
      // points trace of its own.
      units[units.length - 1]!.traces.push(t);
    } else units.push({ traces: [t], kind: kindOf(t) });
  }
  const ordered = [...units.filter((u) => u.kind !== want), ...units.filter((u) => u.kind === want)];
  fig.data = ordered.flatMap((u) => u.traces);
  const zorderTypes = new Set(["bar", "box", "violin", "scatter"]);
  for (const u of ordered) {
    if (!zorderTypes.has(u.traces[0]?.type as string)) continue;
    for (const t of u.traces) if (zorderTypes.has(t.type as string)) t.zorder = u.kind === want ? -1 : -2;
  }
}

/** Grand mean / median reference lines (seq 369): dashed lines across the plot at the
 *  mean (and/or median) of `values` (every drawn value, pooled), each labelled with
 *  its value — drawn through `refLineParts`, so they take the reference lines' log
 *  handling and label places. Empty when neither toggle is on or no value stands. */
export function grandStatParts(
  options: GraphOptions,
  values: number[],
  horizontal: boolean,
  graphType?: GraphType,
): { shapes: unknown[]; annotations: unknown[] } {
  const lines: RefLine[] = [];
  const style = { dash: "dash" as LineDash, width: options.guideWidth ?? 1.5, color: options.guideColor };
  if (options.grandMean && values.length) {
    const value = mean(values);
    lines.push({ ...style, value, label: `Grand mean: ${num(value)}` });
  }
  if (options.grandMedian && values.length) {
    const value = median(values);
    lines.push({ ...style, value, label: `Grand median: ${num(value)}` });
  }
  if (!lines.length) return { shapes: [], annotations: [] };
  return refLineParts({ ...options, refLines: lines }, horizontal, graphType);
}

/** Common white publication-style layout; numeric x with column-name ticks (Column family). */
export function baseLayout(
  options: GraphOptions,
  names: string[],
  opts: { zeroBase?: boolean } = {},
): Record<string, unknown> {
  return {
    ...chromeLayout(options, legendShown(options, false) ? legendRightMargin(options, names) : undefined),
    showlegend: legendShown(options, false),
    ...(legendShown(options, false) ? { legend: legendOf(options) } : {}),
    xaxis: {
      ...categoryTicks(
        names,
        names.map((_, i) => i),
      ),
      // Symmetric half-unit padding so categories never hug the Y axis (uniform across graph types).
      range: [-0.5, names.length - 0.5],
      ...axisChrome(options, options.gridX),
      ...axisTitle(titleOf(options, "x"), options.xTitleGap, options.xLabelStyle),
    },
    yaxis: {
      // Gridlines only when the axis asks for them (off by default).
      ...axisChrome(options, options.gridY),
      ...yAxisRange(options, opts.zeroBase, options.gridY),
      ...axisTitle(titleOf(options, "y"), options.yTitleGap, options.yLabelStyle),
    },
  };
}

/** The horizontal twin of `baseLayout` (seq 720, column-hbars): the value
 *  axis lies across (its settings stay in the y keys, as grouped-hbars keeps
 *  them) and the column names tick down the Y axis at their places. The grid
 *  choices follow the physical axes, as groupedBarLayout's do. */
export function horizontalBaseLayout(options: GraphOptions, names: string[]): Record<string, unknown> {
  return {
    ...chromeLayout(options, legendShown(options, false) ? legendRightMargin(options, names) : undefined),
    showlegend: legendShown(options, false),
    ...(legendShown(options, false) ? { legend: legendOf(options) } : {}),
    xaxis: {
      ...axisChrome(options, options.gridX),
      ...yAxisRange(options, true, options.gridX),
      ...axisTitle(titleOf(options, "y"), options.yTitleGap, options.yLabelStyle),
    },
    yaxis: {
      ...categoryTicks(
        names,
        names.map((_, i) => i),
      ),
      range: [-0.5, names.length - 0.5],
      ...axisChrome(options, options.gridY),
      ...axisTitle(titleOf(options, "x"), options.xTitleGap, options.xLabelStyle),
    },
  };
}

/** Pie/donut layout: the shared chrome (background, font, title, margins) with no
 *  cartesian axes. Slice labels are drawn on the pie itself, so the legend stays off. */
export function pieLayout(options: GraphOptions): Record<string, unknown> {
  return {
    ...chromeLayout(options, legendShown(options, false) ? legendRightMargin(options, []) : undefined),
    showlegend: legendShown(options, false),
    ...(legendShown(options, false) ? { legend: legendOf(options) } : {}),
  };
}

/** Heatmap layout: two categorical axes (columns = variables, rows = table row
 *  order), reversed on Y so row 1 sits at the top like the table itself. The
 *  colorscale legend needs its own room past the right edge (M13): Plotly's
 *  default bar (30 px) plus its numeric tick labels plus the 1.02 offset. */
const COLORBAR_PX = 30 + 36 + 12;
export function heatmapLayout(options: GraphOptions, colNames: string[], rowNames: string[]): Record<string, unknown> {
  const colorbarOutside = (options.showLegend ?? options.heatmapShowScale) && (options.legend?.x ?? 1.02) >= 1;
  return {
    ...chromeLayout(options, colorbarOutside ? Math.max(16, COLORBAR_PX) : undefined),
    showlegend: false,
    xaxis: {
      type: "category",
      categoryorder: "array",
      categoryarray: colNames,
      autotickangles: [0, 90],
      ...axisChrome(options, options.gridX),
      ...axisTitle(titleOf(options, "x"), options.xTitleGap, options.xLabelStyle),
    },
    yaxis: {
      type: "category",
      categoryorder: "array",
      categoryarray: rowNames,
      autorange: "reversed",
      ...axisChrome(options, options.gridY),
      ...axisTitle(titleOf(options, "y"), options.yTitleGap, options.yLabelStyle),
    },
  };
}

/** The data set plotted on the right Y axis: the named one, only when it is
 *  among `names` and there are at least two — anything else (a stale or
 *  renamed name, a single data set) falls back to the left axis. */
export function rightYDataset(options: GraphOptions, names: string[]): string | undefined {
  return names.length >= 2 && options.rightYDataset && names.includes(options.rightYDataset)
    ? options.rightYDataset
    : undefined;
}

/** The right-hand Y axis's layout: overlaid on the left axis, on the right
 *  side, titled with its data set's name unless titled by hand, scaled and
 *  ranged independently of the left axis. Follows the scree plot's hardcoded
 *  `yaxis2` precedent (scree-plot.ts) — this is the general one. */
export function rightYAxis(options: GraphOptions, dataset: string, zeroBase?: boolean): Record<string, unknown> {
  return {
    overlaying: "y",
    side: "right",
    ...axisChrome(options),
    ...y2AxisRange(options, zeroBase),
    ...axisTitle(titleOf(options, "y2", dataset), options.yTitleGap, options.y2LabelStyle),
  };
}

/** XY family layout: a genuine numeric X axis (not category ticks), with a legend
 *  once there's more than one Y series. `xName` (the X column's name) and `yName`
 *  title the axes the user hasn't titled. The legend's series names reserve the
 *  right margin (M13) so the legend isn't clipped at the figure edge. */
export function xyLayout(
  options: GraphOptions,
  xName: string,
  seriesCount: number,
  opts: { zeroBase?: boolean; yName?: string; seriesNames?: string[]; rightY?: string } = {},
): Record<string, unknown> {
  return {
    ...chromeLayout(
      options,
      legendShown(options, seriesCount > 1) ? legendRightMargin(options, opts.seriesNames ?? []) : undefined,
    ),
    showlegend: legendShown(options, seriesCount > 1),
    legend: legendOf(options),
    xaxis: {
      type: "linear",
      ...axisChrome(options, options.gridX),
      ...xAxisRange(options, undefined, options.gridX), // type "log" when X is on a log scale
      ...axisTitle(titleOf(options, "x", xName), options.xTitleGap, options.xLabelStyle),
    },
    yaxis: {
      ...axisChrome(options, options.gridY),
      ...yAxisRange(options, opts.zeroBase, options.gridY),
      ...axisTitle(titleOf(options, "y", opts.yName ?? ""), options.yTitleGap, options.yLabelStyle),
    },
    ...(opts.rightY ? { yaxis2: rightYAxis(options, opts.rightY, opts.zeroBase) } : {}),
  };
}

// ── Grouped family ────────────────────────────────────────────────────────
// A grouped table stores `groups × replicates` sub-columns ("A:Y1", "A:Y2",
// "B:Y1", …); rows are the X categories and each group is a legend series
// (see `groupsOf`). These helpers summarise each group's replicates per row.

/** Number of data rows (X categories) — the last row (1-based) holding a number
 *  in any column, so the axis stops at the real data. */
export const rowCountOf = (columns: Column[]) => Math.max(0, ...columns.map((c) => (c.rows.at(-1) ?? -1) + 1));

/** The rows' labels on the category axis: each row's title, as in Prism, or its
 *  number when it has none. A repeated title stays a separate category. */
export function rowLabels(rows: number, titles: (string | null)[] = []): string[] {
  const nextSuffix = new Map<string, number>();
  const used = new Set<string>();
  return Array.from({ length: rows }, (_, i) => {
    const label = titles[i]?.trim() || String(i + 1);
    let category = label;
    if (used.has(category)) {
      let suffix = nextSuffix.get(label) ?? 1;
      do {
        // Two zero-width characters encode the occurrence in logarithmic space.
        const bits = (suffix++).toString(2);
        category = label + bits.replaceAll("0", "\u200b").replaceAll("1", "\u2060");
      } while (used.has(category));
      nextSuffix.set(label, suffix);
    }
    used.add(category);
    return category;
  });
}

/** Where each row stands on a numeric X axis: its title's number, when every row holding
 *  a value is titled by one (times, doses); a row without values, nowhere (null). */
export function rowValues(columns: Column[], titles: (string | null)[] = []): (number | null)[] | undefined {
  const held = new Set(columns.flatMap((c) => c.rows));
  const at = Array.from({ length: rowCountOf(columns) }, (_, r) => parseCell(titles[r] ?? null));
  return held.size && at.every((v, r) => v != null || !held.has(r)) ? at : undefined;
}

/** Group `g`'s replicate values at row `r` (numeric cells only). */
function groupRow(cols: Column[], r: number): number[] {
  return cols.flatMap((c) => (c.byRow[r] == null ? [] : [c.byRow[r]!]));
}

/** Per-row center (mean/median/geometric mean) and optional error for one
 *  group. `center[r]` is null where the group has no data in that row (or
 *  its geometric mean is undefined — a zero or negative value, which leaves
 *  a gap); `error[r]` where it has a single value (no error bar, as in
 *  Prism). `errorMinus[r]` is the lower side for the asymmetric kinds
 *  (range, IQR, geometric SD/CI), null outright when the kind is symmetric. */
export function perRowStats(
  cols: Column[],
  rows: number,
  center: GraphOptions["center"],
  error: GraphOptions["error"],
): { center: (number | null)[]; error: (number | null)[] | null; errorMinus: (number | null)[] | null } {
  const c: (number | null)[] = [];
  const e: (number | null)[] | null = error === "none" ? null : [];
  const em: (number | null)[] | null = error === "none" ? null : [];
  for (let r = 0; r < rows; r++) {
    const v = groupRow(cols, r);
    if (v.length === 0) {
      c.push(null);
      if (e) e.push(null);
      if (em) em.push(null);
      continue;
    }
    const cv = centerOf(v, center);
    c.push(Number.isNaN(cv) ? null : cv);
    if (e && em) {
      if (v.length < 2) {
        e.push(null);
        em.push(null);
      } else {
        const p = errorOf(v, error, cv);
        e.push(p.error);
        em.push(p.errorMinus);
      }
    }
  }
  return { center: c, error: e, errorMinus: em?.every((m) => m == null) ? null : em };
}

/** A column name's sub-column suffix — the part after the last ":"
 *  ("Mean" for "A:Mean" and for a nested "A:S1:Mean"; the whole name
 *  when there is no ":"). */
const summarySuffix = (name: string) => name.slice(name.lastIndexOf(":") + 1);

/** One summary group's stored error at one row, converted to the graph's
 *  error kind exactly via N when N is present (SD ↔ SEM), or the 95% CI
 *  half-width (t × SEM) when N ≥ 2. A conversion that needs an N the
 *  format doesn't store has no error bar — a null there, never a guessed
 *  number. `errorMinus` carries the lower side for the asymmetric formats
 *  (Mean, +error, −error and Mean, upper, lower limits), whose upper and
 *  lower errors differ; null for the symmetric ones (and when the Mean
 *  itself is missing at that row). */
export function summaryErrorAt(
  cols: Column[],
  r: number,
  format: SummaryFormat,
  error: GraphOptions["error"],
): { error: number | null; errorMinus: number | null } {
  const def = summaryFormatDef(format);
  const col = (suffix: string) => cols.find((c) => summarySuffix(c.name) === suffix);
  // A collapsed summary column (readTable's `summarized`): no Mean/SD/N
  // siblings — its values are the means, its SD/N ride in `spread`
  // (`spread.sd` is always an SD: `summarized` converts a stored SEM).
  // Explicit spread metadata wins over the Mean-suffix match: a data set
  // the user renamed to "Mean" is still a collapsed summary column, and
  // matching its name as a Mean sibling would silently drop its error.
  const spreadCol = cols.find((c) => c.spread);
  const m = spreadCol?.byRow[r] ?? col("Mean")?.byRow[r] ?? null;
  if (m == null || error === "none") return { error: null, errorMinus: null };
  // Range, IQR and the geometric kinds need the raw replicates: a stored
  // Mean/SD/N cannot produce them, so there is no error bar — never a
  // guessed number (the same contract as a conversion that needs a missing N).
  if (error === "range" || error === "iqr" || error === "geosd" || error === "geoci")
    return { error: null, errorMinus: null };
  if (spreadCol) {
    const sd = spreadCol.spread!.sd[r] ?? null;
    const n = spreadCol.spread!.n[r] ?? null;
    const asSem = sd == null || n == null || n <= 0 ? null : sd / Math.sqrt(n);
    // A stored SEM with a blank N kept beside the SD (dataset.ts):
    // an sem display reads it directly; sd/ci stay missing, never guessed.
    const storedSem = spreadCol.spread!.sem?.[r] ?? null;
    return {
      error:
        error === "sd"
          ? sd
          : error === "sem"
            ? (asSem ?? storedSem)
            : n == null || n < 2 || asSem == null
              ? null
              : tCrit95(n - 1) * asSem,
      errorMinus: null,
    };
  }
  const n = col("N")?.byRow[r] ?? null;
  if (def.errorKind === "plus-minus") {
    return { error: col("+error")?.byRow[r] ?? null, errorMinus: col("−error")?.byRow[r] ?? null };
  }
  if (def.errorKind === "upper-lower") {
    const upper = col("Upper limit")?.byRow[r] ?? null;
    const lower = col("Lower limit")?.byRow[r] ?? null;
    return {
      error: upper == null ? null : upper - m,
      errorMinus: lower == null ? null : m - lower,
    };
  }
  // The stored error, as an SD: SD itself, SEM × √N, or CV% of the mean.
  // CV is a share of the mean's magnitude, so a negative mean still gives
  // a positive SD.
  const stored =
    def.errorKind === "sd"
      ? col("SD")?.byRow[r] ?? null
      : def.errorKind === "sem"
        ? col("SEM")?.byRow[r] ?? null
        : col("CV")?.byRow[r] ?? null;
  const asSd =
    stored == null
      ? null
      : def.errorKind === "sem"
        ? n == null || n <= 0
          ? null
          : stored * Math.sqrt(n)
        : def.errorKind === "cv"
          ? (stored / 100) * Math.abs(m)
          : stored;
  // The stored error, as an SEM: the stored SEM itself when that is what
  // the format holds (no N needed — the value is already the SEM), else
  // the SD over √N.
  const asSem =
    def.errorKind === "sem" ? stored : asSd == null || n == null || n <= 0 ? null : asSd / Math.sqrt(n);
  return {
    error:
      error === "sd" ? asSd : error === "sem" ? asSem : n == null || n < 2 || asSem == null ? null : tCrit95(n - 1) * asSem,
    errorMinus: null,
  };
}

/** Per-row center and error for one group of a summary table: the center is
 *  the stored Mean; the error is the stored error, converted to the graph's
 *  error kind exactly via N when N is present (SD ↔ SEM), or the 95% CI
 *  half-width (t × SEM) when N ≥ 2. A conversion that needs an N the format
 *  doesn't store (Mean, SD with SEM or CI asked) has no error bar — a null
 *  there, never a guessed number. `errorMinus` carries the lower side for the
 *  asymmetric formats (Mean, +error, −error and Mean, upper, lower limits),
 *  whose upper and lower errors differ; it is null for the symmetric ones.
 *  `center[r]` is null where the group has no Mean in that row.
 *  A group holding several Mean columns (a nested table's subgroups) is
 *  read as the subgroup Means themselves: the center is their mean or
 *  median, the error their SD/SEM/CI — or the new kinds, pooled the same
 *  way — the nested pooling the replicate graphs already do, applied to the
 *  stored Means. */
export function perRowSummaryStats(
  cols: Column[],
  rows: number,
  format: SummaryFormat,
  error: GraphOptions["error"],
): { center: (number | null)[]; error: (number | null)[] | null; errorMinus: (number | null)[] | null } {
  const meanCols = cols.filter((c) => summarySuffix(c.name) === "Mean");
  if (meanCols.length > 1) {
    return perRowStats(meanCols, rows, "mean", error);
  }
  // A collapsed summary column holds no "Mean" sibling: its values are the
  // means. Several of them (a nested table's subgroups) pool as the stored
  // Means do above — the nested pooling, applied to the collapsed columns.
  const spreadCols = meanCols.length === 0 ? cols.filter((c) => c.spread) : [];
  if (spreadCols.length > 1) {
    return perRowStats(spreadCols, rows, "mean", error);
  }
  const err: (number | null)[] | null = error === "none" ? null : [];
  const errMinus: (number | null)[] | null = error === "none" ? null : [];
  const center: (number | null)[] = [];
  for (let r = 0; r < rows; r++) {
    const m = meanCols[0]?.byRow[r] ?? spreadCols[0]?.byRow[r] ?? null;
    center.push(m);
    if (!err || !errMinus) continue;
    const { error: e, errorMinus: em } = summaryErrorAt(cols, r, format, error);
    err.push(e);
    errMinus.push(em);
  }
  return { center, error: err, errorMinus: errMinus?.every((v) => v == null) ? null : errMinus };
}

/** A data set as one column: on each row, the center (mean or median) of its values.
 *  A set of one column is that column. */
export function centerColumn({ name, columns }: DataSet, center: GraphOptions["center"]): Column {
  if (columns.length === 1 && columns[0].name === name) return columns[0];
  const byRow = perRowStats(columns, rowCountOf(columns), center, "none").center;
  const rows = byRow.flatMap((v, r) => (v == null ? [] : [r]));
  return {
    name,
    cells: byRow.map((v) => (v == null ? null : String(v))),
    byRow,
    values: rows.map((r) => byRow[r]!),
    rows,
  };
}

/** A data set's Mean column (a summary table's group), if it has one — what a
 *  heatmap plots, instead of `centerColumn` (which would average Mean/SD/N).
 *  Several Mean columns (a nested table's subgroups) read as one column of
 *  their per-row mean, the nested pooling the replicate graphs already do. */
export function summaryMeanColumn({ name, columns }: DataSet): Column | undefined {
  const meanCols = columns.filter((c) => summarySuffix(c.name) === "Mean");
  if (meanCols.length === 0) return undefined;
  if (meanCols.length === 1) return meanCols[0];
  const byRow = meanCols[0].byRow.map((_, r) => {
    const vs = meanCols.flatMap((c) => (c.byRow[r] == null ? [] : [c.byRow[r]!]));
    return vs.length ? mean(vs) : null;
  });
  const rows = byRow.flatMap((v, r) => (v == null ? [] : [r]));
  return {
    name,
    cells: byRow.map((v) => (v == null ? null : String(v))),
    byRow,
    values: rows.map((r) => byRow[r]!),
    rows,
  };
}

/** Where a group sits within a row's slot, so interleaved scatter
 *  points fan out per group across [-0.28, 0.28] (bars use Plotly's own barmode). */
export const groupOffset = (g: number, total: number) => (total <= 1 ? 0 : -0.28 + (0.56 * g) / (total - 1));

interface CategoryPositions {
  posOf: (group: number, row: number) => number;
  tickvals: number[];
  ticktext: string[];
  range: [number, number];
  /** Rows per group block — set only by `separatedPositions`, whose blocks
   *  are contiguous on the axis (seq 950's group bands key off it). */
  blockRows?: number;
}

/** A grouped bar's width and center within its row's slot, matching what
 *  Plotly itself draws on a "category" axis (the cluster takes 0.8 of the
 *  slot — bargap 0.2 — split across the groups, `barGap` between neighbours):
 *  width = (0.8 / groups) * (1 - barGap), center(g) = -0.4 + (0.8/groups)*(g+0.5).
 *  The numeric-positions path (bars with points overlaid) must use these
 *  instead of `groupOffset`: Plotly sizes bars from the smallest gap between
 *  bar positions, so `groupOffset`'s ±0.28 spread makes the bars thin with a
 *  bigger gap between paired bars than between conditions (seq 547) — and
 *  the gap only shrinks as groups are added. With an explicit `width` on the
 *  trace Plotly centers the bar on its x, so these centers + width reproduce
 *  the category-axis geometry exactly, showPoints on or off. The significance
 *  brackets already assume these centers (see groupedSpots). */
export function groupedBarGeometry(groups: number, barGap: number): { width: number; center: (g: number) => number } {
  const slot = 0.8 / Math.max(1, groups);
  return { width: slot * (1 - barGap), center: (g: number) => -0.4 + slot * (g + 0.5) };
}

/** Category positions for interleaved grouped bars with points overlaid:
 *  each group's bar at its `groupedBarGeometry` center, so a point overlaid
 *  on a bar sits on its own bar. Ticks are the row labels, one per row. */
export function groupedBarPositions(groups: number, labels: string[], barGap: number): CategoryPositions {
  const { center } = groupedBarGeometry(groups, barGap);
  return {
    posOf: (g, r) => r + center(g),
    tickvals: labels.map((_, i) => i),
    ticktext: labels,
    range: [-0.5, labels.length - 0.5],
  };
}

/** Category positions for the "Superimposed" arrangement with points
 *  overlaid: every group's bar stands at the row's center (`r`) — the bars
 *  overlay, they don't stand side by side — so a bar, its points and its
 *  significance bracket share one place. Ticks are the row labels, one per
 *  row. Used only when points are overlaid: without points the bars stay on
 *  Plotly's "category" axis and need no numeric positions, and without
 *  numeric positions a numeric scatter x would land as new categories to
 *  the right of the bars (BUG-REPORT #92). */
export function superimposedPositions(labels: string[]): CategoryPositions {
  return {
    posOf: (_g, r) => r,
    tickvals: labels.map((_, i) => i),
    ticktext: labels,
    range: [-0.5, labels.length - 0.5],
  };
}

/** Category positions for the "Separated" arrangement: each group gets its own
 *  block of `rows` slots (with a 1-slot gap between blocks) instead of sharing
 *  a slot per row, so groups sit side by side rather than interleaved. Ticks
 *  repeat the row labels once per block. */
export function separatedPositions(groups: number, labels: string[]): CategoryPositions {
  const gap = 1;
  const rows = labels.length;
  const blockWidth = rows + gap;
  const tickvals: number[] = [];
  const ticktext: string[] = [];
  for (let g = 0; g < groups; g++) {
    for (let r = 0; r < rows; r++) {
      tickvals.push(g * blockWidth + r);
      ticktext.push(labels[r]);
    }
  }
  return {
    posOf: (g, r) => g * blockWidth + r,
    tickvals,
    ticktext,
    range: [-0.5, groups * blockWidth - gap - 0.5],
    blockRows: rows,
  };
}

/** Least extra bottom margin (px) the group-band label row needs under
 *  the tick labels (seq 950): tick row, a gap, then the band names. The
 *  row grows past this with the font (and past an X-axis title, which
 *  stands between the ticks and the band names) — a fixed 36px clipped
 *  the names at large fonts and let them print over the title
 *  (sweep 140). */
const GROUP_BAND_MIN_MARGIN_PX = 36;

/** The Separated arrangement's group bands (seq 950): one centred label per
 *  group block under the repeated row tick labels, plus alternating block
 *  shading behind the data, so a reader can tell which block is which group
 *  from the axis alone. Only the separated positions have contiguous blocks
 *  to name (`blockRows`); interleaved/superimposed groups share each row's
 *  slot and stay legend-keyed. Off unless `groupBands` is on and there are
 *  at least two groups — with one group the block is the whole axis. The
 *  annotations/shapes are plain layout data, so SVG/PNG export carries them
 *  exactly as drawn. */
function groupBandChrome(
  options: GraphOptions,
  seriesNames: string[],
  positions: CategoryPositions | undefined,
  xTitle = false,
): { annotations: Record<string, unknown>[]; shapes: Record<string, unknown>[]; marginPx: number } | undefined {
  const rows = positions?.blockRows;
  if (options.groupBands !== true || rows === undefined || rows < 1 || seriesNames.length < 2) return undefined;
  const blockWidth = rows + 1;
  // An X-axis title stands below the tick labels, where the band names
  // would go: the names step past its row (its gap plus its height)
  // instead of printing over it.
  const titleRow = xTitle ? (options.xLabelStyle?.fontSize ?? options.fontSize) + options.xTitleGap + 12 : 0;
  const annotations = seriesNames.map((name, g) => ({
    x: g * blockWidth + (rows - 1) / 2,
    y: 0,
    xref: "x",
    yref: "paper",
    // Below the tick labels: one label-height plus a gap past the plot edge.
    yshift: -(options.fontSize + 16 + titleRow),
    text: name,
    showarrow: false,
    xanchor: "center",
    yanchor: "top",
    font: { size: options.fontSize, color: INK },
  }));
  const shapes = seriesNames.flatMap((_, g) =>
    g % 2 === 1
      ? [
          {
            type: "rect",
            xref: "x",
            yref: "paper",
            x0: g * blockWidth - 0.5,
            x1: g * blockWidth + rows - 0.5,
            y0: 0,
            y1: 1,
            fillcolor: "rgba(0,0,0,0.045)",
            line: { width: 0 },
            layer: "below",
          },
        ]
      : [],
  );
  // Bottom margin for the whole stack under the plot edge — tick row,
  // any title row, then the band names at their font's height — over
  // the chrome's own 16px, and never less than the seq 950 reserve.
  const marginPx = Math.max(GROUP_BAND_MIN_MARGIN_PX, Math.ceil(2.2 * options.fontSize) + titleRow);
  return { annotations, shapes, marginPx };
}

/** Bar layout for the grouped family: a category axis for the rows and a numeric
 *  value axis, swapped when `horizontal`. The value axis reuses the Y-scale
 *  options; the category axis reuses the X-axis label. The legend's group names
 *  reserve the right margin (M13) so the legend isn't clipped at the figure edge. */
export function groupedBarLayout(
  options: GraphOptions,
  seriesCount: number,
  opts: { horizontal?: boolean; positions?: CategoryPositions; seriesNames?: string[] } = {},
): Record<string, unknown> {
  // The grid choice follows the PHYSICAL axis: when horizontal, the value axis
  // sits on X and the category axis on Y, so the choices swap with them.
  const valueGrid = opts.horizontal ? options.gridX : options.gridY;
  const categoryGrid = opts.horizontal ? options.gridY : options.gridX;
  const value = {
    ...axisChrome(options, valueGrid),
    ...yAxisRange(options, true, valueGrid),
    ...axisTitle(titleOf(options, "y"), options.yTitleGap, options.yLabelStyle),
  };
  // Numeric category positions (separated blocks, or interleaved positions
  // when points are overlaid on the bars) need explicit tick placement
  // instead of Plotly's evenly-spaced "category" axis.
  const category = {
    ...(opts.positions
      ? {
          tickmode: "array",
          tickvals: opts.positions.tickvals,
          ticktext: opts.positions.ticktext,
          range: opts.positions.range,
          autotickangles: [0, 90],
        }
      : { type: "category", autotickangles: [0, 90] }),
    ...axisChrome(options, categoryGrid),
    ...axisTitle(options.xLabel, options.xTitleGap, options.xLabelStyle),
  };
  const seriesNames = opts.seriesNames ?? [];
  const chrome = chromeLayout(
    options,
    legendShown(options, seriesCount > 1) ? legendRightMargin(options, seriesNames) : undefined,
  );
  // Group bands name the Separated blocks on the category axis (seq 950) —
  // vertical graphs only: horizontal bars put the categories on Y, where
  // the Format panel does not offer the toggle.
  const bands = opts.horizontal ? undefined : groupBandChrome(options, seriesNames, opts.positions, !!options.xLabel);
  return {
    ...chrome,
    ...(bands
      ? {
          margin: { ...(chrome.margin as Record<string, number>), b: (chrome.margin as { b: number }).b + bands.marginPx },
          annotations: bands.annotations,
          shapes: bands.shapes,
        }
      : {}),
    showlegend: legendShown(options, seriesCount > 1),
    legend: legendOf(options),
    xaxis: opts.horizontal ? value : category,
    yaxis: opts.horizontal ? category : value,
  };
}

/** Scatter layout for the grouped family: a numeric X axis with row-number ticks
 *  (so groups can be offset within each row), or, with `atValues`, the rows' values on a
 *  numeric axis (`rowValues`); a legend once there's >1 group. */
export function groupedScatterLayout(
  options: GraphOptions,
  labels: string[],
  seriesCount: number,
  positions?: CategoryPositions,
  seriesNames: string[] = [],
  atValues?: boolean,
): Record<string, unknown> {
  const chrome = chromeLayout(
    options,
    legendShown(options, seriesCount > 1) ? legendRightMargin(options, seriesNames) : undefined,
  );
  const bands = groupBandChrome(options, seriesNames, positions, !!titleOf(options, "x"));
  return {
    ...chrome,
    ...(bands
      ? {
          margin: { ...(chrome.margin as Record<string, number>), b: (chrome.margin as { b: number }).b + bands.marginPx },
          annotations: bands.annotations,
          shapes: bands.shapes,
        }
      : {}),
    showlegend: legendShown(options, seriesCount > 1),
    legend: legendOf(options),
    xaxis: atValues
      ? valueXAxis(options)
      : {
          tickmode: "array",
          tickvals: positions ? positions.tickvals : labels.map((_, i) => i),
          ticktext: positions ? positions.ticktext : labels,
          range: positions ? positions.range : [-0.5, labels.length - 0.5],
          autotickangles: [0, 90],
          ...axisChrome(options, options.gridX),
          ...axisTitle(titleOf(options, "x"), options.xTitleGap, options.xLabelStyle),
        },
    yaxis: {
      ...axisChrome(options, options.gridY),
      ...yAxisRange(options, undefined, options.gridY),
      ...axisTitle(titleOf(options, "y"), options.yTitleGap, options.yLabelStyle),
    },
  };
}
