// Pure screen-reader description & summary table builders for graphs (Roadmap Q6-5).
//
// Builds structured per-series statistics (n, min, max, mean, median) and concise
// VoiceOver/NVDA descriptions without injecting any extra tab stops into GraphView.
import { readTable } from "../../lib/dataset";
import type { TableData } from "../../store/types";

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
  maxSeriesInSummary?: number;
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

function medianOf(sorted: readonly number[]): number | null {
  const n = sorted.length;
  if (n === 0) return null;
  const mid = Math.floor(n / 2);
  return n % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** Build per-series numeric summary rows from TableData using Titer's shared readTable. */
export function buildGraphSummaryRows(data: TableData): GraphSummaryRow[] {
  const ds = readTable(data);
  return ds.columns.map((col) => {
    const vals = col.values.filter((v) => Number.isFinite(v));
    if (vals.length === 0) {
      return { series: col.name, n: 0, min: null, max: null, mean: null, median: null };
    }
    const sorted = [...vals].sort((a, b) => a - b);
    const sum = sorted.reduce((acc, v) => acc + v, 0);
    return {
      series: col.name,
      n: sorted.length,
      min: sorted[0]!,
      max: sorted[sorted.length - 1]!,
      mean: sum / sorted.length,
      median: medianOf(sorted),
    };
  });
}

/** Generate concise aria-label and rich screen-reader description for any chart. */
export function describeGraphForScreenReader(
  input: GraphScreenReaderInput,
): GraphScreenReaderDescription {
  const rows = buildGraphSummaryRows(input.data);
  const rowCount = input.data.rows.length;
  const maxSeries = input.maxSeriesInSummary ?? 8;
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
    parts.push(summaries.join(". ") + ".");
    const truncatedSeries = Math.max(0, rows.length - shown.length);
    if (truncatedSeries > 0) {
      parts.push(`And ${truncatedSeries} additional ${truncatedSeries === 1 ? "series" : "series"} not listed.`);
    }
    return { ariaLabel, longDescription: parts.join(" "), rows, truncatedSeries };
  }

  return { ariaLabel, longDescription: parts.join(" "), rows, truncatedSeries: 0 };
}
