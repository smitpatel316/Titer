// Graph / figure / info-sheet jobs for the MCP dispatcher (v1.6.0 L6,
// inventory §3.4): the nine tools `titer_build_graph`,
// `titer_update_graph`, `titer_clone_graph`, `titer_create_figure`,
// `titer_update_figure`, `titer_create_info_sheet`,
// `titer_update_info_sheet`, `titer_list_regenerable_graphs` and
// `titer_regenerate_graphs` (the last two are seq 291's graph-regen pair).
// — plus the 1.8.0 menus-batch tools `titer_freeze_graph`, `titer_freeze_figure`,
// `titer_add_drawing_object`, `titer_update_drawing_object`,
// `titer_delete_drawing_object` and `titer_arrange_drawing_objects`
// (seq 237/238), and `titer_unify_graphs` (seq 633, 2.0.15 — the seq 458
// graph-unify operation as an MCP tool). `titer_clone_analysis` /
// `titer_clone_figure` (seq 236) live in mcp-dispatch.ts, on the generic
// `duplicateNode` store action.
// — plus the seq 634 saved-layout tools `titer_list_layouts`,
// `titer_save_layout`, `titer_apply_layout`, `titer_rename_layout`,
// `titer_update_layout` and `titer_delete_layout`, on the seq 459 store
// actions (the project's named style presets).
//
// The dispatcher is the authority here, not Rust: it has the live store
// and `GRAPH_OPTIONS_BY_TABLE`, so it validates the graph type against
// the table's offers, the partial `GraphOptions` against the choice
// lists / limits, and the linked-analysis ids against the existing
// analyses. Rust only resolves the project and passes the raw JSON args
// through (same split as L2's `mcp-document.ts`).
//
// Multi-table graphs (#48): `titer_build_graph` takes extra tables in
// `source_table_ids` (same table type as the primary — see
// `src/lib/multi-table.ts`), and `titer_update_graph` takes them to
// change a graph's sources.
import { GRAPH_OPTIONS_BY_TABLE, FLOW_GRAPH_OPTIONS, newGraphOptions } from "../views/graphs";
import { MIN_OBJECT_SIZE, normalizeCrop, normalizeRotationDeg } from "../lib/layout-objects";
import { sanitizeAxisBreak } from "../views/graphs/axis-breaks";
import { isFlowGraphType } from "../views/graphs/flow-plots";
import { isFlowEnabled } from "../flow/feature-flag";
import { readFlowSample, type FlowSampleRef } from "../flow/sample";
import { validateGraphSources } from "../lib/multi-table";
import { summaryFormatOf } from "../lib/summary-format";
import { missingNodeJobMessage } from "../lib/missing-node";
import { loadAutocompleteTitles } from "../lib/preferences";
import { PALETTES, paletteNamed, savedPalette } from "../lib/palettes";
import {
  DEFAULT_FIGURE_SIZE,
  DEFAULT_LABEL_STYLE,
  FIGURE_ARRANGEMENT_PRESETS,
  FIGURE_IMAGE_MAX_DATA_URL,
  FIGURE_MAX_COLS,
  FIGURE_RESOLUTIONS,
  applyFigurePreset,
  assignLabels,
  duplicateLabels,
  newFigurePanels,
  panelsOverlap,
  parseFigurePreset,
  presetLabel,
  sharedLegendCheck,
  validateFigureSize,
} from "../lib/figure";
import { DEFAULT_CLONE_OPTIONS, type CloneOptions } from "../lib/clone-graph";
import { unifyGraphsPlan } from "../lib/graph-unify";
import { readGraphFontFamily, readTextStyle, TEXT_FONT_FAMILIES } from "../views/graphs/selected-text";
import {
  applyRegenDecisions,
  clearRegenPlans,
  getRegenPlans,
  type RegenDecision,
} from "../lib/prism-graph-regen";
import { MAX_INFO_CONSTANTS, MAX_INFO_SHEETS, allConstantNames, newConstantId } from "../lib/info-sheets";
import { BUILT_IN_LAYOUTS, builtinLayoutById, uniqueLayoutName } from "../lib/saved-layouts";
import type { McpJob } from "../native";
import { argsOf, jobErr, need } from "./mcp-job-helpers";
import {
  DEFAULT_GRAPH_OPTIONS,
  DRAWING_OBJECT_KINDS,
  FILL_PATTERNS,
  GRAPH_CHOICES,
  GRAPH_LIMITS,
  MAX_PICTURE_BYTES,
  MAX_REF_LINES,
  PALETTE_KINDS,
  REF_BAND_KINDS,
  REF_LABEL_PLACES,
  type ArrangeOp,
  type AxisBreak,
  type AxisNumberFormat,
  type DrawingObject,
  type FigureGrid,
  type FigureLabelStyle,
  type FigurePanel,
  type FigureSize,
  type FloatingNote,
  type GraphOptions,
  type GraphPalette,
  type GraphType,
  type InfoSheetData,
  type LabelPosition,
  type ProjectNode,
  type RefBandKind,
  type RefLine,
  type Resolution,
  type SavedLayout,
  type SharedLegend,
  type TableType,
  type TextStyle,
} from "./types";

/** The project as a graph job sees it (the dispatcher's `getState()`). */
export interface GraphJobState {
  nodes: Record<string, ProjectNode>;
  rootOrder: string[];
  childOrder: Record<string, string[]>;
  activeNodeId: string | null;
  /** The project's saved graph layouts (seq 459), if any. */
  savedLayouts?: SavedLayout[];
}

/** A figure's patch, as the store's `updateFigure` takes it. */
export type FigurePatch = Partial<{
  panels: FigurePanel[];
  grid: FigureGrid;
  figureSize: FigureSize;
  labelStyle: FigureLabelStyle;
  figureTitle: string;
  /** The figure title's own style (2.0.20 F13; absent: the defaults). */
  figureTitleStyle: TextStyle;
  sharedLegend: SharedLegend;
  /** The page's background colour, as `#rrggbb` (absent: white). */
  figureBackground: string;
  dpi: Resolution;
}>;

/** What a graph job needs from the app. The hook passes the real store
 *  actions; a harness driving only `noop` / `run-analysis` may omit
 *  them, and a graph job then errors plainly. */
export interface GraphJobDeps {
  getState: () => GraphJobState;
  createGraph?: (
    parentId: string,
    graphType: GraphType,
    graphOptions?: GraphOptions,
    sourceTableIds?: string[],
    /** Create-with-name (762): one undo step, loud on a sibling collision. */
    name?: string,
  ) => string;
  updateGraph?: (id: string, options: GraphOptions) => void;
  /** A graph's extra source tables (#48), in order; empty clears them. */
  setGraphSources?: (id: string, sourceTableIds: string[]) => void;
  /** Change a graph's type (seq 244): the new type's defaults, keeping
   *  the title and the size — or `options` wholesale, as the MCP path
   *  merges the caller's options over the current ones already. */
  changeGraphType?: (id: string, graphType: GraphType, options?: GraphOptions) => void;
  cloneGraph?: (graphId: string, options: CloneOptions) => string;
  /** Unify graphs to one graph's style, as one undo step (seq 458's
   *  `unifyGraphs` store action; seq 633 exposes it as
   *  `titer_unify_graphs`). `groupId` pins the new group's id when the
   *  caller already planned it (the executor does — see below). */
  unifyGraphs?: (sourceId: string, targetIds: string[], groupId?: string) => void;
  createFigure?: (graphIds?: string[]) => string;
  updateFigure?: (id: string, patch: FigurePatch) => void;
  createInfoSheet?: (linkedTableId?: string | null) => string;
  updateInfoSheet?: (id: string, info: InfoSheetData) => void;
  renameNode?: (id: string, name: string) => void;
  /** Freeze (or unfreeze) a graph or a figure (seq 237). */
  setGraphFrozen?: (id: string, kind: "graph" | "figure", frozen: boolean) => void;
  /** Drawing objects on a graph or figure sheet (seq 238). */
  addDrawingObject?: (nodeId: string, object: DrawingObject) => void;
  updateDrawingObject?: (
    nodeId: string,
    objectId: string,
    patch: Partial<Omit<DrawingObject, "id" | "kind">>,
  ) => void;
  deleteDrawingObject?: (nodeId: string, objectId: string) => void;
  arrangeDrawingObjects?: (nodeId: string, op: ArrangeOp, objectIds: string[]) => void;
  /** Replace floating sticky notes on any sheet node. */
  updateFloatingNotes?: (id: string, notes: FloatingNote[]) => void;
  /** Saved layouts (seq 459, surfaced seq 634): the store actions, so
   *  the layout tools run the same code as the dialog and the menu. */
  saveLayout?: (graphId: string, name: string) => string;
  applyLayout?: (layoutId: string, graphId: string) => void;
  renameLayout?: (layoutId: string, name: string) => void;
  updateLayout?: (layoutId: string, graphId: string) => void;
  deleteLayout?: (layoutId: string) => void;
}

/** What one graph job reports: the tool's output, and what it created
 *  (for `titer_read_job`'s `created` field). */
export interface GraphJobOutcome {
  result: Record<string, unknown>;
  created?: Record<string, unknown>;
}

/** A table type's name, as the UI spells it. */
const TABLE_TYPE_LABELS: Record<TableType, string> = {
  column: "Column",
  xy: "XY",
  grouped: "Grouped",
  nested: "Nested",
  multiple: "Multiple variables",
  contingency: "Contingency",
  survival: "Survival",
  "parts-of-whole": "Parts of Whole",
};

// ── Job-arg readers ────────────────────────────────────────────────────

function reqStr(job: McpJob, args: Record<string, unknown>, name: string): string {
  const value = args[name];
  if (value === undefined || value === null) throw jobErr(job, `needs “${name}”.`);
  if (typeof value !== "string" || value === "") throw jobErr(job, `“${name}” must be a non-empty string.`);
  return value;
}

function optStr(job: McpJob, args: Record<string, unknown>, name: string): string | undefined {
  const value = args[name];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") throw jobErr(job, `“${name}” must be a string.`);
  return value;
}

function reqObj(job: McpJob, args: Record<string, unknown>, name: string): Record<string, unknown> {
  const value = args[name];
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw jobErr(job, `needs “${name}” as an object.`);
  return value as Record<string, unknown>;
}

// ── GraphOptions validation ────────────────────────────────────────────

/** Choice fields: the option name, and which `GRAPH_CHOICES` list it draws from. */
const CHOICE_FIELDS: Record<string, keyof typeof GRAPH_CHOICES> = {
  center: "center",
  error: "error",
  shape: "shape",
  kind: "kind",
  whisker: "whisker",
  violinVariant: "violinVariant",
  scatterStyle: "scatterStyle",
  estimationMethod: "estimationMethod",
  estimationEffect: "estimationEffect",
  estimationLayout: "estimationLayout",
  xyStyle: "xyStyle",
  xyReplicates: "xyReplicates",
  pieValue: "pieValue",
  upsetSort: "upsetSort",
  groupLayout: "groupLayout",
  stackAs: "stackAs",
  sigDisplay: "sigDisplay",
  sigLabelPosition: "sigLabelPosition",
  censorSymbol: "censorSymbol",
  lettersLocation: "lettersLocation",
  lettersDirection: "lettersDirection",
  lettersIdentifier: "lettersIdentifier",
  lettersFont: "lettersFont",
  regBand: "regBand",
  residualsAs: "residualsAs",
  residualsWeights: "residualsWeights",
  heatmapCorrelation: "heatmapCorrelation",
  survivalMode: "survivalMode",
  volcanoEffect: "volcanoEffect",
  volcanoSignificance: "volcanoSignificance",
  pointShape: "pointShape",
  lineDash: "lineDash",
  errorDirection: "errorDirection",
  background: "background",
  gridX: "gridX",
  gridY: "gridY",
  tickDirection: "tickDirection",
  frameStyle: "frameStyle",
  errorStyle: "errorStyle",
  barLabels: "barLabels",
  plotOrder: "plotOrder",
  guideDash: "lineDash",
  xScale: "xScale",
  yScale: "yScale",
  y2Scale: "y2Scale",
  xDateFormat: "xDateFormat",
  xElapsedFormat: "xElapsedFormat",
};

/** Numerics with a `GRAPH_LIMITS` entry (the limit's key is the option's name). */
const LIMIT_FIELDS = Object.keys(GRAPH_LIMITS);

/** Numerics with no limit: any finite number. A step (tick interval) must
 *  be positive — a 0 or negative step draws no ticks. `binWidth` 0 and
 *  under reads as R's own bins, so it stays unconstrained. */
const PLAIN_NUMBER_FIELDS = [
  "yMin", "yMax", "xMin", "xMax", "y2Min", "y2Max", "binWidth", "barBaseline",
  // Seq 357 heatmap completion: colour limits, cell gap, cell-value size
  // and decimals (the builders clamp gap ≥ 0, size ≥ 6, decimals 0–10).
  "heatmapZMin", "heatmapZMax", "heatmapGap", "heatmapCellSize", "heatmapDecimals",
  // Seq 410: origin positions, in data units.
  "xOrigin", "yOrigin",
  // Seq 407: tick-label rotation in degrees (the draw clamps to ±180).
  "xTickAngle", "yTickAngle", "y2TickAngle",
];

/** Additional tick positions (seq 402): lists of finite numbers. */
const NUMBER_LIST_FIELDS = ["xTicks", "yTicks", "y2Ticks", "xMinorTicks", "yMinorTicks", "y2MinorTicks"];

/** Scale bars (seq 401): { length, label?, color? } objects. */
const SCALE_BAR_FIELDS = ["xScaleBar", "yScaleBar", "y2ScaleBar"];
const POSITIVE_NUMBER_FIELDS = ["yStep", "xStep", "y2Step"];

/** Axis number formats: `{ format, decimals? }` objects (see `AxisNumberFormat`). */
const NUMBER_FORMAT_FIELDS = ["xNumberFormat", "yNumberFormat", "y2NumberFormat"];

/** Boolean fields. */
const BOOLEAN_FIELDS = [
  "connectGaps",
  "bars",
  "showPoints",
  "estimationViolin",
  "xError",
  "pieShowPercent",
  "setShowCounts",
  "regShowLine",
  "regShowBand",
  "regShowEquation",
  "demingShowLine",
  "demingShowOls",
  "demingShowEquation",
  "smoothShowCurve",
  "heatmapShowValues",
  "heatmapShowScale",
  "beforeAfterArrows",
  "survivalShowCensors",
  "survivalShowBand",
  "survivalShowAtRisk",
  "volcanoYIsPValue",
  "grandMean",
  "grandMedian",
  "volcanoShowThresholds",
  "lettersFontAuto",
  "showLegend",
  // Seq 950: group-block labels on the X axis (separated grouped graphs).
  "groupBands",
  // Seq 401: hidden axes.
  "xHidden",
  "yHidden",
  "y2Hidden",
  // Seq 408: row titles as X tick labels.
  "xRowTitleLabels",
  // Seq 405/406: computed minor ticks on/off, reversed axes.
  "xShowMinorTicks",
  "yShowMinorTicks",
  "y2ShowMinorTicks",
  "xReversed",
  "yReversed",
  "y2Reversed",
];

/** Colour fields the file reader keeps only as #rrggbb (the "color"
 *  option kind): named colours would store here and vanish on reload. */
const HEX_COLOR_FIELDS = [
  "paperColor",
  "plotColor",
  "xSpineColor",
  "ySpineColor",
  "y2SpineColor",
  "fitColor",
  "sigLabelColor",
  "bandColor",
  "outlineColor",
  "pointOutlineColor",
  "errorColor",
  "errorFill",
  "lineColor",
  "sigColor",
  "guideColor",
  "survivalBandColor",
];

/** Plain string fields. */
const STRING_FIELDS = [
  "title",
  "xLabel",
  "yLabel",
  "rightYDataset",
  "y2Label",
  "xVariable",
  "yVariable",
  "bubbleSizeVariable",
  "bubbleColorVariable",
  "volcanoX",
  "volcanoY",
  "volcanoLabel",
  "volcanoGroupA",
  "volcanoGroupB",
  // ROC curve: the truth value counted as positive (must be one of the
  // truth column's labels, or the graph falls back to the largest value).
  "rocPositive",
  "outlineColor",
  "pointOutlineColor",
  "errorColor",
  "errorFill",
  "lineColor",
  "sigColor",
  "sigLabelColor",
  "fitColor",
  "bandColor",
  "survivalBandColor",
  "guideColor",
  "lettersColor",
  // FlowJo (seq 450): the sample + parameters + single-population pick of
  // a flow graph. `flowPopulationIds` (the histogram overlays) is a list,
  // validated beside `sigAnalysisIds` below.
  "flowSampleId",
  "flowXParam",
  "flowYParam",
  "flowPopulationId",
  // Seq 357: the colour legend's title.
  "heatmapColorbarTitle",
  // Seq 409/411: page colours and spine colours (hex "#rrggbb"; the file
  // reader validates the shape, as for the other colours here).
  "paperColor",
  "plotColor",
  "xSpineColor",
  "ySpineColor",
  "y2SpineColor",
  // Seq 407: tick-label prefix/suffix.
  "xTickPrefix",
  "xTickSuffix",
  "yTickPrefix",
  "yTickSuffix",
  "y2TickPrefix",
  "y2TickSuffix",
];

/** String options persisted as `#rrggbb` colours (the project reader
 *  drops anything else on reload — Lows #283/#303): validated here so a
 *  malformed value is refused at the tool boundary instead of silently
 *  vanishing (or, for `bandColor`, being misread as hex downstream). */
const COLOUR_FIELDS = [
  "outlineColor",
  "pointOutlineColor",
  "errorColor",
  "errorFill",
  "lineColor",
  "sigColor",
  "sigLabelColor",
  "fitColor",
  "bandColor",
  "survivalBandColor",
  "guideColor",
  "lettersColor",
  "paperColor",
  "plotColor",
  "xSpineColor",
  "ySpineColor",
  "y2SpineColor",
];

/** The options that name a sibling analysis (see `GraphOptions`): the
 *  graph draws its brackets / lines / curves from that analysis's cached
 *  result. All twelve — the same twelve `clone-graph`'s
 *  `GRAPH_ANALYSIS_LINKS` lists, `ttestAnalysisId` included — but
 *  validation here covers the field the graphs actually read. */
const LINK_FIELDS = [
  "sigAnalysisId",
  "regAnalysisId",
  "regAnalysisId2",
  "demingAnalysisId",
  "coxAnalysisId",
  "ttestAnalysisId",
  "poissonAnalysisId",
  "multiLogisticAnalysisId",
  "mlrAnalysisId",
  "pcaAnalysisId",
  "kmeansAnalysisId",
  "hclustAnalysisId",
  "smoothAnalysisId",
  "monteCarloAnalysisId",
];

/** Axis limits hooked to an info constant (the constant's name, not its
 *  value): resolved live, so a hook naming a constant that doesn't exist
 *  yet is a warning, never an error. */
const CONSTANT_HOOK_FIELDS = ["yMinConstant", "yMaxConstant", "xMinConstant", "xMaxConstant"];

/** One text element's own style (2.0.20 F13): the graph title's, each axis
 *  title's, the legend's, the fit note's — validated by the file reader,
 *  so MCP and files agree on what a style is. */
const TEXT_STYLE_FIELDS = ["titleStyle", "xLabelStyle", "yLabelStyle", "y2LabelStyle", "legendStyle", "noteStyle"];

/** Every `GraphOptions` field, for the unknown-key error. */
const GRAPH_OPTION_KEYS = [
  ...Object.keys(CHOICE_FIELDS),
  ...LIMIT_FIELDS,
  ...PLAIN_NUMBER_FIELDS,
  ...POSITIVE_NUMBER_FIELDS,
  ...NUMBER_FORMAT_FIELDS,
  ...BOOLEAN_FIELDS,
  ...STRING_FIELDS,
  ...LINK_FIELDS,
  ...CONSTANT_HOOK_FIELDS,
  ...TEXT_STYLE_FIELDS,
  "fontFamily",
  "sigAnalysisIds",
  // FlowJo (seq 450): the histogram's overlaid populations — a list,
  // validated beside `sigAnalysisIds`.
  "flowPopulationIds",
  "sigPairs",
  "sets",
  "refLines",
  "palette",
  "series",
  "points",
  "legend",
  "note",
  // Hand-nudged points (seq 365): offsets by point key, validated below.
  "pointOffsets",
  // B17: an axis break, as the tool spells it — { segments, style?,
  // gapPercent?, ranges? } (see validatedAxisBreak).
  "xBreak",
  "yBreak",
  "y2Break",
  // Seq 401/402: additional ticks and scale bars.
  ...NUMBER_LIST_FIELDS,
  ...SCALE_BAR_FIELDS,
].sort();

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

const isFiniteNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

/** A palette as the tool spells it: a built-in palette's name (resolved
 *  against the catalog, case-insensitively by name or label), or a full
 *  `{ name, kind, colors, reversed? }` object. My-palettes (user-saved)
 *  are out of scope — no name lookup against them (see the lane log). */
function validatedPalette(job: McpJob, value: unknown): GraphPalette {
  if (typeof value === "string") {
    const found =
      paletteNamed(value) ??
      PALETTES.find((p) => p.name.toLowerCase() === value.toLowerCase() || p.label.toLowerCase() === value.toLowerCase());
    if (!found)
      throw jobErr(
        job,
        `unknown palette “${value}” — Titer's palettes are: ${PALETTES.map((p) => p.name).join(", ")}. ` +
          `Or pass a full palette object { name, kind, colors }.`,
      );
    return savedPalette(found);
  }
  if (!isPlainObject(value)) throw jobErr(job, `“palette” must be a palette name or an object { name, kind, colors }.`);
  const name = value.name;
  if (typeof name !== "string" || !name) throw jobErr(job, `“palette.name” must be a non-empty string.`);
  const kind = value.kind;
  if (typeof kind !== "string" || !(PALETTE_KINDS as readonly string[]).includes(kind))
    throw jobErr(job, `“palette.kind” must be one of: ${PALETTE_KINDS.join(", ")}.`);
  const colors = value.colors;
  if (!Array.isArray(colors) || colors.length === 0 || !colors.every((c) => typeof c === "string" && /^#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/.test(c)))
    throw jobErr(job, `“palette.colors” must be a non-empty list of hex colors, e.g. ["#E69F00", "#56B4E9"].`);
  const palette: GraphPalette = { name, kind: kind as GraphPalette["kind"], colors: [...(colors as string[])] };
  if (value.reversed !== undefined) {
    if (typeof value.reversed !== "boolean") throw jobErr(job, `“palette.reversed” must be a boolean.`);
    palette.reversed = value.reversed;
  }
  return palette;
}

function validatedSeries(job: McpJob, value: unknown): Record<string, unknown> {
  if (!isPlainObject(value)) throw jobErr(job, `“series” must be an object keyed by series name.`);
  const out: Record<string, unknown> = {};
  for (const [name, style] of Object.entries(value)) {
    if (!isPlainObject(style)) throw jobErr(job, `“series.${name}” must be an object { color?, shape?, dash?, pattern?, center?, error?, lineWidth?, xyStyle? }.`);
    for (const key of Object.keys(style))
      if (!["color", "shape", "dash", "pattern", "center", "error", "lineWidth", "xyStyle"].includes(key))
        throw jobErr(job, `unknown series style “${key}” on “${name}” — use color, shape, dash, pattern, center, error, lineWidth or xyStyle.`);
    if (style.color !== undefined && typeof style.color !== "string")
      throw jobErr(job, `“series.${name}.color” must be a color string.`);
    if (style.shape !== undefined && !((GRAPH_CHOICES.pointShape as readonly string[]).includes(style.shape as string)))
      throw jobErr(job, `“series.${name}.shape” must be one of: ${GRAPH_CHOICES.pointShape.join(", ")}.`);
    if (style.dash !== undefined && !((GRAPH_CHOICES.lineDash as readonly string[]).includes(style.dash as string)))
      throw jobErr(job, `“series.${name}.dash” must be one of: ${GRAPH_CHOICES.lineDash.join(", ")}.`);
    if (style.pattern !== undefined && !((FILL_PATTERNS as readonly string[]).includes(style.pattern as string)))
      throw jobErr(job, `“series.${name}.pattern” must be one of: ${FILL_PATTERNS.join(", ")}.`);
    if (style.center !== undefined && !((GRAPH_CHOICES.center as readonly string[]).includes(style.center as string)))
      throw jobErr(job, `“series.${name}.center” must be one of: ${GRAPH_CHOICES.center.join(", ")}.`);
    if (style.error !== undefined && !((GRAPH_CHOICES.error as readonly string[]).includes(style.error as string)))
      throw jobErr(job, `“series.${name}.error” must be one of: ${GRAPH_CHOICES.error.join(", ")}.`);
    if (style.lineWidth !== undefined && !(typeof style.lineWidth === "number" && Number.isFinite(style.lineWidth) && style.lineWidth >= GRAPH_LIMITS.lineWidth.min && style.lineWidth <= GRAPH_LIMITS.lineWidth.max))
      throw jobErr(job, `“series.${name}.lineWidth” must be a number between ${GRAPH_LIMITS.lineWidth.min} and ${GRAPH_LIMITS.lineWidth.max}.`);
    if (style.xyStyle !== undefined && !((GRAPH_CHOICES.xyStyle as readonly string[]).includes(style.xyStyle as string)))
      throw jobErr(job, `“series.${name}.xyStyle” must be one of: ${GRAPH_CHOICES.xyStyle.join(", ")}.`);
    out[name] = style;
  }
  return out;
}

function validatedPoints(job: McpJob, value: unknown): Record<string, unknown> {
  if (!isPlainObject(value)) throw jobErr(job, `“points” must be an object keyed by "<column>#<row>".`);
  const out: Record<string, unknown> = {};
  for (const [key, style] of Object.entries(value)) {
    if (!isPlainObject(style)) throw jobErr(job, `“points.${key}” must be an object.`);
    for (const field of Object.keys(style))
      if (!["color", "size", "shape", "fill", "outline", "outlineColor", "label", "labelOffset"].includes(field))
        throw jobErr(job, `unknown point style “${field}” on “${key}”.`);
    if (style.color !== undefined && typeof style.color !== "string")
      throw jobErr(job, `“points.${key}.color” must be a color string.`);
    if (style.size !== undefined && (!isFiniteNumber(style.size) || style.size <= 0))
      throw jobErr(job, `“points.${key}.size” must be a positive number.`);
    if (style.shape !== undefined && !((GRAPH_CHOICES.pointShape as readonly string[]).includes(style.shape as string)))
      throw jobErr(job, `“points.${key}.shape” must be one of: ${GRAPH_CHOICES.pointShape.join(", ")}.`);
    if (style.fill !== undefined && (!isFiniteNumber(style.fill) || style.fill < 0 || style.fill > 1))
      throw jobErr(job, `“points.${key}.fill” must be between 0 and 1.`);
    if (style.outline !== undefined && (!isFiniteNumber(style.outline) || style.outline < 0))
      throw jobErr(job, `“points.${key}.outline” must be 0 or more.`);
    if (style.outlineColor !== undefined && typeof style.outlineColor !== "string")
      throw jobErr(job, `“points.${key}.outlineColor” must be a color string.`);
    if (style.label !== undefined && typeof style.label !== "boolean")
      throw jobErr(job, `“points.${key}.label” must be a boolean.`);
    if (style.labelOffset !== undefined) {
      if (!isPlainObject(style.labelOffset) || !isFiniteNumber(style.labelOffset.x) || !isFiniteNumber(style.labelOffset.y))
        throw jobErr(job, `“points.${key}.labelOffset” must be { x, y } numbers.`);
    }
    out[key] = style;
  }
  return out;
}

/** Additional tick positions as the tool spells them (seq 402): a list
 *  of finite numbers in the axis's data units, at most 500 (the file
 *  reader's cap, so MCP and files agree). */
function validatedTickList(job: McpJob, key: string, value: unknown): number[] {
  if (!Array.isArray(value) || !value.every(isFiniteNumber))
    throw jobErr(job, `option “${key}” must be a list of tick positions (finite numbers) — got ${JSON.stringify(value)}.`);
  if (value.length > 500)
    throw jobErr(job, `option “${key}” lists ${value.length} tick positions — at most 500 are drawn; trim the list.`);
  return [...new Set(value as number[])];
}

/** A scale bar as the tool spells it (seq 401): `{ length, label?, color? }`
 *  — a positive length in the axis's data units, an optional label, an
 *  optional #rrggbb colour. */
function validatedScaleBar(job: McpJob, key: string, value: unknown): { length: number; label?: string; color?: string } {
  if (!isPlainObject(value))
    throw jobErr(job, `option “${key}” must be a scale bar object { length, label?, color? } — got ${JSON.stringify(value)}.`);
  for (const field of Object.keys(value))
    if (!["length", "label", "color"].includes(field))
      throw jobErr(job, `unknown scale bar field “${field}” on “${key}” — use length, label or color.`);
  if (!isFiniteNumber(value.length) || (value.length as number) <= 0)
    throw jobErr(job, `option “${key}.length” must be a positive number (the bar's length in data units) — got ${JSON.stringify(value.length)}.`);
  if (value.label !== undefined && typeof value.label !== "string")
    throw jobErr(job, `option “${key}.label” must be a string — got ${JSON.stringify(value.label)}.`);
  if (value.color !== undefined && (typeof value.color !== "string" || !/^#[0-9a-fA-F]{6}$/.test(value.color)))
    throw jobErr(job, `option “${key}.color” must be a #rrggbb colour — got ${JSON.stringify(value.color)}.`);
  return {
    length: value.length as number,
    ...(typeof value.label === "string" && value.label.trim() ? { label: value.label } : {}),
    ...(typeof value.color === "string" ? { color: value.color } : {}),
  };
}

function validatedPlace(job: McpJob, name: string, value: unknown): { x: number; y: number } {
  if (!isPlainObject(value) || !isFiniteNumber(value.x) || !isFiniteNumber(value.y))
    throw jobErr(job, `“${name}” must be { x, y } numbers.`);
  return { x: value.x, y: value.y };
}

/** An axis break as the tool spells it (B17): `{ segments, style?,
 *  gapPercent?, ranges? }` — 2 or 3 segments, a style of `|`, `/` or
 *  `\`, a gap of 0–50% of the axis, and one `{ min?, max?, step? }` range
 *  per segment (blank ends resolve from the axis limits or the plotted
 *  data). Anything else is refused, naming the shape. */
function validatedAxisBreak(job: McpJob, key: string, value: unknown): AxisBreak {
  const brk = sanitizeAxisBreak(value);
  if (!brk)
    throw jobErr(
      job,
      `option “${key}” must be { segments: 2 or 3, style?: "|" | "/" | "\\", gapPercent?: 0–50, ranges?: [{ min?, max?, step? }] } — got ${JSON.stringify(value)}.`,
    );
  return brk;
}

/** An axis number format as the tool spells it: `{ format, decimals? }`
 *  (see `AxisNumberFormat`). `format` omitted reads as "auto"; `decimals`
 *  omitted reads as 2. Unknown fields are rejected. */
function validatedNumberFormat(job: McpJob, key: string, value: unknown): AxisNumberFormat {
  if (!isPlainObject(value)) throw jobErr(job, `option “${key}” must be an object { format?, decimals? }.`);
  for (const field of Object.keys(value))
    if (!["format", "decimals"].includes(field))
      throw jobErr(job, `unknown number-format field “${field}” on “${key}” — use format or decimals.`);
  const format = value.format ?? "auto";
  if (typeof format !== "string" || !["auto", "decimal", "scientific", "power", "scientificE"].includes(format))
    throw jobErr(
      job,
      `option “${key}.format” must be one of: auto, decimal, scientific, power, scientificE — got ${JSON.stringify(format)}.`,
    );
  const out: AxisNumberFormat = { format: format as AxisNumberFormat["format"] };
  if (value.decimals !== undefined) {
    if (typeof value.decimals !== "number" || !Number.isInteger(value.decimals) || value.decimals < 0 || value.decimals > 15)
      throw jobErr(job, `option “${key}.decimals” must be a whole number from 0 to 15 — got ${JSON.stringify(value.decimals)}.`);
    out.decimals = value.decimals;
  }
  return out;
}

/** Reference lines as the tool spells them: `{ value }` each, with the
 *  panel's defaults (`dash`, width 1) where left out. */
function validatedRefLines(job: McpJob, value: unknown): RefLine[] {
  if (!Array.isArray(value))
    throw jobErr(
      job,
      `“refLines” must be a list of { value, dash?, width?, color?, label?, labelPlace?, band? }.`,
    );
  // The panel and the file reader both cap at MAX_REF_LINES; past it the
  // extra lines would draw now and silently vanish on reload (sweep 139).
  if (value.length > MAX_REF_LINES)
    throw jobErr(job, `“refLines” lists ${value.length} lines — at most ${MAX_REF_LINES} are kept; trim the list.`);
  return value.map((line, i) => {
    if (!isPlainObject(line) || !isFiniteNumber(line.value))
      throw jobErr(job, `“refLines[${i}].value” must be a number (the value on the value axis).`);
    for (const field of Object.keys(line))
      if (!["value", "dash", "width", "color", "label", "labelPlace", "band"].includes(field))
        throw jobErr(
          job,
          `unknown refLines field “${field}” on refLines[${i}] — use value, dash, width, color, label, labelPlace or band.`,
        );
    if (line.dash !== undefined && !((GRAPH_CHOICES.lineDash as readonly string[]).includes(line.dash as string)))
      throw jobErr(job, `“refLines[${i}].dash” must be one of: ${GRAPH_CHOICES.lineDash.join(", ")}.`);
    if (
      line.width !== undefined &&
      (!isFiniteNumber(line.width) || line.width < GRAPH_LIMITS.lineWidth.min || line.width > GRAPH_LIMITS.lineWidth.max)
    )
      throw jobErr(
        job,
        `“refLines[${i}].width” must be between ${GRAPH_LIMITS.lineWidth.min} and ${GRAPH_LIMITS.lineWidth.max}.`,
      );
    if (line.color !== undefined && (typeof line.color !== "string" || !/^#[0-9a-f]{6}$/i.test(line.color)))
      throw jobErr(
        job,
        `“refLines[${i}].color” must be a #rrggbb color (the saved-file format — anything else vanishes on reload, and a band without its own fill misreads it as hex).`,
      );
    if (line.label !== undefined && typeof line.label !== "string")
      throw jobErr(job, `“refLines[${i}].label” must be a string.`);
    if (line.labelPlace !== undefined && !((REF_LABEL_PLACES as readonly string[]).includes(line.labelPlace as string)))
      throw jobErr(job, `“refLines[${i}].labelPlace” must be one of: ${REF_LABEL_PLACES.join(", ")}.`);
    let band: RefLine["band"];
    if (line.band !== undefined) {
      if (!isPlainObject(line.band))
        throw jobErr(job, `“refLines[${i}].band” must be an object { kind, amount?, group?, fill?, opacity? }.`);
      const b = line.band;
      for (const field of Object.keys(b))
        if (!["kind", "amount", "group", "fill", "opacity"].includes(field))
          throw jobErr(
            job,
            `unknown band field “${field}” on refLines[${i}].band — use kind, amount, group, fill or opacity.`,
          );
      if (!((REF_BAND_KINDS as readonly string[]).includes(b.kind as string)))
        throw jobErr(job, `“refLines[${i}].band.kind” must be one of: ${REF_BAND_KINDS.join(", ")}.`);
      // The field the other kind reads may ride along (the panel keeps
      // it across a kind toggle), but a present one must still be
      // valid — never silently dropped (sweep 139).
      if (b.amount !== undefined && (!isFiniteNumber(b.amount) || (b.amount as number) <= 0))
        throw jobErr(job, `“refLines[${i}].band.amount” must be a number greater than 0.`);
      if (b.kind === "plusminus" && b.amount === undefined)
        throw jobErr(job, `“refLines[${i}].band.amount” must be a number greater than 0 for a “plusminus” band.`);
      if (b.group !== undefined && (typeof b.group !== "string" || !b.group))
        throw jobErr(job, `“refLines[${i}].band.group” must be a data set name.`);
      if (b.kind !== "plusminus" && b.group === undefined)
        throw jobErr(job, `“refLines[${i}].band.group” must be a data set name for a “${String(b.kind)}” band.`);
      // The field the kind does not read is refused, not silently dropped:
      // a caller passing both meant one of them to count (sweep 139).
      if (b.kind === "plusminus" && b.group !== undefined)
        throw jobErr(job, `“refLines[${i}].band.group” does not apply to a “plusminus” band — it reads amount.`);
      if (b.kind !== "plusminus" && b.amount !== undefined)
        throw jobErr(
          job,
          `“refLines[${i}].band.amount” does not apply to a “${String(b.kind)}” band — it reads group.`,
        );
      if (b.fill !== undefined && (typeof b.fill !== "string" || !/^#[0-9a-f]{6}$/i.test(b.fill)))
        throw jobErr(job, `“refLines[${i}].band.fill” must be a #rrggbb color (the saved-file format).`);
      if (b.opacity !== undefined && (!isFiniteNumber(b.opacity) || (b.opacity as number) < 0 || (b.opacity as number) > 1))
        throw jobErr(job, `“refLines[${i}].band.opacity” must be between 0 and 1.`);
      band = { kind: b.kind as RefBandKind };
      if (b.amount !== undefined) band.amount = b.amount as number;
      if (b.group !== undefined) band.group = b.group as string;
      if (b.fill !== undefined) band.fill = b.fill as string;
      if (b.opacity !== undefined) band.opacity = b.opacity as number;
    }
    const out: RefLine = { value: line.value, dash: (line.dash as RefLine["dash"]) ?? "dash", width: line.width ?? 1 };
    if (line.color !== undefined) out.color = line.color as string;
    if (line.label !== undefined) out.label = line.label as string;
    if (line.labelPlace !== undefined) out.labelPlace = line.labelPlace as RefLine["labelPlace"];
    if (band !== undefined) out.band = band;
    return out;
  });
}

/** One linked analysis id, checked: a missing id, one naming a non-analysis, or a
 *  single-link field naming another table's analysis is an error (Low #260); one not
 *  computed yet is a warning (the graph still builds — it shows the link as missing
 *  until the analysis is run). */
function checkLink(
  job: McpJob,
  key: string,
  value: string,
  state: GraphJobState,
  tableId: string | undefined,
  warnings: string[],
): void {
  const linked = state.nodes[value];
  if (!linked) throw jobErr(job, `${missingNodeJobMessage("analysis", value)} for option “${key}”. Run titer_list_projects to see the analyses.`);
  if (linked.type !== "analysis")
    throw jobErr(job, `“${value}” for option “${key}” is a ${linked.type}, not an analysis.`);
  // Poisson / multiple-logistic overlays fit the LINKED model's
  // parameters on THIS graph's table (graph-figure.ts), so a cross-table
  // link draws another analysis's fit on the wrong data while the
  // warning below claims the cached result is read — refuse it instead
  // (Low #260). Same-table links keep the warning path.
  if ((key === "poissonAnalysisId" || key === "multiLogisticAnalysisId") && tableId && linked.parentId !== tableId)
    throw jobErr(
      job,
      `option “${key}” links analysis “${linked.name}”, which belongs to another table — this overlay is fitted with the linked model's parameters on this graph's table, so link an analysis of this graph's table instead.`,
    );
  // Not for `sigAnalysisIds`: a multi-source significance list names copy
  // tables by design, so another table is the normal case there. For the
  // single-link fields a cross-table link is refused (Low #260): export
  // fits the linked analysis's PARAMETERS on this graph's table (only a
  // frozen/orphaned analysis renders its cached result), so accepting it
  // would silently show a model fitted to the wrong data.
  if (key !== "sigAnalysisIds" && tableId && linked.parentId !== tableId)
    throw jobErr(
      job,
      `option “${key}” links analysis “${linked.name}” from another table — link an analysis of this graph's table, or omit the link.`,
    );
  if (!linked.cachedResult)
    warnings.push(
      `Linked analysis “${linked.name}” (${key}) has not been computed yet — the graph will show it as missing until it is run (titer_run_analysis).`,
    );
}

/**
 * A partial `GraphOptions` as the tool spells it, validated field by
 * field. Unknown keys are rejected (the error names the valid fields);
 * a linked analysis that doesn't exist is an error; a single-link field
 * naming an analysis of another table is an error (Low #260; the
 * multi-source `sigAnalysisIds` list is exempt); a linked analysis that
 * isn't computed yet is a warning (the graph still builds — it shows
 * the link as missing until the analysis is run). `baseOptions` is what the patch merges over — a
 * new graph's defaults on build, the graph's stored options on update —
 * and checks that pair two options (seq 365) read the effective value:
 * patch, else base, else the factory default.
 */
function validateGraphOptions(
  job: McpJob,
  raw: unknown,
  state: GraphJobState,
  tableId: string | undefined,
  graphType?: string,
  baseOptions?: Partial<GraphOptions>,
): { options: Partial<GraphOptions>; warnings: string[]; clears: string[] } {
  if (raw === undefined || raw === null) return { options: {}, warnings: [], clears: [] };
  if (!isPlainObject(raw)) throw jobErr(job, `“options” must be an object of graph options.`);
  const options: Record<string, unknown> = {};
  const warnings: string[] = [];
  // Text styles an empty object clears (2.0.20 F13): the key must come off
  // the merged options, not linger as an undefined dead key (seq 375).
  const clears: string[] = [];
  const knownConstants = new Set(allConstantNames(state.nodes, state.rootOrder));
  for (const [key, value] of Object.entries(raw)) {
    if (!GRAPH_OPTION_KEYS.includes(key))
      throw jobErr(
        job,
        `unknown graph option “${key}” — the graph options are: ${GRAPH_OPTION_KEYS.join(", ")}.`,
      );
    if (key in CHOICE_FIELDS) {
      const choices = GRAPH_CHOICES[CHOICE_FIELDS[key]] as readonly string[];
      if (typeof value !== "string" || !choices.includes(value))
        throw jobErr(job, `option “${key}” must be one of: ${choices.join(", ")} — got ${JSON.stringify(value)}.`);
      options[key] = value;
    } else if (LIMIT_FIELDS.includes(key)) {
      const { min, max } = GRAPH_LIMITS[key as keyof typeof GRAPH_LIMITS];
      if (!isFiniteNumber(value) || value < min || value > max)
        throw jobErr(
          job,
          Number.isFinite(max)
            ? `option “${key}” must be between ${min} and ${max} — got ${JSON.stringify(value)}.`
            : `option “${key}” must be ${min} or more — got ${JSON.stringify(value)}.`,
        );
      options[key] = value;
    } else if (PLAIN_NUMBER_FIELDS.includes(key)) {
      if (!isFiniteNumber(value)) throw jobErr(job, `option “${key}” must be a number — got ${JSON.stringify(value)}.`);
      options[key] = value;
    } else if (POSITIVE_NUMBER_FIELDS.includes(key)) {
      if (!isFiniteNumber(value) || value <= 0)
        throw jobErr(job, `option “${key}” must be a positive number — got ${JSON.stringify(value)}.`);
      options[key] = value;
    } else if (NUMBER_FORMAT_FIELDS.includes(key)) {
      options[key] = validatedNumberFormat(job, key, value);
    } else if (BOOLEAN_FIELDS.includes(key)) {
      if (typeof value !== "boolean") throw jobErr(job, `option “${key}” must be a boolean — got ${JSON.stringify(value)}.`);
      options[key] = value;
    } else if (HEX_COLOR_FIELDS.includes(key)) {
      // The file reader keeps a graph colour only as #rrggbb (Low
      // #283/#303): anything else stores here and silently vanishes on
      // reload, so refuse it at the boundary instead.
      if (typeof value !== "string" || !/^#[0-9a-fA-F]{6}$/.test(value))
        throw jobErr(job, `option “${key}” must be a #rrggbb colour — got ${JSON.stringify(value)}.`);
      options[key] = value;
    } else if (STRING_FIELDS.includes(key)) {
      if (typeof value !== "string") throw jobErr(job, `option “${key}” must be a string — got ${JSON.stringify(value)}.`);
      if (COLOUR_FIELDS.includes(key) && !/^#[0-9a-fA-F]{6}$/.test(value))
        throw jobErr(job, `option “${key}” must be a #rrggbb colour — got ${JSON.stringify(value)}.`);
      options[key] = value;
    } else if (LINK_FIELDS.includes(key)) {
      if (typeof value !== "string" || !value) throw jobErr(job, `option “${key}” must be an analysis id.`);
      checkLink(job, key, value, state, tableId, warnings);
      options[key] = value;
    } else if (key === "sigAnalysisIds") {
      if (!Array.isArray(value) || !value.every((v) => typeof v === "string" && v))
        throw jobErr(job, `option “sigAnalysisIds” must be a list of analysis ids (strings).`);
      for (const id of value) checkLink(job, key, id, state, tableId, warnings);
      options[key] = [...new Set(value)];
    } else if (key === "flowPopulationIds") {
      // FlowJo (seq 450): the histogram's overlaid populations — a list of
      // population ids; whether they exist in the sample's gating tree is
      // the caller's check (build/update validate against the sample).
      if (!Array.isArray(value) || !value.every((v) => typeof v === "string" && v))
        throw jobErr(job, `option “flowPopulationIds” must be a list of population ids (strings).`);
      options[key] = [...new Set(value)];
    } else if (CONSTANT_HOOK_FIELDS.includes(key)) {
      if (typeof value !== "string" || !value) throw jobErr(job, `option “${key}” must be an info constant's name.`);
      if (!knownConstants.has(value))
        warnings.push(`Info constant “${value}” (${key}) does not exist yet — the hook resolves live once the constant is added.`);
      options[key] = value;
    } else if (key === "sigPairs") {
      if (!Array.isArray(value) || !value.every((v) => typeof v === "string"))
        throw jobErr(job, `option “sigPairs” must be a list of comparison keys (strings).`);
      options[key] = value;
    } else if (key === "sets") {
      if (!Array.isArray(value) || !value.every((v) => typeof v === "string" && v))
        throw jobErr(job, `option “sets” must be a list of data-set names (strings).`);
      options[key] = value;
    } else if (key === "refLines") {
      options[key] = validatedRefLines(job, value);
    } else if (key === "xBreak" || key === "yBreak" || key === "y2Break") {
      options[key] = validatedAxisBreak(job, key, value);
    } else if (NUMBER_LIST_FIELDS.includes(key)) {
      options[key] = validatedTickList(job, key, value);
    } else if (SCALE_BAR_FIELDS.includes(key)) {
      // null (or an empty object) clears the bar (Low #213): omitting the
      // key preserves it, so a client needs an explicit clear value.
      if (value === null || (isPlainObject(value) && Object.keys(value).length === 0)) clears.push(key);
      else options[key] = validatedScaleBar(job, key, value);
    } else if (key === "palette") {
      options[key] = validatedPalette(job, value);
    } else if (key === "series") {
      options[key] = validatedSeries(job, value);
    } else if (key === "points") {
      options[key] = validatedPoints(job, value);
    } else if (key === "legend" || key === "note") {
      options[key] = validatedPlace(job, key, value);
    } else if (key === "fontFamily") {
      // The graph's font face (seq 352): a known family, or null to clear
      // back to the Default font preference (the text-style clears path).
      if (value === null) clears.push(key);
      else {
        const family = readGraphFontFamily(value);
        if (family === undefined)
          throw jobErr(
            job,
            `option “fontFamily” must be a known font family (${TEXT_FONT_FAMILIES.filter((f) => f.family).map((f) => f.label).join(", ")}) or null for the default font.`,
          );
        options[key] = family;
      }
    } else if (key === "pointOffsets") {
      if (!isPlainObject(value))
        throw jobErr(job, `option “pointOffsets” must be an object keyed by point key ("<column>#<row>") with { x, y } offsets.`);
      const out: Record<string, { x: number; y: number }> = {};
      for (const [pkey, p] of Object.entries(value)) {
        if (!/#\d+$/.test(pkey))
          throw jobErr(job, `“pointOffsets.${pkey}” is not a point key ("<column>#<row>").`);
        out[pkey] = validatedPlace(job, `pointOffsets.${pkey}`, p);
      }
      // Seq 365 loud refusal: a nudge moves only points that carry keys.
      // On a graph type whose points carry none (or this same call summing
      // XY replicates to their mean, whose points are keyless centers),
      // storing the offsets would silently move nothing — refuse by name.
      if (Object.keys(out).length) {
        const keyed = ["xy-scatter", "xy-bar-scatter", "grouped-scatter", "grouped-bars-scatter", "grouped-bars", "grouped-hbars"];
        if (graphType !== undefined && !keyed.includes(graphType))
          throw jobErr(
            job,
            `option “pointOffsets” (seq 365 hand nudges) applies only where points carry keys — xy-scatter, xy-bar-scatter, grouped-scatter, grouped-bars-scatter and grouped-bars/grouped-hbars with points shown; a “${graphType}” graph's points carry no keys to nudge.`,
          );
        // Seq 365 summary path first (mirrors the Format panel's gate in
        // graph-view.tsx): on a summary-format grouped table the grouped
        // builders draw no individual points at all — grouped-scatter
        // skips its points trace and the bars points overlay requires
        // replicates — so keyed offsets would store and move nothing.
        // The primary table's format governs (multi-table graphs refuse
        // mixed formats in validateGraphSources). Checked before the pair
        // checks below: no points exist here whatever they say.
        if (
          graphType !== undefined &&
          (graphType === "grouped-scatter" ||
            graphType === "grouped-bars-scatter" ||
            graphType === "grouped-bars" ||
            graphType === "grouped-hbars") &&
          tableId !== undefined
        ) {
          const tableNode = state.nodes[tableId];
          const data = tableNode?.type === "table" ? tableNode.data : undefined;
          if (data) {
            const summary = summaryFormatOf(data);
            if (summary !== "replicates")
              throw jobErr(
                job,
                `option “pointOffsets” needs individual points — a “${graphType}” graph over a summary-format table (“${summary}”) draws stored centers, no points carry keys to nudge; the Format panel does not offer nudges there either.`,
              );
          }
        }
        // Effective pair values (seq 365 remainder): a patch that omits
        // showPoints / xyReplicates / xyStyle still lands over the base
        // options (stored on update, new-graph defaults on build), so the
        // pair checks read patch → base → factory default, never the patch
        // alone. An invalid-typed patch value falls back here and is then
        // rejected by its own field check when the loop reaches it.
        const effShowPoints =
          typeof raw.showPoints === "boolean" ? raw.showPoints : (baseOptions?.showPoints ?? DEFAULT_GRAPH_OPTIONS.showPoints);
        const effXyReplicates =
          typeof raw.xyReplicates === "string" ? raw.xyReplicates : (baseOptions?.xyReplicates ?? DEFAULT_GRAPH_OPTIONS.xyReplicates);
        const effXyStyle = typeof raw.xyStyle === "string" ? raw.xyStyle : baseOptions?.xyStyle;
        if (graphType === "xy-scatter" && effXyReplicates === "mean" && effXyStyle !== "spaghetti")
          throw jobErr(
            job,
            `option “pointOffsets” needs individual points — xyReplicates “mean” draws keyless summarized points nothing would move.`,
          );
        if ((graphType === "grouped-bars" || graphType === "grouped-hbars") && effShowPoints === false)
          throw jobErr(
            job,
            `option “pointOffsets” needs the points overlay — a “${graphType}” graph without “showPoints” draws bars only, so no points carry keys to nudge (the Format panel refuses the nudge rows there too).`,
          );
      }
      options[key] = out;
    } else if (TEXT_STYLE_FIELDS.includes(key)) {
      // One text element's own style (2.0.20 F13): a style object with at
      // least one usable field; an empty object clears the element's style.
      if (!isPlainObject(value))
        throw jobErr(
          job,
          `option “${key}” must be a text style object { fontFamily?, fontSize?, color?, bold?, italic?, underline? } — an empty object clears the style.`,
        );
      const cleaned = readTextStyle(value);
      if (cleaned === undefined) {
        if (Object.keys(value).length === 0) clears.push(key);
        else
          throw jobErr(
            job,
            `option “${key}” names no usable style — use a known font family, a size 6–72, a #rrggbb colour, or bold/italic/underline.`,
          );
      } else options[key] = cleaned;
    }
  }
  return { options: options as Partial<GraphOptions>, warnings, clears };
}

// ── Figure layout validation ─────────────────────────────────────────

/** A figure-layout patch as the tools spell it: the fields of the
 *  store's `updateFigure` patch, minus `panels` on create (a created
 *  figure's panels come from `graph_ids`; place them by hand with
 *  `titer_update_figure`). */
export interface ValidatedFigureLayout {
  patch: FigurePatch;
  /** The panels the figure ends up with (create: built from `graph_ids`;
   *  update: the patched panels, or the figure's current ones). */
  panels: FigurePanel[];
  /** Panels a preset dropped from the grid (seq 308): their graphs stay
   *  in the project, unassigned — the caller lists them as unplaced. */
  unplaced: FigurePanel[];
}

function reqInt(job: McpJob, name: string, value: unknown, min: number): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min)
    throw jobErr(job, `“${name}” must be a whole number, ${min} or more — got ${JSON.stringify(value)}.`);
  return value;
}

function validateFigureLayout(
  job: McpJob,
  raw: unknown,
  state: GraphJobState,
  panels: FigurePanel[],
  grid: FigureGrid,
  allowPanels: boolean,
  /** What a partial label style / figure size merges over: the editor's
   *  defaults on create, the figure's own on update — the patch replaces
   *  them wholesale, so a partial update must carry the untouched fields. */
  base: { labelStyle: FigureLabelStyle; figureSize: FigureSize },
): ValidatedFigureLayout {
  if (raw === undefined || raw === null) {
    // No layout: panels + grid as given, nothing else to change. A shared
    // legend the figure already has stays valid only if the panels still
    // agree — checked by the caller through `panels`/`grid` when it
    // matters (update-figure checks it; create-figure starts at "none").
    return { patch: {}, panels, unplaced: [] };
  }
  if (!isPlainObject(raw))
    throw jobErr(
      job,
      `“layout” must be an object { grid?, preset?, figureSize?, labelStyle?, figureTitle?, figureTitleStyle?, sharedLegend?, backgroundColor?, dpi?, panels? }.`,
    );
  const patch: FigurePatch = {};
  let nextPanels = panels;
  let nextGrid = grid;
  const unplaced: FigurePanel[] = [];

  if (raw.grid !== undefined) {
    if (!isPlainObject(raw.grid)) throw jobErr(job, `“layout.grid” must be { rows, cols }.`);
    const rows = reqInt(job, "layout.grid.rows", raw.grid.rows, 1);
    const cols = reqInt(job, "layout.grid.cols", raw.grid.cols, 1);
    if (cols > FIGURE_MAX_COLS)
      throw jobErr(job, `a figure has at most ${FIGURE_MAX_COLS} columns — got ${cols}.`);
    nextGrid = { rows, cols };
    patch.grid = nextGrid;
  }

  if (raw.panels !== undefined) {
    if (!allowPanels)
      throw jobErr(
        job,
        `“layout.panels” is not taken on create — the panels come from “graph_ids”. Place panels by hand with titer_update_figure.`,
      );
    if (!Array.isArray(raw.panels)) throw jobErr(job, `“layout.panels” must be a list of panels.`);
    const parsed: FigurePanel[] = raw.panels.map((p, i) => {
      if (!isPlainObject(p))
        throw jobErr(
          job,
          `panel ${i} must be an object { graphId?, kind?, imageData?, imageName?, image?, unknownKind?, graph?, x?, y?, width?, height?, label?, title?, titleStyle?, row, col, rowSpan?, colSpan? }.`,
        );
      // Seq-720 compat fields (sweep 117): a linked image's `image`
      // reference, an unknown kind, a free-placement `graph` +
      // geometry, and any fields this version doesn't know are
      // preserved, never silently dropped by a read-modify-write.
      // They are exposed by the read shape (publicPanel) and accepted
      // back here; when omitted, they carry over from the existing
      // panel at the same cell whose kind/graph is unchanged — moving
      // one panel must not destroy another's preserved payload.
      const row = reqInt(job, `panel ${i} “row”`, p.row, 0);
      const col = reqInt(job, `panel ${i} “col”`, p.col, 0);
      const existing = panels.find((q) => q.row === row && q.col === col);
      const kind = p.kind ?? "graph";
      if (kind !== "graph" && kind !== "blank" && kind !== "image" && kind !== "results")
        throw jobErr(job, `panel ${i} “kind” must be one of: graph, blank, image, results — got ${JSON.stringify(kind)}.`);
      if (kind === "graph") {
        const graphId = p.graphId;
        if (typeof graphId !== "string" || !graphId) throw jobErr(job, `panel ${i} needs a “graphId”.`);
        const graph = state.nodes[graphId];
        if (!graph) throw jobErr(job, `panel ${i} names no graph with id “${graphId}” in this project. Run titer_list_projects to see the graphs.`);
        if (graph.type !== "graph") throw jobErr(job, `panel ${i} names “${graph.name}”, a ${graph.type}, not a graph.`);
      }
      const samePanel =
        existing !== undefined &&
        (existing.kind ?? "graph") === kind &&
        (kind !== "graph" || existing.graphId === p.graphId);
      const carried = samePanel ? existing : undefined;
      // A results panel (seq 324) binds an analysis node by id: it must
      // name one (or carry one over from the panel it replaces), and the
      // node must be an analysis — a table or graph id is named back.
      let analysisId: string | undefined;
      let analysisName: string | undefined;
      if (kind === "results") {
        const raw = p.analysisId ?? p.analysis_id ?? carried?.analysisId;
        if (typeof raw !== "string" || !raw)
          throw jobErr(job, `panel ${i} needs an “analysisId” — the analysis whose live results it draws.`);
        const analysis = state.nodes[raw];
        if (!analysis)
          throw jobErr(job, `panel ${i} names no analysis with id “${raw}” in this project. Run titer_list_projects to see the analyses.`);
        if (analysis.type !== "analysis")
          throw jobErr(job, `panel ${i} names “${analysis.name}”, a ${analysis.type}, not an analysis.`);
        analysisId = raw;
        analysisName = analysis.name;
      }
      if (p.analysisName !== undefined && typeof p.analysisName !== "string")
        throw jobErr(job, `panel ${i} “analysisName” must be a string.`);
      // A linked-image reference (seq 720): { path, relative?,
      // width?, height? }, kept verbatim.
      let image: FigurePanel["image"];
      const rawImage = p.image ?? carried?.image;
      if (rawImage !== undefined) {
        if (!isPlainObject(rawImage) || typeof rawImage.path !== "string" || !rawImage.path)
          throw jobErr(job, `panel ${i} “image” must be { path, relative?, width?, height? }.`);
        image = {
          path: rawImage.path,
          ...(typeof rawImage.relative === "boolean" ? { relative: rawImage.relative } : {}),
          ...(typeof rawImage.width === "number" ? { width: rawImage.width } : {}),
          ...(typeof rawImage.height === "number" ? { height: rawImage.height } : {}),
        };
      }
      const unknownKindRaw = p.unknownKind ?? p.unknown_kind ?? carried?.unknownKind;
      if (unknownKindRaw !== undefined && typeof unknownKindRaw !== "string")
        throw jobErr(job, `panel ${i} “unknownKind” must be a string.`);
      const graphRefRaw = p.graph ?? carried?.graph;
      if (graphRefRaw !== undefined && typeof graphRefRaw !== "string")
        throw jobErr(job, `panel ${i} “graph” must be a string.`);
      const geometry: Partial<Pick<FigurePanel, "x" | "y" | "width" | "height">> = {};
      for (const key of ["x", "y", "width", "height"] as const) {
        const value = p[key] ?? carried?.[key];
        if (value !== undefined) {
          if (typeof value !== "number" || !Number.isFinite(value))
            throw jobErr(job, `panel ${i} “${key}” must be a number.`);
          geometry[key] = value;
        }
      }
      // Fields this version doesn't know ride along from the existing
      // panel (the file reader preserves them the same way).
      const KNOWN_PANEL_KEYS = new Set([
        "graphId", "kind", "imageData", "imageName", "image", "graph", "analysisId", "analysisName",
        "unknownKind", "x", "y", "width", "height", "graphName", "label",
        "labelManual", "title", "titleStyle", "row", "col", "rowSpan", "colSpan",
      ]);
      const extras: Record<string, unknown> = {};
      if (carried)
        for (const [key, value] of Object.entries(carried))
          if (!KNOWN_PANEL_KEYS.has(key)) extras[key] = value;
      // An image panel needs its picture: an embedded data URL (within
      // the cap — the file embeds it, so a huge one would bloat the
      // project) or a linked `image` reference; a blank panel needs
      // neither a graph nor a picture.
      let imageData: string | undefined;
      if (kind === "image" && p.imageData !== undefined) {
        if (typeof p.imageData !== "string" || !p.imageData.startsWith("data:image/"))
          throw jobErr(job, `panel ${i} “imageData” must be a data URL (data:image/…).`);
        if (p.imageData.length > FIGURE_IMAGE_MAX_DATA_URL)
          throw jobErr(
            job,
            `panel ${i} “imageData” is too large (${p.imageData.length} characters — at most ${FIGURE_IMAGE_MAX_DATA_URL}). Use a smaller image.`,
          );
        imageData = p.imageData;
      } else if (kind === "image") {
        imageData = carried?.imageData;
        if (!imageData && !image)
          throw jobErr(
            job,
            `panel ${i} is an image panel — it needs an “imageData” data URL (data:image/…) or a linked “image” { path }.`,
          );
      }
      if (p.imageName !== undefined && typeof p.imageName !== "string")
        throw jobErr(job, `panel ${i} “imageName” must be a string.`);
      if (p.label !== undefined && typeof p.label !== "string") throw jobErr(job, `panel ${i} “label” must be a string.`);
      if (p.labelManual !== undefined && typeof p.labelManual !== "boolean")
        throw jobErr(job, `panel ${i} “labelManual” must be a boolean.`);
      if (p.title !== undefined && typeof p.title !== "string") throw jobErr(job, `panel ${i} “title” must be a string.`);
      // One panel title's own style (2.0.20 F13): a style object; an empty
      // object clears it (the panel is rebuilt, so omitting it clears too).
      let titleStyle: TextStyle | undefined;
      if (p.titleStyle !== undefined) {
        if (!isPlainObject(p.titleStyle))
          throw jobErr(
            job,
            `panel ${i} “titleStyle” must be a text style object { fontFamily?, fontSize?, color?, bold?, italic?, underline? }.`,
          );
        titleStyle = readTextStyle(p.titleStyle);
        if (titleStyle === undefined && Object.keys(p.titleStyle).length > 0)
          throw jobErr(
            job,
            `panel ${i} “titleStyle” names no usable style — use a known font family, a size 6–72, a #rrggbb colour, or bold/italic/underline.`,
          );
      }
      const graph = kind === "graph" ? state.nodes[p.graphId as string] : undefined;
      return {
        ...extras,
        graphId: kind === "graph" ? (p.graphId as string) : "",
        ...(kind === "graph" ? {} : { kind }),
        ...(imageData ? { imageData } : {}),
        ...((p.imageName ?? carried?.imageName)
          ? { imageName: (p.imageName ?? carried?.imageName) as string }
          : {}),
        ...(image ? { image } : {}),
        ...(kind === "results" ? { analysisId, analysisName } : {}),
        ...(graphRefRaw ? { graph: graphRefRaw as string } : {}),
        ...(unknownKindRaw ? { unknownKind: unknownKindRaw as string } : {}),
        ...geometry,
        graphName: graph?.name,
        label: (p.label as string | undefined) ?? "",
        labelManual: p.labelManual as boolean | undefined,
        title: (p.title as string | undefined) ?? "",
        ...(titleStyle ? { titleStyle } : {}),
        row,
        col,
        rowSpan: p.rowSpan === undefined ? 1 : reqInt(job, `panel ${i} “rowSpan”`, p.rowSpan, 1),
        colSpan: p.colSpan === undefined ? 1 : reqInt(job, `panel ${i} “colSpan”`, p.colSpan, 1),
      } as FigurePanel;
    });
    // Labels are (re)assigned in reading order, except ones typed by hand.
    nextPanels = assignLabels(parsed);
    const dupes = duplicateLabels(nextPanels);
    if (dupes.length) throw jobErr(job, `panels share a label: ${dupes.join(", ")} — give each panel its own label.`);
    for (let a = 0; a < nextPanels.length; a++)
      for (let b = a + 1; b < nextPanels.length; b++)
        if (panelsOverlap(nextPanels[a], nextPanels[b]))
          throw jobErr(
            job,
            `panels “${nextPanels[a].label}” and “${nextPanels[b].label}” overlap — move one to a free cell.`,
          );
    patch.panels = nextPanels;
  }

  // An arrangement preset (seq 308) re-grids the figure to one of the nine
  // shapes ("2x2" / "2×2"); it wins over an explicit `grid`, and it applies
  // to whatever panels are in effect (the patched ones, or the figure's
  // current ones). It never deletes a graph: panels that no longer fit are
  // unplaced, and the caller reports them.
  if (raw.preset !== undefined) {
    const preset = parseFigurePreset(raw.preset);
    if (!preset)
      throw jobErr(
        job,
        `“layout.preset” must be one of the 9 arrangement presets (${FIGURE_ARRANGEMENT_PRESETS.map(presetLabel).join(", ")}) — got ${JSON.stringify(raw.preset)}.`,
      );
    const regridded = applyFigurePreset(nextPanels, preset);
    nextPanels = regridded.panels;
    nextGrid = regridded.grid;
    unplaced.push(...regridded.unplaced);
    patch.grid = nextGrid;
    patch.panels = nextPanels;
  }

  // Panels must fit the grid — whether the grid is new or the figure's own.
  for (const p of nextPanels)
    if (p.row + p.rowSpan > nextGrid.rows || p.col + p.colSpan > nextGrid.cols)
      throw jobErr(
        job,
        `panel “${p.label}” (row ${p.row}, col ${p.col}, ${p.rowSpan}×${p.colSpan}) does not fit the ${nextGrid.rows}×${nextGrid.cols} grid — pass a grid that fits, or move the panel.`,
      );

  if (raw.figureSize !== undefined) {
    if (!isPlainObject(raw.figureSize)) throw jobErr(job, `“layout.figureSize” must be { widthIn, heightIn }.`);
    const widthIn = raw.figureSize.widthIn === undefined ? base.figureSize.widthIn : raw.figureSize.widthIn;
    const heightIn = raw.figureSize.heightIn === undefined ? base.figureSize.heightIn : raw.figureSize.heightIn;
    if (!isFiniteNumber(widthIn) || !isFiniteNumber(heightIn))
      throw jobErr(job, `“layout.figureSize” needs numbers for widthIn and heightIn (inches).`);
    const checked = validateFigureSize({ widthIn, heightIn });
    if (checked.reason || !checked.size) throw jobErr(job, checked.reason ?? "bad figure size.");
    patch.figureSize = checked.size;
  }

  if (raw.labelStyle !== undefined) {
    if (!isPlainObject(raw.labelStyle))
      throw jobErr(job, `“layout.labelStyle” must be { position?, fontSizePt?, bold?, fontFamily?, color?, italic?, underline? }.`);
    const labelStyle: FigureLabelStyle = { ...base.labelStyle };
    if (raw.labelStyle.position !== undefined) {
      const positions = ["top-left", "top-right", "above-panel"] as const;
      if (typeof raw.labelStyle.position !== "string" || !(positions as readonly string[]).includes(raw.labelStyle.position))
        throw jobErr(job, `“layout.labelStyle.position” must be one of: top-left, top-right, above-panel.`);
      labelStyle.position = raw.labelStyle.position as LabelPosition;
    }
    if (raw.labelStyle.fontSizePt !== undefined) {
      if (!isFiniteNumber(raw.labelStyle.fontSizePt) || raw.labelStyle.fontSizePt <= 0)
        throw jobErr(job, `“layout.labelStyle.fontSizePt” must be a positive number.`);
      labelStyle.fontSizePt = raw.labelStyle.fontSizePt;
    }
    if (raw.labelStyle.bold !== undefined) {
      if (typeof raw.labelStyle.bold !== "boolean") throw jobErr(job, `“layout.labelStyle.bold” must be a boolean.`);
      labelStyle.bold = raw.labelStyle.bold;
    }
    // The labels' face and ink (2.0.20 F13): validated like a text style;
    // null clears one field back to the defaults.
    const fontFields = ["fontFamily", "color", "italic", "underline"] as const;
    const fontHint: Record<(typeof fontFields)[number], string> = {
      fontFamily: "a known font family",
      color: "a #rrggbb colour",
      italic: "a boolean",
      underline: "a boolean",
    };
    for (const k of fontFields) {
      const v = (raw.labelStyle as Record<string, unknown>)[k];
      if (v === undefined) continue;
      if (v === null) {
        delete (labelStyle as unknown as Record<string, unknown>)[k];
        continue;
      }
      const cleaned = readTextStyle({ [k]: v });
      if (cleaned?.[k] === undefined)
        throw jobErr(job, `“layout.labelStyle.${k}” must be ${fontHint[k]} — got ${JSON.stringify(v)}.`);
      (labelStyle as unknown as Record<string, unknown>)[k] = cleaned[k];
    }
    patch.labelStyle = labelStyle;
  }

  if (raw.figureTitle !== undefined) {
    if (typeof raw.figureTitle !== "string") throw jobErr(job, `“layout.figureTitle” must be a string.`);
    patch.figureTitle = raw.figureTitle;
  }

  // The figure title's own style (2.0.20 F13): a style object; an empty
  // object clears it (the reducer drops an undefined patch field).
  if (raw.figureTitleStyle !== undefined) {
    if (!isPlainObject(raw.figureTitleStyle))
      throw jobErr(
        job,
        `“layout.figureTitleStyle” must be a text style object { fontFamily?, fontSize?, color?, bold?, italic?, underline? } — an empty object clears the style.`,
      );
    const cleaned = readTextStyle(raw.figureTitleStyle);
    if (cleaned === undefined && Object.keys(raw.figureTitleStyle).length > 0)
      throw jobErr(
        job,
        `“layout.figureTitleStyle” names no usable style — use a known font family, a size 6–72, a #rrggbb colour, or bold/italic/underline.`,
      );
    patch.figureTitleStyle = cleaned;
  }

  if (raw.sharedLegend !== undefined) {
    if (raw.sharedLegend !== "none" && raw.sharedLegend !== "shared")
      throw jobErr(job, `“layout.sharedLegend” must be "none" or "shared".`);
    patch.sharedLegend = raw.sharedLegend as SharedLegend;
  }

  // The page's background colour: a #rrggbb hex; null clears it back to white.
  if (raw.backgroundColor !== undefined) {
    if (raw.backgroundColor === null) {
      patch.figureBackground = undefined;
    } else if (typeof raw.backgroundColor !== "string" || !/^#[0-9a-f]{6}$/i.test(raw.backgroundColor)) {
      throw jobErr(job, `“layout.backgroundColor” must be a #rrggbb hex colour — got ${JSON.stringify(raw.backgroundColor)}.`);
    } else {
      patch.figureBackground = raw.backgroundColor;
    }
  }

  if (raw.dpi !== undefined) {
    if (typeof raw.dpi !== "string" || !(FIGURE_RESOLUTIONS as readonly string[]).includes(raw.dpi))
      throw jobErr(job, `“layout.dpi” must be one of: ${FIGURE_RESOLUTIONS.join(", ")}.`);
    patch.dpi = raw.dpi as Resolution;
  }

  for (const key of Object.keys(raw))
    if (
      ![
        "panels",
        "grid",
        "preset",
        "figureSize",
        "labelStyle",
        "figureTitle",
        "figureTitleStyle",
        "sharedLegend",
        "backgroundColor",
        "dpi",
      ].includes(key)
    )
      throw jobErr(
        job,
        `unknown layout field “${key}” — use grid, preset, figureSize, labelStyle, figureTitle, figureTitleStyle, sharedLegend, backgroundColor, dpi (and panels on update).`,
      );

  // A shared legend is only sound when every panel's graph draws the same
  // series in the same colours — the editor refuses it otherwise, and so
  // does this tool (sharedLegendCheck's reason is the error).
  const effectiveLegend = patch.sharedLegend;
  if (effectiveLegend === "shared") {
    const check = sharedLegendCheck(nextPanels, state.nodes);
    if (!check.ok) throw jobErr(job, check.reason ?? "these panels cannot share one legend.");
  }

  return { patch, panels: nextPanels, unplaced };
}

/** A panel as the tool output spells it (snake_case, like the other tools).
 *  The picture itself is never listed — it is large, and the listing stays
 *  small; `has_image` says whether an image panel holds one. */
const publicPanel = (p: FigurePanel) => ({
  graph_id: p.graphId,
  kind: p.kind ?? "graph",
  ...(p.imageName ? { image_name: p.imageName } : {}),
  ...(p.kind === "image" ? { has_image: Boolean(p.imageData) } : {}),
  ...(p.kind === "results" ? { analysis_id: p.analysisId, analysis_name: p.analysisName } : {}),
  // Seq-720 compat payload, exposed so a read-modify-write can send
  // it back instead of destroying it (sweep 117): a linked image
  // read as kind "image" with has_image false and no way to re-send
  // it, an unknown kind read as plain "blank".
  ...(p.image ? { image: p.image } : {}),
  ...(p.unknownKind ? { unknown_kind: p.unknownKind } : {}),
  ...(p.graph ? { graph: p.graph } : {}),
  ...(p.x !== undefined ? { x: p.x } : {}),
  ...(p.y !== undefined ? { y: p.y } : {}),
  ...(p.width !== undefined ? { width: p.width } : {}),
  ...(p.height !== undefined ? { height: p.height } : {}),
  label: p.label,
  title: p.title,
  row: p.row,
  col: p.col,
  row_span: p.rowSpan,
  col_span: p.colSpan,
});

// ── The nine jobs ────────────────────────────────────────────────────

// ── FlowJo (seq 450) ────────────────────────────────────────────────

/** A flow graph's options against its sample: the named parameters must
 *  be the sample's, the named populations must be in its gating tree, and
 *  the sample is always the graph's parent — a flow graph never plots
 *  another sample. Missing picks default to the sample's first two
 *  parameters (histogram: the first only), as the UI's create-graph path
 *  does. Returns the effective flow picks (defaults filled in). */
function validateFlowGraphOptions(
  job: McpJob,
  graphType: GraphType,
  parentId: string,
  ref: FlowSampleRef,
  options: Partial<GraphOptions>,
): { flowSampleId: string; flowXParam: string; flowYParam?: string } {
  const paramNames = ref.parameters.map((p) => p.name);
  if (!paramNames.length) throw jobErr(job, `sample “${ref.name}” has no parameters to plot.`);
  const xParam = options.flowXParam ?? paramNames[0];
  if (!paramNames.includes(xParam))
    throw jobErr(job, `“${xParam}” is not a parameter of sample “${ref.name}” — the parameters are: ${paramNames.join(", ")}.`);
  const isHistogram = graphType === "flow-histogram";
  const yParam = isHistogram ? undefined : (options.flowYParam ?? paramNames[1] ?? paramNames[0]);
  if (yParam !== undefined && !paramNames.includes(yParam))
    throw jobErr(job, `“${yParam}” is not a parameter of sample “${ref.name}” — the parameters are: ${paramNames.join(", ")}.`);
  const popIds = new Set((ref.gating?.populations ?? []).map((p) => p.id));
  const popId = options.flowPopulationId;
  if (popId !== undefined && !popIds.has(popId))
    throw jobErr(job, `no population “${popId}” in sample “${ref.name}” — run titer_flow_population_stats to see its populations.`);
  for (const id of options.flowPopulationIds ?? []) {
    if (!popIds.has(id))
      throw jobErr(job, `no population “${id}” in sample “${ref.name}” — run titer_flow_population_stats to see its populations.`);
  }
  return { flowSampleId: parentId, flowXParam: xParam, ...(yParam !== undefined ? { flowYParam: yParam } : {}) };
}

/** Build-graph title + name rules (seq 761), mirroring the UI store's
 *  createGraph: an explicit `options.title` always wins (even blank);
 *  otherwise the caller's `name` becomes the drawn title; otherwise
 *  the source's name is suggested when title autocomplete is on
 *  (the store action does this only when no options are passed at
 *  all, which the MCP merge would otherwise defeat). A `name` a
 *  sibling already holds is refused before anything is created —
 *  the reducer's rename-into-duplicate refusal, surfaced as an
 *  error instead of a silently unrenamed "successful" graph. */
function buildGraphTitle(
  job: McpJob,
  merged: GraphOptions,
  patch: Partial<GraphOptions>,
  name: string | undefined,
  sourceName: string,
  siblingsTaken: boolean,
): GraphOptions {
  if (name !== undefined && siblingsTaken)
    throw jobErr(job, `a graph named “${name}” already exists under “${sourceName}” — pick another name.`);
  if ("title" in patch) return merged;
  if (name !== undefined) return { ...merged, title: name };
  return loadAutocompleteTitles() ? { ...merged, title: sourceName } : merged;
}

/** `titer_build_graph`: a graph of `graph_type` on `table_id`, with a
 *  partial `GraphOptions` over the type's defaults (incl. its palette
 *  and the table's error format, exactly as the UI's create-graph path).
 *  `source_table_ids` (#48) adds further tables of the same type, whose
 *  data sets the graph also plots — see `src/lib/multi-table.ts`.
 *  A flow graph (`flow-*`) takes a sample node as `table_id` instead:
 *  the graph is parented under the sample and plots it (FlowJo on, and
 *  the parameters / populations named in `options` must be the sample's).
 *  Synchronous — the builders are pure TS over table data + cached
 *  results. */
export function executeBuildGraph(job: McpJob, deps: GraphJobDeps): GraphJobOutcome {
  const args = argsOf(job);
  const tableId = reqStr(job, args, "table_id");
  const graphType = reqStr(job, args, "graph_type");
  const name = optStr(job, args, "name");
  if (name !== undefined && name === "") throw jobErr(job, `“name” must not be empty.`);
  const state = deps.getState();
  const table = state.nodes[tableId];
  if (!table) throw jobErr(job, `${missingNodeJobMessage("table", tableId)} Run titer_list_tables to see the tables.`);
  // FlowJo (seq 450): a sample parent takes a flow graph, not a table
  // graph — the graph is parented under the sample it plots.
  if (table.type === "sample") {
    if (!isFlowGraphType(graphType as GraphType))
      throw jobErr(
        job,
        `“${graphType}” is not a flow graph — a sample takes: ${FLOW_GRAPH_OPTIONS.map((o) => o.value).join(", ")}.`,
      );
    if (!isFlowEnabled()) throw jobErr(job, `FlowJo is off — turn it on in Preferences to make flow graphs.`);
    const ref = readFlowSample(table.flowSample);
    if (!ref) throw jobErr(job, `sample “${table.name}” has no flow data recorded.`);
    if (args.source_table_ids !== undefined && args.source_table_ids !== null)
      throw jobErr(job, `a flow graph plots one sample — “source_table_ids” does not apply.`);
    const { options, warnings } = validateGraphOptions(job, args.options, state, undefined, graphType);
    const flow = validateFlowGraphOptions(job, graphType as GraphType, tableId, ref, options);
    const clash = name !== undefined && Object.values(state.nodes).some((n) => n.parentId === tableId && n.name === name);
    const merged: GraphOptions = buildGraphTitle(
      job,
      { ...newGraphOptions(graphType as GraphType), ...options, ...flow },
      options,
      name,
      table.name,
      clash,
    );
    const createGraph = need(job, deps.createGraph, "create a graph");
    const graphId = createGraph(tableId, graphType as GraphType, merged, undefined, name);
    const result: Record<string, unknown> = { project_id: job.project_id, graph_id: graphId, graph_type: graphType };
    if (warnings.length) result.warnings = warnings;
    return { result, created: { graph_id: graphId } };
  }
  if (table.type !== "table") throw jobErr(job, `“${table.name}” is a ${table.type}, not a table.`);
  const tableType = table.tableType;
  if (!tableType) throw jobErr(job, `table “${table.name}” has no table type recorded.`);
  const offered = GRAPH_OPTIONS_BY_TABLE[tableType].map((o) => o.value);
  if (!(offered as readonly string[]).includes(graphType))
    throw jobErr(
      job,
      `graph type “${graphType}” is not offered for a ${TABLE_TYPE_LABELS[tableType]} table — ` +
        `the types for this table are: ${offered.join(", ")}.`,
    );
  // The extra tables, when any: same type as the primary, rows lining up
  // where the graph needs them to (the merge's own checks).
  let sourceTableIds: string[] | undefined;
  if (args.source_table_ids !== undefined && args.source_table_ids !== null) {
    const errors = validateGraphSources(table, args.source_table_ids, state.nodes);
    if (errors.length) throw jobErr(job, errors.join(" "));
    sourceTableIds = [...(args.source_table_ids as string[])];
  }
  const defaults = newGraphOptions(graphType as GraphType, table.data?.errorFormat);
  const { options, warnings } = validateGraphOptions(job, args.options, state, tableId, graphType, defaults);
  const clash = name !== undefined && Object.values(state.nodes).some((n) => n.parentId === tableId && n.name === name);
  const merged: GraphOptions = buildGraphTitle(
    job,
    {
      ...defaults,
      ...options,
    },
    options,
    name,
    table.name,
    clash,
  );
  const createGraph = need(job, deps.createGraph, "create a graph");
  const graphId = createGraph(tableId, graphType as GraphType, merged, sourceTableIds, name);
  const result: Record<string, unknown> = { project_id: job.project_id, graph_id: graphId, graph_type: graphType };
  if (sourceTableIds?.length) result.source_table_ids = sourceTableIds;
  if (warnings.length) result.warnings = warnings;
  return { result, created: { graph_id: graphId } };
}

/** `titer_update_graph`: a partial `GraphOptions` merged over the
 *  graph's current options (the reducer replaces them wholesale, so the
/** `titer_update_graph`: a partial `GraphOptions` merged over the
 *  graph's current options (the reducer replaces them wholesale, so the
 *  merge happens here). Same validation as build. `source_table_ids`
 *  (#48) replaces the graph's extra tables outright (empty clears them).
 *  With `graph_type` (seq 244) it changes the graph's type instead — the
 *  type must be offered for the graph's table, the new type's defaults
 *  apply (title and size kept, as in the UI), and `options`, when given
 *  with it, merge over the current ones and apply to the new type — and
 *  `source_table_ids`, when given with it, still changes the sources
 *  (the three parts apply together, never just the type).
 *  At least one of the three is required. */
export function executeUpdateGraph(job: McpJob, deps: GraphJobDeps): GraphJobOutcome {
  const args = argsOf(job);
  const graphId = reqStr(job, args, "graph_id");
  const graphType = optStr(job, args, "graph_type");
  if (graphType === undefined && args.options === undefined && args.source_table_ids === undefined)
    throw jobErr(job, `needs “options” — the graph options to change —, “source_table_ids” to change the graph’s sources, or “graph_type” to change the graph’s type.`);
  const state = deps.getState();
  const node = state.nodes[graphId];
  if (!node) throw jobErr(job, `${missingNodeJobMessage("graph", graphId)} Run titer_list_projects to see the graphs.`);
  if (node.type !== "graph") throw jobErr(job, `“${node.name}” is a ${node.type}, not a graph.`);
  const tableId = node.parentId && state.nodes[node.parentId]?.type === "table" ? node.parentId : undefined;
  const { options, warnings, clears } = validateGraphOptions(job, args.options, state, tableId, graphType ?? node.graphType, node.graphOptions ?? undefined);
  // FlowJo (seq 450): a flow graph's options name its sample's parameters
  // and populations — validate the merged picks (current + this patch,
  // for the target type) before anything lands, and keep the effective
  // picks (defaults filled in) to carry into the dispatch below, so a
  // histogram changing into a 2-D type gains its Y parameter.
  const sampleId = node.parentId && state.nodes[node.parentId]?.type === "sample" ? node.parentId : undefined;
  let flowPicks: { flowSampleId: string; flowXParam: string; flowYParam?: string } | undefined;
  if (sampleId && args.options !== undefined) {
    const ref = readFlowSample(state.nodes[sampleId].flowSample);
    if (ref) {
      const merged: GraphOptions = { ...DEFAULT_GRAPH_OPTIONS, ...(node.graphOptions ?? {}), ...options };
      flowPicks = validateFlowGraphOptions(job, (graphType ?? node.graphType) as GraphType, sampleId, ref, merged);
    }
  }
  // A source change is validated before anything is dispatched, so a bad
  // source list aborts before a type change (or an options change) lands —
  // the three parts of one call (graph_type, source_table_ids, options)
  // apply together or not at all.
  const hasSources = args.source_table_ids !== undefined && args.source_table_ids !== null;
  if (hasSources) {
    const table = tableId ? state.nodes[tableId] : undefined;
    if (!table) throw jobErr(job, `the graph “${node.name}” has no data table to add sources to.`);
    const errors = validateGraphSources(table, args.source_table_ids, state.nodes);
    if (errors.length) throw jobErr(job, errors.join(" "));
  }
  const sourceTableIds = hasSources ? [...(args.source_table_ids as string[])] : undefined;
  const typeChange = graphType !== undefined && graphType !== node.graphType;
  // A type change goes through `changeGraphType`, not `updateGraph`: the
  // store takes the new type's defaults (or the caller's merged options)
  // and renames the graph for its new type. The same type with nothing to
  // change is a no-op, not a spurious undo step.
  if (!typeChange && args.options === undefined && sourceTableIds === undefined) {
    return {
      result: {
        project_id: job.project_id,
        graph_id: graphId,
        ...(graphType !== undefined ? { graph_type: graphType } : {}),
      },
    };
  }
  const result: Record<string, unknown> = { project_id: job.project_id, graph_id: graphId };
  if (typeChange) {
    if (sampleId) {
      // A flow graph changes between flow types only.
      if (!isFlowGraphType(graphType as GraphType))
        throw jobErr(
          job,
          `“${graphType}” is not a flow graph — a graph under a sample takes: ${FLOW_GRAPH_OPTIONS.map((o) => o.value).join(", ")}.`,
        );
      if (!isFlowEnabled()) throw jobErr(job, `FlowJo is off — turn it on in Preferences to change a flow graph's type.`);
    } else if (isFlowGraphType(graphType as GraphType)) {
      throw jobErr(job, `“${graphType}” is a flow graph — it needs a sample parent, and graph “${node.name}” hangs off a table.`);
    } else {
      const table = tableId ? state.nodes[tableId] : undefined;
      const tableType = table?.type === "table" ? table.tableType : undefined;
      if (!tableType) throw jobErr(job, `graph “${node.name}” has no data table, so its type can't change.`);
      const offered = GRAPH_OPTIONS_BY_TABLE[tableType];
      if (!offered.some((o) => o.value === graphType))
        throw jobErr(
          job,
          `“${graphType}” is not a graph type for a ${TABLE_TYPE_LABELS[tableType]} table — the types are: ${offered
            .map((o) => o.value)
            .join(", ")}.`,
        );
    }
    const change = need(job, deps.changeGraphType, "change a graph's type");
    if (args.options === undefined) {
      change(graphId, graphType as GraphType);
    } else {
      const merged: GraphOptions = { ...DEFAULT_GRAPH_OPTIONS, ...(node.graphOptions ?? {}), ...options, ...(flowPicks ?? {}) };
      // A text style an empty object cleared (2.0.20 F13): take its key off
      // the merged options, so no undefined dead key survives (seq 375).
      for (const k of clears) delete (merged as unknown as Record<string, unknown>)[k];
      change(graphId, graphType as GraphType, merged);
    }
    result.graph_type = graphType;
  }
  if (sourceTableIds !== undefined) {
    need(job, deps.setGraphSources, "change a graph's source tables")(graphId, [...sourceTableIds]);
    result.source_table_ids = [...sourceTableIds];
  }
  if (args.options !== undefined && !typeChange) {
    const merged: GraphOptions = { ...DEFAULT_GRAPH_OPTIONS, ...(node.graphOptions ?? {}), ...options, ...(flowPicks ?? {}) };
    // A text style an empty object cleared (2.0.20 F13): take its key off
    // the merged options, so no undefined dead key survives (seq 375).
    for (const k of clears) delete (merged as unknown as Record<string, unknown>)[k];
    need(job, deps.updateGraph, "update a graph")(graphId, merged);
  }
  if (warnings.length) result.warnings = warnings;
  return { result };
}

/** `titer_clone_graph`: Prism's clone — the graph, its data table and
 *  the analyses shown on it, with the Y values cleared by default
 *  (`clearY`/`clearX`/`clearTitles`, as the clone dialog offers them). */
export function executeCloneGraph(job: McpJob, deps: GraphJobDeps): GraphJobOutcome {
  const args = argsOf(job);
  const graphId = reqStr(job, args, "graph_id");
  const state = deps.getState();
  const node = state.nodes[graphId];
  if (!node) throw jobErr(job, `${missingNodeJobMessage("graph", graphId)} Run titer_list_projects to see the graphs.`);
  if (node.type !== "graph") throw jobErr(job, `“${node.name}” is a ${node.type}, not a graph.`);
  const table = node.parentId ? state.nodes[node.parentId] : undefined;
  if (!table || table.type !== "table") throw jobErr(job, `the graph “${node.name}” has no data table to clone.`);
  const raw = args.options;
  const cloneOptions: CloneOptions = { ...DEFAULT_CLONE_OPTIONS };
  if (raw !== undefined && raw !== null) {
    if (!isPlainObject(raw)) throw jobErr(job, `“options” must be an object { clearY?, clearX?, clearTitles? }.`);
    for (const key of Object.keys(raw)) {
      if (!["clearY", "clearX", "clearTitles"].includes(key))
        throw jobErr(job, `unknown clone option “${key}” — use clearY, clearX or clearTitles.`);
      if (typeof raw[key] !== "boolean") throw jobErr(job, `clone option “${key}” must be a boolean.`);
      cloneOptions[key as keyof CloneOptions] = raw[key] as boolean;
    }
  }
  const newGraphId = need(job, deps.cloneGraph, "clone a graph")(graphId, cloneOptions);
  return {
    result: { project_id: job.project_id, graph_id: newGraphId },
    created: { graph_id: newGraphId },
  };
}

/** `titer_unify_graphs` (seq 633): unify `target_graph_ids` to the
 *  source graph's style — the seq 458 operation, as an MCP tool. The
 *  plan is computed from live state first (so a bad source, a bad
 *  target, or nothing mappable is a plain error before anything is
 *  dispatched), then the store action applies the same plan as one
 *  undoable step. The plan's group id is passed through the dispatch,
 *  so the id the result reports is the id the store assigns — the
 *  reducer must not roll a second one. The result names the shared
 *  group and, per target, what applied, what did not map and why, and
 *  what was a no-op — never the full options (a target's new options
 *  are a whole graph's style). */
export function executeUnifyGraphs(job: McpJob, deps: GraphJobDeps): GraphJobOutcome {
  const args = argsOf(job);
  const sourceId = reqStr(job, args, "source_graph_id");
  const rawTargets = args.target_graph_ids;
  if (!Array.isArray(rawTargets) || rawTargets.some((v) => typeof v !== "string" || v === "")) {
    throw jobErr(job, `“target_graph_ids” must be a list of graph ids.`);
  }
  const targetIds = [...(rawTargets as string[])];
  if (!targetIds.length) throw jobErr(job, "needs at least one target graph id.");
  const seen = new Set<string>();
  for (const id of targetIds) {
    if (seen.has(id)) throw jobErr(job, `graph “${id}” is listed twice — unify each target once.`);
    seen.add(id);
  }
  const state = deps.getState();
  const source = state.nodes[sourceId];
  if (!source) throw jobErr(job, `${missingNodeJobMessage("graph", sourceId)} Run titer_list_projects to see the graphs.`);
  if (source.type !== "graph") throw jobErr(job, `“${source.name}” is a ${source.type}, not a graph.`);
  for (const id of targetIds) {
    const target = state.nodes[id];
    if (!target) throw jobErr(job, `${missingNodeJobMessage("graph", id)} Run titer_list_projects to see the graphs.`);
    if (target.type !== "graph") throw jobErr(job, `“${target.name}” is a ${target.type}, not a graph.`);
  }
  const planned = unifyGraphsPlan(state.nodes, sourceId, targetIds);
  if ("error" in planned) throw jobErr(job, planned.error);
  need(job, deps.unifyGraphs, "unify graphs")(sourceId, targetIds, planned.plan.groupId);
  return {
    result: {
      project_id: job.project_id,
      source_graph_id: sourceId,
      unify_group_id: planned.plan.groupId,
      joined: planned.plan.joined,
      targets: planned.plan.results.map((r) => ({
        id: r.id,
        applied: r.applied,
        skipped: r.skipped,
        ...(r.noop ? { noop: r.noop } : {}),
      })),
    },
  };
}

/** The project's graphs, in sidebar order (tables in root order, each
 *  table's children in child order) — the `graph_ids` default. */
function allGraphIds(state: GraphJobState): string[] {
  const ids: string[] = [];
  for (const rootId of state.rootOrder) {
    const root = state.nodes[rootId];
    if (!root || root.type !== "table") continue;
    for (const childId of state.childOrder[rootId] ?? [])
      if (state.nodes[childId]?.type === "graph") ids.push(childId);
  }
  return ids;
}

/** `titer_create_figure`: a multi-panel layout over the given graphs —
 *  all graphs when `graph_ids` is omitted. `layout` is the figure's
 *  grid/title shape (see `validateFigureLayout`). */
export function executeCreateFigure(job: McpJob, deps: GraphJobDeps): GraphJobOutcome {
  const args = argsOf(job);
  const state = deps.getState();
  let graphIds: string[];
  if (args.graph_ids === undefined || args.graph_ids === null) {
    graphIds = allGraphIds(state);
    if (!graphIds.length)
      throw jobErr(job, "this project has no graphs yet — build one with titer_build_graph first, or pass graph_ids.");
  } else {
    if (!Array.isArray(args.graph_ids) || !args.graph_ids.every((v) => typeof v === "string"))
      throw jobErr(job, `“graph_ids” must be a list of graph ids.`);
    graphIds = [...(args.graph_ids as string[])];
    const seen = new Set<string>();
    for (const id of graphIds) {
      if (seen.has(id)) throw jobErr(job, `graph “${id}” is listed twice — a figure shows each graph once.`);
      seen.add(id);
      const graph = state.nodes[id];
      if (!graph) throw jobErr(job, `${missingNodeJobMessage("graph", id)} Run titer_list_projects to see the graphs.`);
      if (graph.type !== "graph") throw jobErr(job, `“${graph.name}” is a ${graph.type}, not a graph.`);
    }
  }
  const names: Record<string, string> = {};
  for (const id of graphIds) names[id] = state.nodes[id]?.name ?? id;
  const { panels, grid } = newFigurePanels(graphIds, names);
  const {
    patch,
    panels: finalPanels,
    unplaced,
  } = validateFigureLayout(job, args.layout, state, panels, grid, false, {
    labelStyle: DEFAULT_LABEL_STYLE,
    figureSize: DEFAULT_FIGURE_SIZE,
  });
  const figureId = need(job, deps.createFigure, "create a figure")(graphIds);
  if (Object.keys(patch).length) need(job, deps.updateFigure, "lay out a figure")(figureId, patch);
  return {
    result: {
      project_id: job.project_id,
      figure_id: figureId,
      panels: finalPanels.map(publicPanel),
      unplaced: unplaced.map(publicPanel),
    },
    created: { figure_id: figureId },
  };
}

/** `titer_update_figure`: panels, grid, titles — the `layout` patch, as
 *  the store's `updateFigure` takes it. */
export function executeUpdateFigure(job: McpJob, deps: GraphJobDeps): GraphJobOutcome {
  const args = argsOf(job);
  const figureId = reqStr(job, args, "figure_id");
  if (args.layout === undefined) throw jobErr(job, `needs “layout” — the figure fields to change.`);
  const state = deps.getState();
  const node = state.nodes[figureId];
  if (!node) throw jobErr(job, `${missingNodeJobMessage("figure", figureId)} Run titer_list_projects to see the figures.`);
  if (node.type !== "figure") throw jobErr(job, `“${node.name}” is a ${node.type}, not a figure.`);
  const currentPanels = node.panels ?? [];
  const currentGrid = node.grid ?? { rows: 1, cols: 1 };
  const { patch, panels, unplaced } = validateFigureLayout(job, args.layout, state, currentPanels, currentGrid, true, {
    labelStyle: node.labelStyle ?? DEFAULT_LABEL_STYLE,
    figureSize: node.figureSize ?? DEFAULT_FIGURE_SIZE,
  });
  // A shared legend the figure already has must still hold after a
  // panel/grid change.
  const effectiveLegend = patch.sharedLegend ?? node.sharedLegend ?? "none";
  if (effectiveLegend === "shared") {
    const check = sharedLegendCheck(panels, state.nodes);
    if (!check.ok) throw jobErr(job, check.reason ?? "these panels cannot share one legend.");
  }
  if (!Object.keys(patch).length) throw jobErr(job, `“layout” changes nothing — pass a field to change.`);
  need(job, deps.updateFigure, "update a figure")(figureId, patch);
  return {
    result: {
      project_id: job.project_id,
      figure_id: figureId,
      panels: panels.map(publicPanel),
      unplaced: unplaced.map(publicPanel),
    },
  };
}

/** `titer_create_info_sheet`: an info sheet at the project root,
 *  optionally linked to one table (as the UI allows). A new sheet starts
 *  with Prism's six default constants, empty. */
export function executeCreateInfoSheet(job: McpJob, deps: GraphJobDeps): GraphJobOutcome {
  const args = argsOf(job);
  const linkedTableId = optStr(job, args, "linked_table_id");
  const state = deps.getState();
  if (linkedTableId !== undefined) {
    const table = state.nodes[linkedTableId];
    if (!table) throw jobErr(job, `${missingNodeJobMessage("table", linkedTableId)} to link the info sheet to.`);
    if (table.type !== "table") throw jobErr(job, `“${table.name}” is a ${table.type}, not a table.`);
  }
  const sheetCount = state.rootOrder.filter((id) => state.nodes[id]?.type === "info").length;
  if (sheetCount >= MAX_INFO_SHEETS)
    throw jobErr(job, `this project already has ${MAX_INFO_SHEETS} info sheets, the most Prism allows.`);
  const infoSheetId = need(job, deps.createInfoSheet, "create an info sheet")(linkedTableId ?? null);
  return {
    result: { project_id: job.project_id, info_sheet_id: infoSheetId, name: "Info Sheet" },
    created: { info_sheet_id: infoSheetId },
  };
}

/** `titer_update_info_sheet`: the sheet's constants/fields — a partial
 *  `InfoSheetData`, merged over the current sheet (the reducer replaces
 *  `info` wholesale, so the merge happens here). Constants set here are
 *  what graphs hook axes to. */
export function executeUpdateInfoSheet(job: McpJob, deps: GraphJobDeps): GraphJobOutcome {
  const args = argsOf(job);
  const infoSheetId = reqStr(job, args, "info_sheet_id");
  const raw = reqObj(job, args, "info");
  const state = deps.getState();
  const node = state.nodes[infoSheetId];
  if (!node) throw jobErr(job, `${missingNodeJobMessage("info sheet", infoSheetId)} Run titer_list_projects to see the info sheets.`);
  if (node.type !== "info") throw jobErr(job, `“${node.name}” is a ${node.type}, not an info sheet.`);
  const current: InfoSheetData = node.info ?? { constants: [], notes: "", linkedTableId: null };

  for (const key of Object.keys(raw))
    if (!["constants", "notes", "linkedTableId"].includes(key))
      throw jobErr(job, `unknown info field “${key}” — use constants, notes or linkedTableId.`);

  let constants = current.constants;
  if (raw.constants !== undefined) {
    if (!Array.isArray(raw.constants)) throw jobErr(job, `“info.constants” must be a list of { name, value, notes?, id? }.`);
    if (raw.constants.length > MAX_INFO_CONSTANTS)
      throw jobErr(job, `a sheet holds at most ${MAX_INFO_CONSTANTS} constants — got ${raw.constants.length}.`);
    const seenNames = new Set<string>();
    const seenIds = new Set<string>();
    constants = raw.constants.map((c, i) => {
      if (!isPlainObject(c)) throw jobErr(job, `constant ${i} must be an object { name, value, notes?, id? }.`);
      if (typeof c.name !== "string" || !c.name.trim())
        throw jobErr(job, `constant ${i} needs a non-empty “name”.`);
      if (seenNames.has(c.name)) throw jobErr(job, `two constants are named “${c.name}” — constant names must be unique in a sheet.`);
      seenNames.add(c.name);
      // Values are strings as Prism stores them ("0.5", "2018-07-23");
      // a number or boolean is stored as its plain text.
      if (typeof c.value !== "string" && typeof c.value !== "number" && typeof c.value !== "boolean")
        throw jobErr(job, `constant “${c.name}” needs a string “value” (a number is stored as its text).`);
      if (c.notes !== undefined && typeof c.notes !== "string")
        throw jobErr(job, `constant “${c.name}” “notes” must be a string.`);
      const id = c.id === undefined ? newConstantId() : c.id;
      if (typeof id !== "string" || !id) throw jobErr(job, `constant “${c.name}” “id” must be a non-empty string.`);
      if (seenIds.has(id)) throw jobErr(job, `two constants share the id “${id}”.`);
      seenIds.add(id);
      return {
        id,
        name: c.name,
        value: typeof c.value === "string" ? c.value : String(c.value),
        ...(c.notes !== undefined ? { notes: c.notes as string } : {}),
      };
    });
  }

  let notes = current.notes;
  if (raw.notes !== undefined) {
    if (typeof raw.notes !== "string") throw jobErr(job, `“info.notes” must be a string.`);
    notes = raw.notes;
  }

  let linkedTableId = current.linkedTableId ?? null;
  if (raw.linkedTableId !== undefined) {
    if (raw.linkedTableId !== null) {
      if (typeof raw.linkedTableId !== "string")
        throw jobErr(job, `“info.linkedTableId” must be a table id, or null to unlink the sheet.`);
      const table = state.nodes[raw.linkedTableId];
      if (!table) throw jobErr(job, `${missingNodeJobMessage("table", raw.linkedTableId)} to link the info sheet to.`);
      if (table.type !== "table") throw jobErr(job, `“${table.name}” is a ${table.type}, not a table.`);
      linkedTableId = raw.linkedTableId;
    } else {
      linkedTableId = null;
    }
  }

  need(job, deps.updateInfoSheet, "update an info sheet")(infoSheetId, { constants, notes, linkedTableId });
  return { result: { project_id: job.project_id, info_sheet_id: infoSheetId } };
}

/** A new drawing object's id, like the store's `genId` (seq 238). */
function newDrawingId() {
  return `drawing_${Math.random().toString(36).slice(2, 10)}`;
}

const ARRANGE_OPS: ArrangeOp[] = [
  "bring-to-front",
  "send-to-back",
  "bring-forward",
  "send-backward",
  "duplicate",
  "group",
  "ungroup",
  "delete",
  "align-left",
  "align-center",
  "align-right",
  "align-top",
  "align-middle",
  "align-bottom",
  "distribute-horizontal",
  "distribute-vertical",
  "lock",
  "unlock",
];

/** A graph or figure node, or a plain error naming what was asked for. */
function drawingSheet(job: McpJob, state: GraphJobState, nodeId: string): ProjectNode {
  const node = state.nodes[nodeId];
  if (!node)
    throw jobErr(job, `${missingNodeJobMessage("sheet", nodeId)} Run titer_list_projects to see the graphs and figures.`);
  if (node.type !== "graph" && node.type !== "figure")
    throw jobErr(job, `“${node.name}” is a ${node.type}, not a graph or a figure — drawing objects live on graphs and figures.`);
  return node;
}

/** A drawing object of `node`, or a plain error. */
function drawingObject(job: McpJob, node: ProjectNode, objectId: string): DrawingObject {
  const object = (node.drawingObjects ?? []).find((o) => o.id === objectId);
  if (!object)
    throw jobErr(job, `“${node.name}” has no drawing object “${objectId}” — add one with titer_add_drawing_object first.`);
  return object;
}

/** `titer_freeze_graph`: freeze (or unfreeze) a graph — a frozen graph
 *  draws its snapshot while the live data keep changing. */
export function executeFreezeGraph(job: McpJob, deps: GraphJobDeps): GraphJobOutcome {
  const args = argsOf(job);
  const graphId = reqStr(job, args, "graph_id");
  if (typeof args.frozen !== "boolean") throw jobErr(job, `“frozen” must be true or false.`);
  const state = deps.getState();
  const node = state.nodes[graphId];
  if (!node) throw jobErr(job, `${missingNodeJobMessage("graph", graphId)} Run titer_list_projects to see the graphs.`);
  if (node.type !== "graph") throw jobErr(job, `“${node.name}” is a ${node.type}, not a graph.`);
  if (args.frozen === true) {
    const parent = node.parentId ? state.nodes[node.parentId] : undefined;
    if (!parent?.data) {
      throw jobErr(job, `graph “${node.name}” has no data table to freeze from.`);
    }
  }
  need(job, deps.setGraphFrozen, "freeze a graph")(graphId, "graph", args.frozen as boolean);
  return { result: { project_id: job.project_id, graph_id: graphId, frozen: args.frozen } };
}

/** `titer_freeze_figure`: freeze (or unfreeze) a figure — a frozen
 *  figure draws each panel from its snapshot. */
export function executeFreezeFigure(job: McpJob, deps: GraphJobDeps): GraphJobOutcome {
  const args = argsOf(job);
  const figureId = reqStr(job, args, "figure_id");
  if (typeof args.frozen !== "boolean") throw jobErr(job, `“frozen” must be true or false.`);
  const state = deps.getState();
  const node = state.nodes[figureId];
  if (!node) throw jobErr(job, `${missingNodeJobMessage("figure", figureId)} Run titer_list_projects to see the figures.`);
  if (node.type !== "figure") throw jobErr(job, `“${node.name}” is a ${node.type}, not a figure.`);
  if (args.frozen === true) {
    const hasData = (node.panels ?? []).some((panel) => {
      const graph = state.nodes[panel.graphId];
      const parent = graph?.parentId ? state.nodes[graph.parentId] : undefined;
      return Boolean(parent?.data);
    });
    if (!hasData) {
      throw jobErr(job, `figure “${node.name}” has no panel with a data table to freeze from.`);
    }
  }
  need(job, deps.setGraphFrozen, "freeze a figure")(figureId, "figure", args.frozen as boolean);
  return { result: { project_id: job.project_id, figure_id: figureId, frozen: args.frozen } };
}

/** `titer_list_layouts`: the project's saved layouts (seq 459) — id,
 *  name and the style they carry, in saved order. Read-only: no store
 *  action runs, so a missing `savedLayouts` is an empty list, not an
 *  error. The style is the layout's content (as `titer_read_graph`
 *  returns a graph's options), so an agent can inspect one without
 *  applying it first. */
export function executeListLayouts(job: McpJob, deps: GraphJobDeps): GraphJobOutcome {
  const state = deps.getState();
  return {
    result: {
      project_id: job.project_id,
      layouts: (state.savedLayouts ?? []).map((l) => ({ id: l.id, name: l.name, style: l.style })),
    },
  };
}

/** The layout a layout job names, or a plain error pointing at the list.
 *  A project's own layout wins; a built-in id (parity2 L6) resolves to
 *  the factory layout, which `titer_apply_layout` accepts — the unknown-id
 *  error names the built-in ids so an agent can discover them here (the
 *  list tool's pinned shape carries project layouts only). */
function reqLayout(job: McpJob, state: GraphJobState, layoutId: string) {
  const layout = (state.savedLayouts ?? []).find((l) => l.id === layoutId);
  if (layout) return layout;
  const builtIn = builtinLayoutById(layoutId);
  if (builtIn) return builtIn;
  throw jobErr(
    job,
    `no saved layout with id “${layoutId}” — run titer_list_layouts to see the saved layouts. Built-in layouts (apply only): ${BUILT_IN_LAYOUTS.map((l) => l.id).join(", ")}.`,
  );
}

/** Refuse a rename/re-capture/delete aimed at a built-in layout: factory
 *  layouts ship with the app, so the way to change one is to apply it and
 *  save the result as a project layout. */
function reqProjectLayout(job: McpJob, state: GraphJobState, layoutId: string) {
  const layout = reqLayout(job, state, layoutId);
  if (builtinLayoutById(layoutId) && !(state.savedLayouts ?? []).some((l) => l.id === layoutId)) {
    throw jobErr(
      job,
      `“${layout.name}” (${layoutId}) is a built-in layout and cannot be changed in this project — apply it to a graph, adjust the graph, then save that style as a project layout with titer_save_layout.`,
    );
  }
  return layout;
}

/** The graph a layout job names, or a plain error pointing at the list. */
function reqLayoutGraph(job: McpJob, state: GraphJobState, graphId: string) {
  const node = state.nodes[graphId];
  if (!node) throw jobErr(job, `${missingNodeJobMessage("graph", graphId)} Run titer_list_projects to see the graphs.`);
  if (node.type !== "graph") throw jobErr(job, `“${node.name}” is a ${node.type}, not a graph.`);
  if (!node.graphOptions) throw jobErr(job, `graph “${node.name}” has no style to save or apply to.`);
  return node;
}

/** `titer_save_layout`: save a graph's style as a named layout in this
 *  project (seq 459). The stored name is returned — a duplicate name is
 *  numbered ("Journal (2)"), never refused — with the new layout's id. */
export function executeSaveLayout(job: McpJob, deps: GraphJobDeps): GraphJobOutcome {
  const args = argsOf(job);
  const graphId = reqStr(job, args, "graph_id");
  const name = reqStr(job, args, "name");
  const state = deps.getState();
  const node = reqLayoutGraph(job, state, graphId);
  const layoutId = need(job, deps.saveLayout, "save a layout")(graphId, name);
  // The stored name, uniquified the same way the store does (a second
  // "Journal" lands as "Journal (2)"): computed, not read back — the
  // dispatch may not have settled yet when this returns.
  const storedName = uniqueLayoutName(name, state.savedLayouts ?? []);
  return {
    result: {
      project_id: job.project_id,
      graph_id: graphId,
      layout_id: layoutId,
      name: storedName,
    },
    created: { layout_id: layoutId, layout_name: storedName, graph_name: node.name },
  };
}

/** `titer_apply_layout`: apply a saved layout to a graph (seq 459) — the
 *  graph takes the layout's style, axis labels included; everything else
 *  (data sets, scales, ranges, fits, title) stays as it was. */
export function executeApplyLayout(job: McpJob, deps: GraphJobDeps): GraphJobOutcome {
  const args = argsOf(job);
  const layoutId = reqStr(job, args, "layout_id");
  const graphId = reqStr(job, args, "graph_id");
  const state = deps.getState();
  const layout = reqLayout(job, state, layoutId);
  const node = reqLayoutGraph(job, state, graphId);
  need(job, deps.applyLayout, "apply a layout")(layoutId, graphId);
  return { result: { project_id: job.project_id, layout_id: layoutId, graph_id: graphId, layout_name: layout.name, graph_name: node.name } };
}

/** `titer_rename_layout`: rename a saved layout (seq 459). A blank name
 *  is refused here — the store would silently ignore it. */
export function executeRenameLayout(job: McpJob, deps: GraphJobDeps): GraphJobOutcome {
  const args = argsOf(job);
  const layoutId = reqStr(job, args, "layout_id");
  const name = reqStr(job, args, "name");
  if (!name.trim()) throw jobErr(job, `“name” must not be blank.`);
  const state = deps.getState();
  const layout = reqProjectLayout(job, state, layoutId);
  need(job, deps.renameLayout, "rename a layout")(layoutId, name.trim());
  return { result: { project_id: job.project_id, layout_id: layoutId, name: name.trim(), previous_name: layout.name } };
}

/** `titer_update_layout`: re-capture a saved layout from a graph's
 *  current style (seq 459) — the layout takes the graph's style as it is
 *  now; graphs that already used the layout keep their old style. */
export function executeUpdateLayout(job: McpJob, deps: GraphJobDeps): GraphJobOutcome {
  const args = argsOf(job);
  const layoutId = reqStr(job, args, "layout_id");
  const graphId = reqStr(job, args, "graph_id");
  const state = deps.getState();
  const layout = reqProjectLayout(job, state, layoutId);
  const node = reqLayoutGraph(job, state, graphId);
  need(job, deps.updateLayout, "re-capture a layout")(layoutId, graphId);
  return { result: { project_id: job.project_id, layout_id: layoutId, graph_id: graphId, layout_name: layout.name, graph_name: node.name } };
}

/** `titer_delete_layout`: delete a saved layout (seq 459) — the graphs
 *  that used it keep their style. */
export function executeDeleteLayout(job: McpJob, deps: GraphJobDeps): GraphJobOutcome {
  const args = argsOf(job);
  const layoutId = reqStr(job, args, "layout_id");
  const state = deps.getState();
  const layout = reqProjectLayout(job, state, layoutId);
  need(job, deps.deleteLayout, "delete a layout")(layoutId);
  return { result: { project_id: job.project_id, layout_id: layoutId, name: layout.name, deleted: true } };
}

/** A drawing object's fields as a job holds them: the kind and geometry
 *  required, the rest only when well-formed. A picture needs its image
 *  as a data URL under the cap, like the Insert Picture picker. */
function validateDrawingObject(
  job: McpJob,
  raw: unknown,
  // The patch validator probes through here with a dummy rect: the real
  // object's kind is checked there, so the probe must not refuse a crop
  // for being on the dummy — and its errors name "patch.crop".
  opts: { forPatch?: boolean } = {},
): DrawingObject {
  if (!isPlainObject(raw)) throw jobErr(job, `“object” must be an object { kind, x, y, width, height, ... }.`);
  const kind = raw.kind;
  if (typeof kind !== "string" || !(DRAWING_OBJECT_KINDS as readonly string[]).includes(kind))
    throw jobErr(job, `“object.kind” must be one of ${DRAWING_OBJECT_KINDS.join(", ")}.`);
  const num = (name: string, min?: number): number => {
    const value = raw[name];
    if (typeof value !== "number" || !Number.isFinite(value) || (min !== undefined && value < min))
      throw jobErr(job, `“object.${name}” must be a finite number${min !== undefined ? ` of at least ${min}` : ""}.`);
    return value;
  };
  const x = num("x");
  const y = num("y");
  // The store's placement clamp holds width/height at MIN_OBJECT_SIZE
  // (Low #335): validate to that same minimum here, so an accepted call
  // stores exactly what was asked instead of a silently clamped size.
  const width = num("width", MIN_OBJECT_SIZE);
  const height = num("height", MIN_OBJECT_SIZE);
  const object: DrawingObject = { id: newDrawingId(), kind: kind as DrawingObject["kind"], x, y, width, height };
  if (raw.text !== undefined) {
    if (typeof raw.text !== "string") throw jobErr(job, `“object.text” must be a string.`);
    object.text = raw.text;
  }
  if (raw.fontSize !== undefined) {
    if (typeof raw.fontSize !== "number" || !Number.isFinite(raw.fontSize) || raw.fontSize < 6 || raw.fontSize > 200)
      throw jobErr(job, `“object.fontSize” must be a number from 6 to 200.`);
    object.fontSize = raw.fontSize;
  }
  for (const key of ["color", "fill"] as const) {
    if (raw[key] !== undefined) {
      if (typeof raw[key] !== "string") throw jobErr(job, `“object.${key}” must be a string.`);
      object[key] = raw[key] as string;
    }
  }
  if (raw.strokeWidth !== undefined) {
    if (typeof raw.strokeWidth !== "number" || !Number.isFinite(raw.strokeWidth) || raw.strokeWidth <= 0)
      throw jobErr(job, `“object.strokeWidth” must be a positive number.`);
    object.strokeWidth = raw.strokeWidth;
  }
  if (raw.flip !== undefined) {
    if (typeof raw.flip !== "boolean") throw jobErr(job, `“object.flip” must be a boolean.`);
    if (raw.flip) object.flip = true;
  }
  if (raw.src !== undefined) {
    if (typeof raw.src !== "string" || !raw.src.startsWith("data:image/") || raw.src.length * 0.75 > MAX_PICTURE_BYTES)
      throw jobErr(
        job,
        `“object.src” must be an image data URL under ${Math.round(MAX_PICTURE_BYTES / 1_000_000)} MB.`,
      );
    object.src = raw.src;
  }
  if (kind === "picture" && object.src === undefined)
    throw jobErr(job, `a picture object needs “src” — its image as a data URL.`);
  if (raw.groupId !== undefined) {
    if (typeof raw.groupId !== "string" || raw.groupId === "")
      throw jobErr(job, `“object.groupId” must be a non-empty string.`);
    object.groupId = raw.groupId;
  }
  // Placement (seq 416–421, 425): rotation in degrees (stored normalized,
  // 0 omitted), lock, and a picture's crop as source fractions.
  if (raw.rotation !== undefined) {
    if (typeof raw.rotation !== "number" || !Number.isFinite(raw.rotation))
      throw jobErr(job, `“object.rotation” must be a finite number of degrees.`);
    const rotation = normalizeRotationDeg(raw.rotation);
    if (rotation !== 0) object.rotation = rotation;
  }
  if (raw.locked !== undefined) {
    if (typeof raw.locked !== "boolean") throw jobErr(job, `“object.locked” must be true or false.`);
    if (raw.locked) object.locked = true;
  }
  if (raw.crop !== undefined) {
    // The same shaped-crop check the patch path makes (sweep 136): a
    // malformed crop must refuse, not silently normalize to a crop the
    // caller never asked for (a string width defaulted to 1-left), and
    // only a picture can carry one — a rect/text crop would sit in the
    // store until read-back normalization dropped it.
    const c = raw.crop as Record<string, unknown> | null;
    const shaped =
      c !== null &&
      typeof c === "object" &&
      !Array.isArray(c) &&
      ["left", "top", "width", "height"].every((k) => typeof c[k] === "number" && Number.isFinite(c[k]));
    if (!shaped)
      throw jobErr(
        job,
        `“${opts.forPatch ? "patch" : "object"}.crop” must be an object { left, top, width, height } of fractions.`,
      );
    if (kind !== "picture" && !opts.forPatch)
      throw jobErr(job, `only a picture object can be cropped — a ${kind} object can't carry a crop.`);
    const crop = normalizeCrop(raw.crop);
    if (crop) object.crop = crop;
  }
  return object;
}

/** `titer_add_drawing_object`: a text/drawing/picture object on a graph
 *  or figure sheet. The id is assigned here and returned. */
export function executeAddDrawingObject(job: McpJob, deps: GraphJobDeps): GraphJobOutcome {
  const args = argsOf(job);
  const nodeId = reqStr(job, args, "node_id");
  if (args.object === undefined) throw jobErr(job, `needs “object” — the drawing object to add.`);
  const object = validateDrawingObject(job, args.object);
  const state = deps.getState();
  drawingSheet(job, state, nodeId);
  need(job, deps.addDrawingObject, "add a drawing object")(nodeId, object);
  return {
    result: { project_id: job.project_id, node_id: nodeId, object_id: object.id },
    created: { object_id: object.id },
  };
}

/** The patch fields `titer_update_drawing_object` accepts, and their
 *  validation — the same rules as the add, minus kind (which never
 *  changes) and id. */
const DRAWING_PATCH_FIELDS = ["x", "y", "width", "height", "text", "fontSize", "color", "fill", "strokeWidth", "flip", "src", "groupId", "rotation", "locked", "crop"] as const;

function validateDrawingPatch(job: McpJob, raw: unknown): Partial<Omit<DrawingObject, "id" | "kind">> {
  if (!isPlainObject(raw)) throw jobErr(job, `“patch” must be an object { ...fields to change }.`);
  for (const key of Object.keys(raw)) {
    if (!(DRAWING_PATCH_FIELDS as readonly string[]).includes(key))
      throw jobErr(job, `unknown drawing field “${key}” — use ${DRAWING_PATCH_FIELDS.join(", ")}.`);
  }
  // Reuse the add's validation: a full object built from the patch's
  // fields, with dummy geometry, then only the patched fields kept.
  // forPatch: the probe's dummy kind must not refuse a crop (the real
  // object's kind is checked in executeUpdateDrawingObject), and a
  // malformed crop refuses as "patch.crop" instead of normalizing to
  // "no crop" and silently clearing. A well-formed full-frame crop
  // still probes to undefined on purpose: the store reads that key as
  // clearing the crop.
  const probe = validateDrawingObject(
    job,
    {
      kind: "rect",
      x: 0,
      y: 0,
      width: MIN_OBJECT_SIZE,
      height: MIN_OBJECT_SIZE,
      ...raw,
    },
    { forPatch: true },
  );
  const patch: Partial<Omit<DrawingObject, "id" | "kind">> = {};
  for (const key of DRAWING_PATCH_FIELDS) {
    if (raw[key] !== undefined) (patch as Record<string, unknown>)[key] = probe[key];
  }
  return patch;
}

/** `titer_update_drawing_object`: change one drawing object. */
export function executeUpdateDrawingObject(job: McpJob, deps: GraphJobDeps): GraphJobOutcome {
  const args = argsOf(job);
  const nodeId = reqStr(job, args, "node_id");
  const objectId = reqStr(job, args, "object_id");
  if (args.patch === undefined) throw jobErr(job, `needs “patch” — the drawing fields to change.`);
  const patch = validateDrawingPatch(job, args.patch);
  if (!Object.keys(patch).length) throw jobErr(job, `“patch” changes nothing — pass a field to change.`);
  const state = deps.getState();
  const node = drawingSheet(job, state, nodeId);
  const object = drawingObject(job, node, objectId);
  // A locked object (seq 419) refuses placement changes outright here, so
  // an agent hears it cannot move instead of a silent no-op.
  if (object.locked && ["x", "y", "width", "height", "rotation"].some((k) => k in patch))
    throw jobErr(job, `drawing object “${objectId}” is locked — unlock it (arrange op “unlock”) before moving, resizing or rotating it.`);
  if ("crop" in patch && object.kind !== "picture")
    throw jobErr(job, `only a picture object can be cropped — “${objectId}” is a ${object.kind}.`);
  need(job, deps.updateDrawingObject, "update a drawing object")(nodeId, objectId, patch);
  return { result: { project_id: job.project_id, node_id: nodeId, object_id: objectId } };
}

/** `titer_delete_drawing_object`: delete one drawing object. */
export function executeDeleteDrawingObject(job: McpJob, deps: GraphJobDeps): GraphJobOutcome {
  const args = argsOf(job);
  const nodeId = reqStr(job, args, "node_id");
  const objectId = reqStr(job, args, "object_id");
  const state = deps.getState();
  const node = drawingSheet(job, state, nodeId);
  drawingObject(job, node, objectId);
  need(job, deps.deleteDrawingObject, "delete a drawing object")(nodeId, objectId);
  return { result: { project_id: job.project_id, node_id: nodeId, object_id: objectId, deleted: true } };
}

/** `titer_arrange_drawing_objects`: reorder, copy, group/ungroup or
 *  delete the selected drawing objects. */
export function executeArrangeDrawingObjects(job: McpJob, deps: GraphJobDeps): GraphJobOutcome {
  const args = argsOf(job);
  const nodeId = reqStr(job, args, "node_id");
  const op = reqStr(job, args, "op");
  if (!(ARRANGE_OPS as readonly string[]).includes(op))
    throw jobErr(job, `“op” must be one of ${ARRANGE_OPS.join(", ")}.`);
  if (!Array.isArray(args.object_ids) || !args.object_ids.length || !args.object_ids.every((v) => typeof v === "string"))
    throw jobErr(job, `“object_ids” must be a non-empty list of drawing object ids.`);
  const objectIds = [...(args.object_ids as string[])];
  const state = deps.getState();
  const node = drawingSheet(job, state, nodeId);
  for (const id of objectIds) drawingObject(job, node, id);
  need(job, deps.arrangeDrawingObjects, "arrange drawing objects")(nodeId, op as ArrangeOp, objectIds);
  return { result: { project_id: job.project_id, node_id: nodeId, op, object_ids: objectIds } };
}

/** Allowed sticky colors for floating notes. */
const FLOATING_NOTE_COLOR_SET = new Set<string>(["yellow", "gray", "green", "pink", "blue"]);

/** Largest floating-note sheet coordinate (px) the tools accept. */
const FLOATING_NOTE_COORD_MAX = 100_000;

function floatingNoteTarget(job: McpJob, state: GraphJobState, nodeId: string): ProjectNode {
  const node = state.nodes[nodeId];
  if (!node) throw jobErr(job, `${missingNodeJobMessage("sheet", nodeId)} Ask titer_list_projects for the ids.`);
  return node;
}

function validateFloatingNoteColor(job: McpJob, raw: unknown): "yellow" | "gray" | "green" | "pink" | "blue" {
  if (typeof raw !== "string" || !FLOATING_NOTE_COLOR_SET.has(raw)) {
    throw jobErr(job, `color must be yellow, gray, green, pink, or blue.`);
  }
  return raw as "yellow" | "gray" | "green" | "pink" | "blue";
}

function validateFloatingNoteCoord(job: McpJob, raw: unknown, field: "x" | "y"): number {
  // Negative sheet coordinates are refused: the UI drag clamps at 0,
  // so a note pinned off-sheet could never be dragged back (seq 744).
  // Coordinates past the generous upper bound are refused too: the
  // notes layer is overflow-hidden, so a note pinned far past the
  // sheet would be unreachable the same way (sweep 114).
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw < 0 || raw > FLOATING_NOTE_COORD_MAX) {
    throw jobErr(job, `“${field}” must be a finite number between 0 and ${FLOATING_NOTE_COORD_MAX}.`);
  }
  return raw;
}

/** `titer_add_floating_note`: pin a sticky review note to any sheet node. */
export function executeAddFloatingNote(job: McpJob, deps: GraphJobDeps): GraphJobOutcome {
  const args = argsOf(job);
  const nodeId = reqStr(job, args, "node_id");
  const text = args.text;
  if (typeof text !== "string") throw jobErr(job, `needs a “text” string.`);
  if (!text.trim()) throw jobErr(job, `“text” must not be empty.`);
  const color = args.color === undefined || args.color === null ? "yellow" : validateFloatingNoteColor(job, args.color);
  const state = deps.getState();
  const node = floatingNoteTarget(job, state, nodeId);
  const existing = node.floatingNotes ?? [];
  const step = existing.length % 5;
  const x = args.x === undefined || args.x === null ? 24 + step * 24 : validateFloatingNoteCoord(job, args.x, "x");
  const y = args.y === undefined || args.y === null ? 24 + step * 24 : validateFloatingNoteCoord(job, args.y, "y");
  // Regenerate on collision with a note already on this sheet: update
  // takes the first match and delete takes every match, so a duplicate
  // id would make the two notes indistinguishable (sweep 114).
  let id = `note_${Math.random().toString(36).slice(2, 10)}`;
  while (existing.some((n) => n.id === id)) {
    id = `note_${Math.random().toString(36).slice(2, 10)}`;
  }
  const note: FloatingNote = {
    id,
    text,
    color,
    x,
    y,
  };
  need(job, deps.updateFloatingNotes, "update floating notes")(nodeId, [...existing, note]);
  return {
    result: { project_id: job.project_id, node_id: nodeId, note_id: note.id, note },
    created: { note_id: note.id },
  };
}

/** `titer_update_floating_note`: edit text, color, or position of an existing floating note. */
export function executeUpdateFloatingNote(job: McpJob, deps: GraphJobDeps): GraphJobOutcome {
  const args = argsOf(job);
  const nodeId = reqStr(job, args, "node_id");
  const noteId = reqStr(job, args, "note_id");
  const hasText = args.text !== undefined && args.text !== null;
  const hasColor = args.color !== undefined && args.color !== null;
  const hasX = args.x !== undefined && args.x !== null;
  const hasY = args.y !== undefined && args.y !== null;
  if (!hasText && !hasColor && !hasX && !hasY) {
    throw jobErr(job, `pass at least one of text, color, x, or y to update a floating note.`);
  }
  if (hasText && typeof args.text !== "string") throw jobErr(job, `“text” must be a string.`);
  if (hasText && !(args.text as string).trim())
    throw jobErr(job, `“text” must not be empty — delete the note instead.`);
  const color = hasColor ? validateFloatingNoteColor(job, args.color) : undefined;
  const x = hasX ? validateFloatingNoteCoord(job, args.x, "x") : undefined;
  const y = hasY ? validateFloatingNoteCoord(job, args.y, "y") : undefined;
  const state = deps.getState();
  const node = floatingNoteTarget(job, state, nodeId);
  const existing = node.floatingNotes ?? [];
  const idx = existing.findIndex((n) => n.id === noteId);
  if (idx < 0) {
    throw jobErr(job, `no floating note with id “${noteId}” on sheet “${nodeId}”.`);
  }
  const current = existing[idx]!;
  const updated: FloatingNote = {
    ...current,
    ...(hasText ? { text: args.text as string } : {}),
    ...(color !== undefined ? { color } : {}),
    ...(x !== undefined ? { x } : {}),
    ...(y !== undefined ? { y } : {}),
  };
  const next = existing.map((n, i) => (i === idx ? updated : n));
  need(job, deps.updateFloatingNotes, "update floating notes")(nodeId, next);
  return {
    result: { project_id: job.project_id, node_id: nodeId, note_id: noteId, note: updated },
  };
}

/** `titer_delete_floating_note`: remove one floating note from a sheet node. */
export function executeDeleteFloatingNote(job: McpJob, deps: GraphJobDeps): GraphJobOutcome {
  const args = argsOf(job);
  const nodeId = reqStr(job, args, "node_id");
  const noteId = reqStr(job, args, "note_id");
  const state = deps.getState();
  const node = floatingNoteTarget(job, state, nodeId);
  const existing = node.floatingNotes ?? [];
  if (!existing.some((n) => n.id === noteId)) {
    throw jobErr(job, `no floating note with id “${noteId}” on sheet “${nodeId}”.`);
  }
  const next = existing.filter((n) => n.id !== noteId);
  need(job, deps.updateFloatingNotes, "update floating notes")(nodeId, next);
  return {
    result: { project_id: job.project_id, node_id: nodeId, note_id: noteId, deleted: true },
  };
}

/** `titer_list_regenerable_graphs` (read-only): the import-time
 *  `GraphPlan[]` for this project — the same plans the preview dialog
 *  shows. Errors when the project has no plans: not a Prism import, or
 *  the plans were already consumed by a regenerate run. */
export function executeListRegenerableGraphs(job: McpJob, deps: GraphJobDeps): GraphJobOutcome {
  void deps;
  const plans = getRegenPlans(job.project_id);
  if (!plans || plans.length === 0) {
    throw jobErr(
      job,
      "this project has no import-time graph plans — import a .prism or .pzfx file first, then list again (a regenerate run consumes the plans).",
    );
  }
  return {
    result: {
      project_id: job.project_id,
      proposals: plans.map((p) => ({
        proposal_id: p.proposalId,
        prism_title: p.prismTitle,
        source_table: p.sourceTableName,
        source_table_id: p.sourceTableId,
        proposed_graph_type: p.graphType,
        error: p.error,
        ...(p.linkedAnalysisId ? { linked_analysis_id: p.linkedAnalysisId } : {}),
        ...(p.linkOption ? { link_option: p.linkOption } : {}),
        ...(p.secondLinkedAnalysisId
          ? { second_linked_analysis_id: p.secondLinkedAnalysisId }
          : {}),
        origin: p.origin,
        ...(p.heuristicRule ? { heuristic_rule: p.heuristicRule } : {}),
        reconstructible: p.reconstructible,
        ...(p.reason ? { reason_if_not: p.reason } : {}),
        ...(p.derivedError ? { derived_error: p.derivedError } : {}),
        ...(p.limitNote ? { limit_note: p.limitNote } : {}),
        ...(p.layouts?.length
          ? { layouts: p.layouts.map((l) => ({ title: l.title, graph_proposal_ids: l.graphProposalIds })) }
          : {}),
      })),
    },
  };
}

/** One `decisions` entry, as the tool spells it (snake_case) — read and
 *  shape-checked here, so a wrong type is a plain error naming the entry
 *  instead of a silent drop. */
function readRegenDecision(job: McpJob, value: unknown, index: number): RegenDecision {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw jobErr(job, `“decisions[${index}]” must be an object { proposal_id, action, overrides? }.`);
  const rec = value as Record<string, unknown>;
  if (typeof rec.proposal_id !== "string" || rec.proposal_id === "")
    throw jobErr(job, `“decisions[${index}].proposal_id” must be a non-empty string.`);
  if (rec.action !== "confirm" && rec.action !== "skip")
    throw jobErr(job, `“decisions[${index}].action” must be "confirm" or "skip".`);
  let overrides: RegenDecision["overrides"];
  if (rec.overrides !== undefined && rec.overrides !== null) {
    if (typeof rec.overrides !== "object" || Array.isArray(rec.overrides))
      throw jobErr(job, `“decisions[${index}].overrides” must be an object { graph_type?, error?, name?, linked_analysis_id? }.`);
    const o = rec.overrides as Record<string, unknown>;
    for (const key of Object.keys(o)) {
      if (!["graph_type", "error", "name", "linked_analysis_id"].includes(key))
        throw jobErr(job, `unknown override “${key}” — use graph_type, error, name or linked_analysis_id.`);
    }
    const strField = (key: string): string | undefined => {
      const v = o[key];
      if (v === undefined) return undefined;
      if (typeof v !== "string") throw jobErr(job, `“decisions[${index}].overrides.${key}” must be a string.`);
      return v;
    };
    const graphType = strField("graph_type");
    const error = strField("error");
    const name = strField("name");
    let linkedAnalysisId: string | null | undefined;
    if (o.linked_analysis_id !== undefined) {
      if (o.linked_analysis_id !== null && typeof o.linked_analysis_id !== "string")
        throw jobErr(job, `“decisions[${index}].overrides.linked_analysis_id” must be a string, or null to clear the link.`);
      linkedAnalysisId = o.linked_analysis_id as string | null;
    }
    overrides = {
      ...(graphType !== undefined ? { graphType } : {}),
      ...(error !== undefined ? { error } : {}),
      ...(name !== undefined ? { name } : {}),
      ...(linkedAnalysisId !== undefined ? { linkedAnalysisId } : {}),
    };
  }
  return {
    proposalId: rec.proposal_id as string,
    action: rec.action as "confirm" | "skip",
    ...(overrides ? { overrides } : {}),
  };
}

/** `titer_regenerate_graphs` (write, synchronous — builders are pure
 *  TS): one decision per proposal is REQUIRED — no "create all", no
 *  undecided proposal, unknown ids rejected. The decisions run through
 *  `applyRegenDecisions`, the same validation + creation the preview
 *  dialog uses (graph type offered for the table, linked analysis exists
 *  and belongs to the same table). A completed run consumes the plans,
 *  so the same proposals can't rebuild the same graphs twice. */
export function executeRegenerateGraphs(job: McpJob, deps: GraphJobDeps): GraphJobOutcome {
  const args = argsOf(job);
  if (!Array.isArray(args.decisions))
    throw jobErr(job, `needs “decisions” as an array — one { proposal_id, action, overrides? } per proposed graph.`);
  const decisions = args.decisions.map((d, i) => readRegenDecision(job, d, i));
  const plans = getRegenPlans(job.project_id);
  if (!plans || plans.length === 0) {
    throw jobErr(
      job,
      "this project has no import-time graph plans — import a .prism or .pzfx file first, then regenerate (a regenerate run consumes the plans).",
    );
  }
  const report = applyRegenDecisions(plans, decisions, {
    getState: deps.getState,
    createGraph: need(job, deps.createGraph, "create a graph"),
    // Seq 962: layouts rebuild as figures when the surface can create
    // them; without it the report names the layout instead.
    createFigure: deps.createFigure,
    renameNode: need(job, deps.renameNode, "rename a graph"),
  });
  clearRegenPlans();
  return {
    result: {
      project_id: job.project_id,
      created: report.created.map((c) => ({
        graph_id: c.graphId,
        graph_type: c.graphType,
        name: c.name,
        origin: c.origin,
      })),
      skipped: report.skipped.map((s) => ({ proposal_id: s.proposalId, prism_title: s.prismTitle })),
      ...(report.figures.length
        ? { figures: report.figures.map((f) => ({ figure_id: f.figureId, name: f.name, graph_ids: f.graphIds })) }
        : {}),
      ...(report.warnings.length ? { warnings: report.warnings } : {}),
    },
    created: {
      graph_ids: report.created.map((c) => c.graphId),
      ...(report.figures.length ? { figure_ids: report.figures.map((f) => f.figureId) } : {}),
    },
  };
}
