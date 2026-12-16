// Frame, spines, origin, Y-title placement, category ticks and row-title
// labels (seq 408–414): one post-build pass over a graph's figure, like
// `applyScaleBars`/`applyAdditionalTicks` in plot-helpers, applied in the
// graph view and in `buildBaseFigure` (so exports show what the screen
// shows), before the axis breaks — a broken axis remaps the origin lines
// with the data and owns its own ticks, so the frame pass never fights it.
//
// Composition, stated once: page colours replace the background choice;
// the frame sets spine mirroring/visibility; per-spine colour/width
// overrides the shared axis look; origin lines draw in the crossed
// spine's resolved look on numeric linear axes only; a relocated Y title
// replaces the axis title with a placed annotation; category thinning
// and rotation touch listed (category) ticks only, and the draw-time
// `fitLabels` may still thin crowded labels further; row-title labels
// replace a numeric X axis's ticks where the X positions come from the
// table's rows. Every field omitted: the figure is untouched.
import { clamp, GRAPH_LIMITS, type GraphOptions } from "../../store/types";
import { num } from "../../lib/format";
import { INK, isSemanticCategoryAxis } from "./plot-helpers";
import type { GraphFigure } from ".";

export interface AxisFrameContext {
  /** Horizontal graphs keep their value settings in the y keys (see
   *  `applyNumberFormats`): the spine/origin fields follow that swap. */
  horizontal?: boolean;
  /** The table's row titles, in row order (seq 408). */
  rowTitles?: (string | null)[];
  /** The X column's value per row, in row order (seq 408). */
  rowXs?: (number | null)[];
  /** The X axis drew date/elapsed labels (`applyDateAxis`): its listed
   *  ticks are dates, not categories or row positions, so the category
   *  thinning and row-title labelling leave them alone. */
  dateX?: boolean;
}

type AxisLayout = Record<string, unknown> & {
  type?: string;
  tickmode?: string;
  tickvals?: unknown[];
  ticktext?: unknown[];
  title?: Record<string, unknown>;
};

const axisOf = (fig: GraphFigure, key: string): AxisLayout | undefined => {
  const axis = (fig.layout as Record<string, unknown>)[key];
  return axis && typeof axis === "object" && !Array.isArray(axis) ? (axis as AxisLayout) : undefined;
};

const finite = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v);

/** A spine's resolved look (seq 411) for one logical axis. */
function spineLook(options: GraphOptions, axis: "x" | "y" | "y2"): { color: string; width: number } {
  const colorKey = `${axis}SpineColor` as const;
  const widthKey = `${axis}SpineWidth` as const;
  const width = options[widthKey];
  return {
    color: options[colorKey] ?? INK,
    width: finite(width) ? clamp(width, GRAPH_LIMITS[widthKey]) : options.axisWidth,
  };
}

/** The frame's axes as [layout key, logical axis] pairs, honouring the
 *  horizontal swap (a horizontal graph's logical Y settings draw on the
 *  physical X axis). */
function physicalAxes(horizontal: boolean): [string, "x" | "y" | "y2"][] {
  return horizontal
    ? [
        ["xaxis", "y"],
        ["yaxis", "x"],
        ["yaxis2", "y2"],
      ]
    : [
        ["xaxis", "x"],
        ["yaxis", "y"],
        ["yaxis2", "y2"],
      ];
}

/** Seq 408: a numeric X axis labelled by its rows' titles. Each distinct
 *  X value (in row order) becomes a listed tick carrying the first row
 *  with that value's title — or the number itself when the row is
 *  untitled. Log, date, category and broken X axes keep their ticks. */
function applyRowTitleLabels(fig: GraphFigure, options: GraphOptions, ctx: AxisFrameContext): void {
  if (!options.xRowTitleLabels || ctx.horizontal) return;
  const { rowTitles, rowXs } = ctx;
  if (!rowTitles?.length || !rowXs?.length) return;
  const axis = axisOf(fig, "xaxis");
  if (ctx.dateX) return; // date/elapsed labels stand (their axis type stays linear)
  if (!axis || axis.type === "log" || axis.type === "category" || axis.type === "date") return;
  if (isSemanticCategoryAxis(axis)) return;
  if (options.xBreak) return; // the break owns this axis's ticks
  if (options.xTicks?.length) return; // user-added ticks (seq 402) win over row titles
  const tickvals: number[] = [];
  const ticktext: string[] = [];
  const seen = new Set<number>();
  for (let i = 0; i < rowXs.length; i++) {
    const x = rowXs[i];
    if (!finite(x) || seen.has(x)) continue;
    // A row with no data in any Y set still names its X tick: the title
    // comes from the row order the X column was read in, aligned here.
    seen.add(x);
    tickvals.push(x);
    ticktext.push(rowTitles[i]?.trim() ? rowTitles[i]!.trim() : num(x));
  }
  if (!tickvals.length) return;
  axis.tickmode = "array";
  axis.tickvals = tickvals;
  axis.ticktext = ticktext;
  delete axis.dtick;
  delete axis.tick0;
  delete axis.tickformat;
}

/** Seq 414: category tick thinning and rotation, on axes whose ticks are
 *  listed with text labels (categories' positions). Log power axes keep
 *  their powers whatever is set. */
function applyCategoryTicks(fig: GraphFigure, options: GraphOptions, ctx: AxisFrameContext): void {
  const skip = finite(options.catTickSkip) ? Math.max(1, Math.floor(clamp(options.catTickSkip, GRAPH_LIMITS.catTickSkip))) : 1;
  const rotate = finite(options.catTickRotate) ? clamp(options.catTickRotate, GRAPH_LIMITS.catTickRotate) : undefined;
  if (skip <= 1 && rotate === undefined) return;
  for (const key of ["xaxis", "yaxis", "yaxis2"]) {
    if (ctx.dateX && key === "xaxis") continue;
    const axis = axisOf(fig, key);
    if (!axis || axis.type === "log") continue;
    // Category labels only: a numeric axis's hand-listed ticks (ticktext
    // equal to their values) keep every tick the user listed.
    if (!isSemanticCategoryAxis(axis)) continue;
    if (axis.tickmode !== "array" || !Array.isArray(axis.ticktext) || !axis.ticktext.every((t) => typeof t === "string")) continue;
    if (skip > 1 && Array.isArray(axis.tickvals)) {
      const kept = axis.tickvals.filter((_, i) => i % skip === 0);
      axis.tickvals = kept;
      axis.ticktext = (axis.ticktext as string[]).filter((_, i) => i % skip === 0);
    }
    if (rotate !== undefined) {
      axis.tickangle = rotate;
      delete axis.autotickangles;
    }
  }
}

/** Seq 412: a Y title placed along its axis and/or turned. The default
 *  placement (centred, −90°) keeps the axis title exactly as built; any
 *  other setting replaces it with an annotation at that height, turned
 *  to the angle.
 *
 *  Placement (plane5 lane B, from the frame visual proof): the title is
 *  measured (a conservative text estimate: 0.6em per character of the
 *  tag-stripped title) and kept **inside the sheet**. Its centre sits just
 *  inside the figure edge, left of the tick labels, and along the axis it
 *  is shifted in from the ends far enough that the turned text never runs
 *  off the top/bottom (or, turned horizontal, off the left) — the first
 *  version centred it 56px outside the edge, so at location 0/1 the title
 *  clipped exactly as the proof's screenshots showed. A title taller
 *  than the sheet itself centres on the sheet (nothing can keep it whole;
 *  that is the honest remainder, and the panel says the title is kept
 *  inside). The margin reserves the title strip plus tick-label room. */
function applyYTitlePlacement(fig: GraphFigure, options: GraphOptions, horizontal: boolean): void {
  const location = finite(options.yTitleLocation) ? clamp(options.yTitleLocation, GRAPH_LIMITS.yTitleLocation) : undefined;
  const rotation = finite(options.yTitleRotation) ? clamp(options.yTitleRotation, GRAPH_LIMITS.yTitleRotation) : undefined;
  if ((location === undefined || location === 0.5) && (rotation === undefined || rotation === -90)) return;
  // A hidden axis takes no relocated title: the visibility pass clears
  // the axis title, so placing it here would resurrect the text as an
  // annotation on an axis the user hid (this pass runs before the
  // visibility reapply in the full builder and the graph view). The
  // relocated title is the logical Y title on either orientation (a
  // horizontal graph draws it on the physical X axis).
  if (options.yHidden) return;
  // Horizontal graphs draw their logical Y on the physical X axis: the
  // "Y title" there is the X axis's title, placed along it the same way.
  const axis = axisOf(fig, horizontal ? "xaxis" : "yaxis");
  const title = axis?.title;
  const text = title?.text;
  if (!axis || typeof text !== "string" || !text) return;
  const font = (title.font as Record<string, unknown> | undefined) ?? (fig.layout.font as Record<string, unknown> | undefined);
  delete axis.title;
  const angle = rotation ?? -90;
  const fontSize = typeof font?.size === "number" && Number.isFinite(font.size) ? font.size : options.fontSize;
  const plain = text.replace(/<[^>]*>/g, "");
  const textW = plain.length * fontSize * 0.6;
  const textH = fontSize * 1.25;
  const rad = (angle * Math.PI) / 180;
  const sin = Math.abs(Math.sin(rad));
  const cos = Math.abs(Math.cos(rad));
  const halfW = (textW * cos + textH * sin) / 2;
  const halfH = (textW * sin + textH * cos) / 2;
  const W = Math.max(options.width, 1);
  const H = Math.max(options.height, 1);
  const GAP = 4;
  /** `v` kept inside [lo, hi]; a span narrower than the text centres it. */
  const inside = (v: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : Math.min(Math.max(v, lo), hi));
  const along = location ?? 0.5;
  // Paper coordinates span the plot area, not the figure (sweep 129
  // M11): paper 0 is the plot's left/bottom edge, inside the margins.
  // The title's centre is placed in figure px — just inside the edge,
  // left of (or below) the tick labels — and converted through the
  // final margins, so it lands in the reserved strip instead of inside
  // the plot. Along the axis, `location` is a fraction of the plot
  // (paper) span, clamped so the turned text stays on the sheet.
  const margin = (fig.layout.margin as Record<string, unknown> | undefined) ?? {};
  const side = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
  // Reserve capped at three quarters of the sheet (plane6 lane G): an
  // oversized title must not leave Plotly a negative-width plot area.
  const marginL = horizontal
    ? side(margin.l, 16)
    : Math.min(
        Math.max(side(margin.l, 16), Math.ceil(2 * halfW + GAP + 48)),
        Math.max(44, Math.floor(W * 0.75)),
      );
  const marginB = horizontal
    ? Math.min(
        Math.max(side(margin.b, 16), Math.ceil(2 * halfH + GAP + 48)),
        Math.max(44, Math.floor(H * 0.75)),
      )
    : side(margin.b, 16);
  const plotW = Math.max(W - marginL - side(margin.r, 16), 1);
  const plotH = Math.max(H - marginB - side(margin.t, options.title ? 44 : 16), 1);
  // Plotly's textangle runs counter-clockwise; the option's rotation is
  // clockwise from horizontal (−90 reads bottom-to-top, as an axis
  // title does), so it negates (sweep 129 M10) — the same convention
  // the significance overlay's vertical-up (textangle 90) and the
  // drawing-object export already use.
  const textangle = -angle || 0;
  const annotations = (Array.isArray(fig.layout.annotations) ? (fig.layout.annotations as unknown[]) : []).slice();
  if (horizontal) {
    annotations.push({
      xref: "paper",
      yref: "paper",
      x: inside(along, (halfW + GAP - marginL) / plotW, (W - halfW - GAP - marginL) / plotW),
      // Just inside the bottom edge, below the tick labels — clamped
      // across the sheet too, so an oversized title centres instead
      // of sitting off-sheet (plane6 lane G).
      y: (inside(halfH + GAP, halfH + GAP, H - halfH - GAP) - marginB) / plotH,
      text,
      textangle,
      showarrow: false,
      xanchor: "middle",
      yanchor: "middle",
      // Named so click-to-select recognizes the relocated axis title.
      name: "x-title",
      ...(font ? { font } : {}),
    });
  } else {
    annotations.push({
      xref: "paper",
      yref: "paper",
      // Just inside the left edge, left of the tick labels — clamped
      // across the sheet too (plane6 lane G).
      x: (inside(halfW + GAP, halfW + GAP, W - halfW - GAP) - marginL) / plotW,
      y: inside(along, (halfH + GAP - marginB) / plotH, (H - halfH - GAP - marginB) / plotH),
      text,
      textangle,
      showarrow: false,
      xanchor: "middle",
      yanchor: "middle",
      // Named so click-to-select recognizes the relocated axis title.
      name: "y-title",
      ...(font ? { font } : {}),
    });
  }
  fig.layout.annotations = annotations;
  // Reserve the title strip plus room for the tick labels beside it.
  fig.layout.margin = horizontal ? { ...margin, b: marginB } : { ...margin, l: marginL };
}

/** Seq 410: the crossing lines where the axes meet, in data units. The
 *  line at `xOrigin` stands where the Y axis crosses it (the Y spine's
 *  look) and the one at `yOrigin` where the X axis crosses it (the X
 *  spine's), spanning the plot. On a horizontal graph the logical axes
 *  swap physical sides — logical Y values run along the physical X
 *  axis — so the lines transpose with them (sweep 129 M3: the old code
 *  emitted xref "y" / yref "x", which Plotly does not accept, with the
 *  geometry untransposed). Numeric linear axes only — a log axis has
 *  no 0 to cross at and a category axis no values. */
function applyOrigins(fig: GraphFigure, options: GraphOptions, horizontal: boolean): void {
  const shapes: Record<string, unknown>[] = [];
  const xAxis = axisOf(fig, horizontal ? "yaxis" : "xaxis");
  const yAxis = axisOf(fig, horizontal ? "xaxis" : "yaxis");
  const xLook = spineLook(options, "x");
  const yLook = spineLook(options, "y");
  // An existing, semantically numeric axis: a missing axis, a log or
  // date axis, and a category axis in numeric dress (listed positions
  // with category labels, type unset) take no origin lines.
  const numeric = (axis: AxisLayout | undefined) =>
    axis !== undefined &&
    axis.type !== "log" &&
    axis.type !== "date" &&
    !isSemanticCategoryAxis(axis);
  if (finite(options.xOrigin) && numeric(xAxis)) {
    shapes.push(
      horizontal
        ? {
            type: "line",
            xref: "paper",
            yref: "y",
            x0: 0,
            x1: 1,
            y0: options.xOrigin,
            y1: options.xOrigin,
            line: { color: yLook.color, width: yLook.width },
            layer: "below",
          }
        : {
            type: "line",
            xref: "x",
            yref: "paper",
            x0: options.xOrigin,
            x1: options.xOrigin,
            y0: 0,
            y1: 1,
            line: { color: yLook.color, width: yLook.width },
            layer: "below",
          },
    );
  }
  if (finite(options.yOrigin) && numeric(yAxis)) {
    shapes.push(
      horizontal
        ? {
            type: "line",
            xref: "x",
            yref: "paper",
            x0: options.yOrigin,
            x1: options.yOrigin,
            y0: 0,
            y1: 1,
            line: { color: xLook.color, width: xLook.width },
            layer: "below",
          }
        : {
            type: "line",
            xref: "paper",
            yref: "y",
            x0: 0,
            x1: 1,
            y0: options.yOrigin,
            y1: options.yOrigin,
            line: { color: xLook.color, width: xLook.width },
            layer: "below",
          },
    );
  }
  if (!shapes.length) return;
  const existing = Array.isArray(fig.layout.shapes) ? (fig.layout.shapes as unknown[]) : [];
  fig.layout.shapes = [...existing, ...shapes];
}

/** Applies seq 408–412 and 414 to a built figure, in place. Builders
 *  return a fresh figure per draw, and the graph view already mutates it
 *  for overlays. */
export function applyAxisFrame(fig: GraphFigure, options: GraphOptions, ctx: AxisFrameContext = {}): void {
  const layout = fig.layout as Record<string, unknown>;
  // Seq 409: custom page colours replace the background choice's colours.
  // An empty/invalid string never reaches here from the panel or the file
  // reader (both validate hex); a hand-built options object with one is
  // ignored rather than painted transparent by accident.
  const hex = (v: string | undefined) => (v && /^#[0-9a-f]{6}$/i.test(v) ? v : undefined);
  const paper = hex(options.paperColor);
  const plot = hex(options.plotColor);
  if (paper) layout.paper_bgcolor = paper;
  if (plot) layout.plot_bgcolor = plot;
  // Seq 409 frame + seq 411 spines, per physical axis.
  for (const [key, logical] of physicalAxes(!!ctx.horizontal)) {
    const axis = axisOf(fig, key);
    if (!axis) continue;
    if (options.frameStyle === "box") axis.mirror = true;
    else if (options.frameStyle === "none") axis.showline = false;
    else if (options.frameStyle === "open") delete axis.mirror;
    const look = spineLook(options, logical);
    if (options[`${logical}SpineColor`]) axis.linecolor = look.color;
    if (finite(options[`${logical}SpineWidth`])) axis.linewidth = look.width;
  }
  applyOrigins(fig, options, !!ctx.horizontal);
  applyYTitlePlacement(fig, options, !!ctx.horizontal);
  applyCategoryTicks(fig, options, ctx);
  applyRowTitleLabels(fig, options, ctx);
}

/** What the Graph Inspector (seq 413) resolves for the frame fields: the
 *  page colours and spine looks a graph actually draws with, defaults
 *  filled in. Pure, so the panel and the tests read the same values. */
export function resolvedFrameColors(options: GraphOptions): {
  paper: string;
  plot: string;
  frame: string;
  xSpine: string;
  ySpine: string;
  y2Spine: string;
  xSpineWidth: number;
  ySpineWidth: number;
  y2SpineWidth: number;
} {
  const background = options.background === "transparent" ? "rgba(0,0,0,0)" : "#ffffff";
  const hex = (v: string | undefined) => (v && /^#[0-9a-f]{6}$/i.test(v) ? v : undefined);
  const x = spineLook(options, "x");
  const y = spineLook(options, "y");
  const y2 = spineLook(options, "y2");
  return {
    paper: hex(options.paperColor) ?? background,
    plot: hex(options.plotColor) ?? background,
    frame: options.frameStyle ?? "open",
    xSpine: x.color,
    ySpine: y.color,
    y2Spine: y2.color,
    // The clamped widths the spines actually draw with (sweep 129 L10:
    // the inspector read the raw options, so an out-of-range file value
    // disagreed with the drawn spine).
    xSpineWidth: x.width,
    ySpineWidth: y.width,
    y2SpineWidth: y2.width,
  };
}
