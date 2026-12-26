// The graph types. Adding a chart = a file exporting a `GraphModule`, an entry here,
// and one in GRAPH_OPTIONS_BY_TABLE for the tables that offer it. Each module turns
// the table's columns (lib/dataset.ts) and options into a Plotly figure.

import {
  DEFAULT_GRAPH_OPTIONS,
  hasXColumn,
  type GraphType,
  type GraphOptions,
  type Summary,
  type TableData,
  type TableErrorFormat,
  type TableType,
} from "../../store/types";
import type { SelectorOption } from "../../components/universal-modal";
import { isLabelVariable, readTable, seriesOfDataset, splitXY, type Column, type Dataset } from "../../lib/dataset";
import type { SummaryFormat } from "../../lib/summary-format";
import { paletteNamed, savedPalette } from "../../lib/palettes";
import { loadNewGraphDefaults } from "../../lib/preferences";
import { titleCase } from "../../lib/format";
import { centerColumn, rightYDataset, rowLabels, summaryMeanColumn, type Paint } from "./plot-helpers";
import { individual } from "./individual";
import { beforeAfter, groupedBeforeAfter } from "./before-after";
import { boxViolin } from "./box-violin";
import { meanError } from "./mean-error";
import { columnHbars } from "./column-hbars";
import { xyScatter } from "./xy-scatter";
import { xyBox } from "./xy-box";
import { bubblePlot } from "./bubble-plot";
import { xyBar } from "./xy-bar";
import { xyArea } from "./xy-area";
import { xySpikes } from "./xy-spikes";
import { xyBarScatter } from "./xy-bar-scatter";
import { groupedBars } from "./grouped-bars";
import { groupedBarsScatter } from "./grouped-bars-scatter";
import { groupedScatter } from "./grouped-scatter";
import { groupedBox } from "./grouped-box";
import { floatingBars } from "./floating-bars";
import { groupedLines } from "./grouped-lines";
import { groupedStacked } from "./grouped-stacked";
import { groupedHbars } from "./grouped-hbars";
import { pie, donut } from "./pie";
import { upset, venn } from "./venn-upset";
import { powStacked } from "./pow-stacked";
import { schildPlot } from "./schild-plot";
import { smoothCurve } from "./smooth-curve";
import { logisticCurveGraph } from "./logistic-curve";
import { heatmap } from "./heatmap";
import { survival } from "./survival";
import { competingRisksCif, competingRisksColumns, competingRisksPicks, competingRisksSeries } from "./competing-risks-cif";
import { forestPlot } from "./forest-plot";
import { estimationPlot } from "./estimation-plot";
import { volcano, VOLCANO_SERIES } from "./volcano";
import { blandAltmanGraph } from "./bland-altman";
import { rocCurveGraph } from "./roc-curve";
import { observedFitted, OBSERVED_FITTED_SERIES } from "./observed-fitted";
import { covarianceHeatmap } from "./covariance-heatmap";
import { synergyHeatmap } from "./synergy-heatmap";
import { screePlot, SCREE_SERIES } from "./scree-plot";
import { pcaBiplot, PCA_BIPLOT_SERIES } from "./pca-biplot";
import { kmeansScatter } from "./kmeans-scatter";
import { dendrogram, DENDROGRAM_SERIES } from "./dendrogram";
import { elbowPlot, gapPlot, silhouettePlot, ELBOW_SERIES, GAP_SERIES, SILHOUETTE_SERIES } from "./choosing-k";
import { histogram } from "./histogram";
import { densityPlot, ridgelinePlot } from "./density-plot";
import { raincloudPlot } from "./raincloud-plot";
import { slopegraph } from "./slopegraph";
import { waterfall, waterfallDrawn } from "./waterfall";
import { flowContourPlot, flowDensityPlot, flowDotPlot, flowHistogramPlot, flowPseudocolorPlot } from "./flow-plots";
import {
  mvBarChart,
  mvBarStrip,
  mvBeforeAfterBarStripPlot,
  mvBeforeAfterStrip,
  mvBoxWhisker,
  mvStripPlot,
  mvSummarySymbol,
  mvViolin,
} from "./mv-graphs";
import { monteCarloHistogram, MONTE_CARLO_HISTOGRAM_SERIES } from "./monte-carlo-histogram";
import { qqPlot } from "./qq-plot";
import { residuals } from "./residuals";
import { radar } from "./radar";

/** A Plotly figure (untyped traces/layout — built as plain objects per module). */
export interface GraphFigure {
  data: unknown[];
  layout: Record<string, unknown>;
}

/** Adds shapes and texts (annotations) to `fig`, over those it has. */
export function addToLayout(fig: GraphFigure, parts: { shapes?: unknown[]; annotations?: unknown[] }) {
  for (const key of ["shapes", "annotations"] as const) {
    const more = parts[key];
    if (more?.length) fig.layout[key] = [...((fig.layout[key] as unknown[]) ?? []), ...more];
  }
}

/** What a graph's columns and axes mean — decides its data and its Format sections.
 *  "multiple" plots a Multiple Variables table's numeric columns (its graphs
 *  read a sibling analysis, not the columns directly — shared with plan 05's
 *  ROC work, not a one-off). */
type GraphFamily =
  | "column"
  | "xy"
  | "grouped"
  | "pie"
  | "heatmap"
  | "volcano"
  | "histogram"
  | "multiple"
  // Set diagrams (seq 939): Venn and UpSet — axis-less like a pie (their sets
  // are the table's groups/columns, their counts the membership regions).
  | "sets"
  // Radar: a polar polygon chart — its axes are angles/radii on the polar
  // subplot, not cartesian x/y, so it is axis-less here like a pie.
  | "radar";

/** Whether a graph has a value axis to draw reference lines across (a volcano has its own
 *  cutoffs; a pie and a heatmap have none). */
export const hasValueAxis = (family: GraphFamily) =>
  family !== "pie" && family !== "heatmap" && family !== "volcano" && family !== "sets" && family !== "radar";

/** Whether a graph shows (Format panel) and draws (graph view / figure
 *  builder) reference lines: the legacy family rule, plus any graph
 *  whose Y axis draws values. A flow density / contour plot is family
 *  "heatmap" yet draws values on both axes (BUG-REPORT #131, seq 616),
 *  so the family rule alone would hide lines it can draw; a volcano
 *  still takes none (its own cutoffs), and a pie / genuine heatmap has
 *  no value axis at all. For every other graph this agrees with
 *  `hasValueAxis(family)` — the Y kind of each is a scale or a range —
 *  except a forest plot, whose Y is labels but which keeps its lines
 *  under the family rule. */
export function graphHasValueAxis(type: GraphType, options: GraphOptions, rowValues = true): boolean {
  const { family } = GRAPHS[type];
  if (family === "volcano") return false;
  if (hasValueAxis(family)) return true;
  const yKind = axisKind(type, options, "y", rowValues);
  return yKind === "scale" || yKind === "range";
}

/** The graph types whose value axis IS the data values, so a grand
 *  mean/median line (seq 369) at the pooled values' mean/median stands
 *  on the quantity it names (sweep 129 M6). Every other type's axis is
 *  something else — density, counts, a slot, a proportion, status
 *  codes, a cumulative/stack total, a difference/residual/predicted
 *  value, an analysis result — and pooling the raw columns there drew
 *  a confident line at a meaningless place, so those types neither
 *  offer the toggles (Format panel) nor draw the lines (view/figure),
 *  whatever a file's options say. Reference lines stay offered on
 *  `graphHasValueAxis`: their value is the user's own, in axis units. */
const GRAND_STAT_GRAPHS: ReadonlySet<GraphType> = new Set([
  "individual",
  "before-after",
  "box-violin",
  "mean-error",
  "column-hbars",
  "xy-scatter",
  "xy-box",
  "bubble-plot",
  "xy-bar",
  "xy-area",
  "xy-spikes",
  "xy-bar-scatter",
  "smooth-curve",
  "grouped-bars",
  "grouped-bars-scatter",
  "grouped-scatter",
  "grouped-before-after",
  "grouped-box",
  "grouped-lines",
  "grouped-hbars",
  "floating-bars",
  "raincloud-plot",
  "slopegraph",
  "mv-strip-plot",
  "mv-summary-symbol",
  "mv-bar-strip",
  "mv-before-after-bar-strip",
  "mv-before-after-strip",
  "mv-box-whisker",
  "mv-violin",
  "mv-bar-chart",
]);

/** Whether a graph offers/draws the grand mean/median lines (M6). */
export const graphHasGrandStat = (type: GraphType): boolean => GRAND_STAT_GRAPHS.has(type);

/** The values a graph's grand mean/median lines pool (seq 369, sweep
 *  129 M6): the drawn data values on the left value axis, and nothing
 *  else. Empty for a type whose axis is not the data values. Within
 *  the drawn columns (`plotColumns` — shown sets only): an XY family's
 *  first column is X; the X-error column (while `xError` is on) is
 *  metadata, not a series; a set drawn on the right Y axis pools onto
 *  that axis, not this line's; a bubble plot's size/color columns are
 *  not its Y; a slopegraph draws its first two sets only; and a
 *  summary table pools its Means alone — never its SD/SEM/N/error
 *  sub-columns (a collapsed summary column is its set's Mean, its
 *  spread beside it in `spread`). */
export function grandStatValues(
  type: GraphType,
  columns: Column[],
  options: GraphOptions,
  summary?: SummaryFormat,
  tableType?: TableType,
): number[] {
  // The waterfall/Bland-Altman shapes pool below even though the panel
  // never offers the lines for them: a file that stores grandMean on
  // one must still draw it over the plotted values, not over nothing.
  if (!graphHasGrandStat(type) && type !== "waterfall" && type !== "bland-altman") return [];
  // Builders that note-and-refuse a summary table (raincloud,
  // slopegraph, xy-box — sweep 129 L3) draw no values for a line to
  // stand over.
  if (summary && summary !== "replicates" && (type === "raincloud-plot" || type === "slopegraph" || type === "xy-box"))
    return [];
  let valueCols: Column[];
  if (type === "bubble-plot") {
    valueCols = columns[1] ? [columns[1]] : [];
  } else if (type === "bland-altman") {
    // Method columns, no X column among them: pooling by family would
    // slice the first method away as if it were X.
    valueCols = columns;
  } else if (type === "waterfall") {
    // The drawn set only (the waterfall plots its first shown set): an
    // XY waterfall's first drawable Y set, else the Column table's
    // first value column — never a blind slice(1) over a lone column.
    const { x, ys } = splitXY(columns);
    const drawable = (s: { columns: Column[] }) =>
      !!x && x.byRow.some((xv, r) => xv != null && s.columns.some((c) => c.byRow[r] != null));
    const firstY = ys.find(drawable);
    // An X with no drawable Y pools nothing (sweep 131): the lone-
    // column fallback is only for a Column table with no X at all —
    // falling back with an X present pooled the X values themselves.
    // splitXY cannot tell a lone X (every Y set hidden, sweep 132 L6)
    // from a Column table's lone value column, so the table type
    // decides: a table with an X column never falls back.
    valueCols = firstY
      ? firstY.columns
      : tableType && hasXColumn(tableType)
        ? []
        : x && columns.length > 1
          ? []
          : columns.slice(0, 1);
  } else if (type === "slopegraph") {
    valueCols = columns.slice(0, 2);
  } else if (GRAPHS[type].family === "xy") {
    // Only a real X column is skipped: a Column-table waterfall (or a
    // Bland-Altman) hands over value columns with no X among them, and
    // slicing the first away would pool nothing (or the wrong column).
    const { x } = splitXY(columns);
    valueCols = x ? columns.filter((c) => c !== x) : columns;
    if (options.xError && x) {
      const xErrorName = `${x.name} error`;
      valueCols = valueCols.filter((c) => c.name !== xErrorName);
    }
    const setNames = [...new Set(valueCols.map((c) => c.set ?? c.name))];
    const right = rightYDataset(options, setNames);
    if (right) valueCols = valueCols.filter((c) => (c.set ?? c.name) !== right);
  } else {
    valueCols = columns;
  }
  if (summary && summary !== "replicates")
    valueCols = valueCols.filter((c) => c.spread || c.name.slice(c.name.lastIndexOf(":") + 1) === "Mean");
  return valueCols.flatMap((c) => c.values);
}

/** What an axis is, and so what the Format panel's Axes section offers for it: values with
 *  a scale (linear, Log10, Log2), range and step; values with a range and step alone
 *  (linear); or categories (columns' or rows' names), which offer nothing. */
export type AxisKind = "scale" | "range" | "labels";
/** A graph's X and Y axes as drawn (none: no such axis to set). */
export interface Axes {
  x?: AxisKind;
  y?: AxisKind;
}

export interface GraphModule {
  label: string;
  family: GraphFamily;
  /** Its axes with these options (`rowValues`: whether every row holding data is
   *  titled by a number, for a graph that can place its rows at them). */
  axes: (options: GraphOptions, rowValues: boolean) => Axes;
  /** Its value axis lies across: the settings kept in the y keys are shown as X's, and
   *  the x keys' as Y's (horizontal bars). */
  horizontal?: true;
  /** It can draw one data set against a right Y axis (`rightYDataset`, `withRightAxis`). */
  rightAxis?: true;
  /** Its rows can stand at their titles' values, on a numeric X axis (`rowsAt`). */
  placesRows?: true;
  /** The palette a new graph of this type takes (Okabe-Ito when unset). */
  palette?: string;
  /** What a new graph of this type starts with, over the defaults: a half-opaque
   *  `fill` where points usually sit on its shapes or they overlap, its points' size… */
  defaults?: Partial<GraphOptions>;
  /** Whether it draws points with these options (their style is then offered). */
  points?: (options: GraphOptions) => boolean;
  /** Whether it draws series lines with these options (their thickness is then offered). */
  lines?: (options: GraphOptions) => boolean;
  /** Whether it fills bars, areas or slices a series' pattern can cover. */
  patterns?: (options: GraphOptions) => boolean;
  /** Whether it draws a center with error bars these options summarize — the
   *  Series section then offers a per-series center/error override (seq 375).
   *  Absent where nothing is summarized (a pie, a stacked bar's segments). */
  summarizes?: (options: GraphOptions) => boolean;
  build: (
    columns: Column[],
    options: GraphOptions,
    paint: Paint,
    /** Row titles, which label the rows on a grouped graph or a heatmap. */
    titles?: (string | null)[],
    /** A grouped table's sub-column format ("replicates", or the summaries its
     *  sub-columns hold) — only the grouped builders read it. */
    summary?: SummaryFormat,
    /** The table's type — only the builders whose reading depends on it
     *  (a Parts-of-Whole pie's slices are its rows, not its columns) read it. */
    tableType?: TableType,
  ) => GraphFigure;
}

/** The settings (xMin… or yMin…) of the axis drawn as `drawn`, and the reverse: horizontal
 *  bars keep their value axis's in y, though it lies across. */
export const settingsAxis = (type: GraphType, drawn: "x" | "y") =>
  (drawn === "x") !== !!GRAPHS[type].horizontal ? "x" : "y";

/** What the axis of a graph's `key` settings (xMin… or yMin…) is: horizontal bars keep
 *  their value axis's in y, though it lies across. */
export function axisKind(type: GraphType, options: GraphOptions, key: "x" | "y", rowValues = true) {
  const { axes, horizontal } = GRAPHS[type];
  const { x, y } = axes(options, rowValues);
  return (key === "x") !== !!horizontal ? x : y;
}

export const GRAPHS: Record<GraphType, GraphModule> = {
  individual,
  "before-after": beforeAfter,
  "box-violin": boxViolin,
  "mean-error": meanError,
  "column-hbars": columnHbars,
  "xy-scatter": xyScatter,
  "xy-box": xyBox,
  "bubble-plot": bubblePlot,
  "xy-bar": xyBar,
  "xy-area": xyArea,
  "xy-spikes": xySpikes,
  "xy-bar-scatter": xyBarScatter,
  "grouped-bars": groupedBars,
  "grouped-bars-scatter": groupedBarsScatter,
  "grouped-scatter": groupedScatter,
  "grouped-before-after": groupedBeforeAfter,
  "grouped-lines": groupedLines,
  "grouped-stacked": groupedStacked,
  "grouped-hbars": groupedHbars,
  "grouped-box": groupedBox,
  "floating-bars": floatingBars,
  pie,
  donut,
  venn,
  upset,
  "pow-stacked": powStacked,
  "schild-plot": schildPlot,
  "smooth-curve": smoothCurve,
  "logistic-curve": logisticCurveGraph,
  heatmap,
  survival,
  "competing-risks-cif": competingRisksCif,
  "forest-plot": forestPlot,
  "estimation-plot": estimationPlot,
  volcano,
  "bland-altman": blandAltmanGraph,
  "roc-curve": rocCurveGraph,
  "observed-fitted": observedFitted,
  "covariance-heatmap": covarianceHeatmap,
  "synergy-heatmap": synergyHeatmap,
  "scree-plot": screePlot,
  "pca-biplot": pcaBiplot,
  "kmeans-scatter": kmeansScatter,
  dendrogram,
  "elbow-plot": elbowPlot,
  "silhouette-plot": silhouettePlot,
  "gap-plot": gapPlot,
  histogram,
  "density-plot": densityPlot,
  "ridgeline-plot": ridgelinePlot,
  "raincloud-plot": raincloudPlot,
  slopegraph,
  waterfall,
  "monte-carlo-histogram": monteCarloHistogram,
  "qq-plot": qqPlot,
  residuals,
  radar,
  // FlowJo (seq 442): registered, so the export pipeline + registry reuse
  // is real — but offered in NO GRAPH_OPTIONS_BY_TABLE list, so no picker
  // shows them while the flow toggle is off (opt-in, off by default).
  "flow-dot-plot": flowDotPlot,
  "flow-density-plot": flowDensityPlot,
  "flow-contour-plot": flowContourPlot,
  "flow-pseudocolor-plot": flowPseudocolorPlot,
  "flow-histogram": flowHistogramPlot,
  "mv-strip-plot": mvStripPlot,
  "mv-summary-symbol": mvSummarySymbol,
  "mv-bar-strip": mvBarStrip,
  "mv-before-after-bar-strip": mvBeforeAfterBarStripPlot,
  "mv-before-after-strip": mvBeforeAfterStrip,
  "mv-box-whisker": mvBoxWhisker,
  "mv-violin": mvViolin,
  "mv-bar-chart": mvBarChart,
};

/** The two variables a scatter of a Multiple Variables table plots, X then Y: the ones
 *  chosen, else (none, or gone, or a label variable — seq 358: a label
 *  column is never a plot variable, by default or by choice, matching
 *  the analyses' rule) the first two holding numbers. Untyped columns
 *  are eligible exactly as before. */
export function variablePair<T extends { name: string; variableType?: Column["variableType"] }>(
  numeric: T[],
  options: GraphOptions,
): [T?, T?] {
  const eligible = numeric.filter((c) => !isLabelVariable(c));
  const byName = (name?: string) => eligible.find((c) => c.name === name);
  const x = byName(options.xVariable) ?? eligible[0];
  const yChosen = byName(options.yVariable);
  // A Y that resolves to X itself (chosen so, or X fell back to it) would
  // plot a variable against itself — take the next eligible instead.
  const y = yChosen && yChosen !== x ? yChosen : eligible.find((c) => c !== x);
  return [x, y];
}

/** The columns a graph plots: every column for the volcano (it maps text labels
 *  too), one per data set holding numbers for the heatmap (a grouped table's
 *  replicates as their `center` on each row), X then the Y series for the XY family
 *  (none while X is empty; a Multiple Variables table's two variables), else the
 *  columns holding numbers. A Bland-Altman plot on an XY table is the exception
 *  to the XY family's X-first shape: its two methods are Y columns only (see
 *  the special case below), so X is never handed to its builder as a method. */
export function plotColumns(
  table: Dataset,
  type: GraphType,
  options: GraphOptions,
  tableType: TableType,
): Column[] {
  const { family } = GRAPHS[type];
  const { columns: allColumns, numeric, sets: allSets, summary } = table;
  // The ROC curve plots a text-or-numeric truth column against its score:
  // the first two data columns, whatever they hold (the graph errors empty
  // when the truth has other than two classes or the score has no numbers).
  if (type === "roc-curve") return allColumns.slice(0, 2);
  // A Multiple Variables residual plot overlays the linked multiple
  // regression's residuals, read from the table by column name — the
  // generic XY branch below would hand it only the variable pair.
  if (type === "residuals" && tableType === "multiple") return allColumns;
  // A Bland-Altman plot compares two measurement methods, so on an XY table
  // its columns are the Y columns only: the X column is the independent
  // variable (time, dose…) — not a method — and handing it to the builder
  // as the first method plotted X against a method, the exact invalid
  // comparison the wizard guard (F8) already blocks. A column table has no
  // X, so the generic XY-family branch below hands it every column.
  if (type === "bland-altman" && tableType === "xy") return splitXY(allColumns).ys.flatMap((s) => s.columns);
  // A waterfall steps through one data set — the first shown set holding
  // numbers (`waterfallDrawn`, sweep 128 #2) — plus the other shown sets,
  // so its builder can note that they are not drawn. On a Column table
  // the XY family branch below would hand the first column to splitXY as
  // an X, which it is not; on an XY table the helper keeps X first, as
  // that branch does.
  if (type === "waterfall") return waterfallDrawn(allColumns, options, tableType).columns;
  if (family === "volcano") return allColumns;
  // The data sets it shows, when it chose some: their columns alone (an XY table's X too).
  const shown = choosableSets(type, table, tableType).length ? options.sets : undefined;
  const keep = (c: Column) => !shown || shown.includes(c.set ?? c.name);
  const columns = allColumns.filter((c, i) => keep(c) || (hasXColumn(tableType) && i === 0));
  const sets = allSets.filter((s) => !shown || shown.includes(s.name));
  if (family === "heatmap") {
    // A label variable never becomes a heatmap column (seq 357 remainder,
    // PR #137 carried the format completion): on an MV table each set is
    // one column, so its label set drops out. Untyped tables carry no
    // variableType and read exactly as before.
    const usable = sets.map((s) => ({ name: s.name, columns: s.columns.filter((c) => c.variableType !== "label") }));
    return usable
      .filter((s) => s.columns.some((c) => c.values.length))
      .map((s) =>
        // A summary table's heatmap plots the Mean column — averaging
        // Mean/SD/N (what centerColumn would do) is meaningless.
        summary !== "replicates" ? (summaryMeanColumn(s) ?? centerColumn(s, options.center)) : centerColumn(s, options.center),
      );
  }
  // A cumulative-incidence graph on a Multiple Variables table picks its
  // own columns (time, status, optional group) — the deriver builds the
  // XY shape (time + one status column per group) its builder draws.
  if (type === "competing-risks-cif" && tableType === "multiple")
    return competingRisksColumns(table, competingRisksPicks(options)) ?? [];
  // A bubble plot of a Multiple Variables table: X then Y, the size variable, the
  // color variable — each chosen, else the next holding numbers (the size's default
  // is the third numeric; no color variable colors it the series' color). The color
  // variable may be text (one color per value), so it is looked up among all the
  // columns, not just the numeric ones.
  if (type === "bubble-plot" && tableType === "multiple") {
    const [x, y] = variablePair(numeric, options);
    // The size variable follows the same rule (seq 358): never a label
    // column, by default or by choice.
    const eligible = numeric.filter((c) => !isLabelVariable(c));
    const byName = (name?: string) => eligible.find((c) => c.name === name);
    const color = columns.find((c) => c.name === options.bubbleColorVariable);
    const size = byName(options.bubbleSizeVariable) ?? eligible.find((c) => c !== x && c !== y && c !== color);
    return [x, y, size, color].filter((c): c is (typeof numeric)[number] => c !== undefined);
  }
  // A Multiple Variables table's histogram: its one variable, as a scatter's X.
  if (family === "histogram" && tableType === "multiple") {
    const x = variablePair(numeric, options)[0];
    return x ? [x] : [];
  }
  // A density / ridgeline on an XY table: one curve per Y data set, its
  // replicates pooled by the builder — the X column is the independent
  // variable, not a series, and the generic branch below would hand it to
  // the builder as one.
  if ((type === "density-plot" || type === "ridgeline-plot") && tableType === "xy") {
    const { ys } = splitXY(allColumns);
    return ys.flatMap((s) => s.columns).filter(keep);
  }
  // A density / ridgeline on a Multiple Variables table: the one chosen
  // variable's curve (the histogram's rule), picked with `xVariable`.
  if ((type === "density-plot" || type === "ridgeline-plot") && tableType === "multiple") {
    const x = variablePair(numeric, options)[0];
    return x ? [x] : [];
  }
  // A grouped graph on an XY table plots the Y data sets across the rows
  // (Prism's grouped reading of XY data): the X column is the independent
  // variable, not a group, and the rows are spaced by row number — handing
  // X to the grouped builders would plot it as a series of its own.
  if (family === "grouped" && tableType === "xy") {
    const { x } = splitXY(allColumns);
    return numeric.filter((c) => c !== x && keep(c));
  }
  if (family !== "xy") {
    // The MV graph kinds plot variables, and a label variable is never one
    // (seq 357 remainder): a hand-labelled numeric column drops out here,
    // as it does from the heatmap above. Untyped tables are untouched.
    const pool =
      tableType === "multiple" && (type.startsWith("mv-") || type === "venn" || type === "upset")
        ? numeric.filter((c) => c.variableType !== "label")
        : numeric;
    return pool.filter(keep);
  }
  if (tableType === "multiple") {
    const [x, y] = variablePair(numeric, options);
    return x && y ? [x, y] : [];
  }
  const { x, ys } = splitXY(columns);
  return x ? [x, ...ys.flatMap((s) => s.columns)] : [];
}

/** The data sets a graph can show or leave out, in table order: those holding numbers, an
 *  XY or Survival table's X aside; none where the graph picks its own columns (a volcano,
 *  a Multiple Variables table's scatter or histogram, a ROC curve, a Bland-Altman plot,
 *  a bubble plot). */
export function choosableSets(type: GraphType, table: Dataset, tableType: TableType): string[] {
  const { family } = GRAPHS[type];
  if (
    family === "volcano" ||
    type === "competing-risks-cif" ||
    type === "roc-curve" ||
    type === "bland-altman" ||
    type === "bubble-plot" ||
    (tableType === "multiple" &&
      (family === "xy" || family === "histogram" || type === "density-plot" || type === "ridgeline-plot"))
  )
    return [];
  return table.sets
    .filter(
      (s, i) =>
        !(hasXColumn(tableType) && i === 0) &&
        s.columns.some((c) => c.values.length > 0) &&
        // An MV graph kind never plots its label variable (seq 357
        // remainder), so its set is not offered either — the heatmap
        // kinds filter label sets out of their columns the same way,
        // so a label-only set must not be choosable there either.
        !(
          tableType === "multiple" &&
          (type.startsWith("mv-") || type === "venn" || type === "upset" || family === "heatmap") &&
          s.columns.every((c) => c.variableType === "label")
        ),
    )
    .map((s) => s.name);
}

/** The series a graph colors, in order: a volcano's "down" and "up", none for a
 *  heatmap (its cells follow the palette), one "Observed vs fitted" series for
 *  that graph (its points are one series, not the table's columns), a Multiple
 *  Variables scatter's Y variable, else the table's series. */
export function graphSeries(type: GraphType, data: TableData, tableType: TableType, options: GraphOptions): string[] {
  return graphSeriesDataset(type, readTable(data), tableType, options);
}

/** `graphSeries`, over an already-read dataset — the merged dataset of a
 *  multi-table graph (#48) has no single `TableData` to read from. */
export function graphSeriesDataset(
  type: GraphType,
  dataset: Dataset,
  tableType: TableType,
  options: GraphOptions,
): string[] {
  const { family } = GRAPHS[type];
  if (type === "observed-fitted") return [OBSERVED_FITTED_SERIES];
  // A waterfall draws one data set (its first shown set holding numbers,
  // `waterfallDrawn` — the same helper `plotColumns` and the builder
  // read, sweep 128 #2): that set alone is its series, so the Series
  // section styles what is drawn even when `sets` picks a later set.
  if (type === "waterfall") {
    const name = waterfallDrawn(dataset.columns, options, tableType).name;
    return name ? [name] : [];
  }
  // The covariance heatmap's cells follow its fixed diverging scale, not a
  // series' colour — like a heatmap, it has no series to style.
  if (type === "covariance-heatmap") return [];
  if (type === "monte-carlo-histogram") return [MONTE_CARLO_HISTOGRAM_SERIES];
  // The PCA graphs draw one series each (the scree bars, the score points),
  // not the table's variables — the Series section styles that series.
  if (type === "scree-plot") return [SCREE_SERIES];
  if (type === "pca-biplot") return [PCA_BIPLOT_SERIES];
  if (type === "dendrogram") return [DENDROGRAM_SERIES];
  if (type === "elbow-plot") return [ELBOW_SERIES];
  if (type === "silhouette-plot") return [SILHOUETTE_SERIES];
  if (type === "gap-plot") return [GAP_SERIES];
  // The cluster scatter's series are its clusters, whose count lives in the
  // linked analysis's result — not in the table or the options — so there is
  // no fixed list to offer; the traces take the palette's colours in order
  // (see graph-view.tsx, which sizes the paint by the result's clusters).
  if (type === "kmeans-scatter") return [];
  // The cumulative-incidence graph's series are its cause bands (per
  // group when grouped) — derived from its own time/status picks, like
  // the traces in its builder.
  if (type === "competing-risks-cif")
    return tableType === "multiple" ? competingRisksSeries(dataset, competingRisksPicks(options)) : [];
  if (family === "volcano") return Object.keys(VOLCANO_SERIES);
  if (family === "heatmap") return [];
  // A Parts-of-Whole graph's series are its categories (rows), not its data
  // sets: a pie's slices and a stacked bar's segments are the rows, so the
  // Series section styles — and the paint keys — the categories. The keys
  // are the builders' rowLabels (seq 361): a blank title paints under its
  // row number and a repeated title under a suffixed key, so every slice
  // and segment is the series the panel lists (and styling one never
  // styles its namesake).
  if (tableType === "parts-of-whole" && (type === "pie" || type === "donut" || type === "pow-stacked")) {
    return rowLabels(dataset.titles.length, dataset.titles);
  }
  if (family === "xy" && tableType === "multiple") {
    const y = variablePair(dataset.numeric, options)[1];
    return y ? [y.name] : [];
  }
  if (family === "histogram" && tableType === "multiple") {
    const x = variablePair(dataset.numeric, options)[0];
    return x ? [x.name] : [];
  }
  if ((type === "density-plot" || type === "ridgeline-plot") && tableType === "multiple") {
    const x = variablePair(dataset.numeric, options)[0];
    return x ? [x.name] : [];
  }
  // An XY graph with X error bars on draws its "<X> error" column as the
  // bars, not as a series — the Series section styles only what is drawn.
  if (family === "xy" && options.xError) {
    const first = dataset.columns[0]?.name;
    const series = seriesOfDataset(dataset, tableType);
    return first ? series.filter((s) => s !== `${first} error`) : series;
  }
  const series = seriesOfDataset(dataset, tableType);
  // An MV graph kind never plots its label variable, so a label-only
  // set is not a series either — offering it would style nothing drawn.
  // The set diagrams read an MV table the same way (plane31).
  if (tableType === "multiple" && (type.startsWith("mv-") || type === "venn" || type === "upset"))
    return series.filter((name) => {
      const set = dataset.sets.find((s) => s.name === name);
      return !set || !set.columns.every((c) => c.variableType === "label");
    });
  return series;
}

/** A new graph's options: the defaults, with its type's palette and own defaults.
 *  `error`: a table's error format, when the graph is made from that table — an
 *  SD-formatted table's graphs default to SD error bars. Omitted: SEM, as before. */
export function newGraphOptions(type: GraphType, error?: TableErrorFormat): GraphOptions {
  const { palette, defaults } = GRAPHS[type];
  // The preferred new-graph defaults (seq 225 remainder L11): points and
  // error bars as the user set them in Preferences. They sit under the
  // graph kind's own defaults — a kind that defines its error bars (the MV
  // summary-symbol and bar-chart kinds are mean-with-SD graphs by
  // definition) keeps them. The table's own error format still wins — it
  // describes the data, not a preference.
  const preferred = loadNewGraphDefaults();
  // The preferred color scheme (seq 225 remainder L11): the palette a new
  // graph takes when its kind names none — a kind that names one (a
  // heatmap's viridis, a volcano's coolwarm) keeps it, as with error bars.
  const scheme = preferred.colorScheme.trim() ? paletteNamed(preferred.colorScheme.trim()) : undefined;
  // The preferred style defaults (seq 225 remainder L11, the rest of the
  // New Graphs tab: symbols, lines, error bars, axes, axis-title gaps,
  // graph font size): same rule — under the kind's own defaults, so a kind
  // that styles its own symbols (box-and-whisker points at 5 px, the
  // mean-error symbol at 9 px) keeps them.
  return {
    ...DEFAULT_GRAPH_OPTIONS,
    showPoints: preferred.showPoints,
    error: preferred.error,
    pointSize: preferred.pointSize,
    pointShape: preferred.pointShape,
    lineWidth: preferred.lineWidth,
    lineDash: preferred.lineDash,
    errorWidth: preferred.errorWidth,
    errorCaps: preferred.errorCaps,
    errorDirection: preferred.errorDirection,
    axisWidth: preferred.axisWidth,
    gridX: preferred.gridX,
    gridY: preferred.gridY,
    tickDirection: preferred.tickDirection,
    tickLength: preferred.tickLength,
    xTitleGap: preferred.xTitleGap,
    yTitleGap: preferred.yTitleGap,
    fontSize: preferred.fontSize,
    ...defaults,
    palette: savedPalette(paletteNamed(palette ?? scheme?.name ?? "okabe-ito")!),
    ...(error ? { error } : {}),
  };
}

const optionsFor = (types: GraphType[]): SelectorOption<GraphType>[] =>
  types.map((value) => ({ value, label: titleCase(GRAPHS[value].label) }));

/** The flow graphs, offered for a SAMPLE node (not a table) while the
 *  flow toggle is on (seq 450): a flow graph reads its events from the
 *  event store, so it hangs off the sample it plots, not a table — which
 *  is why the five types are in `GRAPHS` but in no
 *  `GRAPH_OPTIONS_BY_TABLE` list. The pickers (Graph menu, New Graph
 *  selector, `titer_build_graph`) offer this list only while
 *  `isFlowEnabled()`; while off, no surface lists a flow graph. */
export const FLOW_GRAPH_OPTIONS: SelectorOption<GraphType>[] = optionsFor([
  "flow-dot-plot",
  "flow-density-plot",
  "flow-contour-plot",
  "flow-pseudocolor-plot",
  "flow-histogram",
]);

/** Graph types scoped per table type — a Column table's columns are independent
 *  groups (bars/box/points), an XY table's are X + Y data series (scatter/line/
 *  bar/area against a shared X) — so the graphs that make sense differ too.
 *  Grouped tables (groups × replicates, rows = X categories) plot one series per
 *  group across the rows: interleaved scatter / box and violin / bars / stacked /
 *  horizontal.
 *  Grouped (one cell per group and row), Multiple Variables (rows = subjects, columns =
 *  variables) and Contingency (counts) plot as a heatmap too.
 *  Mirrors `ANALYSIS_OPTIONS_BY_TABLE`. */
export const GRAPH_OPTIONS_BY_TABLE: Record<TableType, SelectorOption<GraphType>[]> = {
  column: optionsFor([
    "individual",
    // First column against the rest (Prism's correlation XY-data
    // graph): the XY builder reads a Column table's first data set as X.
    // Second, not first: the first option is the New Table and Graph
    // default, which stays the individual-values plot.
    "xy-scatter",
    "before-after",
    "box-violin",
    "mean-error",
    "column-hbars",
    "estimation-plot",
    "histogram",
    "density-plot",
    "ridgeline-plot",
    "raincloud-plot",
    "slopegraph",
    "waterfall",
    "qq-plot",
    "pie",
    "donut",
    // Seq 939: each column a set, each row an element (1 = in the set).
    "venn",
    "upset",
    "bland-altman",
    "roc-curve",
    "monte-carlo-histogram",
    // Seq 212: one bar per column, spanning its min to its max.
    "floating-bars",
  ]),
  xy: optionsFor([
    "xy-scatter",
    "xy-box",
    "xy-bar",
    "xy-area",
    "xy-spikes",
    "xy-bar-scatter",
    "residuals",
    "schild-plot",
    "smooth-curve",
    "logistic-curve",
    "survival",
    "volcano",
    "bland-altman",
    "roc-curve",
    "density-plot",
    "ridgeline-plot",
    "waterfall",
    "monte-carlo-histogram",
    // Seq 210: an XY table also plots as grouped — its Y data sets are the
    // groups, the rows its categories (Prism's grouped reading of XY data):
    // the X column is the independent variable, not a group, and the rows
    // are spaced by row number (`plotColumns` drops X for this family).
    "grouped-bars",
    "grouped-scatter",
    "grouped-lines",
    "grouped-stacked",
    "grouped-hbars",
  ]),
  grouped: optionsFor([
    "grouped-scatter",
    "grouped-before-after",
    "grouped-box",
    "grouped-bars",
    "grouped-bars-scatter",
    "grouped-lines",
    "grouped-stacked",
    "grouped-hbars",
    "heatmap",
    "synergy-heatmap",
    "volcano",
    "density-plot",
    "ridgeline-plot",
    "raincloud-plot",
    "monte-carlo-histogram",
    // Seq 212: one bar per row × group, spanning the cell's min to max.
    "floating-bars",
    // Seq 939: each group a set, each row an element (over 0 = in the set).
    "venn",
    "upset",
    // Round 30: each group a polygon across the row categories (its axes).
    "radar",
  ]),
  // A nested table's groups plot one series per group across the rows, as a
  // grouped table's do — the grouped builders read the groups through
  // `groupsOf`, which takes a nested column's group prefix ("A" for
  // "A:S1:R1"), so bars, scatter and lines all draw from nested columns.
  // Seq 210: mean-and-error too (its per-subgroup pooling reads the Mean
  // columns of a nested summary table; see mean-error.ts).
  // Seq 212: floating bars — one bar per row × group × subgroup cell.
  nested: optionsFor(["grouped-bars", "grouped-bars-scatter", "grouped-scatter", "grouped-lines", "mean-error", "floating-bars"]),
  // Seq 939 remainder (plane31): an MV table's variables are its sets, the
  // same binary reading as a Column table's columns — each variable a set,
  // each row an element (over 0 = in the set). A label variable is never a
  // set here, exactly as on the MV graph kinds and the heatmap.
  multiple: optionsFor(["xy-scatter", "bubble-plot", "histogram", "qq-plot", "heatmap", "density-plot", "ridgeline-plot", "mv-strip-plot", "mv-summary-symbol", "mv-bar-strip", "mv-before-after-bar-strip", "mv-before-after-strip", "mv-box-whisker", "mv-violin", "mv-bar-chart", "volcano", "forest-plot", "observed-fitted", "residuals", "covariance-heatmap", "scree-plot", "pca-biplot", "kmeans-scatter", "dendrogram", "elbow-plot", "silhouette-plot", "gap-plot", "survival", "competing-risks-cif", "venn", "upset"]),
  // Outcomes as series across the row categories, as Prism graphs contingency tables.
  // Seq 210: scatter and box-and-violin too (one value per cell: a box from a
  // single value is degenerate, a line — but that is what Prism offers).
  // Seq 212: floating bars — one bar per outcome, spanning its counts across the rows.
  contingency: optionsFor(["grouped-bars", "grouped-stacked", "grouped-hbars", "heatmap", "grouped-scatter", "grouped-box", "floating-bars"]),
  survival: optionsFor(["survival"]),
  // Rows are the mutually exclusive categories, columns the data sets: a pie
  // of one data set (slices are its rows), a stacked bar (one bar per data
  // set, segments are the rows) and a radar (one polygon per data set across
  // the rows). The donut is Titer's pie variant, as on Column tables.
  "parts-of-whole": optionsFor(["pie", "donut", "pow-stacked", "radar"]),
};

/** The graphs of a table of summaries: those that draw each data set's mean and its error. */
const SUMMARY_GRAPHS: Partial<Record<TableType, SelectorOption<GraphType>[]>> = {
  column: [{ value: "mean-error", label: "Mean and Error" }, { value: "column-hbars", label: "Horizontal bars" }], // no median: the mean typed
  xy: optionsFor(["xy-scatter", "xy-bar", "xy-area"]),
  grouped: optionsFor(["grouped-bars", "grouped-lines", "grouped-stacked", "grouped-hbars", "heatmap", "radar"]),
};

/** The graphs a table offers: its type's, or a table of summaries'. */
export const graphOptions = (type: TableType, summary?: Summary) =>
  (summary && SUMMARY_GRAPHS[type]) || GRAPH_OPTIONS_BY_TABLE[type];

/** What a graph draws, as the sidebar's icon shows it: its type, and for those that draw
 *  either, bars, points or lines. */
export type GraphGlyph = "bars" | "hbars" | "points" | "lines" | "box" | "pie" | "donut" | "cells" | "survival";
export function graphGlyph(type: GraphType, options: Partial<GraphOptions> = {}): GraphGlyph {
  switch (type) {
    case "individual":
      return options.bars ? "bars" : "points";
    case "mean-error":
      return options.shape === "point" ? "points" : options.shape === "line" ? "lines" : "bars";
    case "xy-scatter":
      return options.xyStyle === "line" || options.xyStyle === "points+line" ? "lines" : "points";
    case "grouped-scatter":
    case "volcano":
    case "qq-plot":
    case "residuals":
      return "points";
    case "density-plot":
    case "ridgeline-plot":
    case "competing-risks-cif":
    case "slopegraph":
      return "lines";
    case "raincloud-plot":
      return "box";
    case "grouped-lines":
    case "xy-area":
    case "radar":
      return "lines";
    case "grouped-hbars":
    case "column-hbars":
      return "hbars";
    case "box-violin":
    case "grouped-box":
    case "xy-box":
      return "box";
    case "pie":
    case "donut":
      return type;
    case "venn":
      return "pie"; // circles, like a pie's round glyph
    case "upset":
      return "bars";
    case "heatmap":
      return "cells";
    case "survival":
      return "survival";
    default:
      return "bars"; // grouped bars, stacked, XY bars, histogram
  }
}
