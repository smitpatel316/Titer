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
  type AxisNumberFormat,
  type GraphLayoutStyle,
  type GraphOptions,
  type GraphPalette,
  type Place,
  type PointStyle,
  type SavedLayout,
  type SeriesStyle,
} from "../store/types";
import { PALETTES, withoutColors } from "./palettes";
import { readGraphFontFamily, readTextStyle } from "../views/graphs/selected-text";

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
  for (const k of ["errorStyle", "errorFill", "errorBandOpacity", "showLegend", "lineColor", "sigWidth", "sigColor", "guideColor", "guideWidth", "guideDash", "survivalBandFill", "censorSize", "censorWidth", "whiskerWidth", "sigEndLength", "sigLabelPosition", "sigLabelColor", "censorSymbol", "survivalAtRiskSize", "barLabels", "plotOrder"] as const)
    if (options[k] !== undefined) (style as unknown as Record<string, unknown>)[k] = options[k];
  // Parity2 L6: the rest of the formatting bundle, each only when the
  // source graph carries it — a layout captured from a plain graph reads
  // exactly as a seq-459 layout did, and applying one never clears a
  // target's own text/fit/format styles. Copies, not references, so
  // editing a graph later cannot move a layout it was saved from.
  // Seven of these are required GraphOptions fields materialized from
  // DEFAULT_GRAPH_OPTIONS into every graph, so "carries it" cannot mean
  // !== undefined (sweep 128): a value equal to the default is omitted,
  // exactly like an absent optional. The trade-off is deliberate — an
  // explicit choice of the default value cannot overwrite a target's
  // custom one, because the two are indistinguishable in the options.
  const d = DEFAULT_GRAPH_OPTIONS;
  if (options.y2Label !== undefined) style.y2Label = options.y2Label;
  if (options.xNumberFormat) style.xNumberFormat = { ...options.xNumberFormat };
  if (options.yNumberFormat) style.yNumberFormat = { ...options.yNumberFormat };
  if (options.y2NumberFormat) style.y2NumberFormat = { ...options.y2NumberFormat };
  if (options.xDateFormat !== d.xDateFormat) style.xDateFormat = options.xDateFormat;
  if (options.xElapsedFormat !== d.xElapsedFormat) style.xElapsedFormat = options.xElapsedFormat;
  if (options.lettersLocation !== d.lettersLocation) style.lettersLocation = options.lettersLocation;
  if (options.lettersDirection !== d.lettersDirection) style.lettersDirection = options.lettersDirection;
  if (options.lettersIdentifier !== d.lettersIdentifier) style.lettersIdentifier = options.lettersIdentifier;
  if (options.fitWidth !== d.fitWidth) style.fitWidth = options.fitWidth;
  if (options.fitDash) style.fitDash = options.fitDash;
  if (options.fitColor) style.fitColor = options.fitColor;
  if (options.bandFill !== d.bandFill) style.bandFill = options.bandFill;
  if (options.bandColor) style.bandColor = options.bandColor;
  if (options.fontFamily !== undefined) style.fontFamily = options.fontFamily;
  if (options.survivalBandColor) style.survivalBandColor = options.survivalBandColor;
  if (options.titleStyle) style.titleStyle = { ...options.titleStyle };
  if (options.xLabelStyle) style.xLabelStyle = { ...options.xLabelStyle };
  if (options.yLabelStyle) style.yLabelStyle = { ...options.yLabelStyle };
  if (options.y2LabelStyle) style.y2LabelStyle = { ...options.y2LabelStyle };
  if (options.legendStyle) style.legendStyle = { ...options.legendStyle };
  if (options.noteStyle) style.noteStyle = { ...options.noteStyle };
  if (options.note) style.note = { ...options.note };
  // Seq 401/357 look fields, each only when the source graph carries it.
  for (const k of ["xHidden", "yHidden", "y2Hidden"] as const)
    if (options[k] !== undefined) style[k] = options[k];
  // Seq 409/411/412/414 look fields (row-title labels and origins stay
  // out — they name the source graph's rows and data values).
  if (options.frameStyle !== undefined) style.frameStyle = options.frameStyle;
  if (options.paperColor) style.paperColor = options.paperColor;
  if (options.plotColor) style.plotColor = options.plotColor;
  if (options.xSpineColor) style.xSpineColor = options.xSpineColor;
  if (options.ySpineColor) style.ySpineColor = options.ySpineColor;
  if (options.y2SpineColor) style.y2SpineColor = options.y2SpineColor;
  for (const k of ["xSpineWidth", "ySpineWidth", "y2SpineWidth", "yTitleLocation", "yTitleRotation", "catTickSkip", "catTickRotate"] as const)
    if (options[k] !== undefined) style[k] = options[k];
  // Seq 405/407 label look. Reversal (seq 406) stays out like scales.
  for (const k of ["xShowMinorTicks", "yShowMinorTicks", "y2ShowMinorTicks"] as const)
    if (options[k] !== undefined) style[k] = options[k];
  for (const k of ["xTickPrefix", "xTickSuffix", "yTickPrefix", "yTickSuffix", "y2TickPrefix", "y2TickSuffix"] as const)
    if (options[k] !== undefined) style[k] = options[k];
  for (const k of ["xTickAngle", "yTickAngle", "y2TickAngle"] as const)
    if (options[k] !== undefined) style[k] = options[k];
  for (const k of ["heatmapGap", "heatmapCellSize", "heatmapDecimals"] as const)
    if (options[k] !== undefined) style[k] = options[k];
  if (options.heatmapColorbarTitle !== undefined) style.heatmapColorbarTitle = options.heatmapColorbarTitle;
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

/** An axis number format as a file carries it (mirrors project-file's
 *  reader): an unknown format is no format; decimals clamp to 0–15. */
function readNumberFormat(v: unknown): AxisNumberFormat | undefined {
  if (!isObj(v)) return undefined;
  const format = oneOf(["auto", "decimal", "scientific", "power", "scientificE"] as const, v.format);
  if (!format) return undefined;
  const decimals =
    typeof v.decimals === "number" && Number.isInteger(v.decimals)
      ? Math.max(0, Math.min(15, v.decimals))
      : undefined;
  return defined({ format, decimals });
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
  const barLabels = oneOf(GRAPH_CHOICES.barLabels, raw.barLabels);
  if (barLabels) style.barLabels = barLabels;
  const plotOrder = oneOf(GRAPH_CHOICES.plotOrder, raw.plotOrder);
  if (plotOrder) style.plotOrder = plotOrder;
  const guideDash = oneOf(GRAPH_CHOICES.lineDash, raw.guideDash);
  if (guideDash) style.guideDash = guideDash;
  if (typeof raw.showLegend === "boolean") style.showLegend = raw.showLegend;
  for (const k of ["errorFill", "lineColor", "sigColor", "sigLabelColor", "guideColor"] as const)
    if (isHex(raw[k])) style[k] = raw[k] as string;
  for (const k of ["errorBandOpacity", "sigWidth", "guideWidth", "survivalBandFill", "censorSize", "censorWidth", "whiskerWidth", "sigEndLength", "survivalAtRiskSize"] as const)
    if (typeof raw[k] === "number" && Number.isFinite(raw[k])) style[k] = raw[k] as number;
  const sigLabelPosition = oneOf(GRAPH_CHOICES.sigLabelPosition, raw.sigLabelPosition);
  if (sigLabelPosition) style.sigLabelPosition = sigLabelPosition;
  const censorSymbol = oneOf(GRAPH_CHOICES.censorSymbol, raw.censorSymbol);
  if (censorSymbol) style.censorSymbol = censorSymbol;
  // Parity2 L6 fields: each validated on its own — a bogus one is dropped
  // (the target keeps its own on apply), never the whole layout. Absent
  // stays absent, so a pre-L6 file reads exactly as it did before.
  if (typeof raw.y2Label === "string") style.y2Label = raw.y2Label;
  const xNumberFormat = readNumberFormat(raw.xNumberFormat);
  if (xNumberFormat) style.xNumberFormat = xNumberFormat;
  const yNumberFormat = readNumberFormat(raw.yNumberFormat);
  if (yNumberFormat) style.yNumberFormat = yNumberFormat;
  const y2NumberFormat = readNumberFormat(raw.y2NumberFormat);
  if (y2NumberFormat) style.y2NumberFormat = y2NumberFormat;
  const xDateFormat = oneOf(GRAPH_CHOICES.xDateFormat, raw.xDateFormat);
  if (xDateFormat) style.xDateFormat = xDateFormat;
  const xElapsedFormat = oneOf(GRAPH_CHOICES.xElapsedFormat, raw.xElapsedFormat);
  if (xElapsedFormat) style.xElapsedFormat = xElapsedFormat;
  const lettersLocation = oneOf(GRAPH_CHOICES.lettersLocation, raw.lettersLocation);
  if (lettersLocation) style.lettersLocation = lettersLocation;
  const lettersDirection = oneOf(GRAPH_CHOICES.lettersDirection, raw.lettersDirection);
  if (lettersDirection) style.lettersDirection = lettersDirection;
  const lettersIdentifier = oneOf(GRAPH_CHOICES.lettersIdentifier, raw.lettersIdentifier);
  if (lettersIdentifier) style.lettersIdentifier = lettersIdentifier;
  if (typeof raw.fitWidth === "number" && Number.isFinite(raw.fitWidth)) style.fitWidth = raw.fitWidth;
  const fitDash = oneOf(GRAPH_CHOICES.lineDash, raw.fitDash);
  if (fitDash) style.fitDash = fitDash;
  if (isHex(raw.fitColor)) style.fitColor = raw.fitColor;
  if (typeof raw.bandFill === "number" && Number.isFinite(raw.bandFill)) style.bandFill = raw.bandFill;
  if (isHex(raw.bandColor)) style.bandColor = raw.bandColor;
  if (isHex(raw.survivalBandColor)) style.survivalBandColor = raw.survivalBandColor;
  const titleStyle = readTextStyle(raw.titleStyle);
  if (titleStyle) style.titleStyle = titleStyle;
  const xLabelStyle = readTextStyle(raw.xLabelStyle);
  if (xLabelStyle) style.xLabelStyle = xLabelStyle;
  const yLabelStyle = readTextStyle(raw.yLabelStyle);
  if (yLabelStyle) style.yLabelStyle = yLabelStyle;
  const y2LabelStyle = readTextStyle(raw.y2LabelStyle);
  if (y2LabelStyle) style.y2LabelStyle = y2LabelStyle;
  const legendStyle = readTextStyle(raw.legendStyle);
  if (legendStyle) style.legendStyle = legendStyle;
  const noteStyle = readTextStyle(raw.noteStyle);
  if (noteStyle) style.noteStyle = noteStyle;
  const note = readPlace(raw.note);
  if (note) style.note = note;
  // Seq 401/357 look fields, validated on their own like the L6 fields.
  for (const k of ["xHidden", "yHidden", "y2Hidden"] as const)
    if (typeof raw[k] === "boolean") style[k] = raw[k] as boolean;
  // Seq 409/411/412/414 look fields, each validated on its own.
  if (raw.frameStyle === "box" || raw.frameStyle === "open" || raw.frameStyle === "none") style.frameStyle = raw.frameStyle;
  for (const k of ["paperColor", "plotColor", "xSpineColor", "ySpineColor", "y2SpineColor"] as const)
    if (isHex(raw[k])) style[k] = raw[k] as string;
  for (const k of ["xSpineWidth", "ySpineWidth", "y2SpineWidth", "yTitleLocation", "yTitleRotation", "catTickSkip", "catTickRotate"] as const)
    if (typeof raw[k] === "number" && Number.isFinite(raw[k])) style[k] = raw[k] as number;
  // Seq 405/407 fields, likewise field by field.
  for (const k of ["xShowMinorTicks", "yShowMinorTicks", "y2ShowMinorTicks"] as const)
    if (typeof raw[k] === "boolean") style[k] = raw[k] as boolean;
  for (const k of ["xTickPrefix", "xTickSuffix", "yTickPrefix", "yTickSuffix", "y2TickPrefix", "y2TickSuffix"] as const)
    if (typeof raw[k] === "string") style[k] = raw[k] as string;
  for (const k of ["xTickAngle", "yTickAngle", "y2TickAngle"] as const)
    if (typeof raw[k] === "number" && Number.isFinite(raw[k])) style[k] = raw[k] as number;
  for (const k of ["heatmapGap", "heatmapCellSize", "heatmapDecimals"] as const)
    if (typeof raw[k] === "number" && Number.isFinite(raw[k])) style[k] = raw[k] as number;
  if (typeof raw.heatmapColorbarTitle === "string") style.heatmapColorbarTitle = raw.heatmapColorbarTitle;
  const graphFont = readGraphFontFamily(raw.fontFamily);
  if (graphFont) style.fontFamily = graphFont;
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

// ── Built-in layouts (parity2 L6) ────────────────────────────────────────
// Factory named styles every project starts with, so a journal-ready or
// presentation-ready look is one click instead of a save-first ritual.
// They are code, not file data: never written to the .hlx, never renamed
// or deleted — applying one copies its values onto the graph, which then
// persists through the graph's own options like any applied layout. A
// project layout with the same id shape cannot collide (ids here are
// `builtin:<slug>`; saved layouts get `layout_<random>`), and the store
// looks a project's own layouts up first.

/** A catalog palette by name, as a graph carries it (colors copied). */
function catalogPalette(name: string): GraphPalette {
  const found = PALETTES.find((p) => p.name === name);
  if (!found) throw new Error(`palette “${name}” is not in the catalog`);
  return { name: found.name, kind: found.kind, colors: [...found.colors] };
}

/** A built-in style from graph defaults plus overrides, with the axis
 *  labels emptied as the keep-the-target's sentinel (applyBuiltInLayout). */
function builtInStyle(overrides: Partial<GraphOptions>): GraphLayoutStyle {
  const style = captureLayoutStyle({ ...DEFAULT_GRAPH_OPTIONS, ...overrides });
  style.xLabel = "";
  style.yLabel = "";
  return style;
}

export interface BuiltInLayout {
  id: string;
  name: string;
  style: GraphLayoutStyle;
}

export const BUILT_IN_LAYOUTS: BuiltInLayout[] = [
  {
    id: "builtin:publication",
    name: "Publication",
    style: builtInStyle({
      palette: catalogPalette("okabe-ito"),
      fontSize: 11,
      axisWidth: 1.25,
      tickDirection: "inside",
      tickLength: 4,
      pointSize: 6,
      pointOutline: 1,
      outline: 1,
      lineWidth: 1.5,
      errorWidth: 1.25,
      errorCaps: 4,
      barGap: 0.15,
      lettersFont: "times",
      lettersSize: 12,
      background: "white",
      width: 640,
      height: 460,
    }),
  },
  {
    id: "builtin:grayscale-print",
    name: "Grayscale for print",
    style: builtInStyle({
      palette: catalogPalette("grayscale"),
      fontSize: 12,
      axisWidth: 1.25,
      tickDirection: "inside",
      pointFill: 0.35,
      outlineColor: "#000000",
      pointOutlineColor: "#000000",
      errorColor: "#000000",
      lettersColor: "#000000",
      gridY: "major",
      background: "white",
      width: 640,
      height: 460,
    }),
  },
  {
    id: "builtin:presentation",
    name: "Presentation",
    style: builtInStyle({
      palette: catalogPalette("titer"),
      fontSize: 18,
      pointSize: 10,
      pointOutline: 2,
      lineWidth: 3,
      axisWidth: 2,
      errorWidth: 2.5,
      errorCaps: 10,
      tickLength: 8,
      lettersSize: 20,
      background: "white",
      width: 960,
      height: 640,
    }),
  },
];

/** The built-in layout with this id, or undefined. */
export function builtinLayoutById(id: string): BuiltInLayout | undefined {
  return BUILT_IN_LAYOUTS.find((l) => l.id === id);
}

/** A graph's options with a built-in layout applied: the style bundle
 *  replaces the graph's, except the axis labels — a built-in's empty
 *  xLabel/yLabel (and an absent y2Label) are a sentinel meaning "keep
 *  the target's", so theming a graph never wipes what its data is
 *  called. (A project layout keeps the seq-459 rule: its labels, even
 *  empty ones, overwrite.) Everything else — data sets, scales, ranges,
 *  fits, the graph's title — stays as it was, as with applyLayoutStyle. */
export function applyBuiltInLayout(options: GraphOptions, layout: BuiltInLayout): GraphOptions {
  const { xLabel: _xLabel, yLabel: _yLabel, ...style } = layout.style;
  // Grayscale for print (Low#177): a hand-picked series or point color
  // beats the palette in paintOf, and the preset's style carries no
  // series/points of its own — so applying it left a red series red.
  // Clear the colors (non-color styles stay), as the palette selector
  // already does for series.
  if (layout.id !== "builtin:grayscale-print") return { ...options, ...style };
  const points = options.points
    ? Object.fromEntries(
        Object.entries(options.points).flatMap(([key, { color: _color, outlineColor: _outlineColor, ...rest }]) =>
          Object.keys(rest).length ? [[key, rest]] : [],
        ),
      )
    : undefined;
  return {
    ...options,
    ...style,
    series: withoutColors(options.series),
    ...(points && Object.keys(points).length ? { points: points as GraphOptions["points"] } : { points: undefined }),
  };
}
