// Inset/zoom panel (parity/graph-inset-zoom): when a graph's options carry
// an `inset`, every draw duplicates the main panel's scatter traces into a
// small second axes pair (Plotly inset-domain axes), restricted to the zoom
// window. It is a linked view, not a snapshot copy: the copies are filtered
// out of the figure the current draw just built — the same traces, from the
// same source data, through the same pipeline — so a source-table edit
// reaches the inset on the next regeneration exactly as it reaches the main
// panel. Callers apply it once per figure, after the base chart and its
// overlays and before `applyAxisBreaks` (whose remap only touches traces on
// the main axes, so the inset copies keep true data coordinates): the
// graph view, `buildGraphFigure` (exports) and the panel builder alike.
import type { GraphInset, GraphOptions } from "../../store/types";
import type { GraphFigure } from ".";
import { AUTO_TICKFORMAT, axisChrome, numberExponentformat, numberTickformat } from "./plot-helpers";

/** The inset as drawn, or null when the stored option can't draw one: no
 *  inset asked for, a window with no width (xMin ≥ xMax, yMin ≥ yMax), or a
 *  domain outside the figure. A malformed option (a hand-edited file, an
 *  MCP payload) draws nothing instead of a broken axis. */
export function validGraphInset(raw: GraphInset | undefined): GraphInset | null {
  if (!raw || typeof raw !== "object") return null;
  const { xMin, xMax, yMin, yMax, xDomain, yDomain } = raw;
  const nums = [xMin, xMax, yMin, yMax];
  if (!nums.every((n) => typeof n === "number" && Number.isFinite(n))) return null;
  if (!(xMin < xMax) || !(yMin < yMax)) return null;
  const domain = (d: [number, number]) =>
    Array.isArray(d) && d.length === 2 && d.every((n) => typeof n === "number" && Number.isFinite(n)) && 0 <= d[0] && d[0] < d[1] && d[1] <= 1
      ? ([d[0], d[1]] as [number, number])
      : null;
  const xd = domain(xDomain);
  const yd = domain(yDomain);
  return xd && yd ? { xMin, xMax, yMin, yMax, xDomain: xd, yDomain: yd } : null;
}

/** A trace as `withInset` reads it. */
interface InsetTrace {
  type?: string;
  x?: unknown;
  y?: unknown;
  xaxis?: string;
  yaxis?: string;
  meta?: Record<string, unknown>;
  [key: string]: unknown;
}

const SCATTER_TYPES = new Set(["scatter", "scattergl"]);

/** The next free Plotly axis for `prefix` ("xaxis"/"yaxis"), as its layout
 *  key and its axis id: { key: "xaxis2", id: "x2" } on a plain graph,
 *  "yaxis3"/"y3" once a right-hand Y axis ("yaxis2") is taken, and so on —
 *  an inset never steals an axis another trace already uses. The two forms
 *  are not interchangeable: layout objects live under the key, while trace
 *  `xaxis`/`yaxis` refs and axis `anchor`s carry the id ("x"/"y"/"y2", as
 *  `traceUsesAxis` in axis-breaks.ts reads them). */
function freeAxis(layout: Record<string, unknown>, prefix: "xaxis" | "yaxis", first = 2): { key: string; id: string } {
  let n = first;
  while (layout[`${prefix}${n}`] !== undefined) n++;
  return { key: `${prefix}${n}`, id: `${prefix[0]}${n}` };
}

/** Whether a main-panel trace joins the inset: a scatter trace (the dense
 *  WebGL layer included) on the main axes — right-axis traces, bars, boxes
 *  and the like stay out of this slice — holding numeric x and y arrays of
 *  one length. */
function duplicable(trace: InsetTrace): trace is InsetTrace & { x: unknown[]; y: unknown[] } {
  if (!SCATTER_TYPES.has(trace.type ?? "")) return false;
  if (trace.xaxis !== undefined && trace.xaxis !== "x") return false;
  if (trace.yaxis !== undefined && trace.yaxis !== "y") return false;
  return Array.isArray(trace.x) && Array.isArray(trace.y) && trace.x.length === trace.y.length;
}

/** One inset copy of `trace`: its per-point arrays restricted to `keep`,
 *  repointed at the inset axes and out of the legend. The dense layer's
 *  screen bookkeeping (`denseAux`/`denseFullErrors`) does not ride along:
 *  `vectorTraces` would restore the copy's full-length errors over the
 *  in-window subset at export. */
function insetCopy(trace: InsetTrace, keep: number[], xId: string, yId: string): Record<string, unknown> {
  const copy: Record<string, unknown> = { ...trace, xaxis: xId, yaxis: yId, showlegend: false };
  // A trace whose line breaks at missing points — `connectgaps: false`,
  // and likewise unset, which is Plotly's default break and what most
  // builders leave — must keep that break between retained runs, not
  // join across it. Only an explicit `connectgaps: true` joins. The
  // separator stands for ANY skipped source index between two kept
  // ones (sweep 133): a skipped point merely outside the window is
  // not missing, but joining its retained neighbours would draw a
  // segment the source line never took (its excursion outside the
  // window is filtered out, so nothing remains for Plotly to clip).
  // Separator slots (-1) read null in the coordinates,
  // 0 in error arrays, and the previous point's value in style/text
  // arrays (the slot draws nothing, so its style is never seen).
  const slots: number[] = [];
  let prevKept = -1;
  for (const i of keep) {
    if (trace.connectgaps !== true && prevKept >= 0 && i > prevKept + 1) slots.push(-1);
    slots.push(i);
    prevKept = i;
  }
  const pickSlots = (arr: unknown[], sep: unknown): unknown[] => {
    let last = keep[0] ?? 0;
    return slots.map((i) => {
      if (i >= 0) {
        last = i;
        return arr[i];
      }
      return sep === "prev" ? arr[last] : sep;
    });
  };
  const xs = trace.x as unknown[];
  copy.x = pickSlots(xs, null);
  copy.y = pickSlots(trace.y as unknown[], null);
  for (const key of ["customdata", "text", "ids"] as const) {
    if (Array.isArray(trace[key]) && (trace[key] as unknown[]).length === xs.length)
      copy[key] = pickSlots(trace[key] as unknown[], null);
  }
  // Per-point text positions (a PCA biplot's labels) filter with the
  // coordinates, scalars shared as-is.
  if (Array.isArray(trace.textposition) && (trace.textposition as unknown[]).length === xs.length)
    copy.textposition = pickSlots(trace.textposition as unknown[], "prev");
  for (const key of ["error_x", "error_y"] as const) {
    const err = trace[key] as Record<string, unknown> | undefined;
    if (err && typeof err === "object") {
      const next = { ...err };
      for (const side of ["array", "arrayminus"] as const) {
        if (Array.isArray(err[side]) && (err[side] as unknown[]).length === xs.length)
          next[side] = pickSlots(err[side] as unknown[], 0);
      }
      copy[key] = next;
    }
  }
  const marker = trace.marker as Record<string, unknown> | undefined;
  if (marker && typeof marker === "object") {
    const next = { ...marker };
    for (const key of ["color", "size", "symbol"] as const) {
      if (Array.isArray(marker[key]) && (marker[key] as unknown[]).length === xs.length)
        next[key] = pickSlots(marker[key] as unknown[], "prev");
    }
    const line = marker.line as Record<string, unknown> | undefined;
    if (line && typeof line === "object") {
      const nextLine = { ...line };
      for (const key of ["color", "width"] as const) {
        if (Array.isArray(line[key]) && (line[key] as unknown[]).length === xs.length)
          nextLine[key] = pickSlots(line[key] as unknown[], "prev");
      }
      next.line = nextLine;
    }
    copy.marker = next;
  }
  if (trace.meta && typeof trace.meta === "object") {
    const meta = { ...trace.meta };
    delete meta.denseAux;
    delete meta.denseFullErrors;
    // Seq 371: the full-points restore would draw outside the inset window.
    delete meta.denseFullPoints;
    if (Object.keys(meta).length) copy.meta = meta;
    else delete copy.meta;
  }
  return copy;
}

/** Whether an axis layout can host an inset: a plain numeric linear axis.
 *  A log axis (its ranges are exponents), a category axis and a tickmode-
 *  array axis (category positions, date ticks, log powers) keep the inset
 *  undrawn — the window's data units would not mean what they say there. */
function insetAxisOk(axis: unknown): boolean {
  if (!axis || typeof axis !== "object") return false;
  const a = axis as Record<string, unknown>;
  return a.type !== "log" && a.type !== "category" && a.tickmode !== "array";
}

/** Adds the graph's inset panel to `fig`, in place (like `applyNumberFormats`):
 *  a second axes pair at the option's domains and window ranges, with one
 *  copy per main-panel scatter trace holding exactly its in-window points
 *  (both bounds inclusive; a point needs finite numeric x and y). The main
 *  traces are untouched — nothing is dropped from the main panel. No valid
 *  inset, no main numeric axes, or no duplicable trace: the figure is
 *  returned as built. */
export function withInset(fig: GraphFigure, options: GraphOptions): GraphFigure {
  const inset = validGraphInset(options.inset);
  if (!inset) return fig;
  if (!insetAxisOk(fig.layout.xaxis) || !insetAxisOk(fig.layout.yaxis)) return fig;
  const traces = fig.data as InsetTrace[];
  const sources = traces.filter(duplicable);
  if (!sources.length) return fig;
  const xAxis = freeAxis(fig.layout, "xaxis");
  // "y2" is the right-hand axis's id: with a right-axis break configured,
  // `applyAxisBreaks` (which runs after this) would remap inset copies on
  // "y2" as right-axis traces, so the inset y pair starts past it.
  const yAxis = freeAxis(fig.layout, "yaxis", options.y2Break ? 3 : 2);
  const copies: Record<string, unknown>[] = [];
  const seenFull = new Set<unknown>();
  const seenFullErrors = new Set<unknown>();
  for (const trace of sources) {
    // Seq 371 screen decimation: the dense layer split or thinned this
    // trace for the screen and kept the full trace in its meta. The
    // inset copies that full trace (once, however the layer split it),
    // so its window holds every in-window point — copying the screen
    // trace would show only the stride-sampled subset, on screen and
    // in exports alike (hardening #153).
    const fullRaw = trace.meta?.denseFullPoints;
    const full =
      fullRaw !== null && typeof fullRaw === "object" && Array.isArray((fullRaw as InsetTrace).x)
        ? (fullRaw as InsetTrace)
        : undefined;
    if (full !== undefined) {
      if (seenFull.has(full)) continue;
      seenFull.add(full);
    }
    // The dense layer's thinned error carrier likewise keeps its full
    // bars in `denseFullErrors`: the inset copies those (once), filtered
    // to the window by `insetCopy`, instead of the screen's thinned
    // subset — the carrier's own restore bookkeeping is stripped from
    // the copy either way, so without this the inset's error bars were
    // the one part of an export still silently thinned (the main panel
    // restores all of them). A decimated trace's carrier also carries
    // `denseFullPoints`, handled above: its full trace already carries
    // the full errors into the one copy, so it never reaches here.
    const fullErrRaw = trace.meta?.denseFullErrors;
    const fullErr =
      full === undefined &&
      fullErrRaw !== null &&
      typeof fullErrRaw === "object" &&
      Array.isArray((fullErrRaw as InsetTrace).x)
        ? (fullErrRaw as InsetTrace)
        : undefined;
    if (fullErr !== undefined) {
      if (seenFullErrors.has(fullErr)) continue;
      seenFullErrors.add(fullErr);
    }
    const src = full ?? fullErr ?? trace;
    const xs = src.x as unknown[];
    const ys = src.y as unknown[];
    const keep: number[] = [];
    for (let i = 0; i < xs.length; i++) {
      const x = xs[i];
      const y = ys[i];
      if (
        typeof x === "number" &&
        typeof y === "number" &&
        Number.isFinite(x) &&
        Number.isFinite(y) &&
        x >= inset.xMin &&
        x <= inset.xMax &&
        y >= inset.yMin &&
        y <= inset.yMax
      )
        keep.push(i);
    }
    copies.push(insetCopy(src, keep, xAxis.id, yAxis.id));
  }
  // The figure's own background behind the inset points: on a white figure
  // the inset occludes the main panel under it; on a transparent one it
  // stays transparent instead of painting a white patch over dark chrome.
  const bgcolor = typeof fig.layout.plot_bgcolor === "string" ? fig.layout.plot_bgcolor : "#ffffff";
  // The inset is the same axes zoomed, so it writes numbers as they do:
  // the chosen format when one is set, plain figures when automatic
  // (seq 951) — stamping AUTO unconditionally silently dropped an
  // explicit decimal/scientific/power choice on the inset (sweep 140).
  const insetFormat = (fmt: GraphOptions["xNumberFormat"]) => {
    const exponentformat = numberExponentformat(fmt);
    return exponentformat ? { exponentformat } : { tickformat: numberTickformat(fmt) ?? AUTO_TICKFORMAT };
  };
  fig.layout[xAxis.key] = {
    ...axisChrome(options),
    ...insetFormat(options.xNumberFormat),
    domain: inset.xDomain,
    anchor: yAxis.id,
    range: [inset.xMin, inset.xMax],
    autorange: false,
    bgcolor,
    zeroline: false,
  };
  fig.layout[yAxis.key] = {
    ...axisChrome(options),
    ...insetFormat(options.yNumberFormat),
    domain: inset.yDomain,
    anchor: xAxis.id,
    range: [inset.yMin, inset.yMax],
    autorange: false,
    bgcolor,
    zeroline: false,
  };
  fig.data = [...fig.data, ...copies];
  return fig;
}
