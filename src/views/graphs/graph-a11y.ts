// Pure screen-reader description & summary table builders for graphs (Roadmap Q6-5).
//
// Builds structured per-series statistics (n, min, max, mean, median) and concise
// VoiceOver/NVDA descriptions without injecting any extra tab stops into GraphView.
import {
  groupsOf,
  nestedGroupsOf,
  readTable,
  splitXY,
  type Column,
  type DataSet,
  type Dataset,
} from "../../lib/dataset";
import { hasXColumn, type TableData, type TableType } from "../../store/types";

export interface GraphSummaryRow {
  series: string;
  n: number;
  min: number | null;
  max: number | null;
  mean: number | null;
  median: number | null;
}

export interface GraphScreenReaderInput {
  title?: string;
  graphType: string;
  xLabel?: string;
  yLabel?: string;
  data: TableData;
  /** The source table's type, when known: it decides which columns are
   *  plotted series (an XY table's first column is X, not a series; a
   *  grouped table's replicates pool into their group). Without it the
   *  dataset's own sets are used, which still pools grouped replicates
   *  and drops row titles. */
  tableType?: TableType;
  maxSeriesInSummary?: number;
  /** The series actually drawn (sweep 176 C2): the drawn dataset's sets
   *  after shown/hidden selection, merged sources and derived columns.
   *  When given, the summary describes these — never series the graph
   *  does not plot. */
  drawnSets?: readonly DataSet[];
  /** Data rows drawn, when it differs from the source table's rows
   *  (merged/derived datasets). */
  rowCount?: number;
}

export interface GraphScreenReaderDescription {
  ariaLabel: string;
  longDescription: string;
  rows: GraphSummaryRow[];
  truncatedSeries: number;
}

const fmt = (v: number | null): string => {
  if (v === null || !Number.isFinite(v)) return "—";
  if (Math.abs(v) >= 1000 || (Math.abs(v) > 0 && Math.abs(v) < 0.001)) return v.toExponential(3);
  return String(Number(v.toPrecision(4)));
};

/** How many series a summary shows: the caller's cap clamped to a sane
 *  range (sweep 173 C5) — a negative cap used to slice from the end,
 *  NaN/Infinity made the slice meaningless. */
export function clampMaxSeries(maxSeriesInSummary?: number): number {
  if (maxSeriesInSummary === undefined || !Number.isFinite(maxSeriesInSummary)) return 8;
  return Math.max(0, Math.min(100, Math.floor(maxSeriesInSummary)));
}

function medianOf(sorted: readonly number[]): number | null {
  const n = sorted.length;
  if (n === 0) return null;
  const mid = Math.floor(n / 2);
  // Halve before adding: [1e308, 1e308] must median to 1e308, not
  // Infinity (which then rendered as "—") (sweep 173 C5).
  return n % 2 === 1 ? sorted[mid]! : sorted[mid - 1]! / 2 + sorted[mid]! / 2;
}

/** Overflow-safe mean: scale by the largest magnitude first, so
 *  [1e308, 1e308] means 1e308 instead of Infinity. */
function meanOf(values: readonly number[]): number | null {
  if (!values.length) return null;
  // Loop, never spread (sweep 175 B11): Math.max(...100k values) throws RangeError.
  let peak = 0;
  for (const v of values) peak = Math.max(peak, Math.abs(v));
  if (peak === 0) return 0;
  const scaledSum = values.reduce((acc, v) => acc + v / peak, 0);
  return (scaledSum / values.length) * peak;
}

/** One plotted set's summary row. A summary table's set holds row means
 *  with their Ns beside them (`spread.n`): the mean is N-weighted (an
 *  unweighted average of means with unequal N is a different number),
 *  n is the total N, and min/max/median describe the row means. */
function rowOf(set: DataSet): GraphSummaryRow {
  const weighted: { value: number; weight: number }[] = [];
  const plain: number[] = [];
  for (const col of set.columns) {
    if (col.spread) {
      col.byRow.forEach((v, r) => {
        if (v === null || !Number.isFinite(v)) return;
        const n = col.spread!.n[r];
        // n <= 0 / missing / non-finite: the row mean has no
        // observations behind it — exclude it entirely instead of
        // counting it as weight 1 (sweep 175 B11).
        if (n === null || n === undefined || !Number.isFinite(n) || n <= 0) return;
        weighted.push({ value: v, weight: n });
        plain.push(v);
      });
    } else {
      for (const v of col.values) if (Number.isFinite(v)) plain.push(v);
    }
  }
  if (plain.length === 0) {
    return { series: set.name, n: 0, min: null, max: null, mean: null, median: null };
  }
  const sorted = [...plain].sort((a, b) => a - b);
  let mean: number | null;
  let n: number;
  if (weighted.length === plain.length && set.columns.some((c) => c.spread)) {
    const totalWeight = weighted.reduce((acc, w) => acc + w.weight, 0);
    let peak = 0;
    for (const w of weighted) peak = Math.max(peak, Math.abs(w.value));
    mean =
      peak === 0
        ? 0
        : (weighted.reduce((acc, w) => acc + (w.value / peak) * (w.weight / totalWeight), 0)) * peak;
    n = totalWeight;
  } else {
    mean = meanOf(plain);
    n = plain.length;
  }
  return {
    series: set.name,
    n,
    min: sorted[0]!,
    max: sorted[sorted.length - 1]!,
    mean,
    median: medianOf(sorted),
  };
}

/** The sets a graph of this table actually plots (sweep 173 C5): an XY
 *  table's Y sets (never its X column), a grouped table's groups
 *  (replicates pooled, not one row per replicate column), a nested
 *  table's groups, else the numeric columns — a label variable is
 *  never a series. Mirrors `seriesOfDataset`. */
function plottedSets(data: TableData, tableType?: TableType): DataSet[] {
  return plottedSetsOfDataset(readTable(data), tableType);
}

function plottedSetsOfDataset(ds: Dataset, tableType?: TableType): DataSet[] {
  if (tableType && hasXColumn(tableType)) return splitXY(ds.columns).ys;
  if (tableType === "grouped") return groupsOf(ds.numeric);
  if (tableType === "nested")
    return nestedGroupsOf(ds.numeric).map((g) => ({
      name: g.name,
      columns: g.subgroups.flatMap((sub) => sub.columns),
    }));
  if (tableType) {
    return ds.numeric
      .filter((c: Column) => c.variableType !== "label")
      .map((c) => ({ name: c.name, columns: [c] }));
  }
  // No type known: the dataset's sets already pool grouped/nested
  // replicates; drop label-typed columns and sets holding no numbers
  // only when they are plain columns (a group with no numbers yet is
  // still a plotted series the reader should hear about).
  return ds.sets.filter(
    (s) => !(s.columns.length === 1 && s.columns[0]!.variableType === "label"),
  );
}

/** Build per-series numeric summary rows from the plotted series of a
 *  table (see `plottedSets`), not from every column it holds. */
export function buildGraphSummaryRows(data: TableData, tableType?: TableType): GraphSummaryRow[] {
  return plottedSets(data, tableType).map(rowOf);
}

/** The sets a graph actually draws, for its screen-reader summary
 *  (sweep 176 C2): the drawn dataset's plotted sets, restricted to the
 *  shown sets and to the columns the builder received — so a hidden
 *  series, an unchosen Multiple Variables variable, or a series from a
 *  merged source table is described exactly as plotted. Derived
 *  columns that are not part of the dataset (a grouped volcano's
 *  computed log2FC/P/FDR) summarize as their own flat series. */
export function drawnGraphSets(
  dataset: Dataset,
  tableType: TableType | undefined,
  shownSets: readonly string[] | undefined,
  drawnColumns: readonly Column[],
): DataSet[] {
  const drawn = new Set(drawnColumns);
  const derived = drawnColumns.filter((c) => !dataset.columns.includes(c));
  if (derived.length > 0) {
    return derived
      .filter((c) => c.values.length > 0)
      .map((c) => ({ name: c.name, columns: [c] }));
  }
  return plottedSetsOfDataset(dataset, tableType)
    .filter((set) => !shownSets || shownSets.includes(set.name))
    .map((set) => ({ name: set.name, columns: set.columns.filter((c) => drawn.has(c)) }))
    .filter((set) => set.columns.length > 0);
}

/** Generate concise aria-label and rich screen-reader description for any chart. */
export function describeGraphForScreenReader(
  input: GraphScreenReaderInput,
): GraphScreenReaderDescription {
  const rows = input.drawnSets
    ? input.drawnSets.map(rowOf)
    : buildGraphSummaryRows(input.data, input.tableType);
  const rowCount = input.rowCount ?? input.data.rows.length;
  const maxSeries = clampMaxSeries(input.maxSeriesInSummary);
  const title = input.title?.trim() || "Untitled graph";
  const seriesCount = rows.length;

  const ariaLabel =
    `${title}, ${input.graphType} chart, ${seriesCount} ${seriesCount === 1 ? "series" : "series"}, ` +
    `${rowCount} ${rowCount === 1 ? "row" : "rows"}`;

  const parts: string[] = [ariaLabel + "."];
  if (input.xLabel?.trim() || input.yLabel?.trim()) {
    const axes: string[] = [];
    if (input.xLabel?.trim()) axes.push(`X axis: ${input.xLabel.trim()}`);
    if (input.yLabel?.trim()) axes.push(`Y axis: ${input.yLabel.trim()}`);
    parts.push(axes.join("; ") + ".");
  }

  if (rows.length === 0) {
    parts.push("No data series available.");
  } else {
    const shown = rows.slice(0, maxSeries);
    const summaries = shown.map((r) =>
      r.n === 0
        ? `${r.series}: no numeric values`
        : `${r.series}: n=${r.n}, range ${fmt(r.min)} to ${fmt(r.max)}, mean ${fmt(r.mean)}, median ${fmt(r.median)}`,
    );
    if (summaries.length) parts.push(summaries.join(". ") + ".");
    const truncatedSeries = Math.max(0, rows.length - shown.length);
    if (truncatedSeries > 0) {
      parts.push(`And ${truncatedSeries} additional ${truncatedSeries === 1 ? "series" : "series"} not listed.`);
    }
    return { ariaLabel, longDescription: parts.join(" "), rows, truncatedSeries };
  }

  return { ariaLabel, longDescription: parts.join(" "), rows, truncatedSeries: 0 };
}
