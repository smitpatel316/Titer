// Shared project-tree types — kept light so both the store and the table-type
// modules can depend on it without creating a cycle.

import type { AnalysisParams, AnalysisResult, AnalysisType, SimulationSpec } from "../stats/types";
import type { XColumnFormat, XConversion } from "../lib/date-time";
import type { SummaryFormat } from "../lib/summary-format";
import type { CellBackgroundColor } from "../lib/cell-colors";
import type { PluginParamValues } from "../plugins/parameters";
import type { PluginAnalysisResult } from "../plugins/registry";
import type { FlowPopulationRef, FlowSampleRef } from "../flow/sample";
import { FLOW_BIN_LIMITS, FLOW_DOWNSAMPLE_LIMITS } from "../flow/density";

export type NodeType = "table" | "analysis" | "graph" | "figure" | "info" | "sample";
/** What an item is, as menus name it ("Delete Graph…"). */
export const NODE_NAMES: Record<NodeType, string> = {
  table: "Table",
  analysis: "Analysis",
  graph: "Graph",
  figure: "Figure",
  info: "Info Sheet",
  sample: "Sample",
};
export type TableType = "column" | "xy" | "grouped" | "nested" | "multiple" | "contingency" | "survival" | "parts-of-whole";
/** Tables whose first data column is X (a Survival table's is the time). */
export const hasXColumn = (type: TableType) => type === "xy" || type === "survival";
// Every graph type; views/graphs/index.ts says what each draws and for which tables.
export type GraphType =
  | "individual"
  | "before-after"
  | "box-violin"
  | "mean-error"
  | "column-hbars"
  | "xy-scatter"
  | "xy-box"
  | "xy-bar"
  | "xy-area"
  | "xy-spikes"
  | "xy-bar-scatter"
  | "grouped-bars"
  | "grouped-bars-scatter"
  | "grouped-scatter"
  | "grouped-before-after"
  | "grouped-box"
  | "grouped-lines"
  | "grouped-stacked"
  | "grouped-hbars"
  | "floating-bars"
  | "pie"
  | "donut"
  | "schild-plot"
  | "logistic-curve"
  | "heatmap"
  | "survival"
  | "competing-risks-cif"
  | "pow-stacked"
  | "forest-plot"
  | "volcano"
  | "bland-altman"
  | "roc-curve"
  | "observed-fitted"
  | "covariance-heatmap"
  | "synergy-heatmap"
  | "smooth-curve"
  | "estimation-plot"
  | "scree-plot"
  | "pca-biplot"
  | "kmeans-scatter"
  | "dendrogram"
  | "elbow-plot"
  | "silhouette-plot"
  | "gap-plot"
  | "monte-carlo-histogram"
  | "bubble-plot"
  | "histogram"
  | "density-plot"
  | "ridgeline-plot"
  | "raincloud-plot"
  | "slopegraph"
  | "waterfall"
  | "qq-plot"
  | "residuals"
  // Radar (spider) chart: one closed polygon per group/data set across the
  // row categories (the axes), on a polar subplot — see views/graphs/radar.ts.
  | "radar"
  // Set diagrams (seq 939): a Venn diagram (2–3 sets, area-proportional
  // circles) and an UpSet plot (3–12 sets, intersection bars over a
  // membership matrix), both read from a membership table — each set a
  // group/column, each row an element in or out of it (see
  // views/graphs/venn-upset.ts).
  | "venn"
  | "upset"
  // Multiple Variables kinds (Prism 11.1 gallery, seq 209): Prism-named
  // variants of shapes Titer already draws for other tables — a strip plot
  // is Individual values, a summary symbol / bar chart is Mean-or-median-
  // and-error as points / bars, box-and-whisker / violin are Box-and-violin
  // with kind box / violin, and the before-after pair reuses Before-and-after
  // (with bars for the bar-and-strip variant). Distinct types so the picker
  // shows Prism's names with Prism's defaults (mean + SD error bars).
  | "mv-strip-plot"
  | "mv-summary-symbol"
  | "mv-bar-strip"
  | "mv-before-after-bar-strip"
  | "mv-before-after-strip"
  | "mv-box-whisker"
  | "mv-violin"
  | "mv-bar-chart"
  // FlowJo graphs (seq 442): registered in the GraphModule registry but
  // offered in NO picker (see GRAPH_OPTIONS_BY_TABLE) while the flow
  // toggle is off — opt-in, off by default.
  | "flow-dot-plot"
  | "flow-density-plot"
  | "flow-contour-plot"
  | "flow-pseudocolor-plot"
  | "flow-histogram";

/** The choices of a graph's options, one list each: the types come from them, and a
 *  file's value outside them is read as the option's default. */
export const GRAPH_CHOICES = {
  center: ["mean", "median", "geomean"],
  error: ["none", "sd", "sem", "ci", "range", "iqr", "geosd", "geoci"],
  xScale: ["linear", "log10", "log2", "ln"],
  yScale: ["linear", "log10", "log2", "ln"],
  y2Scale: ["linear", "log10", "log2", "ln"],
  // A date/elapsed X axis's tick labels (seq 332 part D): the display format
  // for the dates / elapsed times on an XY graph's X axis. Literal lists,
  // not spreads of axis-dates.ts: the mcp-coverage gate parses these arrays
  // literally — and a CHECK pin keeps them equal to DATE_DISPLAY_FORMATS /
  // ELAPSED_DISPLAY_FORMATS, so the two copies can't drift.
  xDateFormat: ["16-jan-2004", "jan 16, 2004", "2024-01-16", "16 jan 2004", "jan 2004", "2004", "16-jan", "01/16/2004"],
  xElapsedFormat: ["h", "h:mm", "h:mm:ss", "h:mm:ss.ms"],
  stackAs: ["values", "percent"],
  // UpSet intersection order (seq 939): by size or by degree (the number of
  // sets in the combination), largest first or last, or table order.
  upsetSort: ["size-desc", "size-asc", "degree-desc", "degree-asc", "input"],
  legendKeyShape: ["square", "rectangular"],
  shape: ["bar", "point", "line"],
  kind: ["box", "violin"],
  // A box's whiskers: min to max, Tukey's 1.5×IQR fences (outliers as points),
  // the 10–90 / 5–95 / 2.5–97.5 / 1–99 percentiles, or min to max with all
  // points shown (Prism's whisker choices, FAQ 1481).
  whisker: ["min-max", "tukey", "p10-90", "p5-95", "p2.5-97.5", "p1-99", "min-max-all"],
  // A violin's shape: the full density, truncated at the data's min/max, or
  // one half only (Prism 8.4.0+ truncated vs full; half is the one-sided form).
  violinVariant: ["full", "truncated", "half"],
  // How scatter points spread sideways: Standard (width ∝ points at that Y —
  // Prism's distribution-shaped scatter), Classic (the legacy jitter, kept
  // exactly), Expanded (a low-discrepancy spread that breaks visual patterns),
  // Aligned (no spread: dots stacked in a column — Prism's aligned dot plot).
  scatterStyle: ["standard", "classic", "expanded", "aligned"],
  // Estimation plot (seq 940): how the difference panel's interval is
  // estimated — the linked t test's interval, or a seeded bootstrap
  // (percentile / BCa) of the two-group difference.
  estimationMethod: ["t", "percentile", "bca"],
  // Estimation plot (seq 940): the bootstrap difference's estimand —
  // the mean difference, or the median difference.
  estimationEffect: ["mean", "median"],
  // Estimation plot (Round 28 fallthrough): a Cumming panel's pairing —
  // each group against the first (shared control), or against its
  // predecessor (adjacent). One difference slot per non-first group.
  estimationLayout: ["shared-control", "adjacent"],
  // "spaghetti" (seq 362): one connecting line per replicate across X, points shown.
  xyStyle: ["points", "line", "points+line", "spaghetti"],
  // Bar value annotations (seq 360): each bar's value written outside or inside it.
  barLabels: ["none", "outside", "inside"],
  // Plotting order (seq 363): which trace kind draws last (on top). "default"
  // keeps the builder's order, as every graph drew before.
  plotOrder: ["default", "points-on-top", "bars-on-top", "lines-on-top"],
  xyReplicates: ["mean", "each"],
  pieValue: ["sum", "mean"],
  groupLayout: ["interleaved", "separated", "superimposed"],
  // Connected lines: the rows one after another, or at their titles' values
  // when every row holding data is titled by a number (times, doses).
  rowsAt: ["order", "values"],
  sigDisplay: ["stars", "pvalue", "pvalue-eq", "letters"],
  // A significance bracket label's place (seq 422): above its bar (the
  // default, as always) or below it, between the bar and what the bracket
  // clears. Letters keep their own placement (lettersLocation).
  sigLabelPosition: ["above", "below"],
  // A survival curve's censor mark (seq 398): the vertical tick
  // (line-ns-open, the default as always), a plus, or an x.
  censorSymbol: ["tick", "plus", "x"],
  // Compact Letter Display format (Prism's Format CLD dialog): where the
  // letters sit — above the data, or outside the graphing area in one row
  // per letter (outside only allows stacked); their direction — auto
  // (horizontal above the data, stacked outside), horizontal, vertical up
  // or down, or stacked; and their identifiers — upper case, lower case
  // (Prism's default), or numbers.
  lettersLocation: ["above", "outside"],
  lettersDirection: ["auto", "horizontal", "vertical-up", "vertical-down", "stacked"],
  lettersIdentifier: ["upper", "lower", "numbers"],
  // The letters' font family ("default" is the app's font); the family is
  // chosen from this list rather than typed free, so a file can't carry an
  // unusable one (see LETTERS_FONT_FAMILIES in significance-overlay).
  lettersFont: ["default", "arial", "helvetica", "times", "georgia", "courier", "verdana"],
  regBand: ["confidence", "prediction"],
  // Prism's four residual plots (Curve Fitting Guide): against the predicted
  // Y, against the predicted Y as absolute values, as a QQ plot, and against
  // the row number. "x" is the pre-2.0.11 "Against X" mode, kept as a legacy
  // value so files saved with it still open unedited and draw as before;
  // the Format panel offers only the four Prism modes.
  residualsAs: ["predicted", "homoscedasticity", "qq", "row", "x"],
  // A residual plot's weighting (seq 45 follow-up): the same schemes as
  // linear regression — none, or 1/Y, 1/Y², 1/X, 1/X². With a weighting the
  // plot fits weighted least squares and shows the weighted residuals
  // (Prism: "the residual plots all show the weighted residual").
  residualsWeights: ["none", "1/y", "1/y2", "1/x", "1/x2"],
  // A correlation-matrix heatmap (Prism's "Pearson r" / "Spearman r"
  // result graph): each cell is the correlation between two variables.
  heatmapCorrelation: ["pearson", "spearman"],
  survivalMode: ["codes", "counts"],
  volcanoEffect: ["log2ratio", "difference"],
  volcanoSignificance: ["pvalue", "fdr"],
  // prettier-ignore
  pointShape: ["circle", "square", "diamond", "triangle-up", "triangle-down",
    "circle-open-dot", "square-open-dot", "diamond-open-dot", "triangle-up-open-dot", "triangle-down-open-dot"],
  lineDash: ["solid", "dash", "dot", "dashdot"],
  errorDirection: ["both", "above"],
  // How error is drawn on a line-shaped graph (seq 721): whiskers with
  // caps ("bars", and "caps" — the name a Helix 1.1.5 file may carry for
  // the same look), or a shaded band around the line of centers.
  errorStyle: ["bars", "caps", "band"],
  background: ["white", "transparent"],
  // The frame around the plot (seq 409): the box (spines on all four
  // sides), open (left + bottom spines only, as graphs have always
  // drawn), or none (no spines; ticks and labels stay).
  frameStyle: ["box", "open", "none"],
  gridX: ["none", "major", "major-minor"],
  gridY: ["none", "major", "major-minor"],
  tickDirection: ["outside", "inside", "none"],
} as const;
type Choice<K extends keyof typeof GRAPH_CHOICES> = (typeof GRAPH_CHOICES)[K][number];

/** A number's range. */
export type Limits = { min: number; max: number };

/** Whether `v` is one of `list`'s entries (a choice's, say). */
export const isOneOf = <T extends string>(list: readonly T[], v: unknown): v is T =>
  (list as readonly unknown[]).includes(v);

/** `n` brought within `limits`. */
export const clamp = (n: number, { min, max }: Limits) => Math.min(max, Math.max(min, n));

/** The range of a graph's numbers, for the Format panel's steppers and a file's values
 *  alike (a point styled on its own too). Its size (px) too: dragging an axis, typing it. */
export const GRAPH_LIMITS = {
  width: { min: 150, max: 2400 },
  height: { min: 120, max: 1800 },
  fill: { min: 0, max: 1 },
  pointFill: { min: 0, max: 1 },
  barGap: { min: 0, max: 0.5 },
  pointSize: { min: 1, max: 20 },
  outline: { min: 0, max: 6 },
  pointOutline: { min: 0, max: 6 },
  lineWidth: { min: 0.5, max: 6 },
  errorWidth: { min: 0.5, max: 6 },
  fitWidth: { min: 0.5, max: 6 },
  bandFill: { min: 0, max: 1 },
  axisWidth: { min: 0.5, max: 6 },
  // Per-spine thickness (seq 411), each clamped like the shared axis width.
  xSpineWidth: { min: 0.5, max: 6 },
  ySpineWidth: { min: 0.5, max: 6 },
  y2SpineWidth: { min: 0.5, max: 6 },
  /** The Y axis title's place along its axis (seq 412), as a fraction of
   *  the plot height: 0 at the bottom, 1 at the top. */
  yTitleLocation: { min: 0, max: 1 },
  /** The Y axis title's rotation (seq 412), in degrees. */
  yTitleRotation: { min: -180, max: 180 },
  /** Category tick labels shown: every Nth (seq 414). */
  catTickSkip: { min: 1, max: 50 },
  /** Category tick labels' angle (seq 414), in degrees. */
  catTickRotate: { min: -90, max: 90 },
  errorCaps: { min: 0, max: 20 },
  errorBandOpacity: { min: 0, max: 1 },
  /** Screen-only point cap (seq 371): 0 = draw every point. Above it the
   *  screen stride-thins points (saying so on the figure); exports always
   *  draw the full data. */
  screenPointCap: { min: 0, max: 1_000_000 },
  sigWidth: { min: 0.5, max: 6 },
  whiskerWidth: { min: 0, max: 1 },
  guideWidth: { min: 0.5, max: 6 },
  survivalBandFill: { min: 0, max: 1 },
  censorSize: { min: 2, max: 24 },
  censorWidth: { min: 0.5, max: 6 },
  tickLength: { min: 0, max: 20 },
  xTitleGap: { min: 0, max: 40 },
  yTitleGap: { min: 0, max: 40 },
  fontSize: { min: 8, max: 28 },
  /** A Compact Letter Display label's size, in px (Prism's CLD font size). */
  lettersSize: { min: 6, max: 36 },
  sigSize: { min: 8, max: 48 },
  sigGap: { min: -40, max: 30 },
  /** A bracket end's drop, as a multiple of the bracket spacing unit
   *  (seq 422; omitted: 0.35, as always; 0 draws the bar alone). */
  sigEndLength: { min: 0, max: 2 },
  /** The Number at Risk table's own text size, px (seq 398/423; omitted:
   *  the graph's text size, as always). */
  survivalAtRiskSize: { min: 6, max: 28 },
  volcanoLabelCount: { min: 0, max: 50 },
  volcanoFcThreshold: { min: 0, max: Infinity },
  volcanoPThreshold: { min: 0, max: Infinity },
  /** A bubble plot's largest symbol, in px of diameter (its smallest is 3 px). */
  bubbleMaxSize: { min: 4, max: 200 },
  /** A density graph's bandwidth multiplier on Silverman's rule (1 = the rule). */
  densityBandwidth: { min: 0.05, max: 10 },
  /** A ridgeline plot's ridge height in slot units (see GraphOptions). */
  ridgelineOverlap: { min: 0.1, max: 3 },
  /** The biplot's plotted components, 1-based (PC1 vs PC2 by default);
   *  clamped to the components the linked PCA actually reported. */
  pcaX: { min: 1, max: 20 },
  pcaY: { min: 1, max: 20 },
  // Estimation bootstrap (seq 940): seed is any non-negative integer;
  // reps mirror the kernel's cap (MAX_ESTIMATION_REPS in
  // stats/estimation-bootstrap.ts).
  estimationSeed: { min: 0, max: 2147483647 },
  estimationReps: { min: 200, max: 10000 },
  /** A flow plot's density-grid / histogram bins per axis (seq 442). */
  flowBins: FLOW_BIN_LIMITS,
  /** A flow scatter overlay's dot cap — never above the scatter cap. */
  flowDownsampleCap: FLOW_DOWNSAMPLE_LIMITS,
} as const;

/** An axis's number format (Prism's Format Axes "Number format"): automatic
 *  (Plotly's own ticks), a fixed number of decimal places, scientific notation
 *  with that many decimals, powers of 10 (10⁶), or E notation (1E+6) —
 *  seq 946, the Helix 1.1.6 axis formats. `decimals` 0–15; omitted, 2. It
 *  counts places for decimal/scientific (and for a log axis's relabelled E
 *  ticks); power and E take no tickformat on a linear axis — Plotly's
 *  `exponentformat` writes them — so decimals do not count there. */
export interface AxisNumberFormat {
  format: "auto" | "decimal" | "scientific" | "power" | "scientificE";
  decimals?: number;
}

/** One segment of a broken axis (B17): its own range, each end optional
 *  (blank: the axis's outer limit on that side, else the plotted data). */
export interface AxisSegmentRange {
  min?: number;
  max?: number;
  /** The step between ticks in this segment (blank: the axis's step). */
  step?: number;
}

/** The break mark's style (B17, Prism's three "Gaps and Direction"
 *  variants): `|` vertical lines, `/` diagonal slashes, `\` backslashes. */
export type AxisBreakStyle = "|" | "/" | "\\";

/** An axis break (B17): Prism's "Two segments" / "Three segments" with a
 *  break style, a gap length as % of the axis ("Length"), and a range per
 *  segment. `ranges` has one entry per segment, in axis order (bottom/left
 *  first); an entry may leave its ends blank (see AxisSegmentRange). */
export interface AxisBreak {
  segments: 2 | 3;
  style: AxisBreakStyle;
  /** The gap's length, as % of the axis (Prism's "Length"); 0–50. */
  gapPercent: number;
  ranges: AxisSegmentRange[];
}

/** A scale bar on an axis (seq 401): a bar of `length` in the axis's data
 *  units (microscopy's "10 µm" bar, a timeline's "5 min" bar), drawn inside
 *  the plot along that axis. `label` is drawn over the bar; omitted, the
 *  length itself is written out like the axis's tick labels. `color`
 *  omitted: the axis ink. Omitted on `GraphOptions`: no bar, as before. */
export interface ScaleBar {
  length: number;
  label?: string;
  color?: string;
}

/** An inset/zoom panel (parity/graph-inset-zoom): a small second axes pair
 *  duplicating the main panel's traces inside the zoom window, drawn over
 *  the main plot at `xDomain`/`yDomain` (fractions of the figure). It is a
 *  linked view, not a snapshot: every draw rebuilds it from the same source
 *  data through the same pipeline (`withInset` in graph-inset.ts), so source
 *  edits flow through on the next regeneration. Omitted on `GraphOptions`:
 *  no inset, as before. Numeric linear axes only — a log or category axis
 *  keeps the inset undrawn. */
export interface GraphInset {
  /** The zoom window on the X axis (data units, both ends inclusive). */
  xMin: number;
  xMax: number;
  /** The zoom window on the Y axis (data units, both ends inclusive). */
  yMin: number;
  yMax: number;
  /** The inset's box across the figure, as Plotly axis domains ([lo, hi]). */
  xDomain: [number, number];
  yDomain: [number, number];
}

/** The inset a graph starts from when one is requested with no window of its
 *  own (e.g. a future Format-panel toggle): the top-right of the plot. */
export const DEFAULT_GRAPH_INSET: GraphInset = {
  xMin: 0,
  xMax: 1,
  yMin: 0,
  yMax: 1,
  xDomain: [0.55, 0.95],
  yDomain: [0.55, 0.95],
};

/**
 * Display options for a graph node. A superset across the families — each graph
 * module reads only the fields it needs (keeps the store flat + easy to extend).
 */
/** The style of one text element, as the Selected Text dialog (Change >
 *  Selected Text…, 2.0.19 F13) sets it: the font family (undefined: the
 *  graph's default font), the size in px on a graph / pt on a figure
 *  (undefined: the element's usual size), the ink (undefined: the default
 *  ink), and bold / italic / underline (undefined: off). Every field is
 *  optional, so an element with no style set reads as the defaults — and a
 *  style with every field cleared is not stored at all (see
 *  `applyTextStyle`). */
export interface TextStyle {
  fontFamily?: string;
  fontSize?: number;
  color?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
}

/** The text elements of a graph the Selected Text dialog can format: the
 *  graph title, the axis titles (the right Y axis's own), the legend, and
 *  the fit note. */
export type GraphTextElement = "title" | "xLabel" | "yLabel" | "y2Label" | "legend" | "note";

/** The text elements of a figure the Selected Text dialog can format: the
 *  figure title, the panel labels (one shared style), and one panel's own
 *  title. */
export type FigureTextElement = "figureTitle" | "labels" | "panelTitle";

export interface GraphOptions {
  // Individual values
  bars: boolean; // draw a faint bar at the mean behind the points
  // Shared (individual + mean-error)
  center: Choice<"center">;
  error: Choice<"error">;
  // Mean/median & error
  shape: Choice<"shape">;
  // Box & violin
  kind: Choice<"kind">;
  showPoints: boolean; // overlay individual points on box/violin and grouped bars
  // A box's whiskers (min-max, Tukey fences, percentile ranges, min-max with all points).
  whisker: Choice<"whisker">;
  // A violin's shape (full density, truncated at the data, or one half only).
  violinVariant: Choice<"violinVariant">;
  // How scatter points spread sideways (standard / classic jitter / expanded / aligned).
  scatterStyle: Choice<"scatterStyle">;
  // Estimation plot: draw violins behind the raw points (else a scatterplot).
  estimationViolin: boolean;
  // Estimation plot (seq 940, Gardner-Altman/Cumming): the difference
  // panel's interval method and estimand, plus the seeded bootstrap's
  // seed and resample count. "t" (the default) keeps the linked t test's
  // interval exactly as before.
  estimationMethod: Choice<"estimationMethod">;
  estimationEffect: Choice<"estimationEffect">;
  // Cumming pairing for a table with more than two groups (bootstrap
  // methods only): shared-control (default) or adjacent differences.
  estimationLayout: Choice<"estimationLayout">;
  estimationSeed: number;
  estimationReps: number;
  // XY scatter: markers only, connecting line only, both, or spaghetti
  // (one line per replicate across X, seq 362).
  xyStyle: Choice<"xyStyle">;
  // Bar value annotations (seq 360): each bar labelled with its value, outside
  // or inside the bar. Absent (or "none"): no labels, as every bar graph drew
  // before. Only the bar-chart builders read it (stacked/floating bars and
  // histograms do not label).
  barLabels?: Choice<"barLabels">;
  // Bars' baseline (seq 364) in value units: bars run from here to their
  // value instead of from 0. Absent (or 0): from 0, as before. Plotly's
  // `base`, so exports draw it identically.
  barBaseline?: number;
  // Plotting order (seq 363): the trace kind drawn last (on top). Absent (or
  // "default"): the builder's own order. Applied to the base chart's traces
  // in buildBaseFigure / the graph view; analysis overlays stay on top.
  plotOrder?: Choice<"plotOrder">;
  // Grand mean / median reference lines (seq 369): a dashed line across the
  // plot at the mean (or median) of every drawn value, labelled with its
  // value. Absent: no line. On a right-Y graph the pooled values include the
  // right-axis set's, as drawn.
  grandMean?: boolean;
  grandMedian?: boolean;
  // Points nudged by hand (seq 365): by point key (`"<column>#<row>"`), how far
  // (in data units) the point stands from its value. Where points carry
  // keys: the XY scatter family (xy-scatter incl. spaghetti, xy-bar-scatter's
  // scatter half) and the grouped points (grouped-scatter, bars incl.
  // horizontal with points shown over replicates). Absent: every point at
  // its value.
  pointOffsets?: Record<string, Place>;
  // An XY table's replicates: each X's center and error (`center`, `error`), or each value.
  xyReplicates: Choice<"xyReplicates">;
  // X error bars on XY graphs (Prism's X-error subcolumn, imported as the
  // "<X> error" column): drawn from that column's values whenever it exists,
  // whether or not Y error bars are on — Prism couples them, Titer does not,
  // so an X-only error display is possible. While on, the error column is
  // used as the bars, not drawn as a series. Off: the column stays a series,
  // as before.
  xError: boolean;
  // Pie/donut (axis-less proportion charts): each column is one slice, sized by the
  // column's total (sum) or mean; percentages vs. raw values on the slice labels.
  pieValue: Choice<"pieValue">;
  pieShowPercent: boolean;
  // Venn/UpSet (seq 939): the UpSet's intersection order, and whether the
  // exact-region counts (Venn) / intersection sizes (UpSet bars) are labelled.
  // Optional like sigEnds: absent reads as the defaults ("size-desc" / true),
  // so a file written before these keys existed opens clean, never "updated".
  upsetSort?: Choice<"upsetSort">;
  setShowCounts?: boolean;
  // Grouped bars/scatter (interleaved bars, horizontal bars, interleaved scatter):
  // interleave groups within each row, give each group its own block of
  // categories (Prism's "Separated" arrangement), or draw every group's bar
  // from the axis to its value at the same x (Prism's "Superimposed" — a
  // taller bar hides a shorter one behind it unless the fill is
  // semi-transparent; see grouped-common.ts). Not offered for connected
  // lines (groups must share the same X axis to show interaction) or stacked
  // bars (stacking already combines groups per category).
  groupLayout: Choice<"groupLayout">;
  // Grouped Separated graphs (seq 950): name each group's block on the X
  // axis — a centred group label under the block's repeated row labels,
  // with alternating block shading behind the data — instead of leaving
  // the block readable only through the legend. Absent (a file from before
  // the option, like `sigEnds`): off, and the graph draws exactly as before.
  groupBands?: boolean;
  // Connected lines: the rows one after another, or at their titles' values when every
  // row holding data is titled by a number (times, doses), on a numeric X axis.
  rowsAt: Choice<"rowsAt">;
  // Stacked bars: each group's value, or its share of the row's total (100 % bars).
  stackAs: Choice<"stackAs">;
  // Titles
  title: string;
  xLabel: string;
  yLabel: string;
  // Each axis's scale: linear, or logarithmic with ticks at powers of 10, of 2
  // or of e (seq 403 "ln" — ticks at e^k, drawn on Plotly's log10 axis like
  // log2's powers of 2), where the graph offers it (its module's `axes`).
  // Horizontal bars keep the value axis's settings in the y keys and the
  // rows' in the x keys, though they draw them across. Values at or under 0
  // have no place on any log scale: they are left out and the Format panel
  // counts them (the shared log-left-out guard, ln included).
  xScale: Choice<"xScale">;
  yScale: Choice<"yScale">;
  // Each axis of values' range, all optional (blank: auto): min and max, and the step
  // between ticks (every 1, 10, …). An axis of categories (columns, rows) takes none.
  yMin?: number;
  yMax?: number;
  yStep?: number;
  xMin?: number;
  xMax?: number;
  xStep?: number;
  // An axis break (B17, Prism's Format Axes "Gaps and Direction": Two/Three
  // segments): the axis is drawn in two or three pieces with a visible gap
  // between them, each piece with its own range. Numeric linear axes only —
  // a categorical axis takes none (Prism offers no control there), and a log
  // or date axis keeps its own ticks (the break is stored but not drawn).
  // Omitted: the axis is whole, as before. The right Y axis breaks like the
  // left (Prism's dialog is the same for both).
  xBreak?: AxisBreak;
  yBreak?: AxisBreak;
  y2Break?: AxisBreak;
  // An inset/zoom panel (see GraphInset): a second axes pair duplicating the
  // main panel's scatter traces inside the zoom window. Omitted: no inset.
  inset?: GraphInset;
  // Right (second) Y axis (XY family only): one Y data set plotted against a
  // right-hand axis, with its own title, scale and range; the rest stay on the
  // left. `rightYDataset` names the set (max one by construction); blank = off.
  rightYDataset?: string;
  y2Label?: string;
  /** The axes ("x", "y", "y2") whose title was deleted: drawn untitled, even where an
   *  axis is titled by default (its column's name…). */
  noTitles?: string[];
  y2Scale: Choice<"y2Scale">;
  y2Min?: number;
  y2Max?: number;
  y2Step?: number;
  // Each axis's number format (see AxisNumberFormat): omitted = automatic.
  // Applied to numeric axes — on a log axis (seq 404) the listed power
  // tickvals are relabelled in the format instead of the powers' own
  // labels. Category axes and custom-tick linear axes keep their labels.
  xNumberFormat?: AxisNumberFormat;
  yNumberFormat?: AxisNumberFormat;
  y2NumberFormat?: AxisNumberFormat;
  // A date/elapsed X axis's tick labels (seq 332 part D): the display format
  // for the dates / elapsed times on an XY graph's X axis. The defaults are
  // Prism's own shapes ("16-Jan-2004", "h:mm:ss"); a file's bogus value
  // reads as the default (see readOptions).
  xDateFormat: Choice<"xDateFormat">;
  xElapsedFormat: Choice<"xElapsedFormat">;
  // An axis limit hooked to an info constant (the constant's name, not its
  // value): resolved live in GraphView, so editing the constant moves the
  // axis. A hooked limit wins over its number above when it resolves.
  yMinConstant?: string;
  yMaxConstant?: string;
  xMinConstant?: string;
  xMaxConstant?: string;
  // A histogram's bin width, in the values' units; omitted (or 0 and under), R's own bins.
  binWidth?: number;
  // Density graphs (density-plot / ridgeline-plot): the Gaussian KDE's
  // bandwidth as a multiple of Silverman's rule of thumb (R bw.nrd0; see
  // lib/kde.ts). 1 is the rule itself; larger smooths more.
  densityBandwidth?: number;
  // A ridgeline plot's ridge height in slot units: each density is scaled
  // so its peak stands this tall over its baseline (1.4 by default, so a
  // ridge overlaps the one below it).
  ridgelineOverlap?: number;
  // FlowJo (flow) graphs (seq 442): a flow graph reads its events from the
  // event store (src/flow/store.ts), not from a table — these options name
  // the sample and the parameters it plots. Omitted: the graph draws its
  // axes only. `flowBins` is the density-grid / histogram bin count;
  // `flowDownsampleCap` caps the plotted dots (never 1:1 at 100k events).
  // `flowPopulationId` (seq 450) restricts a plot to one gated population
  // and `flowPopulationIds` overlays one histogram trace per named
  // population; the predicates come from the sample's gating tree, which
  // the view attaches live as `flowPopulations` at render time — that
  // field is transient (never persisted, never set by hand), so a gate
  // edit moves the plot without re-saving the graph.
  flowSampleId?: string;
  flowXParam?: string;
  flowYParam?: string;
  flowBins?: number;
  flowDownsampleCap?: number;
  flowPopulationId?: string;
  flowPopulationIds?: string[];
  flowPopulations?: FlowPopulationRef[];
  // Significance annotations (Column and grouped graphs): read sibling analyses'
  // pairwise comparisons and draw brackets. `sigAnalysisId` is the (legacy) single
  // source analysis node; `sigAnalysisIds` names several — a grouped-scatter's
  // multiple t tests, one per copy table — and wins when non-empty. `sigPairs` are
  // the comparison keys (see significance-overlay) to draw; `sigDisplay`: star marks,
  // raw P values, or letters over every group (no brackets);
  // `sigEnds`: a bracket's ends turned down to its two groups, or its bar alone;
  // `sigSize`: its stars', P values' or letters' size, px (none: from the graph's text,
  // `labelSize`); `sigGap`: how far above its bar (or what a letter tops) they stand, px.
  sigAnalysisId?: string;
  sigAnalysisIds?: string[];
  sigPairs?: string[];
  sigDisplay: Choice<"sigDisplay">;
  // Absent means ends on: a file from before brackets could lose them (and a
  // new graph) reads clean instead of "updated" for a key it never had.
  sigEnds?: boolean;
  sigSize?: number;
  sigGap?: number;
  // Bracket formatting completion (seq 422): the ends' drop as a multiple
  // of the bracket spacing unit (omitted: 0.35, as always; 0 the bar
  // alone), where the label stands (above its bar, as always, or below
  // it), and the label's own color (none: the ink). Letters keep their
  // own placement and color above.
  sigEndLength?: number;
  sigLabelPosition?: Choice<"sigLabelPosition">;
  sigLabelColor?: string;
  // Compact Letter Display format (see GRAPH_CHOICES above for the option
  // sets): where the letters sit, their direction, their identifiers, their
  // font family, their size in px, their color, and whether the size is
  // automatic — smaller with more groups (14 for ≤4 groups, 12 for ≤8,
  // 10 for ≤12, else 8; see lettersAutoSize in significance-overlay).
  // Defaults reproduce today's rendering: above, horizontal, lowercase,
  // system font, 14 px, the default ink.
  lettersLocation: Choice<"lettersLocation">;
  lettersDirection: Choice<"lettersDirection">;
  lettersIdentifier: Choice<"lettersIdentifier">;
  lettersFont: Choice<"lettersFont">;
  lettersSize: number;
  lettersColor: string;
  lettersFontAuto: boolean;
  // A regression of the table drawn on an XY scatter: a linear one's line and 95% band,
  // computed from the plotted pairs (regression-overlay.ts, checked against R's), or a
  // nonlinear one's curve from its result (fitted-curve.ts); and its note.
  regAnalysisId?: string;
  // A second fitted curve on the same XY scatter (Prism plots two fits
  // on one data graph, e.g. profile vs Wald CIs): drawn like
  // regAnalysisId's curve, in the next series colour.
  regAnalysisId2?: string;
  regShowLine: boolean;
  regShowBand: boolean;
  // The band's kind: where the line lies (confidence), or where a new point would (prediction).
  regBand: Choice<"regBand">;
  // A residual plot: residuals against X, or their QQ plot.
  residualsAs: Choice<"residualsAs">;
  // A residual plot's weighting (seq 45 follow-up): "none" fits ordinary
  // least squares and plots the raw residuals; any other scheme fits
  // weighted least squares and plots the weighted residuals (√w·e).
  residualsWeights: Choice<"residualsWeights">;
  regShowEquation: boolean;
  // Deming-regression overlay (XY scatter only): draw a sibling "Deming regression"
  // analysis's fit line (solid) plus the OLS line (dashed) for comparison, both
  // computed directly from the plotted x/y pairs (see deming-overlay.ts) — no
  // WebR round-trip, since the closed form has one unique solution and always
  // matches the sibling analysis's R-computed fit exactly.
  demingAnalysisId?: string;
  demingShowLine: boolean;
  demingShowOls: boolean;
  demingShowEquation: boolean;
  // Cox proportional-hazards regression (Multiple Variables only): the sibling
  // "Cox proportional-hazards regression" analysis a forest plot draws its
  // hazard ratios from, or a survival curve stratifies by (see forest-plot.ts
  // and survival.ts) — the graph runs the same cached runAnalysis result.
  coxAnalysisId?: string;
  // Compare two groups (Column only): the sibling "Compare two groups"
  // (t test) analysis an estimation plot draws its difference between means
  // with its 95% CI from (see estimation-plot.ts) — the graph runs the same
  // cached runAnalysis result.
  ttestAnalysisId?: string;
  // Poisson regression (Multiple Variables only): the sibling
  // "Poisson regression" analysis an observed-vs-fitted graph draws its
  // fitted counts from (see observed-fitted.ts) — the graph runs the same
  // cached runAnalysis result.
  poissonAnalysisId?: string;
  // Multiple logistic regression (Multiple Variables only): the sibling
  // "Multiple logistic regression" analysis the same observed-vs-fitted
  // graph draws its fitted probabilities from (seq 342) — observed 0/1
  // against the model's predicted probability.
  multiLogisticAnalysisId?: string;
  // Multiple linear regression (Multiple Variables only): the sibling
  // "Multiple regression" analysis a covariance heatmap draws its
  // coefficients' covariance matrix from (see covariance-heatmap.ts) —
  // the graph runs the same cached runAnalysis result.
  mlrAnalysisId?: string;
  // Principal component analysis (Multiple Variables only): the sibling
  // "Principal component analysis" a scree plot or scores biplot draws from
  // (see scree-plot.ts and pca-biplot.ts) — the graph runs the same cached
  // runAnalysis result. `pcaX`/`pcaY` are the biplot's plotted components,
  // 1-based (PC1 vs PC2 by default).
  pcaAnalysisId?: string;
  pcaX: number;
  pcaY: number;
  // K-means clustering (Multiple Variables only): the sibling
  // "K-means clustering" analysis a cluster scatter draws its assignments
  // and centres from (see kmeans-scatter.ts) — the graph runs the same
  // cached runAnalysis result. It plots the first two variables.
  kmeansAnalysisId?: string;
  // Hierarchical clustering (Multiple Variables only): the sibling
  // "Hierarchical clustering" analysis a dendrogram or a choosing-k plot
  // draws its tree and diagnostics from (see dendrogram.ts and
  // choosing-k.ts) — the graph runs the same cached runAnalysis result.
  hclustAnalysisId?: string;
  // A Multiple Variables table's scatter: its X and Y variables (column names); omitted,
  // the first two holding numbers.
  xVariable?: string;
  yVariable?: string;
  // Cumulative-incidence graph (Multiple Variables only): its time and
  // status variables (column names; status 0 = censored, 1, 2, … =
  // event causes) and the optional grouping variable. Omitted, the
  // first numeric column is time, the next is status, and there is no
  // grouping.
  crTimeVariable?: string;
  crStatusVariable?: string;
  crGroupVariable?: string;
  // A Multiple Variables table's bubble plot (Prism 9): X and Y set the location; a
  // third variable sets each symbol's size (area ∝ value) and a fourth, optionally,
  // its color — a gradient for numbers, one palette color per value for text.
  // Omitted, the third variable holding numbers sizes the bubbles, and the series'
  // color colors them. `bubbleMaxSize` is the largest symbol's diameter, in px.
  bubbleSizeVariable?: string;
  bubbleColorVariable?: string;
  bubbleMaxSize: number;
  // Smooth curve (XY family only): the fitted curve of a sibling "Spline and
  // Lowess" analysis, drawn over the scatter (see smooth-curve.ts) — the graph
  // runs the same cached runAnalysis result, no extra R call. Without a linked
  // analysis it draws the points only.
  smoothAnalysisId?: string;
  smoothShowCurve: boolean;
  // Monte Carlo histogram (Column, XY and Grouped family): the simulated-statistic
  // distribution of a sibling "Monte Carlo simulation" analysis (see
  // monte-carlo-histogram.ts) — the graph runs the same cached runAnalysis
  // result, no extra R call. Without a linked analysis it draws only its axes.
  monteCarloAnalysisId?: string;
  // Heatmap: each cell's value colored along the graph's gradient palette (a Grouped
  // table's cells, each group's center on its row).
  heatmapShowValues: boolean;
  heatmapShowScale: boolean;
  // Heatmap formatting completion (seq 357): the cell gap in px between
  // cells, the colour scale's limits (blank: the data's own range; the
  // covariance heatmap's symmetric auto limits stand unless set), the
  // shown values' font size (blank: the axis font less 3, as before)
  // and decimal places (blank: the shared 4-significant-figure num()),
  // and the colour legend's title. All omitted: the heatmap draws
  // exactly as it did before. The covariance heatmap always shows its
  // values (it has no Show-values toggle of its own) but honours the
  // rest.
  heatmapGap?: number;
  heatmapZMin?: number;
  heatmapZMax?: number;
  heatmapCellSize?: number;
  heatmapDecimals?: number;
  heatmapColorbarTitle?: string;
  // Correlation-matrix heatmap: when set, the heatmap's cells are the
  // pairwise correlations between its columns (Prism's correlation
  // result graph), on a fixed -1..1 scale unless the user set limits.
  // Omitted: the raw values, as before.
  heatmapCorrelation?: Choice<"heatmapCorrelation">;
  // Survival curve (Survival and XY tables) — see survival.ts. Two data entry modes:
  // "codes" = one row per subject, cell is an event code (1 = event, 0 = censored)
  // at the paired X (time); computed via Kaplan-Meier. "counts" = cell is the
  // number of survivors remaining in that group at the paired X; plotted directly
  // as percent-of-initial, no censoring concept. Censoring ticks (codes mode only)
  // mark subjects removed from a group without an event.
  survivalMode: Choice<"survivalMode">;
  survivalShowCensors: boolean;
  survivalShowBand: boolean; // each Kaplan-Meier curve's 95% confidence band (event codes)
  survivalShowAtRisk: boolean; // the Number at Risk table under the curve, at each X-axis major tick
  // Survival formatting completion (seq 398/423): the censor marks' shape
  // (omitted: the tick, as always) and the at-risk table's own text size
  // (omitted: the graph's text size). The table now also draws on a log
  // time axis, at 1/2/5 (×10ᵏ, or 2ᵏ on a log2 axis) ticks.
  censorSymbol?: Choice<"censorSymbol">;
  survivalAtRiskSize?: number;
  // ROC curve: which truth value counts as positive ("1", "Diseased", …) —
  // the graph's own choice, set in the Data section or by MCP. Omitted: the
  // largest distinct truth value (the ROC analysis's default). A value that
  // is not one of the truth column's labels falls back to that default, so
  // a renamed outcome never draws an empty or inverted curve silently.
  rocPositive?: string;
  // Volcano plot of a Multiple Variables or XY table: it plots columns the user already
  // has. `volcanoX`/`volcanoY`/`volcanoLabel` are column names:
  // X = effect size (e.g. log2 fold change; an XY table's X column), Y = a significance
  // value (raw p, adjusted p, FDR, …), label = optional gene-name column (else the row
  // titles name the genes). `volcanoYIsPValue`:
  // Y holds P values (or FDR…), plotted as their -log10; off, values that are -log10
  // already, plotted as they are. Higher is more significant either way. Thresholds color points up/down/NS + draw dashed guides;
  // `volcanoLabelCount` annotates that many of the most significant genes.
  volcanoX?: string;
  volcanoY?: string;
  volcanoLabel?: string;
  volcanoYIsPValue: boolean;
  volcanoFcThreshold: number; // |X| cutoff (log2FC scale)
  volcanoPThreshold: number; // cutoff on the plotted (−log10) scale: about 1.3 is P = 0.05
  volcanoShowThresholds: boolean;
  volcanoLabelCount: number;
  // Grouped-table volcano (Titer computes the DEGs): compare two groups (by column
  // prefix, e.g. "A"/"B") row by row. `volcanoEffect` picks the X value — log2 of the
  // ratio of group means (raw data) or the plain difference of means (data already
  // on a log scale). `volcanoSignificance` picks the Y source — the per-row Welch
  // t-test p value or its Benjamini-Hochberg FDR adjustment (−log10 via volcanoYIsPValue).
  volcanoGroupA?: string;
  volcanoGroupB?: string;
  volcanoEffect: Choice<"volcanoEffect">;
  volcanoSignificance: Choice<"volcanoSignificance">;
  // Before-and-after plots (Column and Grouped families): draw an arrowhead
  // on each subject's line, pointing from the earlier to the later condition.
  beforeAfterArrows: boolean;
  // Colors. `palette`: its name and colors, saved with the graph so a figure keeps
  // them whatever becomes of Titer's catalog (lib/palettes.ts). `series`: the series
  // colored by hand, by name (a column, a group, a volcano's "up" and "down"); the
  // others take the palette's color for their place.
  palette?: GraphPalette;
  series?: Record<string, SeriesStyle>;
  // Points styled one by one, by `"<column>#<row>"` (see `pointKeyOf`): over their series'.
  points?: Record<string, PointStyle>;
  // How opaque fills are (0–1): `fill` of bars, boxes, violins and areas, `pointFill` of points.
  fill: number;
  pointFill: number;
  // Every point's size (px), shape and outline thickness (px); a series' shape wins.
  pointSize: number;
  pointShape: PointShape;
  pointOutline: number;
  // Outlines: of bars, boxes, violins, areas and slices, their thickness (px) and color;
  // the points' color. No color: the color of what they outline.
  outline: number;
  outlineColor?: string;
  pointOutlineColor?: string;
  // The gap between the bars of a row on interleaved grouped bars, as a fraction of the row.
  barGap: number;
  // Every series line's thickness (px) and dashes; a series' dashes win.
  lineWidth: number;
  lineDash: LineDash;
  // Connecting lines join across missing values instead of breaking at
  // each gap (seq 367). Absent/false keeps the break — old files draw
  // identically.
  connectGaps?: boolean;
  // Screen-only point decimation cap (seq 371): past this many points the
  // screen draws a stride-thinned subset (named on the figure, like the
  // dense layer's error-bar thinning) while every export draws all of
  // them. Absent/0 = no decimation.
  screenPointCap?: number;
  // The data sets it shows (columns, a grouped table's groups, an XY table's Y data sets),
  // by name; none: all of them. One table, many graphs of some of its data sets.
  sets?: string[];
  // Lines across the plot at values of the value axis (Y; X on horizontal bars): a sham
  // group's level, a threshold… (`refLineParts` draws them).
  refLines?: RefLine[];
  // Drawn by hand on the plot: lines, arrows, rectangles, ellipses and texts, at values of
  // its axes (`drawings.ts` draws them).
  drawings?: Drawing[];
  // Texts moved by hand: the legend (or a heatmap's color legend), as a fraction of
  // the plot area; the note (a fit's equation), in px from its corner. None: in place.
  legend?: Place;
  note?: Place;
  // Significance brackets moved by hand, by comparison key: how far up (down below 0), in
  // the brackets' own steps (the gap Titer leaves under the lowest), so a bracket keeps its
  // place on any scale. None: where they stack.
  sigShifts?: Record<string, number>;
  // The space (px) between each axis title and its tick labels.
  xTitleGap: number;
  yTitleGap: number;
  // Error bars, and the mean or median line drawn with them: thickness and cap width (px),
  // color (none: the series'), and whether they go both ways or only above (right).
  errorWidth: number;
  errorCaps: number;
  errorColor?: string;
  errorDirection: Choice<"errorDirection">;
  // Error as a shaded band instead of whiskers (seq 721, line-shaped
  // graphs: XY scatter, grouped connected lines, mean-and-error line).
  // Absent reads as "bars" — today's whiskers, so old files draw
  // identically. `errorFill` colors the band (none: the error/series
  // color); `errorBandOpacity` its strength (none: 0.25). A bar shape
  // keeps its whiskers whatever this says.
  errorStyle?: Choice<"errorStyle">;
  errorFill?: string;
  errorBandOpacity?: number;
  // The legend (seq 723): absent is the automatic rule (shown once a
  // graph has more than one series; a heatmap's color legend follows
  // `heatmapShowScale`); false hides it, true shows it even for one
  // series. A figure's shared legend still hides per-panel legends.
  showLegend?: boolean;
  // Edited legend text by series name (seq 355): breaks the column-title
  // hot-link for that entry; absent/empty reverts to the column title.
  legendLabels?: Record<string, string>;
  // Legend key shape (seq 355): rectangular bar-graph keys; absent square.
  legendKeyShape?: Choice<"legendKeyShape">;
  // The mean-or-median connector line's color (seq 721/726): none is
  // the guide gray it has always drawn in.
  lineColor?: string;
  // Fixed-look lines, styleable (seq 726); every one absent draws
  // exactly as before: significance brackets (`sigWidth` 1.2px,
  // `sigColor` the ink), volcano cutoff / residual zero / QQ identity
  // guides (`guideColor`, `guideWidth`, `guideDash`), a survival
  // curve's CI band fill (0.2) and censor ticks (9px, 1.5px), and a
  // box's whisker cap width as a fraction of the box (0.5).
  sigWidth?: number;
  sigColor?: string;
  guideColor?: string;
  guideWidth?: number;
  guideDash?: LineDash;
  survivalBandFill?: number;
  // Seq 398 remainder: the band's own color (none: the series color at
  // survivalBandFill's opacity, as before).
  survivalBandColor?: string;
  censorSize?: number;
  censorWidth?: number;
  whiskerWidth?: number;
  // A regression's line or a fitted curve (Style ▸ Fit): thickness, dashes (none: a
  // linear regression's dashed, a curve solid) and color (none: its data set's); its 95%
  // band's fill and color (none: the line's).
  fitWidth: number;
  fitDash?: LineDash;
  fitColor?: string;
  bandFill: number;
  bandColor?: string;
  // Appearance: thickness of every axis spine + its tick marks (px), and the base
  // font size (px) for tick labels, axis titles, and the chart title.
  axisWidth: number;
  fontSize: number;
  // The graph's own font face (seq 352): a known CSS family stack (see
  // TEXT_FONT_FAMILIES in views/graphs/selected-text.ts). Omitted: the
  // Default font preference, as before. A text element's own style
  // (titleStyle &c.) still wins over it for that element.
  fontFamily?: string;
  // One text element's own style (2.0.19 F13, Change > Selected Text…):
  // the graph title's, each axis title's, the legend's, the fit note's.
  // Omitted: the element draws in the defaults above. A style set on one
  // element never moves another — the dialog writes one key at a time.
  titleStyle?: TextStyle;
  xLabelStyle?: TextStyle;
  yLabelStyle?: TextStyle;
  y2LabelStyle?: TextStyle;
  legendStyle?: TextStyle;
  noteStyle?: TextStyle;
  // Gridlines (Prism-style, per axis): none, at the major ticks only, or at the
  // major and minor ticks — light, so values can be read off a journal figure
  // without the lines competing with the data. Off by default: the minimalist
  // look stays until the user asks for them.
  gridX: Choice<"gridX">;
  gridY: Choice<"gridY">;
  // Tick marks: which side of the spine they sit on, and how long they are (px).
  tickDirection: Choice<"tickDirection">;
  tickLength: number;
  // Hidden axes (seq 401): true hides the axis spine, tick marks, tick
  // labels, gridlines and title — the data keep their place, only the
  // axis furniture goes (Prism's Format Axes "Hide axis"). Omitted
  // (or false): the axis draws as before. The right axis's is `y2Hidden`.
  xHidden?: boolean;
  yHidden?: boolean;
  y2Hidden?: boolean;
  // Additional ticks (seq 402): tick positions in the axis's data units
  // that the user adds by hand. Major ticks (`xTicks`…) are added to an
  // axis that already lists its ticks (categories' powers, a log axis);
  // on an automatic axis they become the tick set, replacing the
  // automatic spacing — the Format panel says so. Minor ticks
  // (`xMinorTicks`…) always add to the axis's own minor ticks. Neither
  // set applies to a category or date axis, and neither is drawn on a
  // broken axis (the break owns that axis's ticks) — all stated in the
  // panel. Omitted: no added ticks, as before.
  xTicks?: number[];
  yTicks?: number[];
  y2Ticks?: number[];
  xMinorTicks?: number[];
  yMinorTicks?: number[];
  y2MinorTicks?: number[];
  // Scale bars (seq 401): a bar of a stated length in data units along
  // the axis, inside the plot (see ScaleBar). On a log axis the length
  // is in data units from the bar's start, so the bar shortens toward
  // the right/top; a bar longer than the axis span is not drawn.
  // Omitted: no bar, as before.
  xScaleBar?: ScaleBar;
  yScaleBar?: ScaleBar;
  y2ScaleBar?: ScaleBar;
  // Row titles as X tick labels (seq 408): on a numeric X axis, each tick
  // is labelled with its row's title instead of its number. Only where
  // the X positions come from the table's rows (XY family); a log, date
  // or broken X axis keeps its own ticks. Omitted: numbers, as before.
  xRowTitleLabels?: boolean;
  // The frame and page colours (seq 409): `frameStyle` (omitted: open,
  // as graphs have always drawn), and custom paper/plot colours — hex
  // `#rrggbb` — that replace the `background` choice's white/transparent
  // when set, on screen and in every export format that carries a
  // background (a per-export transparent background still wins there).
  frameStyle?: Choice<"frameStyle">;
  paperColor?: string;
  plotColor?: string;
  // Origin position (seq 410): where each axis crosses the other, in
  // data units — `xOrigin` is the vertical crossing line's X value,
  // `yOrigin` the horizontal one's Y value. Drawn as full-span lines in
  // the crossed spine's colour and width; the edge spines stay. Numeric
  // linear axes only (never log, category or date). Omitted: no lines.
  xOrigin?: number;
  yOrigin?: number;
  // Per-spine colour and thickness (seq 411): each spine's own, over the
  // shared axis ink and `axisWidth`. Omitted: the shared look, as before.
  xSpineColor?: string;
  ySpineColor?: string;
  y2SpineColor?: string;
  xSpineWidth?: number;
  ySpineWidth?: number;
  y2SpineWidth?: number;
  // Y title placement (seq 412): where along the Y axis its title sits
  // (0–1 of the plot height; omitted: centred at 0.5) and its rotation
  // in degrees (omitted: −90, reading bottom-to-top as always). A
  // non-default either one draws the title as a placed annotation
  // instead of the axis title.
  yTitleLocation?: number;
  yTitleRotation?: number;
  // Category tick controls (seq 414): show every Nth category label
  // (`catTickSkip`, ≥1) and/or turn the labels to an angle
  // (`catTickRotate`, degrees). Omitted: every label, auto-angled, as
  // before (the draw-time fit may still thin crowded labels).
  catTickSkip?: number;
  catTickRotate?: number;
  // Reversed axes (seq 406): true draws the axis high-to-low — an explicit
  // range swaps its ends, an automatic one reverses. Limits already typed
  // high-to-low XOR with it (the toggle flips the draw back to ascending).
  // On a broken axis the break composes the same way: segments resolve in
  // ascending data order and the display range flips ([1, 0]) when the XOR
  // says reversed. Omitted (or false): the axis draws as before.
  xReversed?: boolean;
  yReversed?: boolean;
  y2Reversed?: boolean;
  // Minor ticks (seq 405): true draws the axis's computed minor ticks
  // (log powers subdivided per scale; a linear axis's step or listed ticks
  // fivefold), false suppresses the computed ones. Hand-listed seq-402
  // minor ticks (`xMinorTicks`…) draw either way — they were typed by
  // hand. Omitted: automatic — log10 (and ln) axes draw their minors as
  // before, log2 and linear axes draw none beyond the gridlines' own.
  // Neither applies on a broken axis (the break owns its ticks).
  xShowMinorTicks?: boolean;
  yShowMinorTicks?: boolean;
  y2ShowMinorTicks?: boolean;
  // Tick-label prefix/suffix (seq 407): wrapped around numeric tick labels
  // ("~10 µg", "$5k"). On an axis that lists its ticks the labels are
  // rewritten; on an automatic axis Plotly's tickprefix/ticksuffix carry
  // them. Category labels are names, not numbers, and never take them.
  // Omitted/empty: no wrapping, labels as before.
  xTickPrefix?: string;
  xTickSuffix?: string;
  yTickPrefix?: string;
  yTickSuffix?: string;
  y2TickPrefix?: string;
  y2TickSuffix?: string;
  // Tick-label rotation (seq 407), degrees −180…180 (clamped at draw):
  // Plotly's tickangle. Category axes take it too (their labels' main
  // use). Omitted: the axis's own angle handling, as before.
  xTickAngle?: number;
  yTickAngle?: number;
  y2TickAngle?: number;
  // The sheet behind the graph: white, or none (a PNG or SVG with a transparent background;
  // JPEG has no transparency and stays on white).
  background: Choice<"background">;
  // Prism-style resizable drawing area (px).
  width: number;
  height: number;
}

export const DEFAULT_GRAPH_OPTIONS: GraphOptions = {
  bars: false,
  center: "mean",
  error: "sem",
  shape: "bar",
  kind: "box",
  whisker: "min-max",
  violinVariant: "full",
  scatterStyle: "classic",
  showPoints: false,
  estimationViolin: false,
  estimationMethod: "t",
  estimationEffect: "mean",
  estimationLayout: "shared-control",
  estimationSeed: 940,
  estimationReps: 2000,
  xyStyle: "points",
  xyReplicates: "mean",
  xError: false,
  pieValue: "sum",
  pieShowPercent: true,
  groupLayout: "interleaved",
  rowsAt: "order",
  sigDisplay: "stars",
  lettersLocation: "above",
  lettersDirection: "auto",
  lettersIdentifier: "lower",
  lettersFont: "default",
  lettersSize: 14,
  lettersColor: "#111827", // INK (plot-helpers) — the default letters color
  lettersFontAuto: false,
  regShowLine: true,
  regShowBand: true,
  regBand: "confidence",
  residualsAs: "predicted",
  residualsWeights: "none",
  regShowEquation: true,
  demingShowLine: true,
  demingShowOls: true,
  demingShowEquation: true,
  smoothShowCurve: true,
  heatmapShowValues: false,
  heatmapShowScale: true,
  beforeAfterArrows: false,
  survivalMode: "codes",
  survivalShowCensors: true,
  survivalShowBand: false,
  survivalShowAtRisk: true,
  volcanoYIsPValue: true,
  volcanoFcThreshold: 1,
  volcanoPThreshold: -Math.log10(0.05),
  volcanoShowThresholds: true,
  volcanoLabelCount: 10,
  volcanoEffect: "log2ratio",
  volcanoSignificance: "pvalue",
  bubbleMaxSize: 40,
  pcaX: 1,
  pcaY: 2,
  stackAs: "values",
  title: "",
  xLabel: "",
  yLabel: "",
  xScale: "linear",
  yScale: "linear",
  y2Scale: "linear",
  xDateFormat: "16-jan-2004",
  xElapsedFormat: "h:mm:ss",
  axisWidth: 1,
  gridX: "none",
  gridY: "none",
  tickDirection: "outside",
  tickLength: 5,
  fontSize: 13,
  fill: 1,
  pointFill: 1,
  pointSize: 7,
  pointShape: "circle",
  pointOutline: 1.5,
  outline: 1.5,
  barGap: 0.1,
  lineWidth: 2,
  lineDash: "solid",
  xTitleGap: 12,
  yTitleGap: 2,
  errorWidth: 1.5,
  errorCaps: 6,
  fitWidth: 1.5,
  bandFill: 0.5,
  errorDirection: "both",
  background: "white",
  width: 640,
  height: 460,
};

/** The style subset of GraphOptions a saved layout carries (seq 459): the
 *  graph's look — colours, fonts, axis labels, legend position, symbol and
 *  line styles — without anything data-specific (data sets, scales, ranges,
 *  fits, the graph's own title). Applying a layout copies these values onto
 *  a graph; the graph keeps everything else it had. */
export interface GraphLayoutStyle {
  /** The axis labels, as the source graph had them: a layout carries them
   *  (the issue names them), so applying one overwriting the target's.
   *  A built-in layout (lib/saved-layouts BUILT_IN_LAYOUTS) carries empty
   *  labels as a sentinel — applying one keeps the target's own labels
   *  (see applyBuiltInLayout). */
  xLabel: string;
  yLabel: string;
  /** The right Y axis's label, when the source graph had one (parity2 L6).
   *  Optional like the other post-seq-459 fields below: a layout saved
   *  before they existed applies without touching the target's own. */
  y2Label?: string;
  palette?: GraphPalette;
  series?: Record<string, SeriesStyle>;
  points?: Record<string, PointStyle>;
  fill: number;
  pointFill: number;
  pointSize: number;
  pointShape: PointShape;
  pointOutline: number;
  outline: number;
  outlineColor?: string;
  pointOutlineColor?: string;
  barGap: number;
  lineWidth: number;
  lineDash: LineDash;
  /** The legend's position, as a fraction of the plot area; none: in place. */
  legend?: Place;
  xTitleGap: number;
  yTitleGap: number;
  errorWidth: number;
  errorCaps: number;
  errorColor?: string;
  errorDirection: Choice<"errorDirection">;
  // Error as a shaded band instead of whiskers (seq 721, line-shaped
  // graphs: XY scatter, grouped connected lines, mean-and-error line).
  // Absent reads as "bars" — today's whiskers, so old files draw
  // identically. `errorFill` colors the band (none: the error/series
  // color); `errorBandOpacity` its strength (none: 0.25). A bar shape
  // keeps its whiskers whatever this says.
  errorStyle?: Choice<"errorStyle">;
  errorFill?: string;
  errorBandOpacity?: number;
  // The legend (seq 723): absent is the automatic rule (shown once a
  // graph has more than one series; a heatmap's color legend follows
  // `heatmapShowScale`); false hides it, true shows it even for one
  // series. A figure's shared legend still hides per-panel legends.
  showLegend?: boolean;
  // Edited legend text by series name (seq 355): breaks the column-title
  // hot-link for that entry; absent/empty reverts to the column title.
  legendLabels?: Record<string, string>;
  // Legend key shape (seq 355): rectangular bar-graph keys; absent square.
  legendKeyShape?: Choice<"legendKeyShape">;
  // The mean-or-median connector line's color (seq 721/726): none is
  // the guide gray it has always drawn in.
  lineColor?: string;
  // Fixed-look lines, styleable (seq 726); every one absent draws
  // exactly as before: significance brackets (`sigWidth` 1.2px,
  // `sigColor` the ink), volcano cutoff / residual zero / QQ identity
  // guides (`guideColor`, `guideWidth`, `guideDash`), a survival
  // curve's CI band fill (0.2) and censor ticks (9px, 1.5px), and a
  // box's whisker cap width as a fraction of the box (0.5).
  sigWidth?: number;
  sigColor?: string;
  guideColor?: string;
  guideWidth?: number;
  guideDash?: LineDash;
  survivalBandFill?: number;
  // Seq 398 remainder: the band's own color (none: the series color at
  // survivalBandFill's opacity, as before).
  survivalBandColor?: string;
  censorSize?: number;
  censorWidth?: number;
  whiskerWidth?: number;
  // Bracket / survival formatting completion (seq 398/422/423), when the
  // source graph set them — the look, like the fixed-look lines above.
  sigEndLength?: number;
  sigLabelPosition?: Choice<"sigLabelPosition">;
  sigLabelColor?: string;
  censorSymbol?: Choice<"censorSymbol">;
  survivalAtRiskSize?: number;
  // Bar value labels and plotting order (seq 360/363), when the source graph
  // set them: part of the look, so a layout carries them. The bar baseline
  // stays out with the ranges (it is in the source graph's value units).
  barLabels?: Choice<"barLabels">;
  plotOrder?: Choice<"plotOrder">;
  axisWidth: number;
  fontSize: number;
  lettersFont: Choice<"lettersFont">;
  lettersSize: number;
  lettersColor: string;
  lettersFontAuto: boolean;
  gridX: Choice<"gridX">;
  gridY: Choice<"gridY">;
  tickDirection: Choice<"tickDirection">;
  tickLength: number;
  background: Choice<"background">;
  width: number;
  height: number;
  // Hidden axes (seq 401): part of the look, so a layout carries them
  // when the source graph set them. Additional ticks and scale bars
  // stay out on purpose (they are in the source graph's data units and
  // span — the data's, not the look's, like scales and ranges above).
  xHidden?: boolean;
  yHidden?: boolean;
  y2Hidden?: boolean;
  // Frame, page colours, spines, Y title placement and category ticks
  // (seq 409/411/412/414): part of the look, so a layout carries them
  // when the source graph set them. Row-title labels (408) and origin
  // positions (410) stay out — they name the source graph's rows and
  // data values, like its ranges.
  frameStyle?: Choice<"frameStyle">;
  paperColor?: string;
  plotColor?: string;
  xSpineColor?: string;
  ySpineColor?: string;
  y2SpineColor?: string;
  xSpineWidth?: number;
  ySpineWidth?: number;
  y2SpineWidth?: number;
  yTitleLocation?: number;
  yTitleRotation?: number;
  catTickSkip?: number;
  catTickRotate?: number;
  // Heatmap cell look (seq 357), when the source graph set it: the cell
  // gap, the shown values' size and decimals, and the colour legend's
  // title. The colour limits (`heatmapZMin`/`heatmapZMax`) stay out —
  // they are ranges, the data's, like the axis ranges above.
  heatmapGap?: number;
  heatmapCellSize?: number;
  heatmapDecimals?: number;
  heatmapColorbarTitle?: string;
  // ── Parity2 L6: the rest of the formatting bundle ─────────────────────
  // Everything below is optional: captureLayoutStyle sets a field only
  // when the source graph carries it (for the required-but-defaulted
  // fields — date/elapsed formats, CLD placement, fitWidth, bandFill —
  // only when it differs from DEFAULT_GRAPH_OPTIONS, sweep 128),
  // readLayoutStyle drops a malformed
  // one field-by-field, and applying a layout that lacks a field leaves
  // the target's own value alone. Scales and ranges stay out on purpose
  // (they are the data's, not the look's — graph unify copies scales
  // separately, with axis-kind guards).
  /** Each axis's number format, when the source graph set one. */
  xNumberFormat?: AxisNumberFormat;
  yNumberFormat?: AxisNumberFormat;
  y2NumberFormat?: AxisNumberFormat;
  /** Seq 405/407 label look, when the source graph set it: computed-minor
   *  mode, tick-label prefix/suffix and rotation. Reversal (seq 406) stays
   *  out like scales and ranges — it is the axis's direction, the data's. */
  xShowMinorTicks?: boolean;
  yShowMinorTicks?: boolean;
  y2ShowMinorTicks?: boolean;
  xTickPrefix?: string;
  xTickSuffix?: string;
  yTickPrefix?: string;
  yTickSuffix?: string;
  y2TickPrefix?: string;
  y2TickSuffix?: string;
  xTickAngle?: number;
  yTickAngle?: number;
  y2TickAngle?: number;
  /** A date/elapsed X axis's tick-label formats, when set. */
  xDateFormat?: Choice<"xDateFormat">;
  xElapsedFormat?: Choice<"xElapsedFormat">;
  /** The Compact Letter Display's placement, when set beyond the size/font above. */
  lettersLocation?: Choice<"lettersLocation">;
  lettersDirection?: Choice<"lettersDirection">;
  lettersIdentifier?: Choice<"lettersIdentifier">;
  /** A fit line's and its band's style (Style ▸ Fit), when set. */
  fitWidth?: number;
  fitDash?: LineDash;
  fitColor?: string;
  bandFill?: number;
  bandColor?: string;
  /** One text element's own style (Change ▸ Selected Text), per element. */
  titleStyle?: TextStyle;
  xLabelStyle?: TextStyle;
  yLabelStyle?: TextStyle;
  y2LabelStyle?: TextStyle;
  legendStyle?: TextStyle;
  noteStyle?: TextStyle;
  /** The source graph's font face (seq 352), when it set one. */
  fontFamily?: string;
  /** The fit note's hand-moved place, like the legend's. */
  note?: Place;
}

/** A named style preset saved to a project (seq 459): per-project, never
 *  global — it travels with the project file, and deleting it never touches
 *  the graphs that used it (they hold copies of the style, not a reference). */
export interface SavedLayout {
  id: string;
  name: string;
  style: GraphLayoutStyle;
}

export const PALETTE_KINDS = ["categorical", "sequential", "diverging"] as const;
export type PaletteKind = (typeof PALETTE_KINDS)[number];

/** A graph's palette as saved: which one, and its colors. */
export interface GraphPalette {
  name: string;
  kind: PaletteKind;
  colors: string[];
  /** Its colors taken from the last. */
  reversed?: boolean;
}

/** A point's shape (Plotly's symbol of the same name). */
export type PointShape = Choice<"pointShape">;

/** A shape drawn as a ring round a dot ("circle-open-dot"…); the shape it rings. */
export const isDotted = (shape: PointShape) => shape.endsWith("-open-dot");
export const undotted = (shape: PointShape) => shape.replace("-open-dot", "") as PointShape;

/** A line's dashes (Plotly's dash of the same name). */
export type LineDash = Choice<"lineDash">;

/** What covers a fill: lines one way or the other, both, horizontal, vertical, a grid, dots. */
export const FILL_PATTERNS = [
  "diagonal",
  "back-diagonal",
  "crosshatch",
  "horizontal",
  "vertical",
  "grid",
  "dots",
] as const;
export type FillPattern = (typeof FILL_PATTERNS)[number];

/** How one series is drawn: its color (#RRGGBB), its points' shape, its line's dashes,
 *  and the pattern over its bars, areas or slices. `center`/`error` override the graph's
 *  center/error choice for this series alone (seq 375); unset means the graph's choice. */
export interface SeriesStyle {
  color?: string;
  shape?: PointShape;
  dash?: LineDash;
  pattern?: FillPattern;
  center?: Choice<"center">;
  error?: Choice<"error">;
  /** This series' connecting-line thickness (px, seq 367); unset: the graph's. */
  lineWidth?: number;
  /** This series' XY draw mode (seq 368): points, line, or both, mixed
   *  within one XY scatter graph; unset: the graph's `xyStyle`. */
  xyStyle?: Choice<"xyStyle">;
}

/** How one point is drawn, over its series' and the graph's style; `label`: it shows
 *  its name (its row's title) beside it. */
export interface PointStyle {
  color?: string;
  size?: number;
  shape?: PointShape;
  /** How opaque its fill is (0–1). */
  fill?: number;
  outline?: number;
  /** "#RRGGBB", or `SAME_AS_FILL` (whatever the graph's points take). */
  outlineColor?: string;
  label?: boolean;
  /** Where its name was moved, in px from the point. */
  labelOffset?: Place;
}

/** A position: of a text on the graph, or of a name from its point. */
/** A reference line: where (in the value axis's units), its dashes, thickness (px) and
 *  color (none: the axes'), and the text at its end. */
export interface RefLine {
  value: number;
  dash: LineDash;
  width: number;
  color?: string;
  label?: string;
  /** Where its text sits (none: top right): above or below a horizontal line, at its right
   *  or left end; at the top or bottom of a vertical one, right or left of it. */
  labelPlace?: RefLabelPlace;
  /** The shaded band centred on the line (seq 947): a typed ± amount, or
   *  a spread (± SD, ± SEM or ± 95% CI) of one group of the graph's table.
   *  None: the line alone, as before. */
  band?: RefBand;
}

/** What a reference line's band spans around its value (seq 947): one of a
 *  group's spreads, or an amount typed in the value axis's units. */
export const REF_BAND_KINDS = ["sd", "sem", "ci95", "plusminus"] as const;
export type RefBandKind = (typeof REF_BAND_KINDS)[number];

/** A reference line's band (seq 947): where its half-width comes from, and
 *  how it is filled. `plusminus` reads `amount`; the group kinds read
 *  `group` (a data set name in the graph's table — a sham/control group
 *  bands the line at its own level, for instance). `fill` none is the
 *  line's colour; `opacity` none is 0.25. */
export interface RefBand {
  kind: RefBandKind;
  /** The typed ± amount (value-axis units, > 0), read by `plusminus`.
   *  It may ride along on a group band (and `group` on a typed one) so
   *  toggling the kind in the panel restores it instead of resetting. */
  amount?: number;
  /** The data set whose numbers set the half-width, read by the group kinds. */
  group?: string;
  fill?: string;
  opacity?: number;
}

export const REF_LABEL_PLACES = ["top-right", "top-left", "bottom-right", "bottom-left"] as const;
export type RefLabelPlace = (typeof REF_LABEL_PLACES)[number];

/** How many reference lines a graph holds at most. */
export const MAX_REF_LINES = 10;

/** What can be drawn on a graph by hand: Plotly's own shapes (line, rectangle, ellipse) and
 *  its annotations (an arrow, a text). Adding one: an entry here, its case in
 *  `views/graphs/drawings.ts`, its tool in the drawing bar. */
export const DRAWING_KINDS = ["line", "arrow", "rect", "ellipse", "text"] as const;
type DrawingKind = (typeof DRAWING_KINDS)[number];

/** A drawing on a graph, placed at values of its axes, so it follows their range and scale
 *  and the graph's size (a value on a log axis, never its log). */
export interface Drawing {
  kind: DrawingKind;
  /** Where it lies: a line's ends (an arrow's head at x1, y1), a rectangle's or an
   *  ellipse's opposite corners; a text's place (x0, y0 alone). */
  x0: number;
  y0: number;
  x1?: number;
  y1?: number;
  /** Its line: color (none: the axes' ink), thickness (px, as every line's) and dashes. */
  color?: string;
  width: number;
  dash: LineDash;
  /** Its fill (rectangle, ellipse): color (none: none) and opacity (0 to 1). */
  fill?: string;
  opacity?: number;
  /** Its text: along a line or an arrow, inside a rectangle or an ellipse, or the text
   *  itself; its size (none: the graph's) and color (none: its line's). */
  text?: string;
  fontSize?: number;
  textColor?: string;
  /** Its text's emphasis (seq 952), as Selected Text styles a title: drawn
   *  as `<b>`/`<i>`/`<u>` markup around the text (a text itself, or a line's,
   *  shape's label). Absent reads as off; typed `**`/`*` markers in the
   *  text itself still compose (seq 336). */
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  /** A line, rectangle or ellipse drawn under the graph's data (a graph's alone). */
  behind?: boolean;
}

/** How many drawings a graph holds at most. */
export const MAX_DRAWINGS = 200;
/** A drawing's text size, px: up to a figure's panel letters and titles. */
export const DRAWING_FONT_SIZE: Limits = { min: 8, max: 72 };

export interface Place {
  x: number;
  y: number;
}

/** A floating note's color: Prism's sticky-note colors (Yellow, Gray) plus
 *  three more, so notes can be color-coded for review. */
export type FloatingNoteColor = "yellow" | "gray" | "green" | "pink" | "blue";
export const FLOATING_NOTE_COLORS: FloatingNoteColor[] = ["yellow", "gray", "green", "pink", "blue"];

/** A color-coded note pinned to a sheet (data, results or graph) for review
 *  or collaboration — shown on screen only, never printed or exported.
 *  `x`/`y` are px from the sheet's top-left corner, like `Place`. */
export interface FloatingNote {
  id: string;
  text: string;
  color: FloatingNoteColor;
  x: number;
  y: number;
  /** Minimised to its first line (seq 330, Prism's collapse). Omitted:
   *  expanded, as every note drew before. */
  collapsed?: boolean;
  /** A web link on the note (seq 330, Prism's Note > Create Link):
   *  http/https only, validated by lib/floating-note.ts. Omitted: none. */
  link?: string;
}

/** A drawing object on a graph or figure sheet (seq 238): a text box, a
 *  shape, a line/arrow, or a picture — Prism's Insert Text / Picture /
 *  Drawing, rendered as a DOM layer over the sheet (like floating notes).
 *  `x`/`y`/`width`/`height` are px from the sheet's top-left, in the
 *  sheet's own px, so objects zoom with the sheet. Array order is the
 *  stacking order (last drawn on top); Arrange reorders it. Objects
 *  export with the sheet (seq 418, drawing-object-export.ts), unlike
 *  floating notes, which stay screen-only. */
export type DrawingObjectKind = "text" | "rect" | "ellipse" | "line" | "arrow" | "picture";
export const DRAWING_OBJECT_KINDS: DrawingObjectKind[] = ["text", "rect", "ellipse", "line", "arrow", "picture"];

/** A picture object holds its image as a data URL, so the `.hlx` file stays
 *  self-contained; pictures over this many bytes are refused at insert. */
export const MAX_PICTURE_BYTES = 5_000_000;

export interface DrawingObject {
  id: string;
  kind: DrawingObjectKind;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Text objects only: the text shown. */
  text?: string;
  /** Text objects only: font size in px (default 14). */
  fontSize?: number;
  /** Text objects only (seq 960): alignment of the text inside its box.
   *  Omitted reads as left, as every text drew before. */
  textAlign?: "left" | "center" | "right";
  /** The ink: a text object's color, or a shape/line's stroke. */
  color?: string;
  /** Shapes only: fill color, or "none" for unfilled. */
  fill?: string;
  /** Shapes/lines only: stroke width in px (default 1.5). */
  strokeWidth?: number;
  /** Lines/arrows only: when true the diagonal falls (top-left to
   *  bottom-right) instead of rising (bottom-left to top-right). Absent
   *  means rising — objects saved before this field existed draw as
   *  they always did, so no migration is needed. */
  flip?: boolean;
  /** Pictures only: the image as a data URL (PNG/JPEG/GIF/WebP). */
  src?: string;
  /** Objects in a group share this id (Arrange > Group); omitted when ungrouped. */
  groupId?: string;
  /** Placement (seq 416/417): clockwise rotation in degrees about the
   *  object's centre, normalized to [0, 360); omitted reads as 0. */
  rotation?: number;
  /** Placement (seq 419): a locked object cannot be moved, resized,
   *  rotated, aligned or nudged — it stays selectable and deletable. */
  locked?: boolean;
  /** Pictures only (seq 425): the visible crop as fractions of the source
   *  image (left/top/width/height, each 0–1); omitted shows the whole
   *  picture. A picture's border is its `strokeWidth` + `color`. */
  crop?: PictureCrop;
}

/** A picture object's visible crop (seq 425): fractions of the source. */
export interface PictureCrop {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Ruler guides on a graph or figure sheet (seq 420): vertical guide
 *  x positions and horizontal guide y positions, in sheet px. */
export interface DrawingGuides {
  x: number[];
  y: number[];
}

/** What Arrange does to the selected drawing objects (seq 238): reorder
 *  them in the stacking order, copy them, group/ungroup them, or delete
 *  them. "delete" here is the Arrange menu's Delete, not the store's
 *  deleteDrawingObject — same effect, one name for the menu. */
export type ArrangeOp =
  | "bring-to-front"
  | "send-to-back"
  | "bring-forward"
  | "send-backward"
  | "duplicate"
  | "group"
  | "ungroup"
  | "delete"
  | "align-left"
  | "align-center"
  | "align-right"
  | "align-top"
  | "align-middle"
  | "align-bottom"
  | "distribute-horizontal"
  | "distribute-vertical"
  | "lock"
  | "unlock";

/** A sheet's highlight color in the Navigator: Prism lets a sheet be highlighted
 *  in a color of the user's choice, to mark it for review or draw a colleague's
 *  attention ("Highlight the pages that you want to review, or want a colleague
 *  to look at. Choose a different color highlight for different purposes.").
 *  Screen-only, like floating notes — never printed or exported. */
export const SHEET_HIGHLIGHTS = ["red", "orange", "yellow", "green", "blue", "purple"] as const;
export type SheetHighlight = (typeof SHEET_HIGHLIGHTS)[number];
/** Each highlight's name, its solid swatch (the dot in the Navigator) and the
 *  soft tint behind a highlighted row. */
export const SHEET_HIGHLIGHT_STYLE: Record<SheetHighlight, { label: string; swatch: string; tint: string }> = {
  red: { label: "Red", swatch: "#D92D20", tint: "rgba(217, 45, 32, 0.12)" },
  orange: { label: "Orange", swatch: "#DC6803", tint: "rgba(220, 104, 3, 0.12)" },
  yellow: { label: "Yellow", swatch: "#B54708", tint: "rgba(220, 160, 0, 0.18)" },
  green: { label: "Green", swatch: "#067647", tint: "rgba(6, 118, 71, 0.12)" },
  blue: { label: "Blue", swatch: "#175CD3", tint: "rgba(23, 92, 211, 0.12)" },
  purple: { label: "Purple", swatch: "#6941C6", tint: "rgba(105, 65, 198, 0.12)" },
};

/** An outline color that is the color of what it outlines. */
export const SAME_AS_FILL = "fill";

/** Titer 1.0's named colors (see `NAMED_COLORS`), as its files may hold them. */
export type PaletteColor = "blue" | "red" | "green" | "purple" | "orange" | "black";

/** How many groups, subgroups and sub-columns a grouped or nested table has:
 *  its Groups panel and a file alike. A 200×50×20 nested table is 200,000 cells
 *  and the grid must not be asked to render it all — it only renders the
 *  visible columns, and the default new nested table is 2×3×3. */
export const GROUPED_LIMITS = {
  groups: { min: 1, max: 200 },
  replicates: { min: 1, max: 20 },
  nested: {
    groups: { min: 1, max: 200 },
    subgroups: { min: 1, max: 50 },
    replicates: { min: 1, max: 20 },
  },
};

/** One band of a grouped table's rows, carrying one level of a third factor
 *  (see `TableData.rowGroups`). */
export interface RowGroup {
  name: string;
  count: number;
}

/** A table's error format: SD or SEM — what its entered error values are. */
export type TableErrorFormat = "sd" | "sem";

/** A table's error format, defaulting to SEM (the graphs' default). */
export const tableErrorFormat = (data: TableData): TableErrorFormat => (data.errorFormat === "sd" ? "sd" : "sem");

/** One calculated variable (Prism 11, seq 156): a Multiple Variables
 *  table's column whose values come from a formula over the table's other
 *  variables, not from typing. `formula` is stored WITHOUT the leading `=`
 *  (`"A + B"`); the grid and the panel display it with it. `error` is
 *  recomputed, never trusted from a file: a formula that cannot run records
 *  why here, and its values stay blank. The engine lives in lib/calcvars.ts. */
export interface CalculatedVariable {
  name: string;
  formula: string;
  error?: string;
}

/** One linked paste (Prism 11, seq 168): a block of this table's cells
 *  pasted from a data file (CSV / TXT / XLSX) that stays linked to it, so
 *  the table updates when the file changes. `row`/`col` anchor the block's
 *  top-left cell; `rows`/`cols` are its shape as last pasted (a refresh
 *  re-pastes the file into the same region, blanking cells the source no
 *  longer covers). `autoUpdate` is Prism's "Automatically update Prism
 *  when the data file is changed" checkbox — on, a changed source applies
 *  on open; off, the user refreshes by hand. `sourcePath` is the file as
 *  the OS names it (absolute); `sourceName` is its display name. */
export interface LinkedPaste {
  sourcePath: string;
  sourceName: string;
  kind: "csv" | "xlsx";
  row: number;
  col: number;
  rows: number;
  cols: number;
  autoUpdate: boolean;
}

/** A Multiple Variables column's type (Prism 11, seq 331): Categorical
 *  (text or coded levels, any number of levels), Continuous (numbers
 *  incl. integers), Label (IDs/names/notes, never used in analyses,
 *  unlimited count). */
export type VariableType = "categorical" | "continuous" | "label";
export const VARIABLE_TYPES = ["categorical", "continuous", "label"] as const;
/** One column's variable type, and whether the user set it by hand (orange
 *  in Prism) or it was auto-detected from its values (gray). */
export interface VariableTypeInfo {
  type: VariableType;
  /** True when the user set the type by hand; false = auto-detected. */
  manual: boolean;
}

/** How a table of summaries is typed (Column, Grouped and XY tables, chosen as it is made):
 *  each data set's Mean, then its SD or its SEM, then its N, on each row. */
export const SUMMARIES = ["sd", "sem"] as const;
export type Summary = (typeof SUMMARIES)[number];
/** The tables that can hold summaries instead of values. */
export const SUMMARY_TABLES: readonly TableType[] = ["column", "grouped", "xy"];

export interface TableData {
  columns: string[];
  /** Source heading for the row titles on export. Column zero stays "Title" internally. */
  rowTitleHeader?: string;
  rows: (string | null)[][];
  /** Calculated variables (Multiple Variables tables only): their formulas,
   *  in column order. Their values are materialized into `rows` by
   *  `recomputeCalculated`, so every analysis and graph reads them exactly
   *  like typed variables. Omitted when the table has none. */
  calculated?: CalculatedVariable[];
  /** A1 cell formulas (seq 944, phase 1): per-cell spreadsheet formulas over
   *  the grid (`"=B2+C2"`, `"=SUM(B2:B5)"`), keyed by `"row,col"` over the
   *  data rows/columns (row 0 = first data row, col 0 = Title — the
   *  excluded/cellBackgrounds convention), each stored WITH its leading
   *  `=`. Their values are materialized into `rows` by
   *  `resolveCellFormulas` (lib/formula-engine.ts), so every analysis and
   *  graph reads them exactly like typed values. Omitted when the table
   *  has none. */
  cellFormulas?: Record<string, string>;
  /** A Multiple Variables table's per-column variable types (seq 331):
   *  the resolved type of each data column, keyed by column name (so a
   *  rename carries it, like `widths`). An entry marked manual sticks —
   *  auto-detect never overwrites it; an auto entry is re-detected on
   *  every edit. Omitted when the table has no typed columns (a fresh
   *  table, or a non-MV table). */
  variableTypes?: Record<string, VariableTypeInfo>;
  /** The row-label source (seq 331 half B): the name of a label-typed
   *  column whose cells name the points on the table's graphs, instead of
   *  the row titles. Omitted = row titles. The choice only resolves while
   *  the column is label-typed (see `labelVariableOf`); a hand-edited file
   *  naming a column that is gone loses it on read. */
  labelVariable?: string;
  /** A Multiple Variables table's per-column level orders (seq 340, Prism
   *  11.2): the display order of a categorical column's levels, keyed by
   *  column name (so a rename carries it, like `variableTypes`) to an
   *  array of normalized level keys (trimmed, lowercased — "Male" and
   *  "male" share one position). Omitted = Entry order (first appearance
   *  in the table). A hand-edited file holding a bogus entry loses it on
   *  read; a level whose rows are gone drops out of the resolved order,
   *  and a new level appends at the end. Blank cells are no level, so
   *  there is no (blank) level to pin at the top. */
  levelOrder?: Record<string, string[]>;
  /** A linked paste (Prism 11, seq 168): this table's cells pasted from a
   *  data file that stay linked to it — see `LinkedPaste`. Omitted when
   *  the table holds no linked block. The link is Titer-local: the
   *  `.prism` / `.pzfx` writers carry the values only, never the link. */
  linkedPaste?: LinkedPaste;
  /** A table's error format: what its entered error values are — SD or SEM
   *  (Prism's "Changing a data table format": a table formatted for SEM whose
   *  values are really SD can be switched). It labels the table's summary
   *  error columns (`_SD` vs `_SEM`) and is the default error bars of graphs
   *  made from the table; a graph's own error setting still wins for that
   *  graph. Omitted = SEM, the graphs' default. */
  errorFormat?: TableErrorFormat;
  /** What an XY table's X column holds: plain numbers, dates, or elapsed times (Prism 11, seq 332). */
  xFormat?: XColumnFormat;
  /** How a date/elapsed X column converts to numbers (units + start date). */
  xConversion?: XConversion;
  /** Grouped tables only: number of top-level group headers (Group A, B, …). */
  groups?: number;
  /** Grouped tables only: replicate sub-columns per group. */
  replicates?: number;
  /** Grouped tables only: how the sub-columns are formatted — raw replicates,
   *  or pre-calculated summaries (mean / SD or SEM / N, …) entered instead of
   *  replicates (see src/lib/summary-format.ts). Omitted = replicates. */
  summaryFormat?: SummaryFormat;
  /** Nested tables only: subgroups per group (each subgroup is one animal /
   *  subject, whose replicate measurements sit in its sub-columns). */
  subgroups?: number;
  /** Grouped tables only: factor-C bands — consecutive rows sharing one level of a
   *  third factor, e.g. [{ name: "WT", count: 2 }, { name: "KO", count: 2 }].
   *  Omitted (or empty) = no third factor; existing files read as before. Bands
   *  must tile the table's rows exactly (see the three-way ANOVA runner). */
  rowGroups?: RowGroup[];
  /** A table of summaries: its data sets are groups of three sub-columns, "A:Mean", "A:SD"
   *  (or "A:SEM") and "A:N"; a Column table's on one row. (Distinct from `summaryFormat`:
   *  the grouped table's entry format for pre-calculated values.) */
  summary?: Summary;
  /**
   * Prism-style excluded cells: `"row,col"` keys in full-grid coords (col 0 holds
   * the row titles and is never excluded). Excluded values stay in the table + the
   * `.hlx` file and are shown blue-italic with a trailing `*`, but are dropped from
   * every analysis and graph via `readTable()`. Omitted when nothing is excluded.
   */
  excluded?: string[];
  /**
   * Per-cell background colors (seq 325): `"row,col"` keys in full-grid coords
   * → one of Prism's 8 named colors (`CellBackgroundColor`). Presentation state
   * only — unlike `excluded`, a colored value is still read by every analysis
   * and graph. Omitted when no cell is colored.
   */
  cellBackgrounds?: Record<string, CellBackgroundColor>;
  /** Column widths (px) the user set, keyed by column name; others fit their content. */
  widths?: Record<string, number>;
  /** Per-column decimal places (Prism 11, seq 333): how many decimals the
   *  grid shows for a column's numbers, keyed by column name. Display-only
   *  — the stored values keep full precision, and the focused cell shows
   *  them; analyses, graphs, export and copy always use the full values.
   *  Omitted = full precision. Not offered on contingency or survival-Y
   *  tables (see `decimalsSupported`). */
  decimals?: Record<string, number>;
  /** Keep column 0 (the row titles) visible while scrolling right. */
  freezeTitle?: boolean;
  /** Hide column 0 (the row titles) in the grid (seq 338): display-only —
   *  the values stay, analyses and exports are unchanged, and copy still
   *  carries the titles. Omitted = shown. */
  hideRowTitles?: boolean;
  /** Columns that take integer entries only (seq 337), keyed by column name
   *  like `decimals`: typing or pasting a non-integer into one is refused
   *  loudly (the editor stays open / the paste is refused naming the
   *  cells) — never silently rounded. Omitted = no column is restricted. */
  integerColumns?: Record<string, boolean>;
  /** Provenance note (e.g. a simulated table's distribution + seed) — kept
   *  with the table in the .hlx file so the data's origin stays auditable. */
  notes?: string;
  /** The spec a simulated table was drawn from (seq 243): kept with the
   *  table so Simulate Again can re-run it after reopening. Omitted for
   *  tables that weren't simulated. */
  simulation?: SimulationSpec;
}

/** How a table computed from another transforms its values (lib/transform.ts). */
export const TRANSFORMS = ["log10", "log2", "ln", "sqrt", "reciprocal", "exp", "square", "normalize", "percent-of-control", "z-score"] as const;
/** What a z-score is taken within: each data set, or each row. */
export const Z_WITHIN = ["set", "row"] as const;

/** A table computed from another (`from`, a table's id): its values transformed, kept in
 *  step with that table's. `control`: the data set a percent is of; `within`: a z-score's. */
export interface Transform {
  from: string;
  kind: (typeof TRANSFORMS)[number];
  control?: string;
  within?: (typeof Z_WITHIN)[number];
}

/** The Finder's tag colors, in its order, as an item's `tags` name them. */
export const TAG_COLORS = {
  red: "#FF3B30",
  orange: "#FF9500",
  yellow: "#FFCC00",
  green: "#34C759",
  blue: "#007AFF",
  purple: "#AF52DE",
  gray: "#8E8E93",
} as const;
export type TagColor = keyof typeof TAG_COLORS;

/** One row of an info sheet's structured table: a name and a string value,
 *  as Prism stores it ("2018-07-23", "0.5", ""). Numeric when a hook needs it.
 *  `notes` began as a script-only appendage (a script's SetInfo
 *  position 2); the info sheet UI now edits it too (the Notes column in
 *  info-sheet-view.tsx), and the file keeps it either way. */
export interface InfoConstant {
  id: string;
  name: string;
  value: string;
  notes?: string;
}

/** An info sheet's data: its constants (left) and its free notes (right).
 *  `linkedTableId` ties it to one table (Prism's per-table info sheet);
 *  omitted, it is project info, global to the project. */
export interface InfoSheetData {
  constants: InfoConstant[];
  notes: string;
  linkedTableId?: string | null;
}

/** A Prism script saved in the project (seq 228): Prism keeps its scripts
 *  in the project file, and runs them when the project opens or closes.
 *  `runOnOpen` / `runOnClose` are the two hooks; both off is a script kept
 *  for running by hand (File ▸ Run Script…). */
export interface ProjectScript {
  id: string;
  name: string;
  text: string;
  runOnOpen: boolean;
  runOnClose: boolean;
}

/** A named, colored folder grouping tables in the sidebar (seq 954).
 *  The folder itself holds no data: a table names its folder with
 *  `folderId`, so deleting a folder keeps its tables (they return to
 *  the ungrouped list) and a table's children travel with it. */
export interface TableFolder {
  id: string;
  name: string;
  color: SheetHighlight;
  /** Folded in the sidebar. Omitted: expanded. */
  collapsed?: boolean;
}

export interface ProjectNode {
  id: string;
  type: NodeType;
  name: string;
  parentId: string | null;
  /** Tables only (seq 954): the sidebar folder this table sits in.
   *  Omitted: ungrouped. A dangling id reads as ungrouped. */
  folderId?: string;
  /** Floating notes pinned to this sheet (any type): shown on screen, never
   *  printed or exported. Omitted when the sheet has none. */
  floatingNotes?: FloatingNote[];
  /** The sheet's highlight color in the Navigator (any type): a color marking
   *  it for review or a colleague's attention. Omitted when not highlighted. */
  highlight?: SheetHighlight;
  tableType?: TableType;
  data?: TableData;
  /** Original release attached at import. Remains with locally edited cells. */
  releaseSource?: import("../lib/release-source").ReleaseSource;
  /** Tables computed from another only: how (their `data` is computed, never typed). */
  transform?: Transform;
  /** The user's note on the item (none: empty), in the right panel's Notes. */
  notes?: string;
  /** Its tags, as the Finder's: colors in `TAG_COLORS`' order, shown in the sidebar. */
  tags?: TagColor[];
  /** Analysis nodes only: which statistical test this node runs. */
  analysisType?: AnalysisType;
  /** Analysis nodes only: wizard-chosen params for the test, when it has any. */
  analysisParams?: AnalysisParams;
  /** Analysis nodes only: a plugin analysis this node runs, by its
   *  namespaced id (`plugin:<plugin-id>:<analysis-id>`) — set instead of
   *  `analysisType` for plugin analyses, whose ids are not `AnalysisType`s.
   *  A node whose plugin is disabled or uninstalled keeps the id and shows
   *  the run's "unknown plugin analysis" error until it is re-enabled. */
  pluginAnalysisId?: string;
  /** Analysis nodes only: the plugin analysis's parameter values, as the
   *  wizard answered them (see plugins/parameters.ts). */
  pluginAnalysisParams?: PluginParamValues;
  /** Analysis nodes only: the last successfully computed result, kept so a
   *  frozen or orphaned sheet can show it without re-running (a frozen sheet
   *  never re-runs; an orphaned one has no source table left to run on).
   *  Written to the `.hlx` file with the node, so the results survive a
   *  save and reload. A plugin result carries its namespaced id as
   *  `testType`. */
  cachedResult?: AnalysisResult | PluginAnalysisResult;
  /** Analysis nodes only: per-cell background colors of the results tables
   *  (seq 325), keyed `"section|row|col"` — the section is the results
   *  table's title (or an explicit key for untitled tables), row/col are
   *  0-based within that table. Presentation state: a color survives
   *  recompute (it stays at its address even if the values move) and a
   *  save/reload. Omitted when no results cell is colored. */
  resultCellBackgrounds?: Record<string, CellBackgroundColor>;
  /** Frozen — the sheet stops auto-updating when the data change (Prism's
   *  freeze button). Analyses show `cachedResult`; graphs and figures show
   *  their frozen data snapshot instead of the live table (seq 237). */
  frozen?: boolean;
  /** Graph nodes only: the parent table's data as it was when the graph was
   *  frozen — what a frozen graph draws. Omitted when unfrozen. */
  frozenData?: TableData;
  /** Graph nodes only: each extra `sourceTableIds` table's data as it was
   *  when the graph was frozen — what a frozen multi-table graph draws
   *  for its secondary tables (Issue #17). Omitted when unfrozen (or
   *  single-table). */
  frozenDataByTable?: Record<string, TableData>;
  /** Figure nodes only: each panel graph's parent table data as it was when
   *  the figure was frozen, by graph id. Omitted when unfrozen. */
  frozenDataByGraph?: Record<string, TableData>;
  /** Figure nodes only: each results panel's bound analysis result as it
   *  was when the figure was frozen, by analysis id (seq 324). Omitted
   *  when unfrozen. */
  frozenResultsByAnalysis?: Record<string, AnalysisResult>;
  /** Graph and figure nodes only: the text/drawing/picture objects on the
   *  sheet (seq 238), in stacking order. Omitted when the sheet has none. */
  drawingObjects?: DrawingObject[];
  /** Graph/figure sheets only (seq 420): ruler guide positions in sheet
   *  px. Omitted when the sheet has no guides. */
  drawingGuides?: DrawingGuides;
  /** Graph/figure sheets only (seq 420): whether drags snap to guides
   *  and other objects' edges/centres. Omitted reads as on. */
  drawingSnap?: boolean;
  /** Analysis nodes only: orphaned — the source table was deleted, so the
   *  results stay as they were and the analysis parameters cannot be changed
   *  (Prism's orphaned results). The node lives at the project root. */
  orphaned?: boolean;
  /** Analysis nodes only: the source table's name when orphaned, for the
   *  banner ("the source table “Doses” was deleted"). */
  sourceTableName?: string;
  /** Analysis nodes only: the data set whose removal orphaned the analysis
   *  (seq 309) — the source table survives, so the banner names the set
   *  instead ("the data set “B” was removed from table “Assay”"). */
  orphanedDataSet?: string;
  /** Graph nodes only: which chart this node draws + its display options. */
  graphType?: GraphType;
  graphOptions?: GraphOptions;
  /** Graph nodes only (seq 458): the unify group this graph belongs to —
   *  graphs unified together share one group id, so editing one member's
   *  style re-applies the changed style fields to the rest. Omitted when
   *  the graph was never unified. */
  unifyGroup?: string;
  /** Graph nodes only (#48): the extra tables this graph also plots, by
   *  id, beyond its primary table (`parentId`). Same table type as the
   *  primary; their series are qualified with the table's name
   *  (see src/lib/multi-table.ts). Omitted = a single-table graph. */
  sourceTableIds?: string[];
  /** Figure nodes only: the panels it composes (see src/lib/figure.ts). */
  panels?: FigurePanel[];
  grid?: FigureGrid;
  figureSize?: FigureSize;
  labelStyle?: FigureLabelStyle;
  figureTitle?: string;
  /** The figure title's own style (2.0.19 F13, Change > Selected Text…):
   *  omitted draws it in the defaults (the label size + 4, bold). */
  figureTitleStyle?: TextStyle;
  sharedLegend?: SharedLegend;
  /** The page's background colour, as `#rrggbb` (white when absent): blank
   *  cells and the margins around panels show it, in the editor and on
   *  export. */
  figureBackground?: string;
  dpi?: Resolution;
  /** Info sheet nodes only: its constants, notes, and linked table. */
  info?: InfoSheetData;
  /** Flow sample nodes only (seq 441): the sample's reference — the FCS
   *  file path, parameter metadata, and placeholders for compensation,
   *  transforms and gating. Event data NEVER lives here (see
   *  `src/flow/sample.ts`); the events live in the columnar store.
   *  Omitted on every other kind. */
  flowSample?: FlowSampleRef;
  /** Flow-derived nodes only (seq 441): the sample ids a summary table or
   *  population-stats analysis was derived from, so the link back to the
   *  event store stays explicit. Omitted when the node derives from no
   *  sample. */
  flowSourceSampleIds?: string[];
}

/** One panel of a multi-panel figure: a reference to an existing graph node,
 *  never a copy of it — editing the graph updates the panel automatically.
 *  Or a panel with no graph: `kind` "blank" (an empty cell, for layout — a
 *  spacer, or room for a caption), "image" (an embedded picture, for a gel,
 *  blot or photo beside the graphs), or "results" (seq 324: the live
 *  results table of a bound analysis node, re-rendered whenever that
 *  analysis recomputes). A blank/image/results panel's `graphId` is "". */
export interface FigurePanel {
  graphId: string;
  /** Which kind of panel this is (absent reads as "graph", as every panel was
   *  before this landed — old files need no migration). */
  kind?: "graph" | "blank" | "image" | "results";
  /** A results panel's bound analysis node id (seq 324): the panel draws
   *  that analysis's cached result live, or the figure's frozen snapshot
   *  of it while the figure is frozen. */
  analysisId?: string;
  /** The bound analysis's name when the panel was saved: a hint for the
   *  placeholder shown when the analysis is gone. Never trusted for
   *  lookup — the id is the reference. */
  analysisName?: string;
  /** An image panel's picture, as a data URL (embedded in the file, so the
   *  project stays self-contained; capped — see FIGURE_IMAGE_MAX_DATA_URL).
   *  A panel with no image yet draws blank until one is picked. */
  imageData?: string;
  /** An image panel's file name, for the panel's listing (never trusted for
   *  lookup — the picture itself is `imageData`). */
  imageName?: string;
  /** A linked image panel's path reference, as a Helix 1.1.5 file holds it
   *  (seq 720): the picture lives in a separate file, not embedded. Titer
   *  keeps the reference verbatim and shows a placeholder naming it, so a
   *  save never loses it; `imageData` (embedded) is Titer's own form. */
  image?: {
    path: string;
    relative?: boolean;
    width?: number;
    height?: number;
    /** User picked this absolute file in Titer's Link/Locate dialog:
     *  the consent the native containment boundary requires to read it
     *  (absent on project-supplied refs, which must resolve inside the
     *  project folder). */
    approvedAbsolute?: boolean;
  };
  /** A free-placement panel's graph reference and geometry, as a Helix file
   *  holds them (seq 720): `graph` names the same graph `graphId` does, and
   *  x/y/width/height are its free position. Titer shows the panel in its
   *  grid and keeps these fields verbatim, so a save loses neither the
   *  panel nor its original placement. */
  graph?: string;
  /** A panel kind this version doesn't know (seq 720), kept verbatim while
   *  the panel shows as a blank placeholder (`kind: "blank"`), so a save
   *  doesn't lose what the panel was. */
  unknownKind?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  /** The graph's name when the panel was saved: a hint for the placeholder
   *  shown when the graph is gone ("Graph 'Dose-response' is missing").
   *  Never trusted for lookup — ids are the reference. */
  graphName?: string;
  label: string;
  /** True when the label was typed by hand: it sticks to the panel when
   *  panels move, instead of being reassigned in reading order. */
  labelManual?: boolean;
  title: string;
  /** This panel's title's own style (2.0.19 F13, Change > Selected Text…):
   *  omitted draws it in the figure's label style. */
  titleStyle?: TextStyle;
  row: number;
  col: number;
  rowSpan: number;
  colSpan: number;
}

export interface FigureGrid {
  rows: number;
  cols: number;
}

/** A figure's page size, in inches (papers are in inches). */
export interface FigureSize {
  widthIn: number;
  heightIn: number;
}

/** Where a panel's label sits, and how it looks at export scale. */
export type LabelPosition = "top-left" | "top-right" | "above-panel";
export interface FigureLabelStyle {
  position: LabelPosition;
  fontSizePt: number;
  bold: boolean;
  /** The labels' face and ink (2.0.19 F13, Change > Selected Text…):
   *  omitted draws them in the default font and ink. */
  fontFamily?: string;
  color?: string;
  /** Slant and underline for the labels (2.0.19 F13): omitted is off. */
  italic?: boolean;
  underline?: boolean;
}

/** Whether the figure draws one legend for all its panels, below the grid. */
export type SharedLegend = "none" | "shared";

/** An export resolution, in dots per inch (same choices as a single graph). */
export type Resolution = "100" | "150" | "300" | "600" | "900" | "1200";
