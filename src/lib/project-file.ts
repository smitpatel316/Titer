// The Titer project file (.hlx): plain JSON, so a project is never locked
// into Titer.
//
// A file must keep opening across versions, in both directions:
//   1. Fields are only ever added, never renamed or removed.
//   2. Reading forgives: names match whatever their case, a value of the wrong
//      type falls back to its default, a broken item is skipped on its own, and
//      fields this version doesn't know are kept, so saving doesn't lose them.
// `schemaVersion` is informative; nothing branches on it.

import { readReleaseSource } from "./release-source";
import { validNoteLink } from "./floating-note";
import { boundedFlowCount } from "../flow/density";
import {
  DEFAULT_GRAPH_OPTIONS,
  DRAWING_FONT_SIZE,
  DRAWING_KINDS,
  DRAWING_OBJECT_KINDS,
  type Drawing,
  type DrawingObject,
  FILL_PATTERNS,
  GRAPH_CHOICES,
  GRAPH_LIMITS,
  MAX_DRAWINGS,
  MAX_PICTURE_BYTES,
  MAX_REF_LINES,
  REF_LABEL_PLACES,
  clamp,
  type AxisNumberFormat,
  type FigurePanel,
  FLOATING_NOTE_COLORS,
  type FloatingNote,
  type FloatingNoteColor,
  type Limits,
  type GraphInset,
  type GraphOptions,
  type GraphPalette,
  type InfoSheetData,
  type NodeType,
  PALETTE_KINDS,
  type PaletteColor,
  type PaletteKind,
  type Place,
  type PointStyle,
  type ProjectNode,
  type ProjectScript,
  REF_BAND_KINDS,
  type RefBand,
  type RefBandKind,
  type RefLine,
  type RowGroup,
  type SavedLayout,
  type TableFolder,
  SAME_AS_FILL,
  type SeriesStyle,
  SHEET_HIGHLIGHTS,
  type SheetHighlight,
  type TableData,
  TAG_COLORS,
  type TagColor,
  type Transform,
  TRANSFORMS,
  Z_WITHIN,
  SUMMARIES,
  SUMMARY_TABLES,
  isOneOf,
  type TableType,
} from "../store/types";
import { isCellBackgroundColor, parseResultCellBackgroundKey, type CellBackgroundColor } from "./cell-colors";
import { readGraphFontFamily, readTextStyle } from "../views/graphs/selected-text";
import { parseSavedLayouts } from "./saved-layouts";
import { parseTableFolders } from "./table-folders";
import { readFlowSample } from "../flow/sample";
import {
  ANOVA_POSTHOCS,
  DOSE_MODELS,
  POSTHOC_TARGETS,
  RANK_POSTHOCS,
  type AnalysisParams,
  type AnalysisResult,
} from "../stats/types";
import { PARAM_CHOICES } from "./param-choices";
import { NAMED_COLORS, paletteNamed, savedPalette } from "./palettes";
import { parseTemplateInfo, type TemplateInfo } from "./template";
import { readInfoConstants } from "./info-sheets";
import { TABLES } from "../views/tables";
import { GRAPHS, graphOptions } from "../views/graphs";
import { sanitizeAxisBreak } from "../views/graphs/axis-breaks";
import { validGraphInset } from "../views/graphs/graph-inset";
import { ANALYSES } from "../stats";
import { parsePluginAnalysisId, type PluginParamValues } from "../plugins";
import { normalizeCrop, normalizeGuides, storedRotation } from "./layout-objects";
import { isGrouped, isNested } from "./dataset";
import { isSummaryFormatValue, summarySubcolumns } from "./summary-format";
import { isDateUnit, isoDateOf, parseDateCell, type XColumnFormat, type XConversion } from "./date-time";
import { groupRuns, seriesKeyOf } from "./columns";
import { regroupDropped, regroupTable, renestDropped, renestTable, summaryColumns } from "../views/tables/table-data";
import { readCalculated, recomputeCalculated } from "./calcvars";
import { readCellFormulas, resolveCellFormulas } from "./formula-engine";
import { readLevelOrder, readVariableTypes } from "./variable-types";
import { readLinkedPaste } from "./linked-paste";
import { readSimulationSpec } from "../stats/simulation/simulate";
import { isKnownTransformKind, transformTable } from "./transform";
import {
  assignLabels,
  clampPanel,
  DEFAULT_FIGURE_SIZE,
  DEFAULT_LABEL_STYLE,
  figureDpi,
  FIGURE_SIZE_LIMITS,
  validFigureImageData,
} from "./figure";

export const PROJECT_FILE_EXTENSION = "hlx";

export interface ProjectFilePayload {
  nodes: Record<string, ProjectNode>;
  rootOrder: string[];
  /** Each table's analyses and graphs, in sidebar order. */
  childOrder: Record<string, string[]>;
  activeNodeId: string | null;
  /** The `template` envelope block of a `.pzt`/`.pzm` file (plan 38): the
   *  template's kind and its name/description/instructions. A plain `.hlx`
   *  never carries one — the saver only writes it for `.pzt`/`.pzm`. */
  template?: TemplateInfo;
  /** The name a script's SetProjectName gave the project. Omitted when unset. */
  projectName?: string;
  /** The project's saved Prism scripts (seq 228): a plain `.hlx` without
   *  any omits the field, as it omits an unset projectName. */
  scripts?: ProjectScript[];
  /** The project's saved layouts (seq 459): named style presets. A plain
   *  `.hlx` without any omits the field, like the scripts. */
  savedLayouts?: SavedLayout[];
  /** The project's table folders (seq 954): named, colored sidebar
   *  groups. A plain `.hlx` without any omits the field. */
  tableFolders?: TableFolder[];
  /** Unknown keys from a newer or hand-edited file (FF-F12): the file envelope's
   *  and the project's, kept verbatim and written back on save, so opening a
   *  newer file in this Titer doesn't silently lose its forward-compat data.
   *  Absent on files this version wrote (nothing unknown to carry). */
  fileUnknowns?: Record<string, unknown>;
  projectUnknowns?: Record<string, unknown>;
}

// ── Writing ──────────────────────────────────────────────────────────────

export function serializeProjectFile({ nodes, rootOrder, childOrder, activeNodeId, template, projectName, scripts, savedLayouts, tableFolders, fileUnknowns, projectUnknowns }: ProjectFilePayload): string {
  // A sheet only carries the flags that belong to its kind (seq 165): the
  // flags are written exactly as the reader would read them back — a flag
  // the reader drops, or one the reader derives, would mark every save/load
  // round-trip as updated. An analysis's frozen/orphaned flags only ever
  // mean anything as `true` (the reader drops anything else): a re-pointed
  // analysis carries `orphaned: false` in state, and writing it would make
  // the next open report the file as updated. Leave the flags off unless
  // true. A graph or figure's frozen flag is written as the state holds it —
  // but only when the node carries its snapshot field (seq 237 vs seq 165).
  // The flag is only ever set together with the snapshot (setGraphFrozen,
  // or the reader itself), so a frozen node whose snapshot field is present
  // but empty lost its data: the flag is written, and the reader repairs it
  // visibly (updated, unfrozen on load). A frozen node with no snapshot
  // field at all never went through the freeze machinery — its flag is stale
  // dead weight (a hand edit, or a file from before graphs could freeze) —
  // so the flag is dropped silently, as the old saver did, and the file still
  // opens unedited. The serializer never derives the flag from the snapshot
  // — only the reader does. An info sheet never carries the flag.
  const cleanNodes = Object.fromEntries(
    Object.entries(nodes).map(([id, node]) => {
      const next = { ...node };
      if (next.type === "analysis") {
        if (next.orphaned !== true) delete next.orphaned;
        if (next.frozen !== true) delete next.frozen;
      } else if (next.type === "table") {
        if (next.frozen !== true) delete next.frozen;
      } else if (next.type === "graph") {
        if (next.frozen !== true || !("frozenData" in next)) delete next.frozen;
      } else if (next.type === "figure") {
        if (next.frozen !== true || (!("frozenDataByGraph" in next) && !("frozenResultsByAnalysis" in next)))
          delete next.frozen;
      } else {
        delete next.frozen;
      }
      // Seq 954: only a table sits in a folder.
      if (next.type !== "table") delete next.folderId;
      return [id, next];
    }),
  );
  // Unknown keys go back where they came from, under the known keys — a
  // hand-edited file can't smuggle a second `nodes` or `app` past the reader.
  const project: ProjectFilePayload = {
    ...projectUnknowns,
    nodes: cleanNodes,
    rootOrder,
    childOrder,
    activeNodeId,
    ...(projectName ? { projectName } : {}),
    ...(scripts?.length ? { scripts } : {}),
    ...(savedLayouts?.length ? { savedLayouts } : {}),
    ...(tableFolders?.length ? { tableFolders } : {}),
  };
  // The `template` block lives at the file level, beside `project` (plan 38):
  // a plain `.hlx` never carries one — only the template saver passes it.
  const file = { ...fileUnknowns, app: "titer", schemaVersion: 1, savedAt: new Date().toISOString(), template, project };
  // Large projects save as compact JSON: the row-per-line pretty format
  // costs ~4x the serialize time and ~1/3 more bytes at 500k rows, and
  // nothing reads the file but JSON.parse (previous releases included, so
  // compact files still open everywhere). Small files keep the readable
  // format — a person diffing a small .hlx by hand still reads it row by row.
  const compact = JSON.stringify(file);
  return compact.length > COMPACT_SAVE_MIN ? compact + "\n" : format(file, "") + "\n";
}

/** Above this many characters a saved project goes out as compact JSON
 *  instead of the row-per-line pretty format (see serializeProjectFile). */
const COMPACT_SAVE_MIN = 1_000_000;

/** Indented JSON, with each list of plain values (a table row, the column names)
 *  on one line, so a table reads row by row. */
function format(value: unknown, indent: string): string {
  if (typeof value !== "object" || value === null) return JSON.stringify(value);
  if (Array.isArray(value) && value.every((v) => typeof v !== "object" || v === null)) return JSON.stringify(value);
  const inner = indent + "  ";
  const items = Array.isArray(value)
    ? value.map((v) => inner + format(v, inner))
    : Object.entries(value)
        .filter(([, v]) => v !== undefined)
        .map(([k, v]) => `${inner}${JSON.stringify(k)}: ${format(v, inner)}`);
  const [open, close] = Array.isArray(value) ? "[]" : "{}";
  return items.length ? `${open}\n${items.join(",\n")}\n${indent}${close}` : open + close;
}

// ── Reading ──────────────────────────────────────────────────────────────

interface ProjectIssue {
  severity: "error" | "warning";
  message: string;
  /** Machine-readable kind for the load-bearing few (`transform-dropped`:
   *  a computed table's link was dropped, so the load was lossy — a backup
   *  restore must not retire its snapshot on such a load). */
  code?: string;
}

/** `obj` without its empty (undefined) fields. */
const defined = <T extends object>(obj: T) =>
  Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as T;

/** `obj` with its known keys spelled as Titer writes them, whatever their case. */
function canonical(obj: Obj, keys: readonly string[]): Obj {
  const spelling = new Map(keys.map((k) => [k.toLowerCase(), k]));
  return Object.fromEntries(Object.entries(obj).map(([k, v]) => [spelling.get(k.toLowerCase()) ?? k, v]));
}

/** The keys of `obj` this version doesn't know (FF-F12), whatever their case —
 *  carried through a save, not dropped. */
const unknownsOf = (obj: Obj, known: readonly string[]): Obj => {
  const spelling = new Set(known.map((k) => k.toLowerCase()));
  return Object.fromEntries(Object.entries(obj).filter(([k]) => !spelling.has(k.toLowerCase())));
};

// Every field Titer knows, per level. The `satisfies` checks make TypeScript
// flag any field added to a type but not listed here.
const FILE_KEYS = ["app", "schemaVersion", "savedAt", "template", "project"];
const PROJECT_KEYS = ["nodes", "rootOrder", "childOrder", "activeNodeId", "projectName", "scripts", "savedLayouts", "tableFolders"] satisfies (keyof ProjectFilePayload)[];
// prettier-ignore
const NODE_KEYS = Object.keys({
  id: 1, type: 1, name: 1, parentId: 1, folderId: 1, floatingNotes: 1, highlight: 1, tableType: 1, data: 1, transform: 1, notes: 1, tags: 1,
  analysisType: 1, analysisParams: 1, pluginAnalysisId: 1, pluginAnalysisParams: 1, cachedResult: 1, resultCellBackgrounds: 1, frozen: 1, orphaned: 1, sourceTableName: 1, orphanedDataSet: 1, graphType: 1, graphOptions: 1, unifyGroup: 1,
  sourceTableIds: 1, releaseSource: 1,
  frozenData: 1, frozenDataByGraph: 1, frozenDataByTable: 1, frozenResultsByAnalysis: 1, drawingObjects: 1, drawingGuides: 1, drawingSnap: 1,
  panels: 1, grid: 1, figureSize: 1, labelStyle: 1, figureTitle: 1, figureTitleStyle: 1, sharedLegend: 1, figureBackground: 1, dpi: 1,
  info: 1, flowSample: 1, flowSourceSampleIds: 1,
} satisfies Record<keyof ProjectNode, 1>);
// prettier-ignore
const DATA_KEYS = Object.keys({
  columns: 1, rowTitleHeader: 1, rows: 1, groups: 1, replicates: 1, summary: 1, subgroups: 1, rowGroups: 1, excluded: 1, cellBackgrounds: 1,
  widths: 1, decimals: 1, freezeTitle: 1, hideRowTitles: 1, integerColumns: 1, notes: 1, summaryFormat: 1, errorFormat: 1, calculated: 1, cellFormulas: 1, linkedPaste: 1, simulation: 1, variableTypes: 1, labelVariable: 1, xFormat: 1, xConversion: 1, levelOrder: 1,
} satisfies Record<keyof TableData, 1>);

// Graph options without a default, by the kind of value they hold.
// Every optional GraphOptions key, except the render-time-only
// `flowPopulations` (seq 450): the live gating tree is attached at
// render time and never persisted — a saved copy would go stale the
// moment a gate is edited.
type OptionalOption = Exclude<
  { [K in keyof GraphOptions]-?: undefined extends GraphOptions[K] ? K : never }[keyof GraphOptions],
  "flowPopulations"
>;
// prettier-ignore
const OPTIONAL_OPTIONS = {
  yMin: "number", yMax: "number", yStep: "number", xMin: "number", xMax: "number", xStep: "number", y2Min: "number", y2Max: "number", y2Step: "number", binWidth: "number",
  yMinConstant: "text", yMaxConstant: "text", xMinConstant: "text", xMaxConstant: "text",
  sigAnalysisId: "text", sigAnalysisIds: "texts", sigPairs: "texts", sigSize: "number", sigGap: "number", regAnalysisId: "text", regAnalysisId2: "text", demingAnalysisId: "text", coxAnalysisId: "text", ttestAnalysisId: "text", poissonAnalysisId: "text", multiLogisticAnalysisId: "text", mlrAnalysisId: "text", smoothAnalysisId: "text", pcaAnalysisId: "text", kmeansAnalysisId: "text", hclustAnalysisId: "text", monteCarloAnalysisId: "text", crTimeVariable: "text", crStatusVariable: "text", crGroupVariable: "text", xVariable: "text", yVariable: "text", bubbleSizeVariable: "text", bubbleColorVariable: "text",
  volcanoX: "text", volcanoY: "text", volcanoLabel: "text", volcanoGroupA: "text", volcanoGroupB: "text", rightYDataset: "text", y2Label: "text", rocPositive: "text",
  flowSampleId: "text", flowXParam: "text", flowYParam: "text", flowBins: "number", flowDownsampleCap: "number", densityBandwidth: "number", ridgelineOverlap: "number",
  flowPopulationId: "text", flowPopulationIds: "texts",
  palette: "palette", series: "styles", points: "pointStyles", outlineColor: "color", pointOutlineColor: "color", errorColor: "color",
  fitColor: "color", bandColor: "color", fitDash: "dash", noTitles: "texts",
  legend: "place", note: "place", refLines: "refLines", drawings: "drawings", sets: "texts", sigShifts: "shifts",
  sigEnds: "boolean",
  groupBands: "boolean",
  // Seq 939: the UpSet order / set-count labels (absent = their defaults).
  upsetSort: "upsetSort", setShowCounts: "boolean",
  // Seq 721/723/726: error band, legend toggle, fixed-look lines.
  errorStyle: "errorStyle", errorFill: "color", errorBandOpacity: "number",
  showLegend: "boolean", legendLabels: "textsRecord", legendKeyShape: "legendKeyShape", lineColor: "color",
  sigWidth: "number", sigColor: "color", guideColor: "color", guideWidth: "number", guideDash: "dash",
  survivalBandFill: "number", censorSize: "number", censorWidth: "number", whiskerWidth: "number",
  // Bracket / survival formatting completion (seq 398/422/423).
  sigEndLength: "number", sigLabelPosition: "sigLabelPosition", sigLabelColor: "color",
  survivalBandColor: "color",
  censorSymbol: "censorSymbol", survivalAtRiskSize: "number",
  // Seq 367/371: join lines across gaps; the screen-only point cap.
  connectGaps: "boolean", screenPointCap: "number",
  // One text element's own style (2.0.19 F13): the graph title's, each axis
  // title's, the legend's, the fit note's.
  titleStyle: "textStyle", xLabelStyle: "textStyle", yLabelStyle: "textStyle", y2LabelStyle: "textStyle", legendStyle: "textStyle", noteStyle: "textStyle",
  xNumberFormat: "numberFormat", yNumberFormat: "numberFormat", y2NumberFormat: "numberFormat",
  // The graph's own font face (seq 352): a known family or none.
  fontFamily: "graphFont",
  xBreak: "axisBreak", yBreak: "axisBreak", y2Break: "axisBreak",
  inset: "inset",
  // Seq 401/402: hidden axes, additional ticks, scale bars.
  xHidden: "boolean", yHidden: "boolean", y2Hidden: "boolean",
  xTicks: "numbers", yTicks: "numbers", y2Ticks: "numbers",
  xMinorTicks: "numbers", yMinorTicks: "numbers", y2MinorTicks: "numbers",
  xScaleBar: "scaleBar", yScaleBar: "scaleBar", y2ScaleBar: "scaleBar",
  // Seq 408–414: row-title labels, frame/page colours, origins, spines,
  // Y-title placement and category ticks.
  xRowTitleLabels: "boolean",
  frameStyle: "frameStyle", paperColor: "color", plotColor: "color",
  xOrigin: "number", yOrigin: "number",
  xSpineColor: "color", ySpineColor: "color", y2SpineColor: "color",
  xSpineWidth: "number", ySpineWidth: "number", y2SpineWidth: "number",
  yTitleLocation: "number", yTitleRotation: "number",
  catTickSkip: "number", catTickRotate: "number",
  // Seq 403-407: axis scales read through GRAPH_CHOICES ("ln" included);
  // reversal, minor-tick mode, label prefix/suffix and rotation.
  xReversed: "boolean", yReversed: "boolean", y2Reversed: "boolean",
  xShowMinorTicks: "boolean", yShowMinorTicks: "boolean", y2ShowMinorTicks: "boolean",
  xTickPrefix: "text", xTickSuffix: "text", yTickPrefix: "text", yTickSuffix: "text", y2TickPrefix: "text", y2TickSuffix: "text",
  xTickAngle: "number", yTickAngle: "number", y2TickAngle: "number",
  // Seq 357: heatmap formatting completion.
  heatmapGap: "number", heatmapZMin: "number", heatmapZMax: "number",
  heatmapCellSize: "number", heatmapDecimals: "number", heatmapColorbarTitle: "text",
  heatmapCorrelation: "heatmapCorrelation",
  // Plane 3 lane B: bar labels/baseline, plotting order, grand lines, nudges.
  barLabels: "barLabels", barBaseline: "number", plotOrder: "plotOrder",
  grandMean: "boolean", grandMedian: "boolean", pointOffsets: "places",
} as const satisfies Record<OptionalOption, keyof typeof READ_OPTION>;
// A graph's links to its analyses (FF-F13): the graph options that name a
// sibling analysis node — the source of an overlay (significance brackets,
// a regression line, a Deming/Cox/t-test/Poisson/PCA/smooth/k-means/
// hierarchical-clustering/Monte-Carlo overlay). Every `*AnalysisId` option, including the two the
// old warning missed (kmeans, monte-carlo).
const GRAPH_ANALYSIS_LINKS = [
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
  "smoothAnalysisId",
  "kmeansAnalysisId",
  "hclustAnalysisId",
  "monteCarloAnalysisId",
] as const;
// The retired dose-response graph's own options (before Titer 1.0.7): no
// longer a GraphOptions field, but still read — fitsFromDoseGraphs below
// needs them to turn an old graph into a scatter + analysis — and stripped
// from every graph on the way out (see parseProjectFile).
const LEGACY_DOSE_OPTIONS = ["doseY", "doseModel", "doseShowCurve", "doseShowEquation", "doseLigandConcentration"];
// Graph option keys a Helix 1.1.5 file may carry that this version keeps
// verbatim (readOptions spreads unknown keys, the serializer writes them
// back) but does not draw (seq 720). Keeping them silently would hide that
// the graph on screen isn't the graph in the file, so the open names them.
// Seq 721/723/726 drew every one of those keys, so none is unrendered
// now; the list stays for the next newer-file key that needs the warning.
const UNRENDERED_OPTIONS: string[] = [];
// Options whose text is the user's (titles, column names), not a choice from a list.
const FREE_TEXT_OPTIONS = new Set(["title", "xLabel", "yLabel", "y2Label"]);

// Every graph option offering choices has its list, and every number its limits.
type ChoiceOption = {
  [K in keyof GraphOptions]-?: string extends GraphOptions[K] ? never : GraphOptions[K] extends string ? K : never;
}[keyof GraphOptions];
type NumberOption = { [K in keyof GraphOptions]-?: GraphOptions[K] extends number ? K : never }[keyof GraphOptions];
GRAPH_CHOICES satisfies Record<ChoiceOption, readonly string[]>;
GRAPH_LIMITS satisfies Record<NumberOption, Limits>;
import {
  LOAD_KEPT_CHOICES,
  PARAMS,
  PARAM_DEFAULTS,
  PARAM_KEYS_BY_ANALYSIS,
  isFiniteNumber,
  isIn,
  isObj,
  lower,
  oneOf,
  readParam,
  validateAnalysisParams,
  within,
  type Obj,
  type ParamKey,
} from "./project-file-params";
export { PARAM_KEYS_BY_ANALYSIS, validateAnalysisParams };
const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) > 0;
const cellText = (v: unknown) =>
  typeof v === "string" ? v : typeof v === "number" || typeof v === "boolean" ? String(v) : null;

/** A table's rows as stored cells: strings or null, at most `width` a row, and
 *  how many non-blank cells sat beyond `width` (dropped). A well-formed row —
 *  in bounds, already strings/nulls, no "" (which reads as blank) — is copied
 *  as-is; anything else goes through `cellText` cell by cell, as before. The
 *  fast path is what a file Titer itself wrote looks like, so the per-cell
 *  `cellText` calls and the second slice are skipped for every row of a
 *  500k-row table (~60% of read validation). */
function readRows(
  rawRows: unknown[],
  width: number,
): { rows: (string | null)[][]; beyond: number; badRows: number } {
  let beyond = 0;
  let badRows = 0;
  const rows = rawRows.map((row) => {
    if (!Array.isArray(row)) badRows++;
    if (
      Array.isArray(row) &&
      row.length <= width &&
      row.every((c) => c === null || typeof c === "string")
    )
      return row.slice() as (string | null)[];
    const cells = Array.isArray(row) ? row.map((c) => cellText(c)) : [];
    beyond += cells.slice(width).filter((c) => c !== null && c !== "").length;
    return cells.slice(0, width);
  });
  return { rows, beyond, badRows };
}

const isHex = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);

const isNamed = (v: unknown): v is PaletteColor => typeof v === "string" && Object.hasOwn(NAMED_COLORS, v);

/** Named colors (Titer 1.0's), by key. */
function colors(v: unknown): Record<string, PaletteColor> | undefined {
  if (!isObj(v)) return undefined;
  const out = Object.entries(v)
    .map(([k, c]) => [k, lower(c)] as const)
    .filter((e): e is [string, PaletteColor] => isNamed(e[1]));
  return out.length ? Object.fromEntries(out) : undefined;
}

/** A palette as a file holds it (a project's graph, My Palettes), or nothing if broken. */
export function readPalette(v: unknown): GraphPalette | undefined {
  if (!isObj(v)) return undefined;
  const p = canonical(v, ["name", "kind", "colors", "reversed"]);
  const colors = Array.isArray(p.colors) ? p.colors.filter(isHex) : [];
  if (typeof p.name !== "string" || !colors.length) return undefined;
  const kind = oneOf(PALETTE_KINDS, p.kind) ?? "categorical";
  // A gradient runs between two colors at least: one alone is taken at both ends.
  if (kind !== "categorical" && colors.length === 1) colors.push(colors[0]);
  return defined({ ...p, name: p.name, kind, colors, reversed: p.reversed === true || undefined });
}

/** Each series' style, keeping what this version doesn't know of it. */
function readStyles(v: unknown): Record<string, SeriesStyle> | undefined {
  if (!isObj(v)) return undefined;
  const out = Object.entries(v)
    .filter((e): e is [string, Obj] => isObj(e[1]))
    .map(([key, raw]) => {
      const style = canonical(raw, ["color", "shape", "dash", "pattern", "center", "error", "lineWidth", "xyStyle"]);
      const shape = oneOf(GRAPH_CHOICES.pointShape, style.shape);
      const dash = oneOf(GRAPH_CHOICES.lineDash, style.dash);
      const pattern = oneOf(FILL_PATTERNS, style.pattern);
      const center = oneOf(GRAPH_CHOICES.center, style.center);
      const error = oneOf(GRAPH_CHOICES.error, style.error);
      // Seq 367/368: a series' line width (clamped to the graph limit) and
      // its XY draw mode; junk reads as no override.
      const lineWidth = isFiniteNumber(style.lineWidth)
        ? Math.min(GRAPH_LIMITS.lineWidth.max, Math.max(GRAPH_LIMITS.lineWidth.min, style.lineWidth as number))
        : undefined;
      const xyStyle = oneOf(GRAPH_CHOICES.xyStyle, style.xyStyle);
      return [
        key,
        defined({ ...style, color: isHex(style.color) ? style.color : undefined, shape, dash, pattern, center, error, lineWidth, xyStyle }),
      ] as const;
    })
    .filter(([, style]) => Object.keys(style).length);
  return out.length ? Object.fromEntries(out) : undefined;
}

/** A position, both coordinates numbers. */
const readPlace = (v: unknown): Place | undefined =>
  isObj(v) && isFiniteNumber(v.x) && isFiniteNumber(v.y) ? { x: v.x, y: v.y } : undefined;

/** An axis number format: `format` one of auto/decimal/scientific, `decimals`
 *  a whole number 0–15. A broken value reads as no format rather than
 *  breaking the open — an unknown format is not a format at all. */
const readNumberFormat = (v: unknown): AxisNumberFormat | undefined => {
  if (!isObj(v)) return undefined;
  const format = oneOf(["auto", "decimal", "scientific", "power", "scientificE"] as const, v.format);
  if (!format) return undefined;
  const decimals =
    typeof v.decimals === "number" && Number.isInteger(v.decimals)
      ? Math.max(0, Math.min(15, v.decimals))
      : undefined;
  return defined({ format, decimals });
};

/** A reference line's band (seq 947): a known kind with the field that kind
 *  reads (a typed amount > 0, or a group name), an optional hex fill and an
 *  opacity within the fill limits. Anything else — an unknown kind, a
 *  missing field, a fill that is not a colour, an opacity out of range —
 *  drops the band alone; the line it sat on stays. */
function readRefBand(v: unknown): RefBand | undefined {
  if (!isObj(v)) return undefined;
  const b = canonical(v, ["kind", "amount", "group", "fill", "opacity"]);
  const kind = oneOf(REF_BAND_KINDS, b.kind) as RefBandKind | undefined;
  if (!kind) return undefined;
  if (b.fill !== undefined && !isHex(b.fill)) return undefined;
  if (b.opacity !== undefined && !(isFiniteNumber(b.opacity) && b.opacity >= 0 && b.opacity <= 1)) return undefined;
  // What this version doesn't know of a band is kept (FF-F12, as the
  // line's and drawings' unknowns are), and the field the other kind
  // reads rides along when valid — a band toggled ± typed → ± SD →
  // ± typed in the panel keeps its amount through a save (sweep 139).
  // An invalid dormant field is left out alone; the field the kind
  // reads must still be valid, or the band drops as before.
  const amount = isFiniteNumber(b.amount) && b.amount > 0 ? (b.amount as number) : undefined;
  const group = typeof b.group === "string" && b.group ? b.group : undefined;
  if (kind === "plusminus" ? amount === undefined : group === undefined) return undefined;
  return defined({
    ...b,
    kind,
    amount,
    group,
    fill: isHex(b.fill) ? (b.fill as string) : undefined,
    opacity: b.opacity as number | undefined,
  }) as RefBand;
}

/** Reference lines: each at a finite value, its dashes one of the list (else dashed), its
 *  thickness within the lines' limits, a color or none, a text or none; ten at most. Valid
 *  lines past the cap are counted into `issues` when the caller passes one, so the cut is
 *  loud instead of silent. */
function readRefLines(v: unknown, issues?: ProjectIssue[], label?: string, capCut?: { count: number }): RefLine[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const valid = v.filter((l): l is Obj => isObj(l) && isFiniteNumber(l.value));
  if (valid.length > MAX_REF_LINES) {
    const extra = valid.length - MAX_REF_LINES;
    if (capCut) capCut.count = extra;
    if (issues && label !== undefined) issues.push({
      severity: "warning",
      message: `Graph “${label}” had ${extra} reference ${extra === 1 ? "line" : "lines"} past the ${MAX_REF_LINES} Titer keeps; the ${extra === 1 ? "extra was" : "extras were"} left out.`,
    });
  }
  const out = valid
    .slice(0, MAX_REF_LINES)
    .map((raw) => {
      const l = canonical(raw, ["value", "dash", "width", "color", "label", "labelPlace", "band"]);
      return defined({
        ...l,
        value: l.value as number,
        dash: oneOf(GRAPH_CHOICES.lineDash, l.dash) ?? "dash",
        width: within(l.width, GRAPH_LIMITS.lineWidth) ?? 1,
        color: isHex(l.color) ? l.color : undefined,
        label: typeof l.label === "string" && l.label ? l.label : undefined,
        labelPlace: oneOf(REF_LABEL_PLACES, l.labelPlace),
        band: readRefBand(l.band),
      }) as RefLine;
    });
  return out.length ? out : undefined;
}

// A rectangle's or an ellipse's outline may be 0 (filled alone).
const fills = (kind: string | undefined) => kind === "rect" || kind === "ellipse";

/** The drawings of a graph: each of a known kind, at finite places (a text's text, the ends
 *  or corners of the others), its style within the limits every line, fill and text takes;
 *  one that isn't is left out alone. What this version doesn't know of one is kept. */
function readDrawings(v: unknown, issues?: ProjectIssue[], label?: string, capCut?: { count: number }, emphasisCut?: { count: number }): Drawing[] | undefined {
  if (!Array.isArray(v)) return undefined;
  // Valid drawings seen so far: only the first MAX_DRAWINGS are kept,
  // so only their malformed emphasis is counted below — a drawing the
  // cap drops is already named by the cap warning, and counting its
  // emphasis too double-reported one loss (sweep 140).
  let keptSoFar = 0;
  const out = v
    .filter(isObj)
    .map((raw) => {
      // prettier-ignore
      const d = canonical(raw, [
        "kind", "x0", "y0", "x1", "y1", "color", "width", "dash", "fill", "opacity", "text", "fontSize", "textColor", "behind", "bold", "italic", "underline",
      ]);
      const kind = oneOf(DRAWING_KINDS, d.kind);
      const text = typeof d.text === "string" && d.text ? d.text : undefined;
      const placed =
        isFiniteNumber(d.x0) &&
        isFiniteNumber(d.y0) &&
        (kind === "text" ? text !== undefined : isFiniteNumber(d.x1) && isFiniteNumber(d.y1));
      if (!kind || !placed) return undefined;
      // A drawing's emphasis (seq 952) is strict: only true sets it. A
      // present non-boolean ("yes", 1) is a hand-edited file's malformed
      // rich text — counted here so readOptions can say it out loud (the
      // cap-cut pattern below), never coerced.
      const badEmphasis = (["bold", "italic", "underline"] as const).some(
        (f) => f in d && typeof d[f] !== "boolean",
      );
      if (badEmphasis && emphasisCut && keptSoFar < MAX_DRAWINGS) emphasisCut.count++;
      keptSoFar++;
      return defined({
        ...d,
        kind,
        color: isHex(d.color) ? d.color : undefined,
        // A rectangle or an ellipse may have no outline (filled alone); a line always shows.
        width: within(d.width, { ...GRAPH_LIMITS.lineWidth, ...(fills(kind) && { min: 0 }) }) ?? 1.5,
        dash: oneOf(GRAPH_CHOICES.lineDash, d.dash) ?? "solid",
        fill: isHex(d.fill) ? d.fill : undefined,
        opacity: within(d.opacity, GRAPH_LIMITS.fill),
        text,
        fontSize: within(d.fontSize, DRAWING_FONT_SIZE),
        textColor: isHex(d.textColor) ? d.textColor : undefined,
        behind: d.behind === true && kind !== "text" && kind !== "arrow" ? true : undefined,
        bold: d.bold === true ? true : undefined,
        italic: d.italic === true ? true : undefined,
        underline: d.underline === true ? true : undefined,
      }) as Drawing;
    })
    .filter((d): d is Drawing => d !== undefined);
  // Valid drawings past the cap are cut on return: say so, so the loss is
  // the user's to see rather than silent (the cap itself is unchanged).
  if (out.length > MAX_DRAWINGS) {
    const extra = out.length - MAX_DRAWINGS;
    if (capCut) capCut.count = extra;
    if (issues && label !== undefined) issues.push({
      severity: "warning",
      message: `Graph “${label}” had ${extra} drawing${extra === 1 ? "" : "s"} past the ${MAX_DRAWINGS} Titer keeps; the ${extra === 1 ? "extra was" : "extras were"} left out.`,
    });
  }
  return out.length ? out.slice(0, MAX_DRAWINGS) : undefined;
}

/** Each point's style, keeping what this version doesn't know of it. */
function readPointStyles(v: unknown): Record<string, PointStyle> | undefined {
  if (!isObj(v)) return undefined;
  const out = Object.entries(v)
    .filter((e): e is [string, Obj] => isObj(e[1]) && /#\d+$/.test(e[0]))
    .map(([key, raw]) => {
      const p = canonical(raw, ["color", "size", "shape", "fill", "outline", "outlineColor", "label", "labelOffset"]);
      const shape = oneOf(GRAPH_CHOICES.pointShape, p.shape);
      const color = isHex(p.color) ? p.color : undefined;
      const outlineColor = isHex(p.outlineColor)
        ? p.outlineColor
        : lower(p.outlineColor) === SAME_AS_FILL
          ? SAME_AS_FILL
          : undefined;
      const label = p.label === true || undefined;
      const labelOffset = readPlace(p.labelOffset);
      const size = within(p.size, GRAPH_LIMITS.pointSize);
      const fill = within(p.fill, GRAPH_LIMITS.pointFill);
      const outline = within(p.outline, GRAPH_LIMITS.pointOutline);
      return [key, defined({ ...p, color, size, shape, fill, outline, outlineColor, label, labelOffset })] as const;
    })
    .filter(([, style]) => Object.keys(style).length);
  return out.length ? Object.fromEntries(out) : undefined;
}

/** A scale bar (seq 401) as a file holds it: a positive finite length in
 *  data units, an optional label and ink colour. Without a usable length
 *  there is no bar. */
function readScaleBar(v: unknown) {
  if (!isObj(v)) return undefined;
  const bar = canonical(v, ["length", "label", "color"]);
  if (!isFiniteNumber(bar.length) || (bar.length as number) <= 0) return undefined;
  const label = typeof bar.label === "string" && bar.label.trim() ? bar.label.slice(0, 80) : undefined;
  return defined({ length: bar.length, label, color: isHex(bar.color) ? bar.color : undefined });
}

/** Additional tick positions (seq 402) as a file holds them: the finite
 *  numbers, capped — a hand-edited file listing thousands of ticks is
 *  cut to the cap Plotly draws well, never kept whole. */
const MAX_EXTRA_TICKS = 500;
const readTickList = (v: unknown): number[] | undefined => {
  if (!Array.isArray(v)) return undefined;
  const kept = v.filter(isFiniteNumber).slice(0, MAX_EXTRA_TICKS);
  return kept.length ? kept : undefined;
};

const READ_OPTION = {
  number: (v: unknown) => (isFiniteNumber(v) ? v : undefined),
  numbers: readTickList,
  scaleBar: readScaleBar,
  text: (v: unknown) => (typeof v === "string" ? v : undefined),
  boolean: (v: unknown) => (typeof v === "boolean" ? v : undefined),
  upsetSort: (v: unknown) =>
    (GRAPH_CHOICES.upsetSort as readonly unknown[]).includes(v) ? (v as GraphOptions["upsetSort"]) : undefined,
  texts: (v: unknown) => {
    // A graph's significance pairs, keeping the usable ones (M6): one bad
    // entry used to drop the whole list.
    if (!Array.isArray(v)) return undefined;
    const kept = v.filter((s) => typeof s === "string");
    return kept.length ? kept : undefined;
  },
  palette: readPalette,
  styles: readStyles,
  pointStyles: readPointStyles,
  place: readPlace,
  numberFormat: readNumberFormat,
  textStyle: readTextStyle,
  graphFont: readGraphFontFamily,
  axisBreak: sanitizeAxisBreak,
  // An inset whose window or domain can't draw (see validGraphInset) reads
  // as no inset, never a broken axis.
  inset: (v: unknown) => validGraphInset(v as GraphInset) ?? undefined,
  // Numbers by name, the others left out.
  shifts: (v: unknown) =>
    isObj(v) ? Object.fromEntries(Object.entries(v).filter(([, n]) => isFiniteNumber(n))) : undefined,
  refLines: readRefLines,
  drawings: readDrawings,
  color: (v: unknown) => (isHex(v) ? v : undefined),
  dash: (v: unknown) => (isIn(DASHES, v) ? v : undefined),
  errorStyle: (v: unknown) => oneOf(GRAPH_CHOICES.errorStyle, lower(v)),
  frameStyle: (v: unknown) => oneOf(GRAPH_CHOICES.frameStyle, lower(v)),
  // Bracket / survival formatting completion (seq 398/422): a choice
  // outside its list is no option at all, like errorStyle above.
  sigLabelPosition: (v: unknown) => oneOf(GRAPH_CHOICES.sigLabelPosition, lower(v)),
  censorSymbol: (v: unknown) => oneOf(GRAPH_CHOICES.censorSymbol, lower(v)),
  barLabels: (v: unknown) => oneOf(GRAPH_CHOICES.barLabels, lower(v)),
  plotOrder: (v: unknown) => oneOf(GRAPH_CHOICES.plotOrder, lower(v)),
  heatmapCorrelation: (v: unknown) => oneOf(GRAPH_CHOICES.heatmapCorrelation, lower(v)),
  legendKeyShape: (v: unknown) => oneOf(GRAPH_CHOICES.legendKeyShape, lower(v)),
  // Edited legend text (seq 355): string entries only, capped.
  textsRecord: (v: unknown) => {
    if (!isObj(v)) return undefined;
    const out = Object.fromEntries(
      Object.entries(v)
        .filter(([, t]) => typeof t === "string" && t.trim() !== "")
        .slice(0, 200)
        .map(([k, t]) => [k, (t as string).slice(0, 500)]),
    );
    return Object.keys(out).length ? out : undefined;
  },
  // Hand-nudged points (seq 365) by point key: only finite {x, y} offsets
  // under a point key survive; anything else is left out entry by entry.
  places: (v: unknown) => {
    if (!isObj(v)) return undefined;
    const out = Object.fromEntries(
      Object.entries(v)
        .filter(([key]) => /#\d+$/.test(key))
        .map(([key, p]) => [key, readPlace(p)] as const)
        .filter(([, p]) => p !== undefined),
    );
    return Object.keys(out).length ? out : undefined;
  },
};
const DASHES = Object.fromEntries(GRAPH_CHOICES.lineDash.map((d) => [d, 1]));

/** Colors a table kept for its graphs before Titer 1.0.3: its series' and its cells'. */
type TableColors = { series?: Record<string, PaletteColor>; cells?: Record<string, PaletteColor> };

/** A table's row groups as a file holds them: every band a non-empty, distinct
 *  name with a positive whole-row count. A broken band is left out on its own —
 *  the valid bands stay, and each dropped band is named so the user is told
 *  (a file whose every band is broken reads as no third factor). */
function readRowGroups(v: unknown): { groups: RowGroup[] | undefined; dropped: string[] } {
  if (!Array.isArray(v)) return { groups: undefined, dropped: [] };
  const groups: RowGroup[] = [];
  const dropped: string[] = [];
  const seen = new Set<string>();
  for (const b of v) {
    if (!isObj(b) || typeof b.name !== "string" || b.name.trim() === "" || !isCount(b.count)) {
      dropped.push(describeDroppedBand(b));
      continue;
    }
    if (seen.has(b.name)) {
      dropped.push(`“${b.name}” (a second band with this name)`);
      continue;
    }
    seen.add(b.name);
    groups.push({ name: b.name, count: b.count });
  }
  return { groups: groups.length ? groups : undefined, dropped };
}

/** How a dropped row-group band is named in the warning: its name and count
 *  when it has them, so the user can tell which band went. */
function describeDroppedBand(b: unknown): string {
  if (!isObj(b)) return "an unreadable band";
  const name = typeof b.name === "string" && b.name.trim() !== "" ? `“${b.name}”` : "a band with no name";
  if (isCount(b.count)) return name;
  return typeof b.count === "number" ? `${name} (count ${b.count})` : `${name} (no count)`;
}

/** An XY table's X format as a file holds it (Prism 11, seq 332): only
 *  "date" or "elapsed" survives, and only on an XY table — a hand-edited
 *  file holding anything else, or any format on another table type, reads
 *  as plain numbers. "numbers" is the default, so it is never stored. */
function readXFormat(v: unknown, type: unknown): XColumnFormat | undefined {
  if (type !== "xy") return undefined;
  return v === "date" || v === "elapsed" ? v : undefined;
}

/** An X conversion as a file holds it: a bad unit is days, an unparseable
 *  start date is dropped (the earliest date becomes the zero instead), and
 *  a conversion that is all-default is dropped — it would read as the
 *  default anyway. The conversion is kept even when the format is numbers,
 *  so switching back to dates restores the units and start date. */
function readXConversion(v: unknown): XConversion | undefined {
  if (!isObj(v)) return undefined;
  const units = isDateUnit(v.units) ? v.units : "days";
  const parsedStart = typeof v.startDate === "string" ? parseDateCell(v.startDate) : null;
  const startDate = isoDateOf(parsedStart);
  const dayFirst = v.dayFirst === true ? true : undefined;
  if (units === "days" && startDate === undefined && dayFirst === undefined) return undefined;
  return { units, ...(startDate === undefined ? {} : { startDate }), ...(dayFirst === undefined ? {} : { dayFirst }) };
}

/** A table's data, and the colors it kept for its graphs. */
/** A table's data, put straight: no value beyond its last column (`beyond` counts those left
 *  out), exclusions and widths only on cells and columns it has, and a grouped table's
 *  groups and sub-columns those of its columns ("A:Y1"…). Rebuilding a grouped or
 *  nested table from its columns drops any column whose name has no slot in the
 *  rebuilt set — a gapped sub-column ("A:Y3" with no "A:Y2") — so `regroupDropped`
 *  names the valued columns that went, for a warning: without it the values
 *  would vanish on load and the loss would be saved over the file. */
function readData(
  raw: Obj,
  type: unknown,
): {
  data: TableData;
  colors: TableColors;
  beyond: number;
  regroupDropped: string[];
  rowGroupsDropped: string[];
  /** A stored link that failed validation (a hand-edited file) — dropped, so the caller can say so. */
  linkedPasteDropped: boolean;
  /** Rows that weren't arrays in the file (a hand edit) — emptied on read, so the caller can say so. */
  badRows: number;
  /** Exclusion marks that named no cell (malformed or out of bounds in a
   *  hand-edited file) — dropped on read, so the caller can say so (fuzz/766). */
  excludedDropped: number;
} | null {
  const { seriesColors, pointColors, ...d } = canonical(raw, [...DATA_KEYS, "seriesColors", "pointColors"]);
  if (!Array.isArray(d.columns) || !Array.isArray(d.rows)) return null;
  const columns = d.columns.map((c) => cellText(c) ?? "");
  if (!columns.length) columns.push("Title");
  // An empty-string cell stays an empty string (readRows preserves it):
  // coercing it to null would silently rewrite a saved cell.
  const read = readRows(d.rows, columns.length);
  const { rows, badRows } = read;
  let beyond = read.beyond;
  // Where the groups start: an XY table's X column comes first — unless the
  // second column is itself a sub-column ("A:Y1"), i.e. grouped-shaped data
  // (a hand-built or pre-1.0.9 file), whose groups start right after Title.
  const lead = type === "xy" && !columns[1]?.includes(":") ? 2 : 1;
  // A table of summaries: a Column, Grouped or XY table's data sets of Mean, SD (or SEM) and
  // N, every column after the lead one of these ("A:Mean"…; one missing is put back below);
  // else the table holds values, its columns as they are. A Column table's holds one row.
  const kind = lower(d.summary);
  const summary =
    SUMMARY_TABLES.includes(type as TableType) &&
    isOneOf(SUMMARIES, kind) &&
    isCount(d.groups) &&
    isCount(d.replicates) &&
    columns.length > lead &&
    columns.slice(lead).every((c) => summaryColumns(kind).some((sub) => c.endsWith(`:${sub}`)));
  if (summary && type === "column") for (const row of rows.splice(1)) beyond += row.filter((c) => c !== null && c !== "").length;
  const onCell = (k: unknown): k is string => {
    const [r, c] = typeof k === "string" && /^\d+,\d+$/.test(k) ? k.split(",").map(Number) : [Infinity];
    return r < rows.length && c < columns.length;
  };
  const excludedAll = Array.isArray(d.excluded) ? d.excluded : [];
  const excluded = excludedAll.filter(onCell);
  const excludedDropped = excludedAll.length - excluded.length;
  // Cell background colors survive only as in-bounds "row,col" keys naming
  // one of Prism's 8 colors; anything else is dropped, like a bogus exclusion.
  const cellBackgrounds = isObj(d.cellBackgrounds)
    ? Object.fromEntries(Object.entries(d.cellBackgrounds).filter(([k, v]) => onCell(k) && isCellBackgroundColor(v)))
    : {};
  // Column lookups by set: `includes`/scanning per entry made
  // a crafted file with many width/decimal keys over many columns quadratic.
  const columnSet = new Set(columns);
  // Names occurring past the title column (a duplicate of the title name
  // counts, as the old per-entry scan allowed): decimals only stick there.
  const dataColumns = new Set(columns.slice(1));
  const widths = isObj(d.widths)
    ? Object.fromEntries(
        Object.entries(d.widths).filter(([name, w]) => columnSet.has(name) && isFiniteNumber(w) && w > 0),
      )
    : {};
  // A decimal-places setting survives only as an integer 0–15 on a data
  // column (column 0 holds the row titles): a hand-edited file holding
  // anything else reads as no setting for that column. A data column whose
  // name repeats the title header's ("A" over "A") still counts — some
  // data column bears the name, so `indexOf` (the first) must not decide.
  const decimals = isObj(d.decimals)
    ? Object.fromEntries(
        Object.entries(d.decimals).filter(
          ([name, v]) =>
            dataColumns.has(name) &&
            typeof v === "number" &&
            Number.isInteger(v) &&
            v >= 0 &&
            v <= 15,
        ),
      )
    : {};
  const rowGroups = readRowGroups(d.rowGroups);
  // Calculated variables survive only as entries naming a column with a
  // non-empty formula; a stored error is dropped — the values are recomputed
  // below (and on every edit), and the error is re-derived then.
  const calculated = readCalculated(d.calculated, columns);
  // A1 cell formulas (seq 944) survive only as entries on a stored cell
  // naming text that parses; the values are re-derived on load below, and
  // the error is re-derived then, never trusted from the file.
  const cellFormulas = readCellFormulas(d.cellFormulas, rows.length, columns.length);
  // A linked paste (Prism 11, seq 168) survives only as a well-formed link:
  // a hand-edited file holding anything else loses the link (and the caller
  // warns), instead of carrying a bogus source path into a refresh.
  const linkedPaste = readLinkedPaste(d.linkedPaste);
  const linkedPasteDropped = d.linkedPaste !== undefined && linkedPaste === undefined;
  // Groups of sub-columns: a Grouped table's, a Nested table's, or an XY table's data sets of replicates (after X).
  // Groups of sub-columns: a Grouped table's, an XY table's data sets of replicates (after
  // X), a Nested table's, or a table of summaries'.
  const grouping =
    summary || ((type === "grouped" || type === "xy" || type === "nested") && isCount(d.groups) && isCount(d.replicates));
  let data = defined({
    ...d,
    columns,
    rows,
    groups: grouping ? d.groups : undefined,
    replicates: grouping ? d.replicates : undefined,
    subgroups: grouping && isCount(d.subgroups) ? d.subgroups : undefined,
    rowGroups: rowGroups.groups,
    summary: summary ? kind : undefined,
    excluded: excluded.length ? excluded : undefined,
    cellBackgrounds: Object.keys(cellBackgrounds).length ? (cellBackgrounds as Record<string, CellBackgroundColor>) : undefined,
    widths: Object.keys(widths).length ? (widths as Record<string, number>) : undefined,
    decimals: Object.keys(decimals).length ? (decimals as Record<string, number>) : undefined,
    rowTitleHeader: typeof d.rowTitleHeader === "string" && d.rowTitleHeader.trim() ? d.rowTitleHeader : undefined,
    freezeTitle: d.freezeTitle === true || undefined,
    // Only "sd" or "sem" survives: a hand-edited file holding anything else
    // reads as SEM, the default, instead of carrying a bogus format.
    errorFormat: d.errorFormat === "sd" || d.errorFormat === "sem" ? d.errorFormat : undefined,
    // A date/elapsed X column survives only on an XY table, with a valid
    // conversion (seq 332).
    xFormat: readXFormat(d.xFormat, type),
    xConversion: readXConversion(d.xConversion),
    calculated,
    cellFormulas,
    linkedPaste,
    // A variable type survives only as an entry naming a data column with a
    // known type: a hand-edited file holding a bogus type, or an entry for
    // a column that is gone, loses that entry on its own.
    variableTypes: readVariableTypes(d.variableTypes, columns),
    // A row-label source survives only when it names a data column that is
    // still there — the type is checked at use time, not here, so a column
    // set back to Label later picks the choice up again.
    labelVariable:
      typeof d.labelVariable === "string" && columns.slice(1).includes(d.labelVariable)
        ? d.labelVariable
        : undefined,
    // A level order survives only as an entry naming a data column with
    // an array of level names: a hand-edited file holding a bogus entry
    // loses that entry on its own.
    levelOrder: readLevelOrder(d.levelOrder, columns),
    // A simulated table's spec survives only when it is a valid spec:
    // a hand-edited one is dropped, so the table can't re-run on a lie.
    simulation: readSimulationSpec(d.simulation),
  } as TableData);
  const regroupDroppedNames: string[] = [];
  const tableKind = lead === 2 ? "xy" : "grouped";
  // A summary format survives when it is a known format whose width is
  // the table's sub-column count. The suffixes themselves are display
  // text, not the format's identity (Med #55): a subcolumn the user
  // renamed ("A:Mean" → "A:Average") keeps its stored format across a
  // reload instead of silently becoming raw replicates. The one shape
  // that never was a summary table — every suffix still the canonical
  // replicate name (Y1… grouped, R1… nested) — keeps the old rejection:
  // a stale or hand-edited format marker on a replicates table drops.
  if ((isGrouped(data) || isNested(data)) && data.summaryFormat !== undefined) {
    const format = data.summaryFormat;
    const subs = isSummaryFormatValue(format) ? summarySubcolumns(format) : [];
    const reps = data.replicates!;
    const replicateNamed = columns
      .slice(lead)
      .every((name, i) => name.slice(name.lastIndexOf(":") + 1) === `${isNested(data) ? "R" : "Y"}${(i % reps) + 1}`);
    const fits = subs.length === reps && !replicateNamed;
    if (!fits) data = defined({ ...data, summaryFormat: undefined });
  // A table of summaries' sub-columns are rebuilt from their names, so a missing
  // one is put back empty (see FILE-FORMAT.md). Other tables keep the run-based
  // rebuild below, which doesn't merge same-named groups.
  if (summary && isGrouped(data) && columns.length > lead) {
    const groups = [...new Set(columns.slice(lead).map(seriesKeyOf))];
    // One pass of counts by group: filtering the columns once per group
    // made a wide summary table quadratic in its column count.
    const perGroup = new Map<string, number>();
    for (const c of columns.slice(lead)) perGroup.set(seriesKeyOf(c), (perGroup.get(seriesKeyOf(c)) ?? 0) + 1);
    const replicates = Math.max(...groups.map((g) => perGroup.get(g) ?? 0));
    regroupDroppedNames.push(...regroupDropped(data, groups.length, replicates, tableKind));
    data = defined(regroupTable(data, groups.length, replicates, type === "xy" ? "xy" : "grouped"));
  }
  }
  if (isGrouped(data) && columns.length > lead) {
    // Groups are runs, not names: two same-named groups ("Group:Y1"… twice)
    // are two groups, and counting unique names would rebuild the table as
    // one merged group and move the second group's values into the first's
    // columns. Rebuild only when the run-based counts disagree with the
    // stored ones (a ragged or hand-edited file).
    const runs = groupRuns(columns.slice(lead));
    const groups = runs.length;
    const replicates = Math.max(...runs.map((r) => r.columns.length));
    if (groups !== data.groups || replicates !== data.replicates) {
      regroupDroppedNames.push(...regroupDropped(data, groups, replicates, tableKind));
      data = defined(regroupTable(data, groups, replicates, tableKind));
    }
  }
  if (isNested(data) && columns.length > 1) {
    // A nested table's groups, subgroups and replicates are those of its
    // columns ("A:S1:R1"…), as a grouped table's are of its "A:Y1" columns.
    const parts = columns
      .slice(1)
      .map((c) => c.split(":"))
      .filter((p) => p.length === 3);
    // One pass counts per (group, subgroup): filtering `parts` once per
    // group and subgroup made a wide nested table cubic in its shape
    // (a 100x100 nested table took ~2 s to open; larger never finished).
    const byGroup = new Map<string, Map<string, number>>();
    for (const p of parts) {
      let subs = byGroup.get(p[0]);
      if (!subs) byGroup.set(p[0], (subs = new Map()));
      subs.set(p[1], (subs.get(p[1]) ?? 0) + 1);
    }
    const groups = [...byGroup.keys()];
    const subgroups = Math.max(0, ...[...byGroup.values()].map((m) => m.size));
    const replicates = Math.max(0, ...[...byGroup.values()].flatMap((m) => [...m.values()]));
    if (groups.length !== data.groups || subgroups !== data.subgroups || replicates !== data.replicates) {
      regroupDroppedNames.push(...renestDropped(data, groups.length, subgroups, replicates));
      data = defined(renestTable(data, groups.length, subgroups, replicates));
    }
  }
  return {
    data,
    colors: { series: colors(seriesColors), cells: colors(pointColors) },
    beyond,
    regroupDropped: regroupDroppedNames,
    rowGroupsDropped: rowGroups.dropped,
    linkedPasteDropped,
    badRows,
    excludedDropped,
  };
}

/** Every option, of the right type, one of its choices and within its limits: a missing
 *  or wrong one takes its default, a number beyond its limits the nearest it can be. */
function readOptions(raw: unknown, label: string, issues: ProjectIssue[]): GraphOptions {
  const o = isObj(raw)
    ? canonical(raw, [
        ...Object.keys(DEFAULT_GRAPH_OPTIONS),
        ...Object.keys(OPTIONAL_OPTIONS),
        ...LEGACY_DOSE_OPTIONS,
        // The seq-720 alias canonicalises like every other key
        // (sweep 117): `SurvivalAtRisk:false` must map, not ride
        // through verbatim and unwarned while the table draws.
        "survivalAtRisk",
      ])
    : {};
  const out: Obj = { ...o, ...DEFAULT_GRAPH_OPTIONS };
  for (const [key, fallback] of Object.entries(DEFAULT_GRAPH_OPTIONS)) {
    const v = typeof o[key] === "string" && !FREE_TEXT_OPTIONS.has(key) ? lower(o[key]) : o[key];
    const choices: readonly unknown[] | undefined = isIn(GRAPH_CHOICES, key)
      ? GRAPH_CHOICES[key as ChoiceOption]
      : undefined;
    if (typeof v !== typeof fallback || (typeof v === "number" && !Number.isFinite(v))) continue;
    if (!choices || choices.includes(v)) out[key] = v;
  }
  for (const [key, kind] of Object.entries(OPTIONAL_OPTIONS)) {
    const raw = o[key];
    // Ref lines and drawings report how many valid entries the cap cut,
    // so the one warning below names both the total left out (invalid
    // entries included) and the cap's share of it, instead of two
    // warnings for the same loss.
    const capCut = { count: 0 };
    const emphasisCut = { count: 0 };
    out[key] =
      kind === "refLines"
        ? readRefLines(raw, undefined, label, capCut)
        : kind === "drawings"
          ? readDrawings(raw, undefined, label, capCut, emphasisCut)
          : READ_OPTION[kind](raw);
    // Malformed drawing emphasis (seq 952): the drawings are kept (so the
    // cap warning above stays silent), but the loss is said out loud here
    // rather than stripped silently.
    if (kind === "drawings" && emphasisCut.count > 0)
      issues.push({
        severity: "warning",
        message: `Graph “${label}”: ${emphasisCut.count} drawing${emphasisCut.count === 1 ? "" : "s"} had a bold/italic/underline setting that wasn't true or false; that emphasis was left off.`,
      });
    if ((kind === "texts" || kind === "drawings" || kind === "refLines") && Array.isArray(raw) && raw.length) {
      const kept = Array.isArray(out[key]) ? (out[key] as unknown[]).length : 0;
      if (kept < raw.length) {
        const capNote =
          capCut.count > 0
            ? ` (${capCut.count} ${
                kind === "refLines"
                  ? `reference ${capCut.count === 1 ? "line" : "lines"} past the ${MAX_REF_LINES}`
                  : `drawing${capCut.count === 1 ? "" : "s"} past the ${MAX_DRAWINGS}`
              } Titer keeps.)`
            : "";
        issues.push({
          severity: "warning",
          message: `Graph “${label}”: ${raw.length - kept} ${kind === "texts" ? "invalid " : ""}${raw.length - kept === 1 ? "entry" : "entries"} in “${key}” ${raw.length - kept === 1 ? "was" : "were"} left out; the rest were kept.${capNote}`,
        });
      }
    }
  }
  for (const [key, limits] of Object.entries(GRAPH_LIMITS)) {
    out[key] = key === "flowBins" || key === "flowDownsampleCap"
      ? boundedFlowCount(out[key], limits)
      : within(out[key], limits);
  }
  // The survival number-at-risk table's shorter name (seq 720): a file that
  // calls it `survivalAtRisk` means `survivalShowAtRisk`. Mapped only when
  // the file doesn't carry Titer's own key — with both, Titer's wins and
  // the other is kept and named below, never silently overriding a toggle
  // the user set here. The alias key itself goes once mapped: the setting
  // lives on under its Titer name, so nothing is lost.
  const unrendered = Object.keys(o).filter((k) =>
    UNRENDERED_OPTIONS.some((u) => u.toLowerCase() === k.toLowerCase()),
  );
  if (typeof o.survivalAtRisk === "boolean" && typeof o.survivalShowAtRisk !== "boolean") {
    out.survivalShowAtRisk = o.survivalAtRisk;
    delete out.survivalAtRisk;
  } else if (o.survivalAtRisk !== undefined) {
    unrendered.push("survivalAtRisk");
  }
  if (unrendered.length) {
    issues.push({
      severity: "warning",
      message: `Graph “${label}” carries ${unrendered.length === 1 ? "a setting" : "settings"} this version keeps but doesn't draw (${unrendered.map((k) => `“${k}”`).join(", ")}); saving keeps ${unrendered.length === 1 ? "it" : "them"}.`,
    });
  }
  return defined(out) as unknown as GraphOptions;
}

/** A saved plugin analysis's params, shape-checked only: each value a
 *  string, a finite number, a boolean, or a list of strings (the
 *  PluginParamValue shapes). The plugin's own spec re-checks ranges and
 *  options at run time — the file reader only refuses values no param
 *  could hold. Nothing usable survives as nothing at all. */
function readPluginAnalysisParams(raw: unknown): PluginParamValues | undefined {
  if (!isObj(raw)) return undefined;
  const out: PluginParamValues = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === "string" || typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v))) {
      out[k] = v;
    } else if (Array.isArray(v) && v.every((d) => typeof d === "string")) {
      out[k] = [...v];
    }
  }
  return Object.keys(out).length ? out : undefined;
}

/** Stat rows a results panel can render (sweep 129): every row an
 *  object with a string label and a number/null/string value. A
 *  `stats: [null]` snapshot passed the shallow array check and
 *  crashed the panel on `s.label`. */
function hasReadableStats(raw: Record<string, unknown>): boolean {
  return (
    Array.isArray(raw.stats) &&
    raw.stats.every(
      (s) =>
        isObj(s) &&
        typeof s.label === "string" &&
        (s.value === null || typeof s.value === "string" || isFiniteNumber(s.value)),
    )
  );
}

/** A saved result is only trusted when it looks like one — an object whose
 *  `testType` is this analysis, with the stats, groups and notes a result
 *  always carries. Anything else is a hand edit or a newer file's shape,
 *  dropped with a warning rather than shown as if it had been computed. */
function readCachedResult(
  raw: unknown,
  analysisType: string,
  label: string,
  issues: ProjectIssue[],
): AnalysisResult | null {
  if (!isObj(raw)) return null;
  const plausible =
    raw.testType === analysisType && hasReadableStats(raw) && Array.isArray(raw.groups) && typeof raw.notes === "string";
  if (!plausible) {
    issues.push({
      severity: "warning",
      message: `Analysis “${label}” had a saved result this version couldn't read; it was left out.`,
    });
    return null;
  }
  return raw as unknown as AnalysisResult;
}

function readParams(
  raw: unknown,
  analysisType: string | undefined,
  label: string,
  issues: ProjectIssue[],
): AnalysisParams | undefined {
  if (!isObj(raw)) return undefined;
  const p = canonical(raw, Object.keys(PARAMS));
  // A two-way ANOVA's posthoc used to be one combined string ("tukey groups"):
  // split it into the posthoc and its target, so an old file keeps its
  // comparisons instead of silently falling back to none.
  if (analysisType === "two-way-anova" && typeof p.posthoc === "string") {
    const [posthoc, target] = p.posthoc.split(" ");
    if (
      target !== undefined &&
      oneOf([...ANOVA_POSTHOCS, ...RANK_POSTHOCS], posthoc) !== undefined &&
      oneOf(POSTHOC_TARGETS, target) !== undefined
    ) {
      p.posthoc = posthoc;
      if (p.posthocTarget === undefined) p.posthocTarget = target;
    }
  }
  // A param this version doesn't know is kept verbatim — any JSON value, in its
  // own case (FF-F12): it belongs to a newer Titer (or a hand edit), and this
  // version's runners only ever read the params they know by name, so keeping
  // it can't change what a test computes or reach R.
  const read = (k: string, v: unknown) => {
    if (!isIn(PARAMS, k)) return v;
    // A multifactor ANOVA's post-hoc term names its own factors
    // ("Treatment:Time"), not one of the three-way ANOVA's fixed terms —
    // read it as a free name; the runner checks it against the terms.
    const kind =
      analysisType === "multifactor-anova" && k === "posthocTerm" ? "name" : PARAMS[k as ParamKey];
    // FF-F16: a saved number outside its limits is brought within them on
    // load — warn, so the analysis doesn't silently re-run on different
    // parameters than the file specifies. The clamp itself stays: the
    // runner's range is the honest one, the file's value isn't.
    const limits =
      isObj(kind) && isFiniteNumber(kind.min) && isFiniteNumber(kind.max)
        ? { min: kind.min, max: kind.max }
        : undefined;
    if (limits && isFiniteNumber(v)) {
      const clamped = clamp(v, limits);
      if (clamped !== v) {
        issues.push({
          severity: "warning",
          message: `Analysis “${label}”: “${k}” was ${v}, outside ${limits.min}–${limits.max}, so it was brought to ${clamped}.`,
        });
      }
    }
    // `spar`/`df: null` is an explicit "choose automatically" (spline-lowess),
    // not a missing value: keep it, so a save keeps the file as it was.
    if ((k === "spar" || k === "df") && v === null) return null;
    let dropped = 0;
    const value = readParam(kind, v, (n) => {
      dropped = n;
    });
    if (dropped > 0) {
      issues.push({
        severity: "warning",
        message: `Analysis “${label}”: ${dropped} invalid ${dropped === 1 ? "entry" : "entries"} in “${k}” ${dropped === 1 ? "was" : "were"} left out; the rest were kept.`,
      });
    }
    return value;
  };
  const sanitized = Object.fromEntries(Object.entries(p).map(([k, v]) => [k, read(k, v)]));
  // A choice from another test's family is left out (M7) — it would be
  // silently reinterpreted by this test's runner — and falls back to the
  // default below, with a warning of its own (not the M5 one). Except the
  // LOAD_KEPT_CHOICES pairs, whose runner refuses it with a clean error:
  // those stay, so the error still reaches the user.
  const choices = (analysisType ? PARAM_CHOICES[analysisType] : undefined) ?? {};
  const kept = (analysisType ? LOAD_KEPT_CHOICES[analysisType] : undefined) ?? [];
  const restricted = new Set<string>();
  for (const [key, allowed] of Object.entries(choices)) {
    if (kept.includes(key)) continue;
    const value = sanitized[key];
    if (value !== undefined && !allowed.includes(value as string)) {
      issues.push({
        severity: "warning",
        message: `Analysis “${label}”: “${key}” was “${value}”, which this test doesn't offer, so the usual default applies.`,
      });
      delete sanitized[key];
      restricted.add(key);
    }
  }
  // A value the reader left out falls back to its runner default (M5) — a
  // dropped `gaussian` must not silently turn a t test into a Wilcoxon, a
  // dropped `tails` must not reach R as "undefined", a dropped `posthoc`
  // must not silently run Dunn. Only keys the file actually wrote get a
  // substituted default: a key the file never had stays absent — the
  // runner's own fallbacks cover it, and an older file (an outliers
  // analysis with `{q}` only) still opens clean instead of "updated".
  const defaults = (analysisType ? PARAM_DEFAULTS[analysisType] : undefined) ?? {};
  const present = new Set(Object.keys(p));
  const fill = Object.fromEntries(Object.entries(defaults).filter(([k]) => present.has(k)));
  for (const key of Object.keys(p)) {
    if (sanitized[key] === undefined && isIn(PARAMS, key) && key in defaults && !restricted.has(key)) {
      issues.push({
        severity: "warning",
        message: `Analysis “${label}”: “${key}” was not a usable value, so the usual default applies.`,
      });
    }
  }
  // 1.0.9's outliers params carried `grubbs: true` instead of `method: "grubbs"`:
  // translate it on load, so a 1.0.9 file's Grubbs analysis still runs Grubbs
  // (without this it would fall back to ROUT — the runner dispatches on `method`).
  if (analysisType === "outliers" && "grubbs" in sanitized) {
    if ((sanitized as Record<string, unknown>).grubbs === true && sanitized.method === undefined)
      (sanitized as Record<string, unknown>).method = "grubbs";
    delete (sanitized as Record<string, unknown>).grubbs;
  }
  // Strip the left-out values first, so a dropped key falls back to its
  // default instead of shadowing it with `undefined`.
  return defined({ ...fill, ...defined(sanitized) }) as unknown as AnalysisParams;
}

const TRANSFORM_KEYS = ["from", "kind", "control", "within"] satisfies (keyof Transform)[];

/** How a table is computed from another: a known kind, of a table (checked once every
 *  item is read), with the control a percent needs. A kind this version
 *  doesn't know (a newer Titer's transform) is kept verbatim — every key —
 *  so saving writes the definition back instead of destroying it; the
 *  caller warns, and no recompute path touches its stored values
 *  (`isKnownTransformKind`). A known kind gone wrong (no source table
 *  named, a percent with no control) is dropped, as before. */
function readTransform(raw: unknown): Transform | undefined {
  if (!isObj(raw)) return undefined;
  const t = canonical(raw, TRANSFORM_KEYS);
  const kind = oneOf(TRANSFORMS, t.kind);
  const control = cellText(t.control);
  if (typeof t.from !== "string" || !kind || (kind === "percent-of-control" && control == null)) {
    if (
      typeof t.from === "string" &&
      typeof t.kind === "string" &&
      t.kind !== "" &&
      !oneOf(TRANSFORMS, t.kind)
    ) {
      return { ...t, from: t.from, kind: t.kind } as Transform;
    }
    return undefined;
  }
  if (kind === "percent-of-control") return { from: t.from, kind, control: control! };
  if (kind === "z-score") return { from: t.from, kind, within: oneOf(Z_WITHIN, t.within) ?? "set" };
  return { from: t.from, kind };
}

/** A sheet's floating notes as a file holds them, forgivingly: a note with no
 *  readable text is left out (a note is its text); an unknown color falls back
 *  to yellow and a missing id is given one, so the note itself survives; a
 *  position that isn't a number lands at the sheet's top-left. Anything
 *  dropped or repaired is warned about once, naming the sheet. An empty list
 *  reads as no notes, like a sheet that never had any. */
function readFloatingNotes(raw: unknown, label: string, issues: ProjectIssue[]): FloatingNote[] | undefined {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw)) {
    issues.push({
      severity: "warning",
      message: `Sheet “${label}” had floating notes that couldn't be read; they were left out.`,
    });
    return undefined;
  }
  const seen = new Set<string>();
  let dropped = 0;
  let repaired = 0;
  const notes: FloatingNote[] = [];
  for (const entry of raw) {
    if (!isObj(entry) || typeof entry.text !== "string") {
      dropped++;
      continue;
    }
    const id =
      typeof entry.id === "string" && entry.id !== "" ? entry.id : `note_${Math.random().toString(36).slice(2, 10)}`;
    if (seen.has(id)) {
      dropped++;
      continue;
    }
    seen.add(id);
    const color = oneOf(FLOATING_NOTE_COLORS, entry.color);
    // A note off the sheet's top or left edge can't be reached to drag back.
    const x = isFiniteNumber(entry.x) ? Math.max(0, entry.x) : 0;
    const y = isFiniteNumber(entry.y) ? Math.max(0, entry.y) : 0;
    if (color === undefined || !isFiniteNumber(entry.x) || !isFiniteNumber(entry.y)) repaired++;
    // Unknown fields ride along verbatim (FF-F12, as nodes and panels keep
    // theirs): rebuilding the note field by field would silently drop a
    // newer Titer's note field on save.
    // Seq 330: collapse is a plain flag; a link is kept only as a
    // validated http/https address (anything else is dropped, counted
    // as repaired — never opened, never silently rewritten).
    const link = entry.link === undefined ? undefined : validNoteLink(entry.link);
    if (entry.link !== undefined && link === null) repaired++;
    if (entry.collapsed !== undefined && typeof entry.collapsed !== "boolean") repaired++;
    notes.push(
      defined({
        ...entry,
        id,
        text: entry.text,
        color: (color ?? "yellow") as FloatingNoteColor,
        x,
        y,
        collapsed: entry.collapsed === true ? true : undefined,
        link: link ?? undefined,
      }) as FloatingNote,
    );
  }
  if (dropped || repaired) {
    issues.push({
      severity: "warning",
      message: `Sheet “${label}” had ${dropped + repaired === 1 ? "a floating note" : `${dropped + repaired} floating notes`} that couldn't be read as saved${
        dropped ? `; ${dropped} ${dropped === 1 ? "was" : "were"} left out` : ""
      }${repaired ? `; ${repaired} ${repaired === 1 ? "was" : "were"} repaired` : ""}.`,
    });
  }
  return notes.length ? notes : undefined;
}

/** A frozen snapshot (seq 237): a table's data as it was when a graph was
 *  frozen. Read leniently — columns + rows are the payload, the rest is
 *  kept only when well-formed — because the snapshot is never edited, only
 *  drawn from: a hand edit that breaks a field loses that field, not the
 *  graph. Every field the table's data carries is preserved (validated the
 *  way `readData` validates it): the saver writes the snapshot verbatim
 *  and the reader compares filed vs known, so dropping a field here would
 *  mark every frozen graph/figure as updated on reopen. The rows already
 *  hold the computed values and a frozen graph never recomputes, but the
 *  formulas, row groups and the rest still round-trip with the snapshot. */
function readFrozenData(raw: unknown, stats?: { badRows: number; dropped: number }): TableData | undefined {
  if (!isObj(raw)) return undefined;
  const d = canonical(raw, DATA_KEYS);
  if (!Array.isArray(d.columns) || !Array.isArray(d.rows)) return undefined;
  const columns = d.columns.map((c) => cellText(c) ?? "");
  if (!columns.length) return undefined;
  const read = readRows(d.rows, columns.length);
  const rows = read.rows;
  if (stats) stats.badRows += read.badRows;
  const onCell = (k: unknown): k is string => {
    const [r, c] = typeof k === "string" && /^\d+,\d+$/.test(k) ? k.split(",").map(Number) : [Infinity];
    return r < rows.length && c < columns.length;
  };
  const columnSet = new Set(columns);
  // Names occurring past the title column (a duplicate of the title name
  // counts, as the old per-entry scan allowed): decimals only stick there.
  const dataColumns = new Set(columns.slice(1));
  const widths = isObj(d.widths)
    ? Object.fromEntries(
        Object.entries(d.widths).filter(([name, w]) => columnSet.has(name) && isFiniteNumber(w) && w > 0),
      )
    : {};
  const decimals = isObj(d.decimals)
    ? Object.fromEntries(
        Object.entries(d.decimals).filter(
          ([name, v]) =>
            dataColumns.has(name) &&
            typeof v === "number" &&
            Number.isInteger(v) &&
            v >= 0 &&
            v <= 15,
        ),
      )
    : {};
  // Integer-only entry declarations (seq 337) ride along like decimals:
  // only a data column declared `true` survives. Dropping these (and
  // `hideRowTitles`/`summary` below) silently coerced every frozen
  // snapshot of such a table on reopen — the round-trip audit's find.
  const integerColumns = isObj(d.integerColumns)
    ? Object.fromEntries(Object.entries(d.integerColumns).filter(([name, v]) => dataColumns.has(name) && v === true))
    : {};
  // Cell background colors survive only as in-bounds "row,col" keys naming
  // one of Prism's 8 colors, like the live table's (see `readData`).
  const cellBackgrounds = isObj(d.cellBackgrounds)
    ? Object.fromEntries(Object.entries(d.cellBackgrounds).filter(([k, v]) => onCell(k) && isCellBackgroundColor(v)))
    : {};
  return defined({
    columns,
    rows,
    groups: isCount(d.groups) ? (d.groups as number) : undefined,
    replicates: isCount(d.replicates) ? (d.replicates as number) : undefined,
    subgroups: isCount(d.subgroups) ? (d.subgroups as number) : undefined,
    excluded: Array.isArray(d.excluded) ? d.excluded.filter(onCell) : undefined,
    widths: Object.keys(widths).length ? widths : undefined,
    decimals: Object.keys(decimals).length ? decimals : undefined,
    rowTitleHeader: typeof d.rowTitleHeader === "string" && d.rowTitleHeader.trim() ? d.rowTitleHeader : undefined,
    freezeTitle: d.freezeTitle === true || undefined,
    hideRowTitles: d.hideRowTitles === true || undefined,
    integerColumns: Object.keys(integerColumns).length ? integerColumns : undefined,
    // A summaries table's kind, carried as a label only: the snapshot's
    // rows already hold the values, so none of `readData`'s regrouping
    // applies here — but the kind itself must not vanish (see above).
    summary: d.summary === "sd" || d.summary === "sem" ? d.summary : undefined,
    errorFormat: oneOf(["sd", "sem"] as const, d.errorFormat),
    summaryFormat: isSummaryFormatValue(d.summaryFormat) ? d.summaryFormat : undefined,
    // A frozen snapshot holds no table type, so the format is accepted on
    // its own merits — the snapshot comes from the app's own tables, never
    // from a hand-edited file.
    xFormat: d.xFormat === "date" || d.xFormat === "elapsed" ? d.xFormat : undefined,
    xConversion: readXConversion(d.xConversion),
    notes: typeof d.notes === "string" && d.notes ? d.notes : undefined,
    rowGroups: readRowGroups(d.rowGroups).groups,
    cellBackgrounds: Object.keys(cellBackgrounds).length
      ? (cellBackgrounds as Record<string, CellBackgroundColor>)
      : undefined,
    calculated: readCalculated(d.calculated, columns),
    cellFormulas: readCellFormulas(d.cellFormulas, rows.length, columns.length),
    linkedPaste: readLinkedPaste(d.linkedPaste),
    variableTypes: readVariableTypes(d.variableTypes, columns),
    labelVariable:
      typeof d.labelVariable === "string" && columns.slice(1).includes(d.labelVariable)
        ? d.labelVariable
        : undefined,
    levelOrder: readLevelOrder(d.levelOrder, columns),
    simulation: readSimulationSpec(d.simulation),
  }) as TableData;
}

/** A figure's frozen snapshots (seq 237): each panel graph's parent table
 *  data as it was when the figure was frozen, by graph id. */
function readFrozenDataByGraph(
  raw: unknown,
  stats?: { badRows: number; dropped: number },
): Record<string, TableData> | undefined {
  if (!isObj(raw)) return undefined;
  const out: Record<string, TableData> = {};
  for (const [graphId, data] of Object.entries(raw)) {
    const read = readFrozenData(data, stats);
    if (read) out[graphId] = read;
    else if (stats) stats.dropped++;
  }
  return Object.keys(out).length ? out : undefined;
}

/** Text/drawing/picture objects (seq 238) as a file holds them, forgivingly:
 *  an object with a kind this version doesn't know, no usable geometry, or
 *  (pictures) no image data URL under the size cap is left out on its own;
 *  the rest read as saved, with missing ids repaired. Unknown fields are
 *  kept by the node's spread in `readNode` and written back on save. */
function readDrawingObjects(raw: unknown, label: string, issues: ProjectIssue[]): DrawingObject[] | undefined {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw)) {
    issues.push({
      severity: "warning",
      message: `Sheet “${label}” had drawing objects that couldn't be read; they were left out.`,
    });
    return undefined;
  }
  const seen = new Set<string>();
  let dropped = 0;
  const objects: DrawingObject[] = [];
  for (const entry of raw) {
    if (!isObj(entry) || !DRAWING_OBJECT_KINDS.includes(entry.kind as DrawingObject["kind"])) {
      dropped++;
      continue;
    }
    const kind = entry.kind as DrawingObject["kind"];
    const id =
      typeof entry.id === "string" && entry.id !== "" && !seen.has(entry.id)
        ? entry.id
        : `drawing_${Math.random().toString(36).slice(2, 10)}`;
    if (seen.has(id)) {
      dropped++;
      continue;
    }
    seen.add(id);
    if (!isFiniteNumber(entry.x) || !isFiniteNumber(entry.y) || !isFiniteNumber(entry.width) || !isFiniteNumber(entry.height) || entry.width <= 0 || entry.height <= 0) {
      dropped++;
      continue;
    }
    // A picture without its image is nothing to draw.
    if (kind === "picture") {
      const src = entry.src;
      if (typeof src !== "string" || !src.startsWith("data:image/") || src.length > MAX_PICTURE_BYTES * 2) {
        dropped++;
        continue;
      }
    }
    objects.push(
      defined({
        // Unknown fields ride along verbatim (FF-F12), as panels keep
        // theirs — every known field below overrides the filed one.
        ...entry,
        id,
        kind,
        x: Math.max(0, entry.x as number),
        y: Math.max(0, entry.y as number),
        width: entry.width as number,
        height: entry.height as number,
        text: typeof entry.text === "string" ? (entry.text as string) : undefined,
        fontSize: isFiniteNumber(entry.fontSize) ? Math.max(6, Math.min(200, entry.fontSize as number)) : undefined,
        // Seq 960: only the three alignments read back; anything else
        // (or absent) is left, as before.
        textAlign:
          entry.textAlign === "center" || entry.textAlign === "right" ? entry.textAlign : undefined,
        color: typeof entry.color === "string" ? (entry.color as string) : undefined,
        fill: typeof entry.fill === "string" ? (entry.fill as string) : undefined,
        strokeWidth: isFiniteNumber(entry.strokeWidth) ? Math.max(0.5, entry.strokeWidth as number) : undefined,
        // A flipped line/arrow falls; anything else (including objects
        // saved before the field existed) rises, as before.
        flip: entry.flip === true ? true : undefined,
        src: typeof entry.src === "string" ? (entry.src as string) : undefined,
        groupId: typeof entry.groupId === "string" && entry.groupId !== "" ? (entry.groupId as string) : undefined,
        // Placement (seq 416–421, 425): rotation normalized (0 omitted),
        // lock only when true, a picture's crop clamped inside the source.
        rotation: storedRotation(entry.rotation),
        locked: entry.locked === true ? true : undefined,
        crop: kind === "picture" ? normalizeCrop(entry.crop) : undefined,
      }) as DrawingObject,
    );
  }
  if (dropped) {
    issues.push({
      severity: "warning",
      message: `Sheet “${label}” had ${dropped === 1 ? "a drawing object" : `${dropped} drawing objects`} that couldn't be read as saved; ${dropped === 1 ? "it was" : "they were"} left out.`,
    });
  }
  return objects.length ? objects : undefined;
}

const NODE_TYPES: NodeType[] = ["table", "analysis", "graph", "figure", "info", "sample"];

/** An info sheet as a file holds it, forgivingly: constants read as names +
 *  string values, notes as text, and the linked table as an id (checked
 *  against the project's tables in parseProjectFile). Always carries
 *  `linkedTableId` (null when global), so a save/load round-trips clean. */
function readInfoSheet(raw: unknown): InfoSheetData {
  const obj = isObj(raw) ? raw : {};
  return {
    constants: readInfoConstants(obj.constants),
    notes: typeof obj.notes === "string" ? obj.notes : "",
    linkedTableId: typeof obj.linkedTableId === "string" ? obj.linkedTableId : null,
  };
}

/** A figure's fields as a file holds them, forgivingly: a missing or empty
 *  `panels` opens as an empty figure (not an error); a panel out of range is
 *  clamped into the grid; a `dpi` Titer doesn't offer falls back to 600; a
 *  size outside 1–20 in is brought within, and an aspect beyond 4:1 is
 *  reined in by shrinking the longer side. A blank/image panel needs no
 *  graph (its `graphId` is empty); an image whose data URL isn't an image
 *  reads as no image — the panel stays, blank until a real image is picked.
 *  Unknown figure fields are kept by the node's spread in `readNode` and
 *  written back on save.
 *
 *  No silent loss (seq 720): a panel this version can't draw as saved is
 *  kept, not filtered out — a Helix 1.1.5 linked-image panel
 *  (`image: {path, relative, width, height}`, no graphId, no kind) opens as
 *  an image placeholder naming the file, a free-placement graph panel
 *  (`{graph, x, y, width}` instead of the grid's `{graphId, row, col}`)
 *  opens in the grid showing its graph, and a panel of an unknown kind
 *  opens as a blank placeholder. Each keeps its original fields verbatim
 *  (the panel spread below, as graph options and series styles keep
 *  theirs), the open warns by name, and a save writes them back — so
 *  opening a newer file here and saving it loses nothing. Only a panel
 *  that isn't an object at all is left out, and that is warned too. */
function readFigure(
  raw: Obj,
  label: string,
  issues: ProjectIssue[],
): Pick<ProjectNode, "panels" | "grid" | "figureSize" | "labelStyle" | "figureTitle" | "sharedLegend" | "figureBackground" | "dpi"> {
  if (raw.panels !== undefined && !Array.isArray(raw.panels)) {
    issues.push({
      severity: "warning",
      message: `Figure “${label}” had panels that couldn't be read; they were left out.`,
    });
  }
  const linkedImages: string[] = [];
  const unknownKinds: string[] = [];
  let freePlaced = 0;
  let dropped = 0;
  let unreadableImages = 0;
  const panels: FigurePanel[] = [];
  for (const p of Array.isArray(raw.panels) ? raw.panels : []) {
    if (!isObj(p)) {
      dropped++;
      continue;
    }
    const n = (k: string) => (isFiniteNumber(p[k]) ? Math.floor(p[k] as number) : undefined);
    const imageRef =
      isObj(p.image) && typeof p.image.path === "string" && p.image.path !== "" ? p.image : undefined;
    // Sweep 131: `approvedAbsolute` is the user's consent to read an
    // absolute linked image outside the project folder, stamped when
    // THEY pick the file in Link/Locate. Persisted in the project
    // file it is forgeable — a crafted .hlx could set it and the
    // native read would trust a path the user never picked. Consent
    // does not travel with the file: strip it on load (any spelling),
    // so a loaded absolute ref must resolve inside the project folder
    // or be Located again. An image ref that isn't readable at all
    // is dropped rather than carried verbatim, for the same reason.
    const image = imageRef
      ? Object.fromEntries(
          Object.entries(imageRef).filter(([key]) => key.toLowerCase() !== "approvedabsolute"),
        )
      : undefined;
    const freeGraph = typeof p.graph === "string" && p.graph !== "" ? p.graph : undefined;
    const graphId = typeof p.graphId === "string" && p.graphId !== "" ? p.graphId : (freeGraph ?? "");
    let kind = oneOf(["graph", "blank", "image", "results"] as const, p.kind);
    let unknownKind =
      typeof p.unknownKind === "string" && p.unknownKind !== "" ? p.unknownKind : undefined;
    if (kind === undefined && typeof p.kind === "string" && p.kind !== "") {
      unknownKind = p.kind;
      kind = "blank";
    }
    if (kind === undefined && imageRef) kind = "image";
    if (kind === undefined && graphId === "") {
      // Nothing Titer can draw, but the panel holds fields a save must not
      // lose: a blank placeholder keeps them (an empty object holds
      // nothing, so it alone is left out, warned below).
      if (Object.keys(p).length === 0) {
        dropped++;
        continue;
      }
      kind = "blank";
      unknownKind ??= "unrecognized";
    }
    if (unknownKind && kind === "blank") unknownKinds.push(unknownKind);
    if (freeGraph && (n("row") === undefined || n("col") === undefined)) freePlaced++;
    const imageName =
      kind === "image"
        ? typeof p.imageName === "string" && p.imageName !== ""
          ? p.imageName
          : imageRef
            ? (imageRef.path as string).split(/[\\/]/).at(-1)
            : undefined
        : undefined;
    if (imageRef && !(kind === "image" && validFigureImageData(p.imageData)))
      linkedImages.push(imageName ?? (imageRef.path as string).split(/[\\/]/).at(-1) ?? (imageRef.path as string));
    // Warned even beside a linked image (sweep 117): the unreadable
    // embedded picture is still stripped, so the linked-image
    // warning's "saving loses nothing" must not be the only word.
    if (kind === "image" && p.imageData !== undefined && !validFigureImageData(p.imageData))
      unreadableImages++;
    panels.push(
      defined({
        ...p,
        graphId,
        // A panel's kind is only written when it isn't a graph (absent reads
        // as "graph", as every panel was before this landed — old files need
        // no migration, and a round-trip keeps them byte-identical).
        kind: kind === "graph" || kind === undefined ? undefined : kind,
        unknownKind,
        imageData: kind === "image" ? validFigureImageData(p.imageData) : undefined,
        imageName,
        image,
        graphName: typeof p.graphName === "string" ? (p.graphName as string) : undefined,
        analysisId:
          kind === "results" && typeof p.analysisId === "string" && p.analysisId !== "" ? p.analysisId : undefined,
        analysisName:
          kind === "results" && typeof p.analysisName === "string" ? (p.analysisName as string) : undefined,
        label: typeof p.label === "string" ? (p.label as string) : "",
        labelManual: p.labelManual === true || undefined,
        title: typeof p.title === "string" ? (p.title as string) : "",
        // This panel's title's own style (2.0.19 F13): omitted draws it in
        // the figure's label style.
        titleStyle: readTextStyle(p.titleStyle),
        // A free-placement panel has no row/col: left off here, placed in
        // the grid below (its x/y/width/height ride along verbatim).
        row: n("row"),
        col: n("col"),
        rowSpan: Math.max(1, n("rowSpan") ?? 1),
        colSpan: Math.max(1, n("colSpan") ?? 1),
      }) as FigurePanel,
    );
  }
  const gridRaw = isObj(raw.grid) ? raw.grid : {};
  const cols = isCount(gridRaw.cols) ? (gridRaw.cols as number) : Math.max(1, Math.min(panels.length || 1, 4));
  let rows = isCount(gridRaw.rows) ? (gridRaw.rows as number) : Math.max(1, Math.ceil(panels.length / cols));
  // Panels with no grid place (free placement) take the free cells in
  // reading order. Occupancy counts whole spans (sweep 117): a panel
  // landing in a cell another panel's span covers would draw under
  // it. A grid with no free cell left grows a row instead of stacking
  // extras at 0,0, where they were kept but invisible — the warning
  // below says they are shown in the grid, so they must be.
  const taken = new Set<string>();
  const occupy = (p: FigurePanel) => {
    for (let r = p.row; r < p.row + p.rowSpan; r++)
      for (let c = p.col; c < p.col + p.colSpan; c++) taken.add(`${r},${c}`);
  };
  for (const p of panels) if (p.row !== undefined && p.col !== undefined) occupy(p);
  for (const panel of panels) {
    if (panel.row !== undefined && panel.col !== undefined) continue;
    let placed = false;
    for (let r = 0; r < rows && !placed; r++)
      for (let c = 0; c + panel.colSpan <= cols && !placed; c++) {
        let free = true;
        for (let dr = 0; dr < panel.rowSpan && free; dr++)
          for (let dc = 0; dc < panel.colSpan && free; dc++)
            if (taken.has(`${r + dr},${c + dc}`)) free = false;
        if (free) {
          panel.row = r;
          panel.col = c;
          placed = true;
        }
      }
    if (!placed) {
      panel.row = rows;
      panel.col = 0;
      rows += panel.rowSpan;
    }
    occupy(panel);
  }
  const grid = { rows, cols };
  const clamped = assignLabels(panels.map((p) => clampPanel(p, grid)));
  // Linked image panels display from their file (seq 725) — no warning;
  // a missing file says so in the panel itself, with Locate.
  void linkedImages;
  if (freePlaced)
    issues.push({
      severity: "warning",
      message: `Figure “${label}” has ${freePlaced === 1 ? "a panel" : `${freePlaced} panels`} placed freely, not in a grid; ${freePlaced === 1 ? "it is" : "they are"} shown in the grid and the original position is kept, so saving loses nothing.`,
    });
  if (unknownKinds.length)
    issues.push({
      severity: "warning",
      message: `Figure “${label}” has ${unknownKinds.length === 1 ? "a panel" : `${unknownKinds.length} panels`} of a kind this version doesn't know (${[...new Set(unknownKinds)].map((k) => `“${k}”`).join(", ")}); shown as a blank placeholder and kept, so saving loses nothing.`,
    });
  if (unreadableImages)
    issues.push({
      severity: "warning",
      message: `Figure “${label}” has ${unreadableImages === 1 ? "an image panel" : `${unreadableImages} image panels`} whose picture couldn't be read; the panel stays, blank until a real image is picked.`,
    });
  if (dropped)
    issues.push({
      severity: "warning",
      message: `Figure “${label}” had ${dropped === 1 ? "a panel" : `${dropped} panels`} that couldn't be read; ${dropped === 1 ? "it was" : "they were"} left out.`,
    });
  const sizeRaw = isObj(raw.figureSize) ? raw.figureSize : {};
  const { min, max } = FIGURE_SIZE_LIMITS;
  let widthIn = within(sizeRaw.widthIn, { min, max }) ?? DEFAULT_FIGURE_SIZE.widthIn;
  let heightIn = within(sizeRaw.heightIn, { min, max }) ?? DEFAULT_FIGURE_SIZE.heightIn;
  if (widthIn / heightIn > 4) widthIn = heightIn * 4;
  if (heightIn / widthIn > 4) heightIn = widthIn * 4;
  const styleRaw = isObj(raw.labelStyle) ? raw.labelStyle : {};
  const position = oneOf(["top-left", "top-right", "above-panel"] as const, styleRaw.position) ?? "top-left";
  const fontSizePt = within(styleRaw.fontSizePt, { min: 8, max: 28 }) ?? DEFAULT_LABEL_STYLE.fontSizePt;
  // The labels' face, ink, slant and underline (2.0.19 F13): only
  // well-formed fields survive, as a text style reads them.
  const labelFont = readTextStyle({
    fontFamily: styleRaw.fontFamily,
    color: styleRaw.color,
    italic: styleRaw.italic,
    underline: styleRaw.underline,
  });
  return defined({
    panels: clamped,
    grid,
    figureSize: { widthIn, heightIn },
    labelStyle: {
      position,
      fontSizePt,
      bold: styleRaw.bold !== false,
      ...(labelFont?.fontFamily ? { fontFamily: labelFont.fontFamily } : {}),
      ...(labelFont?.color ? { color: labelFont.color } : {}),
      ...(labelFont?.italic ? { italic: true } : {}),
      ...(labelFont?.underline ? { underline: true } : {}),
    },
    figureTitle: typeof raw.figureTitle === "string" ? raw.figureTitle : "",
    figureTitleStyle: readTextStyle(raw.figureTitleStyle),
    sharedLegend: oneOf(["none", "shared"] as const, raw.sharedLegend) ?? "none",
    figureBackground: isHex(raw.figureBackground) ? (raw.figureBackground as string) : undefined,
    dpi: figureDpi(raw.dpi),
  });
}

/** `tableColors`: where a table leaves the colors it kept for its graphs. */
/** Results-cell background colors (seq 325): a map of `"section|row|col"`
 *  keys to one of Prism's 8 named colors. Only well-formed keys naming a
 *  real color survive; anything else is dropped. */
function readResultCellBackgrounds(raw: unknown): Record<string, CellBackgroundColor> | undefined {
  if (!isObj(raw)) return undefined;
  const out: Record<string, CellBackgroundColor> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (parseResultCellBackgroundKey(k) && isCellBackgroundColor(v)) out[k] = v;
  }
  return Object.keys(out).length ? out : undefined;
}

function readNode(
  id: string,
  raw: unknown,
  issues: ProjectIssue[],
  tableColors: Record<string, TableColors>,
): ProjectNode | null {
  if (!isObj(raw)) return null;
  const n = canonical(raw, NODE_KEYS);
  const type = lower(n.type) as NodeType;
  if (!NODE_TYPES.includes(type)) return null;
  const node = {
    ...n,
    id,
    type,
    name: cellText(n.name) ?? "Untitled",
    parentId: typeof n.parentId === "string" ? n.parentId : null,
  } as ProjectNode;
  const source = type === "table" ? readReleaseSource(n.releaseSource) : undefined;
  if (source) node.releaseSource = source;
  else delete node.releaseSource;
  // Floating notes are the sheet's own (any type): read forgivingly, and leave
  // the field off when the sheet has none, so an older file still opens clean.
  const floatingNotes = readFloatingNotes(n.floatingNotes, node.name, issues);
  if (floatingNotes) node.floatingNotes = floatingNotes;
  else delete node.floatingNotes;
  // A sheet's highlight is its own (any type): an unknown color is dropped
  // and said, so a hand-edited file can't smuggle a value in — and a sheet
  // that was never highlighted reads as before.
  const highlight = oneOf(SHEET_HIGHLIGHTS, n.highlight) as SheetHighlight | undefined;
  if (highlight) node.highlight = highlight;
  else {
    delete node.highlight;
    if (n.highlight !== undefined)
      issues.push({
        severity: "warning",
        message: `Sheet “${node.name}” had a highlight color that couldn't be read; it was left out.`,
      });
  }
  // A note is text, never empty.
  if (typeof n.notes === "string" && n.notes) node.notes = n.notes;
  else delete node.notes;
  // Tags: the known colors it names, once each, in their order.
  const named = Array.isArray(n.tags) ? n.tags.map(lower) : [];
  const tags = (Object.keys(TAG_COLORS) as TagColor[]).filter((c) => named.includes(c));
  if (tags.length) node.tags = tags;
  else delete node.tags;

  if (type === "table") {
    const read = isObj(n.data) ? readData(n.data, lower(n.tableType)) : null;
    if (!read) return null;
    node.data = read.data;
    tableColors[id] = read.colors;
    if (read.beyond) {
      const values = read.beyond === 1 ? "1 value" : `${read.beyond} values`;
      issues.push({
        severity: "warning",
        message: `Table “${node.name}” had ${values} beyond its last column; they were left out.`,
      });
    }
    if (read.regroupDropped.length) {
      const dropped = read.regroupDropped;
      issues.push({
        severity: "warning",
        message: `Table “${node.name}” left out ${dropped.length === 1 ? "a column with values" : `${dropped.length} columns with values`} its groups couldn't hold: ${dropped.join(", ")}.`,
      });
    }
    if (read.rowGroupsDropped.length) {
      const dropped = read.rowGroupsDropped;
      issues.push({
        severity: "warning",
        message: `Table “${node.name}” left out ${dropped.length === 1 ? "a row group" : `${dropped.length} row groups`} it couldn't read: ${dropped.join(", ")}.`,
      });
    }
    if (read.linkedPasteDropped) {
      issues.push({
        severity: "warning",
        message: `Table “${node.name}” had a linked data entry it couldn't read; the link was dropped and its values kept as they were.`,
      });
    }
    if (read.badRows) {
      issues.push({
        severity: "warning",
        message: `Table “${node.name}” had ${read.badRows === 1 ? "a row" : `${read.badRows} rows`} that couldn't be read as saved; ${read.badRows === 1 ? "it was" : "they were"} left empty.`,
      });
    }
    if (read.excludedDropped) {
      issues.push({
        severity: "warning",
        message: `Table “${node.name}” had ${read.excludedDropped === 1 ? "an excluded-cell mark" : `${read.excludedDropped} excluded-cell marks`} that named no cell in the table; ${read.excludedDropped === 1 ? "it was" : "they were"} left out.`,
      });
    }
    node.parentId = null;
    node.transform = readTransform(n.transform);
    if (!node.transform) {
      delete node.transform;
      // A defined-but-unreadable transform lost its link here: name it, so
      // the loss is never silent (and a backup restore can tell — the
      // `transform-dropped` code below).
      if (n.transform !== undefined) {
        issues.push({
          severity: "warning",
          code: "transform-dropped",
          message: `Table “${node.name}” had a transform this version couldn't read; the link to its source table was dropped and its values kept as they were.`,
        });
      }
    } else if (!isKnownTransformKind(node.transform.kind)) {
      // Preserved verbatim (a newer Titer's transform): the link and its
      // definition survive a save, but this version can't compute it — the
      // table keeps its saved values and won't follow its source.
      issues.push({
        severity: "warning",
        message: `Table “${node.name}” was computed from another table by a transform this version doesn't know; its link and values are kept as saved, but it won't follow its source table's changes.`,
      });
    }
    // A frozen table stays frozen (seq 165): the flag only ever means
    // anything as `true` — anything else is a hand edit, dropped rather
    // than trusted.
    if (node.frozen !== true) delete node.frozen;
    // A file's stored values are never trusted for a calculated variable:
    // recompute them from the formula on load, so a hand-edited file or an
    // older save still opens with live values (and a broken formula reads
    // as its error, not as stale numbers). A table computed from another
    // never carries formulas — transformTable drops them.
    if (!node.transform && lower(n.tableType) === "multiple") node.data = recomputeCalculated(node.data);
    // The same distrust for A1 cell formulas (seq 944): re-derive every
    // formula cell's value on load (after any calculated variable it reads).
    if (!node.transform && node.data) node.data = resolveCellFormulas(node.data);
    node.tableType = lower(n.tableType) as ProjectNode["tableType"];
    if (!isIn(TABLES, node.tableType)) {
      issues.push({
        severity: "warning",
        message: `Table “${node.name}” has a type this version doesn't know; it opens as a Column table.`,
      });
      node.tableType = "column";
    }
  } else if (type === "analysis") {
    // A plugin analysis node carries its namespaced id + params instead of
    // an AnalysisType: it reads as a plugin node (its saved result is
    // checked against the plugin id), never as an unknown first-party test.
    // Whether the plugin is installed is not decided here — the file may
    // predate the install, and the view reports the missing plugin at run
    // time instead of the file refusing to open.
    const pluginId =
      typeof n.pluginAnalysisId === "string" && parsePluginAnalysisId(n.pluginAnalysisId)
        ? n.pluginAnalysisId
        : undefined;
    if (pluginId) {
      node.pluginAnalysisId = pluginId;
      node.pluginAnalysisParams = readPluginAnalysisParams(n.pluginAnalysisParams);
      if (!node.pluginAnalysisParams) delete node.pluginAnalysisParams;
      delete node.analysisType;
      delete node.analysisParams;
    } else {
      // A malformed plugin id is a hand edit, not a plugin node: drop it
      // (and its params) rather than carrying a node that is both kinds.
      delete node.pluginAnalysisId;
      delete node.pluginAnalysisParams;
      node.analysisType = lower(n.analysisType) as ProjectNode["analysisType"];
      node.analysisParams = readParams(n.analysisParams, node.analysisType as string, node.name, issues);
      if (!isIn(ANALYSES, node.analysisType)) {
        issues.push({ severity: "error", message: `Analysis “${node.name}” uses a test this version doesn't know.` });
      }
    }
    // Frozen / orphaned results (v2 item 5): the flags only ever mean anything
    // as `true`, the source name only as a string, and a saved result only when
    // it looks like a result of this analysis — anything else is a hand edit or
    // a newer file's field, dropped rather than trusted.
    if (node.frozen !== true) delete node.frozen;
    if (node.orphaned !== true) delete node.orphaned;
    if (typeof node.sourceTableName !== "string") delete node.sourceTableName;
    // The removed set (seq 309) only means anything on an orphaned sheet.
    if (node.orphaned !== true || typeof node.orphanedDataSet !== "string") delete node.orphanedDataSet;
    const cached = readCachedResult(
      node.cachedResult,
      node.pluginAnalysisId ?? (node.analysisType as string),
      node.name,
      issues,
    );
    if (cached) node.cachedResult = cached;
    else delete node.cachedResult;
    // Results-cell background colors (seq 325): only well-formed
    // "section|row|col" keys naming one of the 8 colors survive — a
    // hand-edited file holding anything else loses the bad entries.
    const resultCellBackgrounds = readResultCellBackgrounds(n.resultCellBackgrounds);
    if (resultCellBackgrounds) node.resultCellBackgrounds = resultCellBackgrounds;
    else delete node.resultCellBackgrounds;
  } else if (type === "info") {
    // An info sheet lives at the project root, never under a table.
    node.parentId = null;
    node.info = readInfoSheet(n.info);
  } else if (type === "figure") {
    // A figure may span tables, so it lives at the project root, never under one table.
    node.parentId = null;
    Object.assign(node, readFigure(n, node.name, issues));
    // A frozen figure (seq 237) draws each panel from its snapshot, and
    // carries drawing objects like a graph (seq 238). The saver drops the
    // flag and keeps the snapshots (seq 165), so snapshots on file mean
    // frozen, flag or no flag — the figure is re-frozen on load. Frozen
    // with no snapshot to draw from is a corrupt file, not a frozen figure.
    const frozenStats = { badRows: 0, dropped: 0 };
    // A frozen figure's results panels (seq 324): each bound analysis's
    // result as it was at freeze time, keyed by analysis id. An entry
    // counts only when it looks like a result (an object holding a
    // stats array); anything else is a hand edit, dropped. A figure
    // frozen for its results panels alone is still frozen.
    const frozenResults = (() => {
      if (!isObj(n.frozenResultsByAnalysis)) return undefined;
      const out: Record<string, AnalysisResult> = {};
      for (const [analysisId, raw] of Object.entries(n.frozenResultsByAnalysis)) {
        // Same plausibility bar as a cached result (sweep 129): a
        // snapshot whose stat rows can't render (e.g. `stats: [null]`)
        // is a hand edit, dropped — the warning below names it when
        // nothing survives.
        if (
          isObj(raw) &&
          typeof raw.testType === "string" &&
          hasReadableStats(raw) &&
          Array.isArray(raw.groups) &&
          typeof raw.notes === "string"
        )
          out[analysisId] = raw as unknown as AnalysisResult;
      }
      return Object.keys(out).length ? out : undefined;
    })();
    const frozenByGraph = readFrozenDataByGraph(n.frozenDataByGraph, frozenStats);
    const droppedPrimary = frozenStats.dropped;
    if (frozenByGraph) {
      node.frozen = true;
      node.frozenDataByGraph = frozenByGraph;
    } else {
      delete node.frozen;
      delete node.frozenDataByGraph;
      if (n.frozenDataByGraph !== undefined && !frozenResults)
        issues.push({
          severity: "warning",
          message: `Figure “${node.name}” had a frozen snapshot that couldn't be read; it was left out and the figure is not frozen.`,
        });
      else if (n.frozenDataByGraph !== undefined)
        issues.push({
          severity: "warning",
          message: `Figure “${node.name}” had a frozen snapshot that couldn't be read; it was left out.`,
        });
    }
    // A frozen figure's extra tables (Issue #73): their snapshots ride
    // with the primary ones — without a primary snapshot the figure is
    // unfrozen on load, so a stray extras map is dropped with it.
    const frozenByTable = frozenByGraph ? readFrozenDataByGraph(n.frozenDataByTable, frozenStats) : undefined;
    if (frozenByTable) node.frozenDataByTable = frozenByTable;
    else {
      delete node.frozenDataByTable;
      if (n.frozenDataByTable !== undefined)
        issues.push({
          severity: "warning",
          message: `Figure “${node.name}” had frozen snapshots of extra tables that couldn't be kept; they were left out.`,
        });
    }
    if (frozenStats.badRows)
      issues.push({
        severity: "warning",
        message: `Figure “${node.name}” had ${frozenStats.badRows === 1 ? "a row" : `${frozenStats.badRows} rows`} in a frozen snapshot that couldn't be read as saved; ${frozenStats.badRows === 1 ? "it was" : "they were"} left empty.`,
      });
    if (frozenResults) {
      node.frozenResultsByAnalysis = frozenResults;
      node.frozen = true;
    } else {
      delete node.frozenResultsByAnalysis;
      if (n.frozenResultsByAnalysis !== undefined)
        issues.push({
          severity: "warning",
          message: `Figure “${node.name}” had frozen results snapshots that couldn't be kept; they were left out.`,
        });
    }
    if (frozenByGraph && droppedPrimary)
      issues.push({
        severity: "warning",
        message: `Figure “${node.name}” had ${droppedPrimary === 1 ? "a frozen snapshot" : `${droppedPrimary} frozen snapshots`} that couldn't be read; ${droppedPrimary === 1 ? "it was" : "they were"} left out.`,
      });
    if (frozenByTable && frozenStats.dropped > droppedPrimary)
      issues.push({
        severity: "warning",
        message: `Figure “${node.name}” had ${frozenStats.dropped - droppedPrimary === 1 ? "a frozen snapshot of an extra table" : `${frozenStats.dropped - droppedPrimary} frozen snapshots of extra tables`} that couldn't be read; ${frozenStats.dropped - droppedPrimary === 1 ? "it was" : "they were"} left out.`,
      });
    delete node.frozenData;
    const figureObjects = readDrawingObjects(n.drawingObjects, node.name, issues);
    if (figureObjects) node.drawingObjects = figureObjects;
    else delete node.drawingObjects;
  } else if (type === "sample") {
    // A sample lives at the project root, never under a table — and it is
    // only a sample when its reference reads: a reference without an id or
    // without parameters is not a sample, and the node is dropped (seq 441).
    // The events themselves are never in the file; the reference is the
    // file path + metadata, and the store reloads from it on demand.
    node.parentId = null;
    const flowSample = readFlowSample(n.flowSample);
    if (!flowSample) return null;
    node.flowSample = flowSample;
  } else {
    node.graphType = lower(n.graphType) as ProjectNode["graphType"];
    node.graphOptions = readOptions(n.graphOptions, node.name, issues);
    // Extra source tables (#48): ids only, de-duplicated, never the graph's
    // own table — anything else is a hand edit, dropped rather than trusted.
    // Whether each id is a table of the right type is checked in the
    // cross-node pass below (the tables may not be read yet here).
    if (Array.isArray(n.sourceTableIds)) {
      const ids = [...new Set(n.sourceTableIds.filter((id): id is string => typeof id === "string" && id !== ""))].filter(
        (id) => id !== node.parentId,
      );
      if (ids.length) node.sourceTableIds = ids;
      else delete node.sourceTableIds;
    } else {
      delete node.sourceTableIds;
    }
    if (!isIn(GRAPHS, node.graphType) && (node.graphType as string) !== DOSE_GRAPH) {
      issues.push({
        severity: "error",
        message: `Graph “${node.name}” uses a chart this version doesn't know${typeof node.graphType === "string" && node.graphType ? ` (“${node.graphType}”)` : ""}; it is kept as saved, so saving loses nothing.`,
      });
    }
    // A frozen graph (seq 237) draws from its snapshot, and carries
    // drawing objects (seq 238). The saver drops the flag and keeps the
    // snapshot (seq 165), so a snapshot on file means frozen, flag or no
    // flag — the graph is re-frozen on load. Frozen with no snapshot to
    // draw from is a corrupt file, not a frozen graph.
    const frozenStats = { badRows: 0, dropped: 0 };
    const frozenData = readFrozenData(n.frozenData, frozenStats);
    if (frozenData) {
      node.frozen = true;
      node.frozenData = frozenData;
    } else {
      delete node.frozen;
      delete node.frozenData;
      if (n.frozenData !== undefined)
        issues.push({
          severity: "warning",
          message: `Graph “${node.name}” had a frozen snapshot that couldn't be read; it was left out and the graph is not frozen.`,
        });
    }
    // A frozen graph's extra tables (Issue #17): their snapshots ride
    // with the primary one — without a primary snapshot the graph is
    // unfrozen on load, so a stray extras map is dropped with it.
    const frozenByTable = frozenData ? readFrozenDataByGraph(n.frozenDataByTable, frozenStats) : undefined;
    if (frozenByTable) node.frozenDataByTable = frozenByTable;
    else {
      delete node.frozenDataByTable;
      if (n.frozenDataByTable !== undefined)
        issues.push({
          severity: "warning",
          message: `Graph “${node.name}” had frozen snapshots of extra tables that couldn't be kept; they were left out.`,
        });
    }
    if (frozenStats.badRows)
      issues.push({
        severity: "warning",
        message: `Graph “${node.name}” had ${frozenStats.badRows === 1 ? "a row" : `${frozenStats.badRows} rows`} in a frozen snapshot that couldn't be read as saved; ${frozenStats.badRows === 1 ? "it was" : "they were"} left empty.`,
      });
    if (frozenByTable && frozenStats.dropped)
      issues.push({
        severity: "warning",
        message: `Graph “${node.name}” had ${frozenStats.dropped === 1 ? "a frozen snapshot of an extra table" : `${frozenStats.dropped} frozen snapshots of extra tables`} that couldn't be read; ${frozenStats.dropped === 1 ? "it was" : "they were"} left out.`,
      });
    delete node.frozenDataByGraph;
    delete node.frozenResultsByAnalysis;
    const graphObjects = readDrawingObjects(n.drawingObjects, node.name, issues);
    if (graphObjects) node.drawingObjects = graphObjects;
    else delete node.drawingObjects;
  }
  // Ruler guides and snap (seq 420) live on graph/figure sheets alone:
  // guides as sanitized sheet px, snap only when explicitly off (the
  // stored form omits the on default).
  if (type === "graph" || type === "figure") {
    const guides = normalizeGuides(n.drawingGuides);
    if (guides) node.drawingGuides = guides;
    else delete node.drawingGuides;
    if (n.drawingSnap === false) node.drawingSnap = false;
    else delete node.drawingSnap;
  } else {
    delete node.drawingGuides;
    delete node.drawingSnap;
  }
  // A flow-derived node names the samples it came from: ids only,
  // de-duplicated — anything else is a hand edit, dropped rather than
  // trusted. The sample reference itself belongs to sample nodes alone.
  if (Array.isArray(n.flowSourceSampleIds)) {
    const ids = [...new Set(n.flowSourceSampleIds.filter((id): id is string => typeof id === "string" && id !== ""))];
    if (ids.length) node.flowSourceSampleIds = ids;
    else delete node.flowSourceSampleIds;
  } else {
    delete node.flowSourceSampleIds;
  }
  if (type !== "sample") delete node.flowSample;
  if (type !== "table") delete node.transform; // a table's alone
  if (type !== "analysis") {
    // Orphaned results belong to analyses only: a hand-edited file can't
    // orphan a graph. Frozen now belongs to analyses, graphs, figures and
    // tables alike (seq 165, seq 237) — the branches above already kept or
    // dropped it — so only info sheets lose the flag here.
    if (type !== "graph" && type !== "figure") {
      if (type !== "table") delete node.frozen;
      delete node.frozenData;
      delete node.frozenDataByGraph;
      delete node.frozenDataByTable;
      delete node.frozenResultsByAnalysis;
      delete node.drawingObjects;
    }
    delete node.orphaned;
    delete node.sourceTableName;
    delete node.orphanedDataSet;
    delete node.cachedResult;
  }
  return node;
}

/** Whether two JSON-shaped values have the same contents whatever their
 *  objects' key order — the compare `parseProjectFile` uses for `updated`.
 *  Mirrors a sorted-key JSON.stringify compare without building two sorted
 *  copies of the whole project (at 500k rows that was ~300 ms of every open):
 *  undefined object fields are absent, undefined array elements read as
 *  null, and NaN/±Infinity read as null — exactly what JSON.stringify does
 *  with each. For JSON-shaped values only (both sides at the call site are:
 *  one is `JSON.parse` output, the other reader-built plain values).
 *  Exported for tests. */
export function contentsEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  const aNull = a === null || (typeof a === "number" && !Number.isFinite(a));
  const bNull = b === null || (typeof b === "number" && !Number.isFinite(b));
  if (aNull || bNull) return aNull && bNull;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!contentsEqual(a[i] === undefined ? null : a[i], b[i] === undefined ? null : b[i])) return false;
    }
    return true;
  }
  if (isObj(a) && isObj(b)) {
    const aKeys = Object.keys(a).filter((k) => a[k] !== undefined);
    if (aKeys.length !== Object.keys(b).filter((k) => b[k] !== undefined).length) return false;
    for (const k of aKeys) {
      if (!Object.hasOwn(b, k) || b[k] === undefined || !contentsEqual(a[k], b[k])) return false;
    }
    return true;
  }
  return false;
}

// ── Duplicate node ids (FF-F19) ────────────────────────────────────────────
// JSON itself is last-wins on duplicate keys: `JSON.parse` keeps only the
// last `"t1"` in `project.nodes`, so a whole node used to vanish with no
// warning. The duplicates are invisible once parsed, so they are caught here,
// on the file's text, before parsing: each later copy keeps its data under a
// renamed id (`t1__2`, `t1__3`, …) and the open warns about it. The renamed
// copy keeps its own parentId, so it still hangs under its table; a renamed
// table joins the sidebar in creation order, like any table the saved order
// missed. Saving keeps the rescued copy under its new id (`updated` is
// forced), so the file on disk stops losing it. Anything unexpected in the
// text (malformed JSON, missing objects) bails out softly — the file then
// parses exactly as before, and the usual errors speak for it.

/** A key of the `project.nodes` object in the file's text: its id and the span of its quoted spelling. */
type NodeKeySpan = { id: string; start: number; end: number };

/** The keys of the file's `project.nodes` object (its last one, as `JSON.parse` would read it), or `null` when the text isn't shaped like a project file. Exported for tests (the FF-F19 pins read spans directly). */
export function nodeKeySpans(text: string): NodeKeySpan[] | null {
  let i = 0;
  const n = text.length;
  const ws = () => {
    while (i < n) {
      const c = text.charCodeAt(i);
      if (c === 32 || c === 9 || c === 10 || c === 13) i++;
      else break;
    }
  };
  /** Advances past the string at `i` without building it (a 500k-row file holds
   *  ~1.5M cell strings; `readString`'s per-character copy cost ~10x the scan).
   *  The closing quote is the next `"` not preceded by an odd run of
   *  backslashes. Escape validity (`\u` hex etc.) is not re-checked here:
   *  a malformed escape still fails the `JSON.parse` that follows the scan,
   *  exactly as a soft bail did. */
  const skipString = (): boolean => {
    i++;
    for (;;) {
      const q = text.indexOf('"', i);
      if (q < 0) return false;
      let bs = 0;
      for (let j = q - 1; j >= i && text[j] === "\\"; j--) bs++;
      i = q + 1;
      if (bs % 2 === 0) return true;
    }
  };
  /** Advances past the JSON number at `i` (the grammar the old regex spelled:
   *  `-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?`), or false when there is none. */
  const skipNumber = (): boolean => {
    if (text[i] === "-") i++;
    if (text[i] === "0") i++;
    else if (text[i] >= "1" && text[i] <= "9") {
      while (text[i] >= "0" && text[i] <= "9") i++;
    } else return false;
    if (text[i] === ".") {
      i++;
      if (!(text[i] >= "0" && text[i] <= "9")) return false;
      while (text[i] >= "0" && text[i] <= "9") i++;
    }
    if (text[i] === "e" || text[i] === "E") {
      i++;
      if (text[i] === "+" || text[i] === "-") i++;
      if (!(text[i] >= "0" && text[i] <= "9")) return false;
      while (text[i] >= "0" && text[i] <= "9") i++;
    }
    return true;
  };
  const readString = (): string | null => {
    if (text[i] !== '"') return null;
    const escapes: Record<string, string> = {
      '"': '"',
      "\\": "\\",
      "/": "/",
      b: "\b",
      f: "\f",
      n: "\n",
      r: "\r",
      t: "\t",
    };
    let out = "";
    i++;
    while (i < n) {
      const c = text[i];
      if (c === '"') {
        i++;
        return out;
      }
      if (c === "\\") {
        const esc = text[i + 1];
        if (esc === undefined) return null;
        if (esc === "u") {
          const hex = text.slice(i + 2, i + 6);
          if (!/^[0-9a-fA-F]{4}$/.test(hex)) return null;
          out += String.fromCharCode(parseInt(hex, 16));
          i += 6;
        } else {
          out += escapes[esc] ?? esc;
          i += 2;
        }
        continue;
      }
      out += c;
      i++;
    }
    return null;
  };
  /** Skips one JSON value starting at `i`; false when the text isn't valid JSON here. */
  const skipValue = (): boolean => {
    ws();
    const c = text[i];
    if (c === '"') return skipString();
    if (c === "{") return scanObject(null);
    if (c === "[") {
      i++;
      ws();
      if (text[i] === "]") {
        i++;
        return true;
      }
      for (;;) {
        if (!skipValue()) return false;
        ws();
        if (text[i] === ",") {
          i++;
          continue;
        }
        if (text[i] === "]") {
          i++;
          return true;
        }
        return false;
      }
    }
    if (c === "t" && text.startsWith("true", i)) {
      i += 4;
      return true;
    }
    if (c === "f" && text.startsWith("false", i)) {
      i += 5;
      return true;
    }
    if (c === "n" && text.startsWith("null", i)) {
      i += 4;
      return true;
    }
    return skipNumber();
  };
  /** Scans one JSON object, calling `onKey` after each key's colon (or skipping
   *  keys unread when `onKey` is null); false when the text isn't valid JSON here. */
  const scanObject = (onKey: ((key: string, start: number, end: number) => boolean) | null): boolean => {
    ws();
    if (text[i] !== "{") return false;
    i++;
    ws();
    if (text[i] === "}") {
      i++;
      return true;
    }
    for (;;) {
      ws();
      const start = i;
      let key: string | null = null;
      if (onKey) {
        key = readString();
        if (key === null) return false;
      } else if (!skipString()) return false;
      const end = i;
      ws();
      if (text[i] !== ":") return false;
      i++;
      if (onKey) {
        if (!onKey(key!, start, end)) return false;
      } else if (!skipValue()) return false;
      ws();
      if (text[i] === ",") {
        i++;
        continue;
      }
      if (text[i] === "}") {
        i++;
        return true;
      }
      return false;
    }
  };
  let found: NodeKeySpan[] | null = null;
  ws();
  const ok = scanObject((key) => {
    // Sweep 122: the reader canonicalizes key case, so the scan must
    // too — {"Project":{"Nodes":{...}}} opened fine but its duplicate
    // ids were silently dropped by JSON.parse last-wins.
    if (key.toLowerCase() !== "project") return skipValue();
    let nodes: NodeKeySpan[] | null = null;
    const pok = scanObject((pkey) => {
      if (pkey.toLowerCase() !== "nodes") return skipValue();
      const spans: NodeKeySpan[] = [];
      const nok = scanObject((id, start, end) => {
        spans.push({ id, start, end });
        return skipValue();
      });
      if (!nok) return false;
      nodes = spans;
      return true;
    });
    if (!pok) return false;
    if (nodes) found = nodes;
    return true;
  });
  return ok ? found : null;
}

/** Renames later copies of a duplicated node id in the file's text so both survive `JSON.parse`, returning the (possibly unchanged) text and what was renamed. */
function rescueDuplicateNodeIds(text: string): { text: string; renamed: { from: string; to: string }[] } {
  const spans = nodeKeySpans(text);
  if (!spans) return { text, renamed: [] };
  const seen = new Set<string>();
  const taken = new Set(spans.map((s) => s.id));
  const edits: { start: number; end: number; to: string }[] = [];
  const renamed: { from: string; to: string }[] = [];
  for (const s of spans) {
    if (!seen.has(s.id)) {
      seen.add(s.id);
      continue;
    }
    let k = 2;
    let to = `${s.id}__${k}`;
    while (taken.has(to)) {
      k++;
      to = `${s.id}__${k}`;
    }
    taken.add(to);
    edits.push({ start: s.start, end: s.end, to: JSON.stringify(to) });
    renamed.push({ from: s.id, to });
  }
  if (!edits.length) return { text, renamed: [] };
  // One forward pass joining the untouched stretches: slicing the whole
  // text per edit copied it once per duplicate, quadratic in a file with
  // many duplicated ids over a large table.
  const sorted = edits.sort((a, b) => a.start - b.start);
  const parts: string[] = [];
  let cursor = 0;
  for (const e of sorted) {
    parts.push(text.slice(cursor, e.start), e.to);
    cursor = e.end;
  }
  parts.push(text.slice(cursor));
  return { text: parts.join(""), renamed };
}

/** Reads a `.hlx` file from its text, as `load` does — the same result as `parseProjectFile(JSON.parse(text))`, except a duplicated node id no longer drops a node silently (FF-F19): the later copy is kept under a renamed id and the open warns about it. */
export function parseProjectText(
  text: string,
  opts?: { allowEmpty?: boolean },
): { project: ProjectFilePayload; issues: ProjectIssue[]; updated: boolean } | { error: string } {
  // Seq 746 (q77): a literally empty, whitespace-only, or BOM-only `.hlx`
  // opened by path (argv/Finder) is an empty project, not a damaged one.
  // It used to die in JSON.parse, so the window fell back to an untitled
  // blank and lost its association with the file — Save then prompted for
  // a new name instead of writing back. With allowEmpty (opening a file;
  // merging/importing never opts in) it opens blank with the default
  // Table 1, exactly like a valid envelope with no nodes, and `updated`
  // marks it edited so saving writes a real project into that file.
  if (opts?.allowEmpty && text.replace(/^\uFEFF/, "").trim() === "") {
    const blank = parseProjectFile({ app: "titer", project: { nodes: {} } }, opts);
    if ("error" in blank) return blank;
    return { ...blank, updated: true };
  }
  // Unparseable text (truncated JSON, or nesting deep enough to exhaust
  // the scanner's stack) reads as the same loud { error } every other
  // unreadable file gets, instead of throwing past this function's
  // contract — callers that already catch keep working unchanged. One
  // case keeps the old throw: empty/BOM-only text without `allowEmpty`
  // (merge/import, seq 746) still fails by exception, as pinned there.
  let rescued: string;
  let renamed: { from: string; to: string }[];
  let parsed: ReturnType<typeof parseProjectFile>;
  try {
    ({ text: rescued, renamed } = rescueDuplicateNodeIds(text));
    parsed = parseProjectFile(JSON.parse(rescued), opts);
  } catch (err) {
    if (!opts?.allowEmpty && text.replace(/^\uFEFF/, "").trim() === "") throw err;
    return { error: "This file is damaged or isn't a valid Titer project." };
  }
  if ("error" in parsed || renamed.length === 0) return parsed;
  const byFrom = new Map<string, string[]>();
  for (const { from, to } of renamed) byFrom.set(from, [...(byFrom.get(from) ?? []), to]);
  const warnings: ProjectIssue[] = [...byFrom].map(([from, tos]) => ({
    severity: "warning",
    message:
      tos.length === 1
        ? `Item id “${from}” appears twice in this file; the second copy was kept as “${tos[0]}”.`
        : `Item id “${from}” appears ${tos.length + 1} times in this file; the extra copies were kept as ${tos.map((t) => `“${t}”`).join(", ")}.`,
  }));
  return { ...parsed, issues: [...warnings, ...parsed.issues], updated: true };
}

/** Reads a `.hlx` file forgivingly. `{ error }` only when nothing usable remains;
 *  otherwise the project, what the user should know about it, and whether Titer changed
 *  anything as it read it (`updated`: repaired, or brought up to date from an older Titer),
 *  so saving it keeps the project as it is now. */
export function parseProjectFile(
  raw: unknown,
  opts?: { allowEmpty?: boolean },
): { project: ProjectFilePayload; issues: ProjectIssue[]; updated: boolean } | { error: string } {
  if (!isObj(raw)) return { error: "Not a valid Titer project file." };
  const file = canonical(raw, FILE_KEYS);
  // Files from before the rename carry app "helix"; both are accepted.
  if (lower(file.app) !== "helix" && lower(file.app) !== "titer")
    return { error: "This file was not created by Titer." };
  const project = isObj(file.project) ? canonical(file.project, PROJECT_KEYS) : null;
  if (!project || !isObj(project.nodes)) return { error: "This file's project data is missing or corrupted." };

  const issues: ProjectIssue[] = [];
  const nodes: Record<string, ProjectNode> = {};
  const tableColors: Record<string, TableColors> = {};
  let skipped = 0;
  // `__proto__` can't be an item's id: set on an object, it would change what the object is.
  for (const [id, raw] of Object.entries(project.nodes)) {
    const node = id === "__proto__" ? null : readNode(id, raw, issues, tableColors);
    if (node) nodes[id] = node;
    else skipped++;
  }
  /** The item with this id: one of the file's own, never a name every object has ("constructor"). */
  const nodeOf = (id: unknown) => (isIn(nodes, id) ? nodes[id as string] : undefined);
  // Analyses and graphs belong to a table: drop those whose table didn't survive.
  // Figures, info sheets and samples live at the project root (a figure may span tables),
  // so they stay.
  // Orphaned analyses stay too (v2 item 5): their table is gone, and the saved
  // result is what they show. A flag that contradicts a surviving table is
  // cleared instead — the analysis still has its table, so it isn't orphaned.
  for (const node of Object.values(nodes)) {
    if (node.type === "figure" || node.type === "info" || node.type === "sample") continue;
    if (node.type === "analysis" && node.orphaned) {
      if (nodeOf(node.parentId)?.type === "table") {
        delete node.orphaned;
        delete node.sourceTableName;
        delete node.orphanedDataSet;
      } else {
        node.parentId = null;
      }
      continue;
    }
    // A flow graph hangs under its sample, not a table (seq 450): it
    // survives the reopen like a table's graph does. Dropping it here
    // silently deleted every saved flow plot (FCS lane A).
    const parentType = nodeOf(node.parentId)?.type;
    if (node.type !== "table" && parentType !== "table" && !(node.type === "graph" && parentType === "sample")) {
      delete nodes[node.id];
      skipped++;
    }
  }
  // An info sheet linked to a table that didn't survive becomes project info.
  for (const node of Object.values(nodes)) {
    if (node.type === "info" && node.info?.linkedTableId && nodeOf(node.info.linkedTableId)?.type !== "table") {
      node.info = { ...node.info, linkedTableId: null };
    }
  }
  if (skipped) {
    issues.push({
      severity: "warning",
      message: `${skipped} unreadable item${skipped === 1 ? " was" : "s were"} left out.`,
    });
  }

  // A table computed from another of the file is computed again from it, never from itself
  // (even through others); without its table, it keeps its values, which can then be typed.
  const computed = new Set<string>();
  const compute = (node: ProjectNode, seen: string[]) => {
    // A frozen transformed table keeps its stored values on load, whatever
    // its source holds now — recomputing would overwrite the freeze.
    if (!node.transform || node.frozen || computed.has(node.id)) return;
    // A preserved newer transform keeps its saved values (and its link):
    // recomputing it would blank them — see readTransform.
    if (!isKnownTransformKind(node.transform.kind)) return;
    const source = nodeOf(node.transform.from);
    if (source?.type !== "table" || seen.includes(source.id)) {
      // Its source table isn't in the file (or computes in a cycle): the
      // link goes, the values stay — named, like an unreadable transform.
      delete node.transform;
      issues.push({
        severity: "warning",
        code: "transform-dropped",
        message: `Table “${node.name}” was computed from a table that isn't in this file; its link was dropped and its values kept as they were.`,
      });
      return;
    }
    compute(source, [...seen, source.id]);
    node.tableType = source.tableType;
    node.data = transformTable(source.data!, source.tableType!, node.transform, node.data);
    computed.add(node.id);
  };
  for (const node of Object.values(nodes)) compute(node, [node.id]);

  const fits = fitsFromDoseGraphs(nodes);
  // The retired graph's options, on any graph that still carries them, go:
  // the migration above already took them off the graphs it converted.
  for (const node of Object.values(nodes)) {
    if (node.type !== "graph" || !node.graphOptions) continue;
    for (const key of LEGACY_DOSE_OPTIONS) delete (node.graphOptions as unknown as Obj)[key];
  }
  const ids = (v: unknown) => (Array.isArray(v) ? v.filter((id): id is string => typeof id === "string") : []);
  // A genuinely empty project - a valid Titer file with no items at all -
  // opens blank like a new window when the caller opts in (opening a file:
  // it gets the new window default Table 1, so saving it and reopening
  // round-trips). Merging never opts in: a merge with nothing to merge is
  // an error (seq 180), not a blank table. A file that HAD items but none
  // survived still errors below; its content was unreadable, not empty.
  if (opts?.allowEmpty && Object.keys(nodes).length === 0 && skipped === 0) {
    const blank: ProjectNode = {
      id: `table_${Math.random().toString(36).slice(2, 10)}`,
      type: "table",
      name: "Table 1",
      parentId: null,
      tableType: "column",
      data: TABLES.column.defaultData(),
    };
    nodes[blank.id] = blank;
  }
  const tables = Object.values(nodes).filter((n) => n.type === "table");
  const orphans = Object.values(nodes).filter((n) => n.type === "analysis" && n.orphaned);
  const samples = Object.values(nodes).filter((n) => n.type === "sample");
  // A file with no tables at all still opens when its orphaned results survive
  // (a project whose tables were all deleted keeps its results, as in Prism),
  // or when it holds flow samples (a sample-only project is a real project:
  // the samples are the work); with none of those, there is nothing to show.
  if (tables.length === 0 && orphans.length === 0 && samples.length === 0)
    return { error: "This project file has no readable data tables." };
  // Saved order first, then anything the order missed: tables, then info
  // sheets, then figures (figures live at the project root, after the
  // tables, in creation order), then samples (also root-level, in creation
  // order), then orphaned analyses (they live at the project root too).
  const figures = Object.values(nodes).filter((n) => n.type === "figure");
  const infos = Object.values(nodes).filter((n) => n.type === "info");
  const rootOrder = [
    ...new Set([
      ...ids(project.rootOrder).filter((id) => nodeOf(id)?.type === "table"),
      ...tables.map((t) => t.id),
      ...ids(project.rootOrder).filter((id) => nodeOf(id)?.type === "info"),
      ...infos.map((f) => f.id),
      ...ids(project.rootOrder).filter((id) => nodeOf(id)?.type === "figure"),
      ...figures.map((f) => f.id),
      ...ids(project.rootOrder).filter((id) => nodeOf(id)?.type === "sample"),
      ...samples.map((s) => s.id),
      ...ids(project.rootOrder).filter((id) => nodeOf(id)?.type === "analysis" && nodeOf(id)?.orphaned),
      ...orphans.map((o) => o.id),
    ]),
  ];
  const savedChildren = isObj(project.childOrder) ? project.childOrder : {};
  // Children by parent, built once: scanning every node per table below
  // made loading quadratic in the object count (a 9,000-object project
  // took seconds; 20,000 tables ~2 minutes — see
  // tests/stress/many-objects-project.ts and open-save-ceiling.ts).
  const childrenByParent = new Map<string, string[]>();
  for (const n of Object.values(nodes)) {
    if (n.parentId == null) continue;
    const siblings = childrenByParent.get(n.parentId);
    if (siblings) siblings.push(n.id);
    else childrenByParent.set(n.parentId, [n.id]);
  }
  const childOrder = Object.fromEntries(
    rootOrder
      // Orphaned analyses live at the root but hold no children, so they get no
      // order list (a file that never had one still opens unedited). Samples
      // hold their flow graphs (seq 450), like tables hold theirs.
      .filter((id) => nodeOf(id)?.type === "table" || nodeOf(id)?.type === "figure" || nodeOf(id)?.type === "sample")
      .map((tableId) => {
      const children = childrenByParent.get(tableId) ?? [];
      // Set lookup, not `children.includes`: one table can hold tens of
      // thousands of graphs/analyses, and filtering the saved order
      // against the child list linearly is O(saved × children) on open.
      const childSet = new Set(children);
      // A dose-response graph's fit, now an analysis, comes just before it.
      const saved = ids(savedChildren[tableId])
        .flatMap((id) => (fits[id] ? [fits[id], id] : [id]))
        .filter((id) => childSet.has(id));
      return [tableId, [...new Set([...saved, ...children])]];
    }),
  );
  const activeNodeId = nodeOf(project.activeNodeId) ? (project.activeNodeId as string) : rootOrder[0];
  const projectName = typeof project.projectName === "string" && project.projectName !== "" ? project.projectName : undefined;
  // The saved scripts (seq 228): a broken entry is dropped with a warning,
  // never an error — the project still opens, and saving keeps the rest.
  const { scripts, droppedScripts } = parseProjectScripts(project.scripts);
  if (droppedScripts > 0)
    issues.push({
      severity: "warning",
      message: `${droppedScripts === 1 ? "1 saved script" : `${droppedScripts} saved scripts`} couldn't be read and ${droppedScripts === 1 ? "was" : "were"} dropped.`,
    });
  // The saved layouts (seq 459): a broken entry is dropped with a warning,
  // never an error — the project still opens, and saving keeps the rest.
  const { layouts: savedLayouts, dropped: droppedLayouts } = parseSavedLayouts(project.savedLayouts);
  if (droppedLayouts > 0)
    issues.push({
      severity: "warning",
      message: `${droppedLayouts === 1 ? "1 saved layout" : `${droppedLayouts} saved layouts`} couldn't be read and ${droppedLayouts === 1 ? "was" : "were"} dropped.`,
    });
  // The table folders (seq 954): a broken entry is dropped with a
  // warning; a table naming a folder that is gone (or that was
  // dropped) reads as ungrouped, never hidden.
  const { folders: tableFolders, dropped: droppedFolders } = parseTableFolders(project.tableFolders);
  if (droppedFolders > 0)
    issues.push({
      severity: "warning",
      message: `${droppedFolders === 1 ? "1 table folder" : `${droppedFolders} table folders`} couldn't be read and ${droppedFolders === 1 ? "was" : "were"} dropped; its tables are ungrouped.`,
    });
  const folderIds = new Set(tableFolders.map((f) => f.id));
  for (const node of Object.values(nodes)) {
    if (node.folderId === undefined) continue;
    if (node.type !== "table" || typeof node.folderId !== "string" || !folderIds.has(node.folderId))
      delete node.folderId;
  }

  for (const node of Object.values(nodes)) {
    if (node.type === "figure") {
      // A panel whose graph is gone stays as a placeholder naming the graph;
      // the figure still opens, and export leaves that cell blank. Blank and
      // image panels need no graph (their `graphId` is empty), so they never
      // count as missing — only a graph panel naming a gone graph warns.
      const missing = (node.panels ?? []).filter(
        (p) =>
          p.kind !== "blank" &&
          p.kind !== "image" &&
          p.kind !== "results" &&
          (!nodeOf(p.graphId) || nodeOf(p.graphId)?.type !== "graph"),
      );
      if (missing.length)
        issues.push({
          severity: "warning",
          message: `Figure “${node.name}” refers to ${missing.length === 1 ? "a graph" : `${missing.length} graphs`} that no longer exist.`,
        });
      // A results panel (seq 324) whose analysis is gone stays as a
      // placeholder naming it, like a lost graph panel.
      const missingResults = (node.panels ?? []).filter(
        (p) =>
          p.kind === "results" &&
          (!p.analysisId || !nodeOf(p.analysisId) || nodeOf(p.analysisId)?.type !== "analysis"),
      );
      if (missingResults.length)
        issues.push({
          severity: "warning",
          message: `Figure “${node.name}” refers to ${missingResults.length === 1 ? "an analysis" : `${missingResults.length} analyses`} that no longer ${missingResults.length === 1 ? "exists" : "exist"}.`,
        });
      continue;
    }
    if (node.type === "graph") {
      if (!node.graphOptions!.palette) {
        // The file's own options, as saved — the rebuild only fills in what they lack.
        const rawNodes = isObj(project.nodes) ? project.nodes : undefined;
        const rawNodeObj = rawNodes?.[node.id];
        const rawNode = isObj(rawNodeObj) ? canonical(rawNodeObj, NODE_KEYS) : undefined;
        colorsFromTiter1(node, tableColors[node.parentId!]?.series, rawNode?.graphOptions);
      }
      pointsFromCells(node, tableColors[node.parentId!]?.cells);
    }
    const table = nodeOf(node.parentId);
    const tableType = table?.tableType;
    if (node.type !== "graph" || !node.graphType || !tableType) continue;
    if (
      isIn(GRAPHS, node.graphType) &&
      !graphOptions(tableType, table!.data?.summary).some((o) => o.value === node.graphType)
    ) {
      issues.push({
        severity: "warning",
        message: `Graph “${node.name}” isn't a chart Titer offers for a ${TABLES[tableType].label} table.`,
      });
    }
    const o = node.graphOptions!;
    // (FF-F13) A graph's link to an analysis that no longer exists is
    // cleared on load, not just warned about: the link is unusable (the
    // overlay can never render), keeping it warned on every open and
    // re-saved the dead id forever. Clearing is the repair — the file opens
    // edited, so saving keeps it — and the warning fires once. DECISION:
    // clear, not keep. The figure case above deliberately keeps its dangling
    // refs (a visible placeholder cell, not an invisible link).
    const dangling = GRAPH_ANALYSIS_LINKS.filter((key) => o[key] && !nodeOf(o[key]));
    if (dangling.length) {
      for (const key of dangling) delete (o as unknown as Obj)[key];
      issues.push({
        severity: "warning",
        message: `Graph “${node.name}” referred to an analysis that no longer exists; the link was removed.`,
      });
    }
    // The multi-source list, same repair per entry: a dead id drops out of
    // the list, and an emptied list goes with it.
    if (Array.isArray(o.sigAnalysisIds)) {
      const kept = o.sigAnalysisIds.filter((id) => typeof id === "string" && nodeOf(id));
      if (kept.length !== o.sigAnalysisIds.length) {
        if (kept.length) o.sigAnalysisIds = kept;
        else delete o.sigAnalysisIds;
        issues.push({
          severity: "warning",
          message: `Graph “${node.name}” referred to an analysis that no longer exists; the link was removed.`,
        });
      }
    }
    // (#48) A graph's extra source tables must still exist, be tables, and
    // match the primary table's type — a source that doesn't is dropped
    // (same repair as the dangling analysis links above). A source whose
    // rows don't line up with the primary's is NOT dropped here: the graph
    // shows that problem in its own view instead of silently losing data.
    if (node.sourceTableIds?.length) {
      const kept = node.sourceTableIds.filter((id) => {
        const source = nodeOf(id);
        return source?.type === "table" && source.tableType === tableType;
      });
      if (kept.length !== node.sourceTableIds.length) {
        issues.push({
          severity: "warning",
          message: `Graph “${node.name}” referred to a source table that no longer exists or is a different type; that source was removed.`,
        });
        if (kept.length) node.sourceTableIds = kept;
        else delete node.sourceTableIds;
      }
    }
    // (#17 remainder, #20 remainder) A frozen graph's extra-table
    // snapshots ride with their sources: a snapshot naming a table that
    // is no longer a source (deleted, or dropped by the repair above) is
    // pruned with it, so the file stops carrying dead data and the next
    // save opens clean.
    if (node.frozenDataByTable) {
      const sources = node.sourceTableIds ?? [];
      const kept = Object.fromEntries(
        Object.entries(node.frozenDataByTable).filter(([id]) => sources.includes(id)),
      );
      if (Object.keys(kept).length !== Object.keys(node.frozenDataByTable).length) {
        issues.push({
          severity: "warning",
          message: `Graph “${node.name}” kept a frozen snapshot of a table that is no longer one of its sources; the snapshot was removed.`,
        });
        if (Object.keys(kept).length) node.frozenDataByTable = kept;
        else delete node.frozenDataByTable;
      }
    }
  }

  // The `template` block (plan 38) is metadata, not project data: a missing
  // or broken block is dropped, never an error, and carrying it is not a
  // repair — a template file still opens unedited.
  const template = parseTemplateInfo(file.template);
  // Unknown keys from the envelopes (FF-F12): the file's own, and the project's —
  // kept on the project so saving writes them back where they came from.
  const fileUnknowns = unknownsOf(file, FILE_KEYS);
  const projectUnknowns = unknownsOf(project, PROJECT_KEYS);
  const read: ProjectFilePayload = {
    nodes,
    rootOrder,
    childOrder,
    activeNodeId,
    ...(template ? { template } : {}),
    ...(projectName ? { projectName } : {}),
    ...(scripts.length ? { scripts } : {}),
    ...(savedLayouts.length ? { savedLayouts } : {}),
    ...(tableFolders.length ? { tableFolders } : {}),
    ...(Object.keys(fileUnknowns).length ? { fileUnknowns } : {}),
    ...(Object.keys(projectUnknowns).length ? { projectUnknowns } : {}),
  };
  // `updated` compares what Titer knows only: carrying unknowns through is not
  // a repair, so a newer file that needed no repair still opens unedited.
  // `scripts` is omitted when empty, like `read` and the serializer omit it:
  // the reader normalizes an absent block to `[]`, and JSON keeps `[]` while
  // dropping `undefined` — listing it unconditionally flagged every scriptless
  // file as updated (the 1.8 merge-all round-trip regression).
  // Same class, `childOrder`: the reader rebuilds it from the nodes and
  // lists every table, childless ones as `[]` — a file that omits an empty
  // list (a hand-built or older file) is semantically identical, so empty
  // lists are stripped from both sides of the comparison, never counted
  // as a repair. A non-empty list still has to match exactly.
  const stripEmptyChildLists = (order: unknown) =>
    isObj(order)
      ? Object.fromEntries(
          Object.entries(order).filter(([, v]) => !(Array.isArray(v) && v.length === 0)),
        )
      : order;
  const known = {
    nodes,
    rootOrder,
    childOrder: stripEmptyChildLists(childOrder),
    activeNodeId,
    projectName,
    ...(scripts.length ? { scripts } : {}),
    ...(savedLayouts.length ? { savedLayouts } : {}),
    ...(tableFolders.length ? { tableFolders } : {}),
  };
  const filed = Object.fromEntries(PROJECT_KEYS.map((k) => [k, project[k]]));
  filed.childOrder = stripEmptyChildLists(filed.childOrder);
  return { project: read, issues, updated: !contentsEqual(known, filed) };
}

/** The `scripts` block of a `.hlx` file (seq 228), validated: an entry needs
 *  a string id, name and text — the hooks default off — and duplicate ids
 *  keep their first copy. Returns the kept scripts and how many were dropped. */
export function parseProjectScripts(value: unknown): { scripts: ProjectScript[]; droppedScripts: number } {
  if (value === undefined) return { scripts: [], droppedScripts: 0 };
  if (!Array.isArray(value)) return { scripts: [], droppedScripts: 1 };
  const scripts: ProjectScript[] = [];
  const seen = new Set<string>();
  let droppedScripts = 0;
  for (const entry of value) {
    if (
      !isObj(entry) ||
      typeof entry.id !== "string" ||
      entry.id === "" ||
      typeof entry.name !== "string" ||
      typeof entry.text !== "string" ||
      seen.has(entry.id)
    ) {
      droppedScripts++;
      continue;
    }
    seen.add(entry.id);
    // Unknown fields ride along verbatim (FF-F12): every known field
    // overrides the filed one, so a newer script field survives a save.
    scripts.push({
      ...entry,
      id: entry.id,
      name: entry.name,
      text: entry.text,
      runOnOpen: entry.runOnOpen === true,
      runOnClose: entry.runOnClose === true,
    } as ProjectScript);
  }
  return { scripts, droppedScripts };
}

// ── Dose-response graphs (before Titer 1.0.7) ───────────────────────────
// A "Dose-response curve" graph fitted its own curve. A curve now always comes from an
// analysis, as in Prism: each becomes an XY scatter drawing the curve of a new
// "Nonlinear regression" of the same data set and model, so it looks as it did.

const DOSE_GRAPH = "dose-response";

/** Turns each dose-response graph into a scatter and its fit into an analysis of its
 *  table; returns the new analyses' ids, by graph. */
function fitsFromDoseGraphs(nodes: Record<string, ProjectNode>): Record<string, string> {
  const fits: Record<string, string> = {};
  for (const graph of Object.values(nodes)) {
    if (graph.type !== "graph" || (graph.graphType as string) !== DOSE_GRAPH) continue;
    const { doseY, doseModel, doseShowCurve, doseShowEquation, doseLigandConcentration, ...options } =
      graph.graphOptions as unknown as Obj;
    let id = `analysis_fit_${graph.id}`;
    while (isIn(nodes, id)) id += "_";
    const siblings = Object.values(nodes)
      .filter((n) => n.parentId === graph.parentId)
      .map((n) => n.name);
    let name = "Nonlinear regression";
    for (let i = 2; siblings.includes(name); i++) name = `Nonlinear regression ${i}`;
    nodes[id] = {
      id,
      type: "analysis",
      name,
      parentId: graph.parentId,
      analysisType: "nonlinear-regression",
      // Titer's default then: a 4PL with X as the concentration.
      analysisParams: defined({
        y: typeof doseY === "string" ? doseY : undefined,
        model: oneOf(DOSE_MODELS, doseModel) ?? "sigmoidal-4pl-x",
        // The homologous model needs [L] (plan 28) — the graph carries it in
        // doseLigandConcentration; without it the created analysis errors
        // and the migrated scatter draws points only.
        ...(typeof doseLigandConcentration === "number" && Number.isFinite(doseLigandConcentration)
          ? { ligandConcentration: doseLigandConcentration }
          : {}),
      }),
    };
    graph.graphType = "xy-scatter";
    graph.graphOptions = {
      ...(options as unknown as GraphOptions),
      xyStyle: "points",
      regAnalysisId: id,
      regShowLine: doseShowCurve !== false,
      regShowEquation: doseShowEquation !== false,
    };
    fits[graph.id] = id;
  }
  return fits;
}

// ── Files from Titer 1.0 ─────────────────────────────────────────────────
// A graph's colors came from its table (`seriesColors`, named colors), a heatmap
// had one of three color scales, and a volcano two named colors. A graph saved
// without a palette gets them back as its own, so it looks as it did: the Titer
// palette with its table's colors, or its heatmap scale as Plotly drew it.

/** The heatmap scales of Titer 1.0 that the catalog doesn't have, as Plotly defines them. */
const HEATMAP_SCALES: Record<string, { name: string; kind: PaletteKind; stops: [number, string][] }> = {
  "red-blue": {
    name: "Red/Blue (Titer 1.0)",
    kind: "diverging",
    stops: [
      [0, "#050AAC"],
      [0.35, "#6A89F7"],
      [0.5, "#BEBEBE"],
      [0.6, "#DCAA84"],
      [0.7, "#E6915A"],
      [1, "#B20A1C"],
    ],
  },
  "yellow-red": {
    name: "Heat (Titer 1.0)",
    kind: "sequential",
    stops: [
      [0, "#800026"],
      [0.125, "#BD0026"],
      [0.25, "#E31A1C"],
      [0.375, "#FC4E2A"],
      [0.5, "#FD8D3C"],
      [0.625, "#FEB24C"],
      [0.75, "#FED976"],
      [0.875, "#FFEDA0"],
      [1, "#FFFFCC"],
    ],
  },
};

/** A scale's stops as 256 evenly spaced colors, blended as Plotly blends them. */
function resample(stops: [number, string][]): string[] {
  const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return Array.from({ length: 256 }, (_, i) => {
    const t = i / 255;
    const j = Math.max(
      1,
      stops.findIndex(([at]) => at >= t),
    );
    const [[a, from], [b, to]] = [stops[j - 1], stops[j]];
    const f = (t - a) / (b - a);
    const [c0, c1] = [channels(from), channels(to)];
    return (
      "#" +
      c0
        .map((c, k) =>
          Math.round(c + (c1[k] - c) * f)
            .toString(16)
            .padStart(2, "0"),
        )
        .join("")
        .toUpperCase()
    );
  });
}

const LEGACY_OPTIONS = ["heatmapColorScale", "volcanoColorUp", "volcanoColorDown", "volcanoPointSize"];

/** A graph without a palette gets Titer 1.0's colors back as its own — but only
 *  for what the file never saved (`saved`: its options as the file held them).
 *  A graph that saved its fill, point size, outline, bar gap or series keeps
 *  them; the rebuild fills in the rest, so a missing palette alone never
 *  rewrites a graph's own options. */
function colorsFromTiter1(node: ProjectNode, tableColors: Record<string, PaletteColor> | undefined, saved: unknown) {
  const all = node.graphOptions as unknown as Obj;
  const old = canonical(all, LEGACY_OPTIONS);
  const named = (v: unknown, fallback: PaletteColor) => (isNamed(lower(v)) ? (lower(v) as PaletteColor) : fallback);
  let palette = savedPalette(paletteNamed("titer")!);
  let colors = tableColors;
  if (node.graphType === "heatmap") {
    const name = lower(old.heatmapColorScale);
    const scale = isIn(HEATMAP_SCALES, name) ? HEATMAP_SCALES[name as string] : undefined;
    palette = scale
      ? { name: scale.name, kind: scale.kind, colors: resample(scale.stops) }
      : savedPalette(paletteNamed("viridis")!);
  } else if (node.graphType === "volcano") {
    colors = { down: named(old.volcanoColorDown, "blue"), up: named(old.volcanoColorUp, "red") };
  }
  const series =
    colors && Object.fromEntries(Object.entries(colors).map(([key, c]) => [key, { color: NAMED_COLORS[c] }]));
  const legacy = (k: string) => LEGACY_OPTIONS.some((o) => o.toLowerCase() === k.toLowerCase());
  const options = Object.fromEntries(Object.entries(all).filter(([k]) => !legacy(k)));
  // Titer 1.0 filled shapes and points half-opaque (a pie's and a volcano's, their type's
  // fill), and set a row's bars side by side; its points had their type's size and
  // outline (a volcano, the size set on it, within what Titer offers).
  const { defaults } = isIn(GRAPHS, node.graphType) ? GRAPHS[node.graphType!] : {};
  const pointSize = within(old.volcanoPointSize, GRAPH_LIMITS.pointSize);
  const fills = { fill: defaults?.fill ?? 0.5, pointFill: defaults?.pointFill ?? 0.5 };
  // What the file saved, spelled as Titer writes it: the options above already
  // hold the global defaults for what it didn't, so only this tells the two apart.
  const savedKeys = new Set(
    isObj(saved)
      ? Object.keys(canonical(saved, [...Object.keys(DEFAULT_GRAPH_OPTIONS), ...Object.keys(OPTIONAL_OPTIONS)]))
      : [],
  );
  const titer1: Obj = { ...options };
  for (const [key, value] of Object.entries({ ...defaults, ...fills })) {
    if (!savedKeys.has(key)) titer1[key] = value;
  }
  if (pointSize !== undefined && !savedKeys.has("pointSize")) titer1.pointSize = pointSize;
  if (!savedKeys.has("barGap")) titer1.barGap = 0;
  if (series && !savedKeys.has("series")) titer1.series = series;
  titer1.palette = palette;
  node.graphOptions = defined(titer1) as unknown as GraphOptions;
}

/** Points colored in their table's cells (before Titer 1.0.3) keep their color on
 *  each of its graphs, under any style the graph gives them itself. */
function pointsFromCells(node: ProjectNode, cells: Record<string, PaletteColor> | undefined) {
  if (!cells) return;
  const options = node.graphOptions!;
  const colored = Object.fromEntries(Object.entries(cells).map(([key, c]) => [key, { color: NAMED_COLORS[c] }]));
  node.graphOptions = { ...options, points: { ...colored, ...options.points } };
}
