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
import { INK } from "./plot-helpers";
import type { GraphFigure } from ".";

export interface AxisFrameContext {
  /** Horizontal graphs keep their value settings in the y keys (see
   *  `applyNumberFormats`): the spine/origin fields follow that swap. */
  horizontal?: boolean;
  /** The table's row titles, in row order (seq 408). */
  rowTitles?: (string | null)[];
  /** The X column's value per row, in row order (seq 408). */
  rowXs?: (number | null)[];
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
  if (!axis || axis.type === "log" || axis.type === "category" || axis.type === "date") return;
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
function applyCategoryTicks(fig: GraphFigure, options: GraphOptions): void {
  const skip = finite(options.catTickSkip) ? Math.max(1, Math.floor(clamp(options.catTickSkip, GRAPH_LIMITS.catTickSkip))) : 1;
  const rotate = finite(options.catTickRotate) ? clamp(options.catTickRotate, GRAPH_LIMITS.catTickRotate) : undefined;
  if (skip <= 1 && rotate === undefined) return;
  for (const key of ["xaxis", "yaxis", "yaxis2"]) {
    const axis = axisOf(fig, key);
    if (!axis || axis.type === "log") continue;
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
 *  to the angle. The annotation sits left of the tick labels; the axis
 *  keeps its standoff space. */
function applyYTitlePlacement(fig: GraphFigure, options: GraphOptions, horizontal: boolean): void {
  const location = finite(options.yTitleLocation) ? clamp(options.yTitleLocation, GRAPH_LIMITS.yTitleLocation) : undefined;
  const rotation = finite(options.yTitleRotation) ? clamp(options.yTitleRotation, GRAPH_LIMITS.yTitleRotation) : undefined;
  if ((location === undefined || location === 0.5) && (rotation === undefined || rotation === -90)) return;
  // Horizontal graphs draw their logical Y on the physical X axis: the
  // "Y title" there is the X axis's title, placed along it the same way.
  const axis = axisOf(fig, horizontal ? "xaxis" : "yaxis");
  const title = axis?.title;
  const text = title?.text;
  if (!axis || typeof text !== "string" || !text) return;
  const font = (title.font as Record<string, unknown> | undefined) ?? (fig.layout.font as Record<string, unknown> | undefined);
  delete axis.title;
  const annotations = (Array.isArray(fig.layout.annotations) ? (fig.layout.annotations as unknown[]) : []).slice();
  annotations.push({
    xref: "paper",
    yref: "paper",
    // Left of the tick labels: paper x is a fraction of the figure
    // width, so ~56px of a 640px graph (capped at a tenth of the
    // figure, so a small graph's title is near the edge, not off it).
    // The left margin is widened below so the rotated title is not
    // clipped at the edge.
    x: -Math.min(56 / Math.max(options.width, 1), 0.1),
    y: location ?? 0.5,
    ...(horizontal ? { x: location ?? 0.5, y: -Math.min(56 / Math.max(options.height, 1), 0.1) } : {}),
    text,
    textangle: rotation ?? -90,
    showarrow: false,
    xanchor: "middle",
    yanchor: "middle",
    ...(font ? { font } : {}),
  });
  fig.layout.annotations = annotations;
  const margin = (fig.layout.margin as Record<string, unknown> | undefined) ?? {};
  fig.layout.margin = horizontal
    ? { ...margin, b: Math.max(typeof margin.b === "number" ? margin.b : 0, 44) }
    : { ...margin, l: Math.max(typeof margin.l === "number" ? margin.l : 0, 44) };
}

/** Seq 410: the crossing lines where the axes meet, in data units. A
 *  vertical line at `xOrigin` (the Y spine's look) and a horizontal one
 *  at `yOrigin` (the X spine's), spanning the plot. Numeric linear axes
 *  only — a log axis has no 0 to cross at and a category axis no values. */
function applyOrigins(fig: GraphFigure, options: GraphOptions, horizontal: boolean): void {
  const shapes: Record<string, unknown>[] = [];
  const xAxis = axisOf(fig, horizontal ? "yaxis" : "xaxis");
  const yAxis = axisOf(fig, horizontal ? "xaxis" : "yaxis");
  const xLook = spineLook(options, horizontal ? "y" : "x");
  const yLook = spineLook(options, horizontal ? "x" : "y");
  if (finite(options.xOrigin) && xAxis?.type !== "log" && xAxis?.type !== "category" && xAxis?.type !== "date") {
    shapes.push({
      type: "line",
      xref: horizontal ? "y" : "x",
      yref: "paper",
      x0: options.xOrigin,
      x1: options.xOrigin,
      y0: 0,
      y1: 1,
      line: { color: yLook.color, width: yLook.width },
      layer: "below",
    });
  }
  if (finite(options.yOrigin) && yAxis?.type !== "log" && yAxis?.type !== "category" && yAxis?.type !== "date") {
    shapes.push({
      type: "line",
      yref: horizontal ? "x" : "y",
      xref: "paper",
      y0: options.yOrigin,
      y1: options.yOrigin,
      x0: 0,
      x1: 1,
      line: { color: xLook.color, width: xLook.width },
      layer: "below",
    });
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
  applyCategoryTicks(fig, options);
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
} {
  const background = options.background === "transparent" ? "rgba(0,0,0,0)" : "#ffffff";
  const hex = (v: string | undefined) => (v && /^#[0-9a-f]{6}$/i.test(v) ? v : undefined);
  return {
    paper: hex(options.paperColor) ?? background,
    plot: hex(options.plotColor) ?? background,
    frame: options.frameStyle ?? "open",
    xSpine: spineLook(options, "x").color,
    ySpine: spineLook(options, "y").color,
    y2Spine: spineLook(options, "y2").color,
  };
}
