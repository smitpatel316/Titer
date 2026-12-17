// Axis breaks (B17 — Prism's Format Axes "Gaps and Direction": Two/Three
// segments, three break styles, per-segment ranges, gap length as % of
// axis). Titer renders with Plotly, which has no axis-break support, so a
// break is drawn by compressing the axis: each segment's data range maps
// onto its share of the display axis [0, 1] (lengths proportional to the
// segments' data spans, so one scale holds across the break), the gaps
// between segments take `gapPercent`% of the axis, and the break is marked
// with a mask band (in the plot's background colour, above the traces, so
// nothing shows through the gap) plus glyphs on the spines. Points that
// fall in an omitted range are hidden (Prism hides them too — GraphPad FAQ
// 1150); bars are clamped to the nearest segment edge instead, so a bar
// reads up to the break.
//
// The transform is one pure post-pass over a built figure
// (`applyAxisBreaks`), applied after every overlay — in the graph view, in
// `buildGraphFigure` (the headless/MCP/script/figure-export path) and in
// `buildPanelFigure` (panel paint + match preview) — so every surface draws
// the same broken axis. It only touches linear numeric axes: a log axis, a
// category axis (type "category", or tickmode "array" from category/date
// ticks) and any axis a histogram/heatmap-style trace uses keep the
// whole-axis rendering, with the break stored but not drawn.

import type { AxisBreak, AxisBreakStyle, GraphOptions } from "../../store/types";
import type { GraphFigure } from ".";

/** The break mark's styles, in Prism's dropdown order. */
export const AXIS_BREAK_STYLES: readonly AxisBreakStyle[] = ["|", "/", "\\"];

/** The gap's length, as % of the axis, when none is set (Prism's "Length"). */
export const DEFAULT_AXIS_BREAK_GAP = 5;
/** The longest gap Prism's "% of axis" allows. */
export const MAX_AXIS_BREAK_GAP = 50;

/** The glyphs' colour — the axes' ink (see INK in plot-helpers). */
const BREAK_INK = "#111827";

/** A break as a file, a script or an MCP call spells it — or undefined
 *  when nothing usable is there. Lenient, like the file reader's other
 *  option readers: a segment count outside 2–3 is unusable, but a missing
 *  style, gap or range falls back to its default / blank (blank ends
 *  resolve from the axis limits or the plotted data at render time). */
export function sanitizeAxisBreak(value: unknown): AxisBreak | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const raw = value as Record<string, unknown>;
  const segments = raw.segments;
  if (segments !== 2 && segments !== 3) return undefined;
  const gap =
    typeof raw.gapPercent === "number" && Number.isFinite(raw.gapPercent)
      ? raw.gapPercent
      : DEFAULT_AXIS_BREAK_GAP;
  const ranges = Array.isArray(raw.ranges) ? raw.ranges : [];
  return {
    segments,
    style: raw.style === "/" || raw.style === "\\" ? raw.style : "|",
    gapPercent: Math.max(0, Math.min(MAX_AXIS_BREAK_GAP, gap)),
    ranges: Array.from({ length: segments }, (_, i) => {
      const r = ranges[i];
      if (!r || typeof r !== "object" || Array.isArray(r)) return {};
      const entry = r as Record<string, unknown>;
      const min = typeof entry.min === "number" && Number.isFinite(entry.min) ? entry.min : undefined;
      const max = typeof entry.max === "number" && Number.isFinite(entry.max) ? entry.max : undefined;
      const step =
        typeof entry.step === "number" && Number.isFinite(entry.step) && entry.step > 0 ? entry.step : undefined;
      if (min !== undefined && max !== undefined && min >= max) return {};
      return {
        ...(min !== undefined ? { min } : {}),
        ...(max !== undefined ? { max } : {}),
        ...(step !== undefined ? { step } : {}),
      };
    }),
  };
}

/** One segment with its ends settled. */
export interface ResolvedAxisSegment {
  min: number;
  max: number;
  step?: number;
}

/** A break with every segment's ends settled, ready to draw. */
export interface ResolvedAxisBreak {
  segments: ResolvedAxisSegment[];
  gapPercent: number;
  /** The axis's limits run high-to-low: the segments still resolve in
   *  ascending data order, but the display axis draws reversed
   *  (range [1, 0]) instead of dropping the break. */
  reversed?: boolean;
}

/** Settle a break's per-segment ranges: an explicit end wins; a missing
 *  outer end takes the axis's whole-axis limit, else the plotted data's
 *  extent; a missing inner end takes its neighbour's (the segments then
 *  touch); a run of missing inner ends splits the span they sit in evenly.
 *  A reversed axis (explicit limits high-to-low) still breaks: the
 *  segments settle in ascending data order and the result is flagged
 *  `reversed`, so the draw flips the display axis instead of dropping
 *  the break. A non-positive step is dropped (the ticks fall back to a
 *  nice step) — the Format panel stores raw numbers, so a negative step
 *  reaches here unsanitized. Null when the break can't be drawn: no data
 *  extent to fall back on, or the settled segments overlap / run
 *  backwards. */
export function resolveAxisBreak(
  brk: AxisBreak,
  outerMin: number | undefined,
  outerMax: number | undefined,
  step: number | undefined,
  dataMin: number | undefined,
  dataMax: number | undefined,
): ResolvedAxisBreak | null {
  // Structural guard for script-built breaks that bypassed the file/MCP
  // sanitizers: a missing ranges list settles from the axis limits and
  // the data (as blank ranges do), and a segment count other than 2 or
  // 3 draws no break — never a throw on the draw path.
  if (!brk || typeof brk !== "object") return null;
  const ranges = Array.isArray(brk.ranges) ? brk.ranges : [];
  const n = brk.segments;
  if (n !== 2 && n !== 3) return null;
  // A reversed axis (explicit limits high-to-low): settle the segments
  // in ascending data order and flag it, so the draw can flip the
  // display axis. The reversal is a property of the axis's limits, so
  // it holds even where an explicit segment range overrides an outer end.
  const reversed = outerMin !== undefined && outerMax !== undefined && outerMin > outerMax;
  const outerLo = reversed ? outerMax! : outerMin;
  const outerHi = reversed ? outerMin : outerMax;
  // The boundaries between segments, as single values except where the
  // script explicitly split one (both ends typed and different — the
  // segments then leave a data gap between them). An explicit end wins;
  // a missing outer end takes the axis's whole-axis limit, else the
  // plotted data's extent; a missing inner end takes its neighbour's
  // (the segments then touch); a run of missing inner ends splits the
  // span they sit in evenly. Null when the break can't be drawn: no data
  // extent to fall back on, or the settled segments overlap / run
  // backwards.
  type Boundary = { v?: number; lo?: number; hi?: number };
  const b: Boundary[] = [{ v: ranges[0]?.min ?? outerLo ?? dataMin }];
  for (let i = 1; i < n; i++) {
    const lo = ranges[i - 1]?.max;
    const hi = ranges[i]?.min;
    if (lo !== undefined && hi !== undefined) b.push(lo === hi ? { v: lo } : { lo, hi });
    else b.push({ v: lo ?? hi });
  }
  b.push({ v: ranges[n - 1]?.max ?? outerHi ?? dataMax });
  if (b[0].v === undefined || b[n].v === undefined) return null;
  // The top edge of the boundary below index i, and the bottom edge of
  // the boundary above it (a split boundary contributes its near edge).
  const topEdge = (i: number): number => {
    for (let j = i - 1; j >= 0; j--) {
      const bj = b[j];
      if (bj.v !== undefined) return bj.v;
      if (bj.hi !== undefined) return bj.hi;
    }
    return b[0].v!;
  };
  const bottomEdge = (i: number): number => {
    for (let j = i + 1; j < b.length; j++) {
      const bj = b[j];
      if (bj.v !== undefined) return bj.v;
      if (bj.lo !== undefined) return bj.lo;
    }
    return b[n].v!;
  };
  for (let i = 1; i < n; i++) {
    if (b[i].v !== undefined || b[i].lo !== undefined) continue;
    let j = i + 1;
    while (j < n && b[j].v === undefined && b[j].lo === undefined) j++;
    const lo = topEdge(i);
    const hi = bottomEdge(j - 1);
    const run = j - i + 1;
    for (let k = i; k < j; k++) b[k] = { v: lo + ((hi - lo) * (k - i + 1)) / run };
    i = j - 1;
  }
  const segments: ResolvedAxisSegment[] = [];
  for (let i = 0; i < n; i++) {
    const min = i === 0 ? b[0].v! : (b[i].hi ?? b[i].v!);
    const max = i === n - 1 ? b[n].v! : (b[i + 1].lo ?? b[i + 1].v!);
    if (!(min < max)) return null;
    if (i > 0 && segments[i - 1].max > min) return null;
    // A non-positive step (the Format panel stores raw numbers, so a
    // negative, zero or non-finite step reaches here unsanitized) would
    // loop the tick grid forever or flood it: drop it and let the ticks
    // fall back to a nice step for the segment.
    const rawStep = ranges[i]?.step ?? step;
    const segStep = rawStep !== undefined && Number.isFinite(rawStep) && rawStep > 0 ? rawStep : undefined;
    segments.push({ min, max, ...(segStep !== undefined ? { step: segStep } : {}) });
  }
  return { segments, gapPercent: brk.gapPercent, ...(reversed ? { reversed: true } : {}) };
}

/** The display mapping for a resolved break: each segment's data range
 *  onto its share of [0, 1], gaps of `gapPercent`% split evenly between
 *  the breaks. `map` is null in an omitted range; `clamp` snaps a value
 *  to the nearest segment edge instead. `inverse` is the way back:
 *  display [0, 1] to data, a display in a gap snapping to its nearest
 *  edge (by display distance; a tie goes to the upper edge, as `clamp`
 *  does), outside [0, 1] clamping to the outer ends — so a pointer's
 *  display place always reads back as a data value. */
export interface AxisBreakDisplay {
  map: (v: number) => number | null;
  clamp: (v: number) => number;
  inverse: (d: number) => number;
  gaps: { start: number; end: number }[];
}

export function axisBreakDisplay(resolved: ResolvedAxisBreak): AxisBreakDisplay {
  const spans = resolved.segments.map((s) => s.max - s.min);
  const total = spans.reduce((a, b) => a + b, 0);
  const gap = Math.max(0, Math.min(MAX_AXIS_BREAK_GAP, resolved.gapPercent)) / 100;
  const gapEach = resolved.segments.length > 1 ? gap / (resolved.segments.length - 1) : 0;
  const starts: number[] = [];
  const ends: number[] = [];
  let at = 0;
  resolved.segments.forEach((_, i) => {
    const len = (1 - gap) * (spans[i] / total);
    starts.push(at);
    ends.push(at + len);
    at += len + gapEach;
  });
  const gaps = resolved.segments.slice(0, -1).map((_, i) => ({ start: ends[i], end: starts[i + 1] }));
  const map = (v: number): number | null => {
    for (let i = 0; i < resolved.segments.length; i++) {
      const s = resolved.segments[i];
      if (v >= s.min && v <= s.max) return starts[i] + ((v - s.min) / spans[i]) * (ends[i] - starts[i]);
    }
    return null;
  };
  const clamp = (v: number): number => {
    const mapped = map(v);
    if (mapped !== null) return mapped;
    if (v < resolved.segments[0].min) return 0;
    if (v > resolved.segments.at(-1)!.max) return 1;
    for (let i = 0; i < gaps.length; i++) {
      if (v > resolved.segments[i].max && v < resolved.segments[i + 1].min)
        return v - resolved.segments[i].max < resolved.segments[i + 1].min - v ? ends[i] : starts[i + 1];
    }
    return 0;
  };
  // The inverse of `map`: a display in a segment reads back as the data
  // value there (round-tripping `map` per segment); a display in a gap
  // snaps to its nearest edge, so a pointer over the mask band still
  // lands on a real data value; outside [0, 1] the outer ends. The
  // reversal of a reversed axis lives in the axis's range ([1, 0]),
  // not in the display coordinates, so the inverse needs no flag for it.
  const inverse = (d: number): number => {
    if (!Number.isFinite(d)) return NaN;
    if (d <= 0) return resolved.segments[0].min;
    if (d >= 1) return resolved.segments.at(-1)!.max;
    for (let i = 0; i < resolved.segments.length; i++) {
      if (d >= starts[i] && d <= ends[i])
        return resolved.segments[i].min + ((d - starts[i]) / (ends[i] - starts[i])) * spans[i];
    }
    for (let i = 0; i < gaps.length; i++) {
      if (d > gaps[i].start && d < gaps[i].end)
        return d - gaps[i].start < gaps[i].end - d ? resolved.segments[i].max : resolved.segments[i + 1].min;
    }
    return resolved.segments[0].min;
  };
  return { map, clamp, inverse, gaps };
}

/** The most ticks one segment's step grid may draw: past this the grid
 *  falls back to a nice step, so a tiny step over a wide span can never
 *  flood the axis (or hang the tab drawing ~1e11 ticks). */
const MAX_AXIS_BREAK_TICKS = 10000;

/** A "nice" step for a span (1/2/5 × 10^k), aiming at ~5 ticks. */
function niceStep(span: number): number {
  const raw = span / 5;
  const mag = 10 ** Math.floor(Math.log10(raw));
  for (const m of [1, 2, 5, 10]) if (m * mag >= raw) return m * mag;
  return 10 * mag;
}

/** One tick label: written out, never Plotly's SI suffixes ("0.1M" reads
 *  as molar) — the same rule as the axes' `exponentformat: "none"`. */
function tickLabel(v: number): string {
  return String(Number(v.toPrecision(6)));
}

/** The ticks of a broken axis, in display coordinates: each segment's step
 *  grid (its own step, else the axis's, else a nice step), plus each
 *  segment's ends, so every segment's extent reads on the axis. */
export function axisBreakTicks(resolved: ResolvedAxisBreak): { vals: number[]; text: string[] } {
  const display = axisBreakDisplay(resolved);
  const vals: number[] = [];
  const text: string[] = [];
  const seen = new Set<string>();
  const push = (v: number) => {
    const at = display.map(v);
    if (at === null) return;
    const key = `${at.toFixed(9)}|${tickLabel(v)}`;
    if (seen.has(key)) return;
    seen.add(key);
    vals.push(at);
    text.push(tickLabel(v));
  };
  for (const s of resolved.segments) {
    // A step that is not a positive finite number, or one so small its
    // grid would flood the axis (a 1e-9 step over a span of 100 is ~1e11
    // ticks), falls back to the nice step instead of hanging the draw.
    let step = s.step !== undefined && Number.isFinite(s.step) && s.step > 0 ? s.step : niceStep(s.max - s.min);
    if ((s.max - s.min) / step > MAX_AXIS_BREAK_TICKS) step = niceStep(s.max - s.min);
    const first = Math.ceil((s.min - 1e-9) / step) * step;
    for (let v = first; v <= s.max + 1e-9; v += step) push(Number(v.toPrecision(12)));
    push(s.min);
    push(s.max);
  }
  const order = vals.map((_, i) => i).sort((a, b) => vals[a] - vals[b]);
  return { vals: order.map((i) => vals[i]), text: order.map((i) => text[i]) };
}

/** Whether the Format panel offers a break control for an axis of this
 *  kind: a numeric value axis only — a categorical axis takes none (Prism
 *  offers no control there; "It is not possible to change the range of
 *  this axis"), and a date axis's ticks are dates, not numbers. The panel
 *  passes the kind it already resolved (`axisKind`); the right Y axis is a
 *  value axis by construction, so it takes the same test. */
export function axisBreakOffered(
  kind: "scale" | "range" | "labels" | undefined,
  opts: { dateAxis?: boolean } = {},
): boolean {
  return kind === "scale" && !opts.dateAxis;
}

// ── The figure transform ─────────────────────────────────────────────

/** The trace kinds the transform remaps: points, bars and the
 *  distribution plots (a monotone map keeps their quartiles exact — only
 *  values in an omitted range drop out). Anything else with axis data —
 *  a histogram (Plotly bins its raw values), a heatmap, a contour — keeps
 *  the axis whole instead of drawing a wrong break. */
const REMAPPABLE_TRACE_TYPES = new Set(["scatter", "scattergl", "bar", "box", "violin"]);

type Trace = {
  type?: string;
  x?: unknown;
  y?: unknown;
  xaxis?: string;
  yaxis?: string;
  base?: unknown;
  width?: unknown;
  error_x?: { array?: unknown; arrayminus?: unknown };
  error_y?: { array?: unknown; arrayminus?: unknown };
  [key: string]: unknown;
};

type AxisValues = (number | null | string)[];

/** A trace's values on `axis`: null when it draws nothing there. */
function traceValues(trace: Trace, axis: "x" | "y"): AxisValues | null {
  const v = axis === "x" ? trace.x : trace.y;
  return Array.isArray(v) ? (v as AxisValues) : null;
}

/** Whether a trace uses the physical axis `key` ("x", "y", "y2"). */
function traceUsesAxis(trace: Trace, axis: "x" | "y", key: "x" | "y" | "y2"): boolean {
  if (axis === "x") return (trace.xaxis ?? "x") === "x";
  return key === "y2" ? trace.yaxis === "y2" : (trace.yaxis ?? "y") === "y";
}

/** An error bar's arrays, remapped through the display map: `array` is
 *  the upper side, `arrayminus` the lower. Each tip (value ± error) maps
 *  to its display place, clipped at the segment's edge when the bar
 *  crosses the gap; a point in the gap draws no bar. An array shared by
 *  two traces remaps once (`seen`): the second pass would read display
 *  errors as data errors (sweep 121 M1). */
function remapError(
  error: { array?: unknown; arrayminus?: unknown } | undefined,
  values: AxisValues,
  segments: ResolvedAxisSegment[],
  display: AxisBreakDisplay,
  seen: Set<unknown[]>,
): void {
  if (!error) return;
  const remap = (arr: unknown, plus: boolean) => {
    if (!Array.isArray(arr) || seen.has(arr)) return;
    seen.add(arr);
    for (let i = 0; i < arr.length; i++) {
      const v = values[i];
      const e = arr[i];
      if (typeof v !== "number" || typeof e !== "number" || !Number.isFinite(e) || e === 0) {
        arr[i] = 0;
        continue;
      }
      const at = display.map(v);
      if (at === null) {
        arr[i] = 0;
        continue;
      }
      const seg = segments.find((s) => v >= s.min && v <= s.max)!;
      const tip = plus ? Math.min(v + e, seg.max) : Math.max(v - e, seg.min);
      arr[i] = Math.abs(display.map(tip)! - at);
    }
  };
  remap(error.array, true);
  remap(error.arrayminus, false);
}

/** The mask band + glyphs for one gap, on the physical axis `axis`
 *  ("x": the gap runs vertically across the plot; "y": horizontally).
 *  The glyphs sit on the spines, in the break's style: "|" runs across
 *  the axis line at the gap's edges, "/" and "\" slash across it. A
 *  secondary-axis ("y2") break anchors its band and glyphs to y2 — the
 *  primary axis's data coordinates would place the band at the plot's
 *  foot — and its glyphs sit on the right spine only, the left spine
 *  being the primary axis's. */
function breakShapes(
  axis: "x" | "y",
  gap: { start: number; end: number },
  style: AxisBreakStyle,
  background: string,
  width: number,
  ref: "y" | "y2" = "y",
): Record<string, unknown>[] {
  const line = { color: BREAK_INK, width: Math.max(width, 1) };
  const shapes: Record<string, unknown>[] = [];
  if (axis === "y") {
    shapes.push({
      type: "rect",
      xref: "paper",
      yref: ref,
      x0: 0,
      x1: 1,
      y0: gap.start,
      y1: gap.end,
      fillcolor: background,
      line: { width: 0 },
      layer: "above",
    });
    const tick = 0.008; // ~5 px across the spine, in paper units
    for (const spine of ref === "y2" ? [1] : [0, 1]) {
      if (style === "|") {
        for (const y of [gap.start, gap.end])
          shapes.push({ type: "line", xref: "paper", yref: ref, x0: spine - tick, y0: y, x1: spine + tick, y1: y, line });
      } else if (style === "/") {
        shapes.push({ type: "line", xref: "paper", yref: ref, x0: spine - tick, y0: gap.start, x1: spine + tick, y1: gap.end, line });
      } else {
        shapes.push({ type: "line", xref: "paper", yref: ref, x0: spine - tick, y0: gap.end, x1: spine + tick, y1: gap.start, line });
      }
    }
  } else {
    shapes.push({
      type: "rect",
      xref: "x",
      yref: "paper",
      x0: gap.start,
      x1: gap.end,
      y0: 0,
      y1: 1,
      fillcolor: background,
      line: { width: 0 },
      layer: "above",
    });
    const tick = 0.02; // ~10 px across the spine, in paper units
    for (const spine of [0, 1]) {
      if (style === "|") {
        for (const x of [gap.start, gap.end])
          shapes.push({ type: "line", xref: "x", yref: "paper", x0: x, y0: spine - tick, x1: x, y1: spine + tick, line });
      } else if (style === "/") {
        shapes.push({ type: "line", xref: "x", yref: "paper", x0: gap.start, y0: spine - tick, x1: gap.end, y1: spine + tick, line });
      } else {
        shapes.push({ type: "line", xref: "x", yref: "paper", x0: gap.start, y0: spine + tick, x1: gap.end, y1: spine - tick, line });
      }
    }
  }
  return shapes;
}

/** The display map (with its inverse) for each physical axis that drew
 *  a break — keyed by the physical axis, so the view hands them straight
 *  to the pixel/value conversions, which work in physical coordinates.
 *  A horizontal graph's swap lives here: physical X carries the logical
 *  Y break (and physical Y the logical X), so the map on "x" is the
 *  logical Y break's, and no caller swaps. */
export type AxisBreakDisplays = { x?: AxisBreakDisplay; y?: AxisBreakDisplay; y2?: AxisBreakDisplay };

/** Which logical axes got a break drawn, and the display maps for the
 *  physical axes that drew one — the view keeps the maps to convert
 *  pointer places back to data (text, drawings, brackets), and the
 *  headless paths ignore them. */
export interface AppliedAxisBreaks {
  x: boolean;
  y: boolean;
  y2: boolean;
  displays: AxisBreakDisplays;
}

/** Draw each configured break on a built figure, in place (like
 *  `applyNumberFormats`): the traces' values remap onto the compressed
 *  display axis, the axis takes the segments' ticks, and the mask +
 *  glyphs mark the gaps. `horizontal` maps the logical axes onto the
 *  physical ones (a horizontal bar's value axis is its logical Y, drawn
 *  across). A break that can't be drawn — log scale, category/date axis,
 *  an unsupported trace on the axis, unresolvable ranges — leaves that
 *  axis whole. Returns which logical axes drew, and the display maps
 *  (with inverses) for the physical axes that did. */
export function applyAxisBreaks(
  fig: GraphFigure,
  options: GraphOptions,
  horizontal = false,
): AppliedAxisBreaks {
  const applied: AppliedAxisBreaks = { x: false, y: false, y2: false, displays: {} };
  const layout = fig.layout;
  const background =
    (typeof layout.plot_bgcolor === "string" && layout.plot_bgcolor) ||
    (typeof layout.paper_bgcolor === "string" && layout.paper_bgcolor) ||
    "#ffffff";
  const traces = fig.data as Trace[];
  // Logical → physical: horizontal bars draw their value axis (logical Y)
  // across, and their rows (logical X) up.
  const physical: { key: "x" | "y" | "y2"; logical: "x" | "y" | "y2"; axis: "x" | "y" }[] = [
    { key: "x", logical: horizontal ? "y" : "x", axis: "x" },
    { key: "y", logical: horizontal ? "x" : "y", axis: "y" },
    { key: "y2", logical: "y2", axis: "y" },
  ];
  for (const { key, logical, axis } of physical) {
    const brk = options[`${logical}Break` as const];
    if (!brk) continue;
    if (options[`${logical}Scale` as const] !== "linear") continue;
    const layoutKey = key === "x" ? "xaxis" : key === "y" ? "yaxis" : "yaxis2";
    const axisLayout = layout[layoutKey];
    if (!axisLayout || typeof axisLayout !== "object") continue;
    const axisObj = axisLayout as Record<string, unknown>;
    if (axisObj.type === "log" || axisObj.type === "category") continue;
    // A tickmode of "array" means category positions, date ticks or log
    // powers — none of them a plain numeric axis to break.
    if (axisObj.tickmode === "array") continue;
    const mine = traces.filter((t) => traceUsesAxis(t, axis, key));
    // A trace the transform can't remap keeps the axis whole.
    let blocked = false;
    let dataMin = Infinity;
    let dataMax = -Infinity;
    for (const t of mine) {
      const values = traceValues(t, axis);
      if (!values) continue;
      if (t.type !== undefined && !REMAPPABLE_TRACE_TYPES.has(t.type)) {
        blocked = true;
        break;
      }
      for (const v of values) {
        if (typeof v === "string") {
          blocked = true;
          break;
        }
        if (typeof v === "number" && Number.isFinite(v)) {
          if (v < dataMin) dataMin = v;
          if (v > dataMax) dataMax = v;
        }
      }
      if (blocked) break;
    }
    if (blocked || dataMin === Infinity) continue;
    const resolved = resolveAxisBreak(
      brk,
      options[`${logical}Min` as const],
      options[`${logical}Max` as const],
      options[`${logical}Step` as const],
      dataMin,
      dataMax,
    );
    if (!resolved) continue;
    // Seq 406: the reverse toggle XORs with high-to-low limits. Segments
    // stay in ascending data order; the flag only flips the display range
    // set below ([1, 0]), so glyphs and ticks follow the same display map.
    if (options[`${logical}Reversed` as const]) {
      if (resolved.reversed) delete resolved.reversed;
      else resolved.reversed = true;
    }
    const display = axisBreakDisplay(resolved);
    applied.displays[key] = display;
    const ticks = axisBreakTicks(resolved);
    // The display/data ratio per segment, for scaling a bar's explicit
    // data-unit width (an unset width is Plotly's own, from the remapped
    // positions, and needs nothing).
    const ratioAt = (v: number): number => {
      for (let i = 0; i < resolved.segments.length; i++) {
        const s = resolved.segments[i];
        if (v >= s.min && v <= s.max) return (display.map(s.max)! - display.map(s.min)!) / (s.max - s.min);
      }
      return 1;
    };
    // Value arrays remap in place, so an array two traces share (a caps
    // twin's other axis, a dense line and its carrier before they copied)
    // must remap once: the second pass would read display coordinates
    // 0–1 as data and null the shared array (sweep 121 M1). The first
    // trace's snapshot stays the data the later traces' error bars and
    // bar widths read.
    const seenValues = new Map<AxisValues, AxisValues>();
    const seenErrors = new Set<unknown[]>();
    for (const t of mine) {
      const values = traceValues(t, axis);
      if (!values) continue;
      const already = seenValues.has(values);
      const orig = seenValues.get(values) ?? [...values];
      if (!already) seenValues.set(values, orig);
      const bar = t.type === "bar";
      if (axis === "x") remapError(t.error_x, orig, resolved.segments, display, seenErrors);
      else remapError(t.error_y, orig, resolved.segments, display, seenErrors);
      if (!already)
        for (let i = 0; i < values.length; i++) {
          const v = values[i];
          if (typeof v !== "number") continue;
          const mapped = display.map(v);
          values[i] = mapped === null ? (bar ? display.clamp(v) : null) : mapped;
        }
      if (bar) {
        // A bar's width is measured along its category axis and its base
        // along its value axis — so a break scales the width only when it
        // falls on the category axis, and clamps the base only when it
        // falls on the value axis (a horizontal bar swaps the two).
        const horizontalBar = t.orientation === "h";
        const widthOnBrokenAxis = (axis === "x") !== horizontalBar;
        const baseOnBrokenAxis = (axis === "y") !== horizontalBar;
        if (widthOnBrokenAxis) {
          // A bar's explicit width is in data units: scale it per bar by
          // its segment's ratio (a scalar becomes one width per bar).
          if (typeof t.width === "number")
            t.width = orig.map((v) => (typeof v === "number" ? (t.width as number) * ratioAt(v) : t.width));
          else if (Array.isArray(t.width))
            t.width = (t.width as unknown[]).map((w, i) =>
              typeof w === "number" && typeof orig[i] === "number" ? w * ratioAt(orig[i] as number) : w,
            );
        }
        // A bar's base defaults to data 0 — which need not sit below the
        // first segment (all-negative segments, or a break straddling
        // zero, put 0 in the gap or above every segment): clamp it
        // through the display map, so the bar starts at 0's display
        // place instead of the first segment's foot.
        if (baseOnBrokenAxis) t.base = display.clamp(typeof t.base === "number" ? t.base : 0);
      }
    }
    // A decimated trace's stored full copy (`meta.denseFullPoints`, the
    // screen cap's and the bubble plot's export restore) is in data units,
    // but this axis now spans the normalized [0, 1]: remap the copy with
    // the same display map, once per shared object, or the export would
    // plot data coordinates on the broken axis. The copy's arrays are its
    // own (copied at densify time), and inset copies filtered from it
    // before this pass hold theirs, so neither disturbs the other.
    const seenFull = new Set<object>();
    for (const t of mine) {
      const full = (t.meta as { denseFullPoints?: unknown } | undefined)?.denseFullPoints as
        | Trace
        | undefined;
      if (!full || typeof full !== "object" || seenFull.has(full)) continue;
      seenFull.add(full);
      if (!traceUsesAxis(full, axis, key)) continue;
      const values = traceValues(full, axis);
      if (!values) continue;
      const orig = [...values];
      if (axis === "x") remapError(full.error_x, orig, resolved.segments, display, new Set());
      else remapError(full.error_y, orig, resolved.segments, display, new Set());
      for (let i = 0; i < values.length; i++) {
        const v = values[i];
        if (typeof v !== "number") continue;
        const mapped = display.map(v);
        values[i] = mapped === null ? null : mapped;
      }
    }
    // Shapes and annotations anchored to this axis remap with it (paper
    // ones don't move; a freehand path keeps its own points).
    const want = key === "x" ? "x" : key === "y" ? "y" : "y2";
    for (const shape of (layout.shapes as Record<string, unknown>[] | undefined) ?? []) {
      if (!shape || typeof shape !== "object") continue;
      if ((axis === "x" ? shape.xref : shape.yref) !== want) continue;
      for (const k of axis === "x" ? ["x0", "x1"] : ["y0", "y1"]) {
        if (typeof shape[k] === "number") shape[k] = display.clamp(shape[k] as number);
      }
    }
    for (const ann of (layout.annotations as Record<string, unknown>[] | undefined) ?? []) {
      if (!ann || typeof ann !== "object") continue;
      if ((axis === "x" ? ann.xref : ann.yref) !== want) continue;
      const k = axis === "x" ? "x" : "y";
      if (typeof ann[k] === "number") ann[k] = display.clamp(ann[k] as number);
    }
    axisObj.range = resolved.reversed ? [1, 0] : [0, 1];
    axisObj.autorange = false;
    delete axisObj.autorangeoptions;
    delete axisObj.dtick;
    delete axisObj.tick0;
    axisObj.type = "linear";
    axisObj.tickmode = "array";
    axisObj.tickvals = ticks.vals;
    axisObj.ticktext = ticks.text;
    layout.shapes = [
      ...((layout.shapes as unknown[]) ?? []),
      ...display.gaps.flatMap((g) => breakShapes(axis, g, brk.style, background, options.axisWidth, key === "y2" ? "y2" : "y")),
    ];
    applied[logical] = true;
  }
  return applied;
}
