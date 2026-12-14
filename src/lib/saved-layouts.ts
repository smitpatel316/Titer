/**
 * Saved layouts per project (seq 459, Mansi): a named style preset — the
 * colours, fonts, axis labels, legend position and symbol/line styles of a
 * finished graph — saved to a project, applied to any graph in that project,
 * and carried by the project file. Per-project, never global.
 *
 * A layout holds COPIES of the style values, not a reference: deleting a
 * layout never touches the graphs that used it, and editing a graph never
 * changes the layout it came from (re-capture with `updateLayout` to refresh
 * one). Applying a layout overwrites the target graph's axis labels with the
 * layout's — that is the specified behaviour (the issue names axis labels
 * as part of the style), even when the target plots different data.
 */

import {
  DEFAULT_GRAPH_OPTIONS,
  FILL_PATTERNS,
  GRAPH_CHOICES,
  PALETTE_KINDS,
  type GraphLayoutStyle,
  type GraphOptions,
  type GraphPalette,
  type Place,
  type PointStyle,
  type SavedLayout,
  type SeriesStyle,
} from "../store/types";

/** A new layout's id, in the codebase's `<type>_<random>` shape. */
export function newLayoutId(): string {
  return `layout_${Math.random().toString(36).slice(2, 10)}`;
}

/** `name` made unique among the project's layouts: trimmed, never empty,
 *  suffixed " (2)", " (3)", … on a collision (tabs number duplicates the
 *  same way). */
export function uniqueLayoutName(name: string, existing: readonly SavedLayout[]): string {
  const base = name.trim() || "Layout";
  if (!existing.some((l) => l.name === base)) return base;
  let n = 2;
  while (existing.some((l) => l.name === `${base} (${n})`)) n++;
  return `${base} (${n})`;
}

/** The style subset of a graph's options that a layout carries. */
export function captureLayoutStyle(options: GraphOptions): GraphLayoutStyle {
  const style: GraphLayoutStyle = {
    xLabel: options.xLabel,
    yLabel: options.yLabel,
    fill: options.fill,
    pointFill: options.pointFill,
    pointSize: options.pointSize,
    pointShape: options.pointShape,
    pointOutline: options.pointOutline,
    outline: options.outline,
    barGap: options.barGap,
    lineWidth: options.lineWidth,
    lineDash: options.lineDash,
    xTitleGap: options.xTitleGap,
    yTitleGap: options.yTitleGap,
    errorWidth: options.errorWidth,
    errorCaps: options.errorCaps,
    errorDirection: options.errorDirection,
    axisWidth: options.axisWidth,
    fontSize: options.fontSize,
    lettersFont: options.lettersFont,
    lettersSize: options.lettersSize,
    lettersColor: options.lettersColor,
    lettersFontAuto: options.lettersFontAuto,
    gridX: options.gridX,
    gridY: options.gridY,
    tickDirection: options.tickDirection,
    tickLength: options.tickLength,
    background: options.background,
    width: options.width,
    height: options.height,
  };
  if (options.palette) style.palette = options.palette;
  if (options.series) style.series = options.series;
  if (options.points) style.points = options.points;
  if (options.outlineColor) style.outlineColor = options.outlineColor;
  if (options.pointOutlineColor) style.pointOutlineColor = options.pointOutlineColor;
  if (options.legend) style.legend = options.legend;
  if (options.errorColor) style.errorColor = options.errorColor;
  // Seq 721/723/726 style keys ride along when set.
  for (const k of ["errorStyle", "errorFill", "errorBandOpacity", "showLegend", "lineColor", "sigWidth", "sigColor", "guideColor", "guideWidth", "guideDash", "survivalBandFill", "censorSize", "censorWidth", "whiskerWidth"] as const)
    if (options[k] !== undefined) (style as unknown as Record<string, unknown>)[k] = options[k];
  return style;
}

/** A graph's options with a layout's style applied: the style keys replace
 *  the graph's, everything else (data sets, scales, ranges, fits, title)
 *  stays as it was. */
export function applyLayoutStyle(options: GraphOptions, style: GraphLayoutStyle): GraphOptions {
  return { ...options, ...style };
}

// ── Reading (project-file.ts) ──────────────────────────────────────────

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const isHex = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);
const defined = <T extends object>(obj: T) =>
  Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as T;
const oneOf = <T extends readonly string[]>(set: T, v: unknown): T[number] | undefined =>
  typeof v === "string" && (set as readonly string[]).includes(v) ? (v as T[number]) : undefined;
const str = (v: unknown, fallback: string): string => (typeof v === "string" ? v : fallback);
const num = (v: unknown, fallback: number): number =>
  typeof v === "number" && Number.isFinite(v) ? v : fallback;

function readPalette(v: unknown): GraphPalette | undefined {
  if (!isObj(v)) return undefined;
  const colors = Array.isArray(v.colors) ? v.colors.filter(isHex) : [];
  if (typeof v.name !== "string" || !colors.length) return undefined;
  const kind = oneOf(PALETTE_KINDS, v.kind) ?? "categorical";
  if (kind !== "categorical" && colors.length === 1) colors.push(colors[0]);
  return defined({ name: v.name, kind, colors, reversed: v.reversed === true || undefined });
}

function readPlace(v: unknown): Place | undefined {
  if (!isObj(v)) return undefined;
  if (typeof v.x !== "number" || typeof v.y !== "number") return undefined;
  if (!Number.isFinite(v.x) || !Number.isFinite(v.y)) return undefined;
  return { x: v.x, y: v.y };
}

function readSeries(v: unknown): Record<string, SeriesStyle> | undefined {
  if (!isObj(v)) return undefined;
  const out: Record<string, SeriesStyle> = {};
  for (const [key, raw] of Object.entries(v)) {
    if (!isObj(raw)) continue;
    out[key] = defined({
      ...raw,
      color: isHex(raw.color) ? raw.color : undefined,
      shape: oneOf(GRAPH_CHOICES.pointShape, raw.shape),
      dash: oneOf(GRAPH_CHOICES.lineDash, raw.dash),
      pattern: oneOf(FILL_PATTERNS, raw.pattern),
      center: oneOf(GRAPH_CHOICES.center, raw.center),
      error: oneOf(GRAPH_CHOICES.error, raw.error),
    });
  }
  return out;
}

function readPoints(v: unknown): Record<string, PointStyle> | undefined {
  if (!isObj(v)) return undefined;
  const out: Record<string, PointStyle> = {};
  for (const [key, raw] of Object.entries(v)) {
    if (!isObj(raw)) continue;
    out[key] = defined({
      ...raw,
      color: isHex(raw.color) ? raw.color : undefined,
      size: typeof raw.size === "number" && Number.isFinite(raw.size) ? raw.size : undefined,
      shape: oneOf(GRAPH_CHOICES.pointShape, raw.shape),
      fill: typeof raw.fill === "number" && Number.isFinite(raw.fill) ? raw.fill : undefined,
      outline: typeof raw.outline === "number" && Number.isFinite(raw.outline) ? raw.outline : undefined,
      outlineColor: isHex(raw.outlineColor) ? raw.outlineColor : undefined,
      label: typeof raw.label === "boolean" ? raw.label : undefined,
    });
  }
  return out;
}

/** A layout's style as a file carries it: every field falls back to the
 *  graph defaults when missing or broken, so a hand-edited file still opens
 *  (its layout reads as the defaults) instead of dropping the layout. */
export function readLayoutStyle(raw: unknown): GraphLayoutStyle | null {
  if (!isObj(raw)) return null;
  const d = DEFAULT_GRAPH_OPTIONS;
  const style: GraphLayoutStyle = {
    xLabel: str(raw.xLabel, d.xLabel),
    yLabel: str(raw.yLabel, d.yLabel),
    fill: num(raw.fill, d.fill),
    pointFill: num(raw.pointFill, d.pointFill),
    pointSize: num(raw.pointSize, d.pointSize),
    pointShape: oneOf(GRAPH_CHOICES.pointShape, raw.pointShape) ?? d.pointShape,
    pointOutline: num(raw.pointOutline, d.pointOutline),
    outline: num(raw.outline, d.outline),
    barGap: num(raw.barGap, d.barGap),
    lineWidth: num(raw.lineWidth, d.lineWidth),
    lineDash: oneOf(GRAPH_CHOICES.lineDash, raw.lineDash) ?? d.lineDash,
    xTitleGap: num(raw.xTitleGap, d.xTitleGap),
    yTitleGap: num(raw.yTitleGap, d.yTitleGap),
    errorWidth: num(raw.errorWidth, d.errorWidth),
    errorCaps: num(raw.errorCaps, d.errorCaps),
    errorDirection: oneOf(GRAPH_CHOICES.errorDirection, raw.errorDirection) ?? d.errorDirection,
    axisWidth: num(raw.axisWidth, d.axisWidth),
    fontSize: num(raw.fontSize, d.fontSize),
    lettersFont: oneOf(GRAPH_CHOICES.lettersFont, raw.lettersFont) ?? d.lettersFont,
    lettersSize: num(raw.lettersSize, d.lettersSize),
    lettersColor: isHex(raw.lettersColor) ? raw.lettersColor : d.lettersColor,
    lettersFontAuto: typeof raw.lettersFontAuto === "boolean" ? raw.lettersFontAuto : d.lettersFontAuto,
    gridX: oneOf(GRAPH_CHOICES.gridX, raw.gridX) ?? d.gridX,
    gridY: oneOf(GRAPH_CHOICES.gridY, raw.gridY) ?? d.gridY,
    tickDirection: oneOf(GRAPH_CHOICES.tickDirection, raw.tickDirection) ?? d.tickDirection,
    tickLength: num(raw.tickLength, d.tickLength),
    background: oneOf(GRAPH_CHOICES.background, raw.background) ?? d.background,
    width: num(raw.width, d.width),
    height: num(raw.height, d.height),
  };
  const palette = readPalette(raw.palette);
  if (palette) style.palette = palette;
  const series = readSeries(raw.series);
  if (series && Object.keys(series).length) style.series = series;
  const points = readPoints(raw.points);
  if (points && Object.keys(points).length) style.points = points;
  if (isHex(raw.outlineColor)) style.outlineColor = raw.outlineColor;
  if (isHex(raw.pointOutlineColor)) style.pointOutlineColor = raw.pointOutlineColor;
  const legend = readPlace(raw.legend);
  if (legend) style.legend = legend;
  if (isHex(raw.errorColor)) style.errorColor = raw.errorColor;
  const errorStyle = oneOf(GRAPH_CHOICES.errorStyle, raw.errorStyle);
  if (errorStyle) style.errorStyle = errorStyle;
  const guideDash = oneOf(GRAPH_CHOICES.lineDash, raw.guideDash);
  if (guideDash) style.guideDash = guideDash;
  if (typeof raw.showLegend === "boolean") style.showLegend = raw.showLegend;
  for (const k of ["errorFill", "lineColor", "sigColor", "guideColor"] as const)
    if (isHex(raw[k])) style[k] = raw[k] as string;
  for (const k of ["errorBandOpacity", "sigWidth", "guideWidth", "survivalBandFill", "censorSize", "censorWidth", "whiskerWidth"] as const)
    if (typeof raw[k] === "number" && Number.isFinite(raw[k])) style[k] = raw[k] as number;
  return style;
}

/** One saved layout as a file carries it: an entry needs a non-empty id and
 *  name and a readable style, or it is dropped. */
export function readSavedLayout(raw: unknown): SavedLayout | null {
  if (!isObj(raw)) return null;
  if (typeof raw.id !== "string" || raw.id === "") return null;
  if (typeof raw.name !== "string" || raw.name.trim() === "") return null;
  const style = readLayoutStyle(raw.style);
  if (!style) return null;
  return { id: raw.id, name: raw.name, style };
}

/** The `savedLayouts` block of a `.hlx` file (seq 459), validated: an entry
 *  needs an id, a name and a readable style; duplicates keep their first
 *  copy. Returns the kept layouts and how many were dropped. */
export function parseSavedLayouts(value: unknown): { layouts: SavedLayout[]; dropped: number } {
  if (value === undefined) return { layouts: [], dropped: 0 };
  if (!Array.isArray(value)) return { layouts: [], dropped: 1 };
  const layouts: SavedLayout[] = [];
  const seen = new Set<string>();
  let dropped = 0;
  for (const raw of value) {
    const layout = readSavedLayout(raw);
    if (!layout || seen.has(layout.id)) {
      dropped++;
      continue;
    }
    seen.add(layout.id);
    layouts.push(layout);
  }
  return { layouts, dropped };
}
