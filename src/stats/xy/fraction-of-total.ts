// Fraction of total (v2): express each value as a fraction or a percent of
// its column total, its row total, or the grand total (Prism's Analyze >
// Fraction of Total). Pure arithmetic, no R for the values themselves: the
// only R call is `describe`, for the descriptives of the fractions (as every
// other analysis reports them). The source data is never touched — the
// fractions live in the result only, with the total divided by recorded per
// column (stats rows, notes, and per-column tables) so the operation is
// auditable. A value whose total is 0 is left blank, counted, and explained
// in the notes — never NaN or Infinity into results. Seq 196: offered on
// Contingency tables too (each count as a share of its group, row, or the
// whole table), and each proportion may carry its 95% CI — Wilson/Brown
// (Prism's recommendation) or Clopper–Pearson (exact) — computed in pure
// TypeScript by proportion-ci.ts.
import type {
  AnalysisOutcome,
  FractionOfTotalCI,
  FractionOfTotalColumn,
  FractionOfTotalFormat,
  FractionOfTotalParams,
  FractionOfTotalRow,
  FractionOfTotalTotal,
  GroupDescriptives,
} from "../types";
import { describe } from "../column/base";
import { proportionCI } from "../proportion-ci";
import { datasetColumns, type Column as DatasetColumn } from "../../lib/dataset";

/** The row title, or the row number when the table has none (as K-means/PCA name rows). */
const rowName = (titles: (string | null)[], r: number) => titles[r]?.trim() || `Row ${r + 1}`;

const sum = (values: number[]) => values.reduce((s, v) => s + v, 0);

export async function runFractionOfTotal(
  columns: DatasetColumn[],
  params: FractionOfTotalParams | undefined,
  titles: (string | null)[],
): Promise<AnalysisOutcome> {
  const totalBy: FractionOfTotalTotal = params?.totalBy ?? "column";
  if (!["column", "row", "grand", "all"].includes(totalBy))
    return { error: `Unknown total to divide by: “${totalBy}”.` };
  const format: FractionOfTotalFormat = params?.format ?? "fraction";
  if (!["fraction", "percent"].includes(format))
    return { error: `Unknown result format: “${format}”.` };
  const ci: FractionOfTotalCI = params?.ci ?? "none";
  if (!["none", "wilson", "clopper-pearson"].includes(ci))
    return { error: `Unknown confidence interval: “${ci}”.` };
  // Seq 344: a 95% CI belongs to one proportion against one total, so the
  // combined all-three-totals grid carries none — asking for one is
  // refused instead of silently dropping it.
  if (totalBy === "all" && ci !== "none")
    return {
      error: "Confidence intervals are not available with all three totals — run each total separately for a 95% CI.",
    };
  const xCol = params?.x ? columns.find((c) => c.name === params.x) : undefined;

  // The columns to divide: the wizard's choice, or every numeric column
  // except X. A named column holding no numbers is named, not silently
  // skipped (a deleted one is caught earlier, by runAnalysis).
  let targets: DatasetColumn[];
  if (params?.ys?.length) {
    targets = params.ys.flatMap((n) => datasetColumns(columns, n));
    const empty = params.ys.find((n) => datasetColumns(columns, n).every((c) => c.values.length === 0));
    if (empty) return { error: `“${empty}” holds no numbers yet.` };
  } else {
    targets = columns.filter((c) => c !== xCol && c.values.length > 0);
  }
  if (!targets.length)
    return { error: xCol ? "No Y column holds numbers yet." : "No column holds numbers yet." };

  // The totals, resolved once: a column's own sum, the grand sum of every
  // chosen value, or — for row totals — each row's sum across the chosen
  // columns (only the values present in that row count). "All" needs the
  // row totals too, beside the column and grand totals.
  const grandTotal = sum(targets.flatMap((c) => c.values));
  const rowTotals = new Map<number, number>();
  if (totalBy === "row" || totalBy === "all") {
    const rows = [...new Set(targets.flatMap((c) => c.rows))];
    for (const r of rows)
      rowTotals.set(
        r,
        sum(targets.flatMap((c) => (c.byRow[r] == null ? [] : [c.byRow[r]!]))),
      );
  }

  const scale = format === "percent" ? 100 : 1;
  let blank = 0;
  let ciBlank = 0;
  const fractions: FractionOfTotalColumn[] = targets.map((col) => {
    const columnTotal =
      totalBy === "row" ? null : totalBy === "grand" ? grandTotal : sum(col.values);
    const rows: FractionOfTotalRow[] = col.rows.map((r) => {
      const total = totalBy === "row" ? rowTotals.get(r)! : columnTotal!;
      const original = col.byRow[r]!;
      const value = total === 0 ? null : (original / total) * scale;
      if (value === null) blank += 1;
      // "All" (seq 344): the same original against its row total and the
      // grand total as well — each fraction blanks only when its own total
      // is 0, counted on its own.
      const rowTotal = totalBy === "all" ? rowTotals.get(r)! : undefined;
      const rowValue =
        totalBy === "all" ? (rowTotal === 0 ? null : (original / rowTotal!) * scale) : undefined;
      if (rowValue === null) blank += 1;
      const grandValue = totalBy === "all" ? (grandTotal === 0 ? null : (original / grandTotal) * scale) : undefined;
      if (grandValue === null) blank += 1;
      // The CI is of the proportion original/total, in the result's units
      // (fractions or percentages, like `value`). It needs a real
      // proportion: a value below 0, or above the total it was divided by
      // (a negative value elsewhere in the row/column), has none — blank,
      // counted, and explained, never NaN.
      let ciLow: number | null = null;
      let ciHigh: number | null = null;
      if (ci !== "none" && value !== null) {
        const interval = proportionCI(ci, original, total);
        if (interval) [ciLow, ciHigh] = [interval[0] * scale, interval[1] * scale];
        else ciBlank += 1;
      }
      return {
        row: rowName(titles, r),
        ...(xCol ? { x: xCol.byRow[r] ?? null } : {}),
        original,
        total,
        value,
        ...(ci !== "none" ? { ciLow, ciHigh } : {}),
        ...(totalBy === "all" ? { rowTotal, rowValue, grandTotal, grandValue } : {}),
        sourceIndex: r,
      };
    });
    return { column: col.name, total: columnTotal, totalBy, format, ci, rows, sourceRows: col.byRow.length };
  });

  // Descriptives of the fractions (or percentages), not the originals. A
  // column whose every value is blank has no values to describe — R's mean
  // of an empty vector is NaN, so it gets an empty group instead.
  const withValues = fractions
    .map((c) => ({ name: c.column, values: c.rows.flatMap((r) => (r.value == null ? [] : [r.value])) }))
    .filter((g) => g.values.length > 0);
  const described = withValues.length > 0 ? (await describe(withValues)).groups : [];
  const groups: GroupDescriptives[] = fractions.map(
    (c) =>
      described.find((g) => g.name === c.column) ?? {
        name: c.column,
        mean: null,
        sd: null,
        sem: null,
        median: null,
        n: 0,
      },
  );

  const unit = format === "percent" ? "percentage" : "fraction";
  const totalWord =
    totalBy === "column"
      ? "its column total"
      : totalBy === "row"
        ? "its row total"
        : totalBy === "grand"
          ? "the grand total"
          : "all three totals";
  // "All" carries the column totals and the grand total: the row totals
  // live on the rows themselves, one per row.
  const stats =
    totalBy === "column" || totalBy === "all"
      ? [
          ...fractions.map((c) => ({ label: `Total for “${c.column}”`, value: c.total })),
          ...(totalBy === "all" ? [{ label: "Grand total", value: grandTotal }] : []),
        ]
      : totalBy === "grand"
        ? [{ label: "Grand total", value: grandTotal }]
        : [];
  const totalsNote =
    totalBy === "column"
      ? `Column totals — ${fractions.map((c) => `${c.column}: ${c.total}`).join("; ")}. `
      : totalBy === "grand"
        ? `Grand total: ${grandTotal}. `
        : totalBy === "all"
          ? `Column totals — ${fractions.map((c) => `${c.column}: ${c.total}`).join("; ")}. Grand total: ${grandTotal}. `
          : "";
  const ciName = ci === "wilson" ? "Wilson/Brown" : ci === "clopper-pearson" ? "Clopper–Pearson" : null;
  return {
    testType: "fraction-of-total",
    subtitle: `Fraction of total (${totalBy === "all" ? "all three totals" : `${totalBy} total`}, as ${format === "percent" ? "percentages" : "fractions"})${ciName ? ` — 95% CI of each proportion (${ciName})` : ""}`,
    stats,
    groups,
    notes:
      `Divided each value in ${fractions.map((c) => `“${c.column}”`).join(", ")} by ${totalWord} and reported the result as a ${unit}. ` +
      totalsNote +
      (ciName
        ? `Each proportion also carries its 95% confidence interval (${ciName} method — ${ci === "wilson" ? "Prism's recommended method" : "the exact interval"}). `
        : "") +
      "The original values are unchanged; the tables below are the fractions of total. " +
      "Only rows holding a value are listed." +
      (blank > 0
        ? ` ${blank} value${blank === 1 ? " is" : "s are"} blank because ${blank === 1 ? "its" : "their"} total is 0.`
        : "") +
      (ciBlank > 0
        ? ` ${ciBlank} value${ciBlank === 1 ? " has" : "s have"} no confidence interval because ${ciBlank === 1 ? "it is" : "they are"} not a proportion of ${ciBlank === 1 ? "its" : "their"} total (below 0, or above the total).`
        : ""),
    fractionsOfTotal: fractions,
  };
}
