// The results of an analysis, laid out like a short report (no title: the toolbar names
// it): the data analyzed, what it means in plain words (with a Significant / Not
// significant pill when it has one P value), its checks, its key statistics, then one
// compact table per part of the result, the descriptive statistics, and the
// notes. Numbers keep same-width digits so columns line up; everything is selectable.
import type * as React from "react";
import { createContext, Fragment, useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import { CheckCircleIcon, WarningIcon } from "@phosphor-icons/react";
import type { AnalysisParams, AnalysisResult, AnalysisType, Analyzed, Check, GroupDescriptives, StatRow } from "../../stats/types";
import { methodsSentence } from "../../lib/copy-methods";
import { copyTextToClipboard } from "../../lib/clipboard-text";
import { formatAnalysisMarkdown } from "../../lib/results-markdown";
import { formatAnalysisRScript } from "../../lib/r-script-export";
import { isCheckInRTestType } from "../../lib/checkin-r";
import { CheckInRPanel } from "./checkin-r-panel";
import { KMEANS_CONSENSUS_LABELS } from "../../stats/multiple/kmeans-consensus";
import type { AnyAnalysisResult } from ".";
import type { TableData, TableType } from "../../store/types";
import { Button, cn } from "../../ui/controls";
import { isSignificant, num, pStars, pValue } from "../../lib/format";
import { P_VALUE_DIGITS_CHANGED_EVENT, P_VALUE_FORMAT_CHANGED_EVENT } from "../../lib/preferences";
import { CELL_BACKGROUND_HEX, resultCellBackgroundKey, type CellBackgroundColor } from "../../lib/cell-colors";
import { cellBackgroundMenuItems } from "../tables/grid-menu";
import { popupMenu } from "../../native";
import {
  materializeBaselineRemoved,
  materializeColumnMath,
  materializeConverted,
  materializeFractionsOfTotal,
  materializeNormalized,
  materializeTransformed,
  materializeTransposed,
} from "../../lib/materialize-result";

/** A P value with its stars, green when significant. */
function P({ p }: { p: number | null | undefined }) {
  if (p == null || Number.isNaN(p)) return <>—</>;
  return (
    <span className={isSignificant(p) ? "text-support-green" : "text-secondary"}>
      {pValue(p)} {pStars(p)}
    </span>
  );
}

/** Whether a normality test's P is consistent with the distribution: here a significant P is a No. */
export const verdict = (p: number | null) =>
  p == null ? "—" : !isSignificant(p) ? "Yes" : <span className="text-secondary">No</span>;

type Column = { label: string; numeric?: boolean };

/** Cell background colors for the results tables (seq 325), carried by
 *  context so the fifty table call sites below stay untouched: the paint
 *  lives on the `Table` component, which reads its section's colors from
 *  here. `onPick` is absent in static renders (tests), where the tables
 *  are read-only. */
const ResultsCellColors = createContext<{
  backgrounds?: Record<string, CellBackgroundColor>;
  onPick?: (key: string, color: CellBackgroundColor | null) => void;
}>({});

/** Which tab is showing, when the result has several tables (seq 344):
 *  the `Table` component reads it and renders nothing for a table whose
 *  tab is not the active one, so a long result renders one table at a
 *  time instead of every table at once. */
const ResultsTabVisibility = createContext<{ multiTab: boolean; activeTabId?: string }>({
  multiTab: false,
});

/** One part of the result: a titled table, as wide as its content. The first
 *  column names the rows; numeric columns align right. `section` is the
 *  stable key for cell-color addresses (seq 325) — the title, unless the
 *  table is untitled or shares its title, in which case the call site
 *  passes one. Colors attach to the (section, row, column) address, so a
 *  recompute keeps each color on its cell while the shape holds. `tab`
 *  (seq 344) is the tab this table belongs to: in a multi-tab result the
 *  table renders only while its tab is the active one. */
function Table({
  title,
  section,
  columns,
  rows,
  tab,
}: {
  title?: string;
  section?: string;
  columns: Column[];
  rows: React.ReactNode[][];
  /** The result tab this table belongs to (its id in `resultTabs`). */
  tab?: string;
}) {
  const { multiTab, activeTabId } = useContext(ResultsTabVisibility);
  const { backgrounds, onPick } = useContext(ResultsCellColors);
  if (tab !== undefined && multiTab && activeTabId !== tab) return null;
  const hasHeader = columns.some((c) => c.label);
  const key = section ?? title ?? "Results";
  return (
    <section className="flex flex-col gap-2">
      {title && <h3 className="text-strong">{title}</h3>}
      <div className="w-fit max-w-full overflow-x-auto rounded-lg border border-separator">
        <table className="border-collapse">
          {hasHeader && (
            <thead>
              <tr className="border-b border-separator">
                {columns.map((c, i) => (
                  <th
                    key={i}
                    className={cn(
                      "px-3 py-1.5 whitespace-nowrap text-small-strong text-secondary",
                      c.numeric ? "text-right" : "text-left",
                    )}
                  >
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
          )}
          <tbody>
            {rows.map((row, i) => (
              <tr key={i} className="even:bg-control">
                {row.map((cell, j) => {
                  const tint = backgrounds?.[resultCellBackgroundKey(key, i, j)];
                  return (
                    <td
                      key={j}
                      className={cn(
                        "px-3 py-1.5 whitespace-nowrap",
                        columns[j]?.numeric ? "text-right" : "text-left",
                        j === 0 && hasHeader && "pr-6",
                      )}
                      style={tint ? { backgroundColor: CELL_BACKGROUND_HEX[tint] } : undefined}
                      onContextMenu={
                        onPick
                          ? (e) => {
                              e.preventDefault();
                              const cellKey = resultCellBackgroundKey(key, i, j);
                              void popupMenu(
                                cellBackgroundMenuItems(backgrounds?.[cellKey] ?? null, (color) =>
                                  onPick(cellKey, color),
                                ),
                                { clientX: e.clientX, clientY: e.clientY },
                              );
                            }
                          : undefined
                      }
                    >
                      {cell}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** The data the analysis ran on: its data sets, each a tag with its count, how they're
 *  compared, and the table's others it left out. */
function AnalyzedView({ analyzed: { sets, how, detail, left } }: { analyzed: Analyzed }) {
  const tag = (s: Analyzed["sets"][number]) => (
    <span key={s.name} className="rounded-md bg-control px-2 py-0.5 whitespace-nowrap">
      <span className="text-strong">{s.name}</span>
      {s.n != null && <span className="text-secondary"> n = {s.n}</span>}
    </span>
  );
  const between = how === "vs" ? "vs." : how === "paired" ? "→" : null;
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-strong">Data analyzed</h3>
      <div className="flex flex-wrap items-center gap-2">
        {how === "control" && sets.length > 1 ? (
          <>
            {tag(sets[0])}
            <span className="text-secondary">vs. each of</span>
            {sets.slice(1).map(tag)}
          </>
        ) : (
          sets.map((s, i) => [
            i > 0 && between && (
              <span key={`${s.name}-to`} className="text-secondary">
                {between}
              </span>
            ),
            tag(s),
          ])
        )}
        {detail && <span className="text-secondary">{detail}</span>}
      </div>
      {left.length > 0 && <p className="text-small text-secondary">Not included: {left.join(", ")}</p>}
    </section>
  );
}

/** The test's conditions, checked by R: a green tick when one holds, an orange warning when
 *  it may not. */
function Checks({ checks }: { checks: Check[] }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-strong">Checks</h3>
      <ul className="flex max-w-prose flex-col gap-1.5">
        {checks.map((c, i) => (
          <li key={i} className="flex gap-2">
            {c.ok ? (
              <CheckCircleIcon className="mt-0.5 size-4 shrink-0 text-support-green" />
            ) : (
              <WarningIcon className="mt-0.5 size-4 shrink-0 text-support-orange" />
            )}
            <span>{c.text}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Copy Methods (seq 942): the one-click manuscript sentence for the top
 *  analyses — test, statistic, df, exact P, effect with its CI, and the
 *  assumption checks — with a Copy button. Renders nothing when the
 *  analysis has no faithful sentence (`methodsSentence` undefined), so
 *  unsupported and plugin results simply offer no button. Presentation
 *  only: the text reads the result's own rows, never changes them. */
function CopyMethods({
  type,
  params,
  result,
}: {
  type: AnalysisType;
  params?: AnalysisParams;
  result: AnalysisResult;
}) {
  const text = methodsSentence(type, params, result);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    setCopied(false);
  }, [text]);
  if (!text) return null;
  const copy = async () => {
    // Only claim success when a path actually copied (sweep 138).
    if (await copyTextToClipboard(text)) setCopied(true);
  };
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-strong">Methods</h3>
      <p data-testid="methods-text" className="max-w-prose">
        {text}
      </p>
      <div>
        <Button data-testid="copy-methods" onClick={() => void copy()}>
          {copied ? "Copied" : "Copy methods"}
        </Button>
      </div>
    </section>
  );
}

function CopyMarkdownButton({
  result,
  params,
}: {
  result: AnyAnalysisResult;
  params?: AnalysisParams;
}) {
  const title = result.subtitle || result.testType;
  const methods = methodsSentence(result.testType as AnalysisType, params, result as AnalysisResult) ?? undefined;
  const markdown = formatAnalysisMarkdown(title, result as AnalysisResult, { methods });
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    setCopied(false);
  }, [markdown]);
  const copy = async () => {
    if (await copyTextToClipboard(markdown)) setCopied(true);
  };
  return (
    <Button data-testid="copy-results-markdown" onClick={() => void copy()}>
      {copied ? "Copied Markdown" : "Copy Markdown"}
    </Button>
  );
}

function CopyRScriptButton({
  result,
  data,
  params,
}: {
  result: AnyAnalysisResult;
  data: TableData;
  params?: AnalysisParams;
}) {
  const title = result.subtitle || result.testType;
  // Memoized (sweep 173 C12): generating the script walks the table, and
  // it used to recompute on every render of the results view.
  const exported = useMemo(
    () =>
      formatAnalysisRScript({
        analysisType: result.testType as AnalysisType,
        title,
        data,
        params,
      }),
    [result.testType, title, data, params],
  );
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const script = exported.supported ? exported.script : "";
  useEffect(() => {
    setCopied(false);
    setCopyFailed(false);
  }, [script]);
  if (!exported.supported) {
    // Say why there is no button (sweep 173 C12) instead of silently
    // offering nothing for an unsupported analysis.
    return (
      <span className="text-small text-secondary" data-testid="r-script-unsupported">
        No R script for this analysis yet: {exported.reason}
      </span>
    );
  }
  const copy = async () => {
    if (await copyTextToClipboard(exported.script)) {
      setCopied(true);
      setCopyFailed(false);
    } else {
      setCopied(false);
      setCopyFailed(true);
    }
  };
  return (
    <>
      <Button data-testid="copy-r-script" onClick={() => void copy()}>
        {copied ? "Copied R script" : "Copy R script"}
      </Button>
      {copyFailed && (
        <span className="text-small text-support-red" data-testid="r-script-copy-failed">
          Copying the R script failed — try again.
        </span>
      )}
    </>
  );
}

/** The test's own P value, shown as Significant or not by the heading: its only one, or
 *  the one named "P value…" beside a side check (a t test's F test); none when it has
 *  several (one per group or factor). */
export function headline(stats: StatRow[]): number | null {
  const pRows = stats.filter((s) => s.p);
  const main = pRows.length === 1 ? pRows : pRows.filter((s) => s.label.startsWith("P value"));
  return main.length === 1 ? main[0].value : null;
}

/** One tab of a multi-table result (seq 344, Prism's Results tabs): the
 *  table's id, its title, whether its table is a row-wise data grid that
 *  can be graphed or fed to another analysis (green) or a statistical
 *  summary — or a mixed-denominator grid — that cannot (red), and whether
 *  it starts hidden. */
export interface ResultTab {
  id: string;
  title: string;
  /** Green: a data grid; red: a summary (or a mixed-denominator grid). */
  graphable: boolean;
  hiddenByDefault: boolean;
}

/** A fraction-of-total column's tab title: the all-three-totals grid says
 *  so, since that is what makes it red instead of green. */
const fractionTabTitle = (col: { column: string; totalBy?: string }) =>
  `Fraction of total — ${col.column}${col.totalBy === "all" ? " (all three totals)" : ""}`;

/** A result's tables as tabs, in report order — one tab per table the view
 *  renders, so the strip below lists them in the order they appear in the
 *  report. A tab is green when its table is a row-wise data grid that can
 *  be graphed or fed to another analysis, red when it is a statistical
 *  summary: best-fit values, statistics, comparisons, coefficients and the
 *  like are summaries; transformed values, extracted/cleaned tables,
 *  residuals and fitted values are data grids. A fraction-of-total grid
 *  over one total is a green data grid; over all three totals it mixes
 *  denominators, so it is red (a result stored before 2.0.19 carries no
 *  `totalBy` and reads as a single-total grid: green). Curve-coordinate
 *  and residual tabs — generated curves, derived curves, the ROC curve,
 *  residuals, fitted values — start hidden, shown again from the Tabs
 *  checklist. */
export function resultTabs(result: AnyAnalysisResult): ResultTab[] {
  const tabs: ResultTab[] = [];
  const push = (id: string, title: string, graphable: boolean, hiddenByDefault = false) =>
    tabs.push({ id, title, graphable, hiddenByDefault });
  if (result.normality) push("normality", "Normality", false);
  if (result.fit) push("best-fit", "Best-fit values", false);
  if (result.curveOutliers && result.curveOutliers.length > 0)
    push("curve-outliers", "Outliers (left out of the fit)", false);
  if (result.interpolated && result.interpolated.length > 0) push("interpolated", "Interpolated values", false);
  for (const t of result.transformed ?? [])
    push(
      `transformed-${t.column}`,
      result.transformed!.length > 1
        ? `Transformed values — ${t.column}`
        : `Transformed values — ${t.label}(${t.column})`,
      true,
    );
  if (result.stats.length > 0) push("statistics", "Statistics", false);
  if (result.effectSizes && result.effectSizes.length > 0) push("effect-sizes", "Effect sizes", false);
  if (result.transposed) push("transposed", "Transposed table", true);
  if (result.extracted) push("extracted", "Extracted table", true);
  if (result.cleanedData) push("cleaned-data", "Cleaned data", true);
  if (result.comparisons && result.comparisons.length > 0)
    push("comparisons", result.comparisonsLabel ?? "Multiple comparisons", false);
  if (result.matrix) {
    push("correlation-matrix", result.matrix.label ?? "Correlation matrix", false);
    push("p-values", "P values", false);
    if (result.matrix.lo && result.matrix.hi) push("correlation-cis", "95% CIs of r", false);
  }
  if (result.correlations && result.correlations.length > 0)
    push("correlations", "Correlations (X vs. each Y)", false);
  if (result.areas && result.areas.length > 0) push("areas", "Area under the curve", false);
  for (const c of result.convertedColumns ?? [])
    push(`converted-${c.column}`, `Converted concentrations — ${c.column} (${c.fromUnit} → ${c.toUnit})`, true);
  if (result.prunedRows) {
    push("kept-rows", "Kept rows", true);
    if (result.prunedRows.pruned.length > 0) push("pruned-rows", "Pruned rows", true);
  }
  if (result.gofCategories && result.gofCategories.length > 0)
    push("gof", "Observed vs. expected counts", false);
  for (const col of result.fractionsOfTotal ?? [])
    push(`fraction-${col.column}`, fractionTabTitle(col), col.totalBy !== "all");
  if (result.rowMeans && result.rowMeans.length > 0) push("row-means", "Row means and totals", true);
  if (result.outlierGroups && result.outlierGroups.length > 0) push("outliers-by-column", "Outliers by column", false);
  if (result.pValueRows && result.pValueRows.length > 0) push("p-values-stack", "Stack of P values", false);
  if (result.survivalGroups && result.survivalGroups.length > 0) push("survival", "Survival by group", false);
  if (result.hazardRatios && result.hazardRatios.length > 0) push("hazard-ratios", "Hazard ratios", false);
  if (result.coefficients && result.coefficients.length > 0) push("coefficients", "Coefficients", false);
  if (result.vif && result.vif.length > 0) push("vif", "Multicollinearity", false);
  if (result.anovaTable && result.anovaTable.length > 0) push("anova", "ANOVA", false);
  if (result.covariance && result.covariance.variables.length > 0) push("covariance", "Covariance matrix", false);
  if (result.residualDiagnostics) push("residual-diagnostics", "Residual diagnostics", false);
  if (result.residuals && result.residuals.length > 0) push("residuals", "Residuals", true, true);
  if (result.varianceComponents && result.varianceComponents.length > 0)
    push("variance-components", "Variance components", false);
  if (result.pcaVariance && result.pcaVariance.length > 0) push("pca-variance", "Variance explained", false);
  if (result.pcaLoadings && result.pcaLoadings.length > 0) push("pca-loadings", "Loadings", false);
  if (result.pcaScores && result.pcaScores.length > 0) push("pca-scores", "Scores", true);
  if (result.kmeansClusters && result.kmeansClusters.length > 0) push("kmeans-clusters", "Clusters", false);
  if (result.kmeansAssignments && result.kmeansAssignments.length > 0)
    push("kmeans-assignments", "Cluster assignments", true);
  if (result.kmeansConsensusRecommendations && result.kmeansConsensusRecommendations.length > 0)
    push("kmeans-consensus-recommendations", "Optimal number of clusters", false);
  if (result.kmeansConsensus && result.kmeansConsensus.length > 0)
    push("kmeans-consensus", "Consensus index values by k", false);
  if (result.hclustClusters && result.hclustClusters.length > 0) push("hclust-clusters", "Clusters", false);
  if (result.hclustAssignments && result.hclustAssignments.length > 0)
    push("hclust-assignments", "Cluster assignments", true);
  if (result.choosingK && result.choosingK.length > 0) push("choosing-k", "Choosing k", false);
  if (result.fitted && result.fitted.length > 0)
    push("fitted", "Fitted values and residuals", true, true);
  for (const c of result.derivedCurves ?? [])
    push(`derived-${c.label} — ${c.dataset}`, `${c.label} — ${c.dataset}`, true, true);
  if (result.parameterValues && result.parameterValues.length > 0)
    push("parameter-values", "Parameter values", false);
  if (result.generatedCurves && result.generatedCurves.curves.length > 0)
    push("generated-curves", "Generated curves", true, true);
  for (const col of result.baselineRemoved ?? [])
    push(`baseline-${col.column}`, `Baseline removed — ${col.column}`, true);
  if (result.columnMath) {
    const math = result.columnMath;
    const symbol = { subtract: "−", divide: "/", multiply: "×", add: "+" }[math.operation];
    push("column-math", `Column math — ${math.a} ${symbol} ${math.b}`, true);
  }
  for (const f of result.frequencyBins ?? [])
    push(
      `frequency-${f.column}`,
      result.frequencyBins!.length > 1 ? `Frequency distribution — ${f.column}` : "Frequency distribution",
      false,
    );
  for (const col of result.normalized ?? []) push(`normalized-${col.column}`, `Normalized — ${col.column}`, true);
  if (result.rocCurve && result.rocCurve.length > 0)
    push("roc", "Sensitivity and specificity at each threshold", true, true);
  if (result.groups.length > 0) push("descriptive-statistics", "Descriptive statistics", false);
  return tabs;
}

/** The tabs that start hidden: the curve-coordinate and residual ones. */
export function defaultHiddenTabIds(tabs: ResultTab[]): string[] {
  return tabs.filter((t) => t.hiddenByDefault).map((t) => t.id);
}

/** Hiding (or showing again) one tab: a pure toggle of the hidden list. */
export function toggleHiddenTab(hidden: string[], id: string): string[] {
  return hidden.includes(id) ? hidden.filter((h) => h !== id) : [...hidden, id];
}

/** The next tab index when cycling by `direction` (±1), wrapping around both ends. */
export function cycleTabIndex(index: number, count: number, direction: 1 | -1): number {
  if (count <= 0) return 0;
  return (index + direction + count) % count;
}

/** The rows of the Descriptive statistics analysis, in order. */
// prettier-ignore
const DESCRIPTIVE_ROWS: [string, (g: GroupDescriptives) => React.ReactNode][] = [
  ["N", (g) => g.n],
  ["Sum", (g) => num(g.sum)],
  ["Mean", (g) => num(g.mean)],
  ["SD", (g) => num(g.sd)],
  ["SEM", (g) => num(g.sem)],
  ["95% CI of mean", (g) => (g.ciLow == null && g.ciHigh == null ? "—" : `${num(g.ciLow)} to ${num(g.ciHigh)}`)],
  ["Coefficient of variation", (g) => (g.cv == null ? "—" : `${num(g.cv)}%`)],
  ["Geometric mean", (g) => num(g.geoMean)],
  ["Skewness", (g) => num(g.skewness)],
  ["Kurtosis", (g) => num(g.kurtosis)],
  ["Minimum", (g) => num(g.min)],
  ["25th percentile", (g) => num(g.q1)],
  ["Median", (g) => num(g.median)],
  ["75th percentile", (g) => num(g.q3)],
  ["Maximum", (g) => num(g.max)],
  ["Range", (g) => num(g.range)],
];
/** Those a table of summaries gives (no values: no order, no logarithms) —
 *  by label, not by position: the runner computes the 95% CI but never a
 *  Sum, so a positional slice would show an empty Sum row and hide the CI. */
const SUMMARY_ROWS = DESCRIPTIVE_ROWS.filter(([label]) =>
  ["N", "Mean", "SD", "SEM", "95% CI of mean"].includes(label),
);

/** `onCreateTable` (the analysis view wires it to the store) adds the
 *  extracted table to the project — without it (tests, static renders) the
 *  table is shown but the button is absent. `onCreateQQPlot` (seq 45
 *  follow-up) is the same pattern for the normality test: it opens a QQ
 *  plot of the tested data — Prism's normality-test-to-QQ-plot wiring, as a
 *  QQ-plot graph from the source table. `cellBackgrounds` /
 *  `onSetCellBackground` (seq 325) paint the results cells: without them
 *  the tables are read-only, as in tests. */
export function AnalysisResultsView({
  result,
  params,
  onCreateTable,
  onCreateQQPlot,
  cellBackgrounds,
  onSetCellBackground,
  checkInR,
}: {
  // A first-party result, or a plugin one (its `testType` is the namespaced
  // id string): the view renders both the same way — statistics, groups,
  // notes — and the per-test tables below only match first-party types.
  result: AnyAnalysisResult;
  /** The run's parameters (the node's stored choice), for the Copy-Methods
   *  sentence's paired/one-tailed/lognormal branches; absent in static
   *  renders (tests), where the sentence reads the result alone. */
  params?: AnalysisParams;
  onCreateTable?: (tableType: TableType, table: TableData) => void;
  /** Opens a QQ plot of the data this normality test ran on. */
  onCreateQQPlot?: () => void;
  /** The analysis node's painted results cells, by `"section|row|col"` address. */
  cellBackgrounds?: Record<string, CellBackgroundColor>;
  /** Paints (or clears, with null) one results cell. */
  onSetCellBackground?: (key: string, color: CellBackgroundColor | null) => void;
  /** Check-in-R (seq 941): the source table + params, for the panel that
   *  recomputes this result in R. Absent (tests, frozen/orphaned sheets,
   *  unsupported analyses): no panel. */
  checkInR?: { data: TableData; params?: unknown };
}) {
  const headlineP = headline(result.stats);
  // The P-value format (Preferences ▸ Results, bug 140): every P on this
  // page is written in it (`pValue` re-reads the preference on each render),
  // so a changed format re-renders the open results at once.
  const [, setPValueTick] = useState(0);
  useEffect(() => {
    const onPValue = () => setPValueTick((t) => t + 1);
    window.addEventListener(P_VALUE_FORMAT_CHANGED_EVENT, onPValue);
    window.addEventListener(P_VALUE_DIGITS_CHANGED_EVENT, onPValue);
    return () => {
      window.removeEventListener(P_VALUE_FORMAT_CHANGED_EVENT, onPValue);
      window.removeEventListener(P_VALUE_DIGITS_CHANGED_EVENT, onPValue);
    };
  }, []);
  // Computed from a table of summaries: each group's mean, SD and N, no median.
  const fromSummaries = result.groups.length > 0 && result.groups.every((g) => g.median == null);
  // Comparisons of means give their 95% CI (adjusted as their P is); ranks don't.
  // Correlations give theirs once the correlation engine emits them.
  const withCi = result.comparisons?.some((c) => c.low !== undefined) ?? false;
  // Multiple-t-tests flags each row significant or not (corrected P against
  // its threshold); other comparisons leave it unset, so the column only
  // appears when a row carries a flag.
  const withSignificant = result.comparisons?.some((c) => c.significant !== undefined) ?? false;
  // Multiple-t-tests carries each row's t and df (the rank tests have
  // neither) and its uncorrected P beside the corrected one — when a
  // correction was applied the table shows both P values, as Prism does.
  const withT = result.comparisons?.some((c) => c.t !== undefined) ?? false;
  const withDf = result.comparisons?.some((c) => c.df !== undefined) ?? false;
  const withAdjustedP =
    result.comparisonsQValues || (result.comparisons?.some((c) => c.rawP !== undefined && c.rawP !== c.p) ?? false);
  const withCorrCi = result.correlations?.some((c) => c.low !== undefined) ?? false;
  const showP = headlineP != null && !Number.isNaN(headlineP);
  const groups = result.groups;
  // The coefficient 95% CIs come from the nonlinear-fit runner — other
  // runners leave them undefined, so the "95% CI" column only fills then.
  // A Cox regression (plan 10) also carries a hazard ratio per coefficient —
  // its CI above is on the hazard-ratio scale.
  const showHr = (result.coefficients ?? []).some((c) => c.hazardRatio != null);
  // The denominator DF comes from the mixed-effects runner (seq 181) —
  // other runners leave it undefined, so the "DF" column only fills then.
  const showDf = (result.coefficients ?? []).some((c) => c.df != null);
  // Seq 387: the Dependency column, shown only when the run asked for it
  // (reportDependency) and at least one coefficient carries a value.
  const showDependency =
    result.showDependency === true && (result.coefficients ?? []).some((c) => c.dependency != null);
  const matrix = result.matrix;
  // Seq 344: a multi-table result shows one tab at a time. The tabs are
  // `resultTabs(result)`, in report order; the curve-coordinate and
  // residual tabs start hidden, and the Tabs checklist shows them again.
  // The active tab is the first visible one, until the user picks another.
  const tabs = resultTabs(result);
  const [hiddenTabIds, setHiddenTabIds] = useState<string[]>(() => defaultHiddenTabIds(tabs));
  const [tabsMenuOpen, setTabsMenuOpen] = useState(false);
  const [activeTabId, setActiveTabId] = useState<string | undefined>(undefined);
  const visibleTabs = tabs.filter((t) => !hiddenTabIds.includes(t.id));
  const activeTab = visibleTabs.find((t) => t.id === activeTabId) ?? visibleTabs[0];
  const multiTab = tabs.length > 1;
  /** Whether a non-table part of the result renders beside the active tab. */
  const show = (id: string) => !multiTab || activeTab?.id === id;
  const tabStripRef = useRef<HTMLDivElement>(null);
  /** Focus the tab button carrying this raw id — matched by dataset, never
   *  interpolated into a selector (a transformed column named `Dose "A"`
   *  makes an id no CSS string can quote). */
  const focusTab = (id: string) => {
    for (const el of tabStripRef.current?.querySelectorAll<HTMLElement>("[data-result-tab]") ?? []) {
      if (el.dataset.resultTab === id) {
        el.focus();
        return;
      }
    }
  };
  /** Select a tab and move keyboard focus to it, so selection and focus
   *  never diverge (a focused tab whose tabIndex just became -1 would be
   *  skipped by the next arrow press). */
  const showTab = (id: string) => {
    setActiveTabId(id);
    focusTab(id);
  };
  const cycleVisibleTab = (direction: 1 | -1) => {
    if (visibleTabs.length === 0) return;
    const index = visibleTabs.findIndex((t) => t.id === activeTab?.id);
    showTab(visibleTabs[cycleTabIndex(index < 0 ? 0 : index, visibleTabs.length, direction)]!.id);
  };
  const tabsChecklistId = useId().replace(/:/g, "");
  /** The cycling shortcuts, shared by the tab buttons and their Hide/Tabs
   *  siblings (so they work from wherever focus sits in the strip):
   *  Ctrl+Tab / Ctrl+Shift+Tab cycles the tabs on any platform; Cmd+[
   *  / Cmd+] does the same on macOS (Prism's Go to Results Tab). */
  const onTabCycleKeyDown = (e: React.KeyboardEvent) => {
    if (e.ctrlKey && e.key === "Tab") {
      e.preventDefault();
      cycleVisibleTab(e.shiftKey ? -1 : 1);
    } else if (e.metaKey && e.key === "[") {
      e.preventDefault();
      cycleVisibleTab(-1);
    } else if (e.metaKey && e.key === "]") {
      e.preventDefault();
      cycleVisibleTab(1);
    }
  };
  /** The tab buttons' keyboard: ←/→ move between tabs and show the one
   *  landed on (Home/End: the ends), plus the cycling shortcuts. */
  const onTabStripKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft" || e.key === "Home" || e.key === "End") {
      if (visibleTabs.length === 0) return;
      e.preventDefault();
      const index = visibleTabs.findIndex((t) => t.id === activeTab?.id);
      const next =
        e.key === "Home"
          ? 0
          : e.key === "End"
            ? visibleTabs.length - 1
            : cycleTabIndex(index < 0 ? 0 : index, visibleTabs.length, e.key === "ArrowRight" ? 1 : -1);
      showTab(visibleTabs[next]!.id);
    } else {
      onTabCycleKeyDown(e);
    }
  };

  return (
    <ResultsCellColors.Provider value={{ backgrounds: cellBackgrounds, onPick: onSetCellBackground }}>
      <ResultsTabVisibility.Provider value={{ multiTab, activeTabId: activeTab?.id }}>
      <div className="flex max-w-4xl flex-col gap-7 px-8 py-6 text-regular text-primary tabular-nums select-text">
        {result.analyzed && <AnalyzedView analyzed={result.analyzed} />}

      {(result.summary || showP) && (
        <section className="flex flex-col gap-2">
          {/* The toolbar names the analysis: no title here, only whether its own P value is
              significant, beside what it means. */}
          <h3 className="flex items-center gap-2.5 text-strong">
            In plain words
            {showP && (
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-small-strong",
                  isSignificant(headlineP) ? "bg-support-green/15 text-support-green" : "bg-control text-secondary",
                )}
              >
                {isSignificant(headlineP) ? `Significant ${pStars(headlineP)}` : "Not significant"}
              </span>
            )}
          </h3>
          {result.summary && <p className="max-w-prose">{result.summary}</p>}
        </section>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <CopyMarkdownButton result={result} params={params} />
        {checkInR?.data && (
          <CopyRScriptButton result={result} data={checkInR.data} params={params} />
        )}
      </div>

      <CopyMethods type={result.testType as AnalysisType} params={params} result={result as AnalysisResult} />

      {result.checks && <Checks checks={result.checks} />}

      {/* Seq 344: the tab strip — one tab per table, in report order. A
          green tab is a data grid (graphable), a red one a summary; each
          tab has its own hide (×) button, and the Tabs checklist lists
          every tab, hidden ones unchecked. Only the active tab's table
          renders, below. The equation stays visible above the strip: it
          describes the fit, not one table. */}
      {multiTab && result.equation && (
        <p className="break-words">
          <span className="text-secondary">Equation: </span>
          {result.equation}
        </p>
      )}
      {multiTab && (
        <div
          ref={tabStripRef}
          role="tablist"
          aria-label="Result tables"
          className="flex flex-wrap items-center gap-1.5"
        >
          {visibleTabs.map((t) => (
            <span key={t.id} className="inline-flex items-center">
              <button
                role="tab"
                data-result-tab={t.id}
                tabIndex={activeTab?.id === t.id ? 0 : -1}
                aria-selected={activeTab?.id === t.id}
                onKeyDown={onTabStripKeyDown}
                onClick={() => setActiveTabId(t.id)}
                className={cn(
                  "rounded-md border px-2.5 py-1 text-small-strong",
                  t.graphable
                    ? "result-tab-green border-support-green text-support-green"
                    : "result-tab-red border-support-red text-support-red",
                  activeTab?.id === t.id && "bg-control",
                )}
              >
                {t.title}
              </button>
              <button
                data-hide-tab={t.id}
                aria-label={`Hide tab ${t.title}`}
                title={`Hide tab ${t.title}`}
                onKeyDown={onTabCycleKeyDown}
                onClick={() => setHiddenTabIds(toggleHiddenTab(hiddenTabIds, t.id))}
                className="rounded px-1 text-small text-secondary hover:text-primary"
              >
                ×
              </button>
            </span>
          ))}
          <button
            data-tabs-menu
            aria-expanded={tabsMenuOpen}
            aria-controls={tabsChecklistId}
            onKeyDown={onTabCycleKeyDown}
            onClick={() => setTabsMenuOpen((open) => !open)}
            className="rounded-md border border-separator px-2.5 py-1 text-small-strong text-secondary"
          >
            Tabs
          </button>
        </div>
      )}
      {multiTab && (
        <div id={tabsChecklistId} hidden={!tabsMenuOpen} className="flex flex-col gap-1">
          {tabs.map((t) => (
            <label key={t.id} className="flex w-fit items-center gap-2 text-small">
              <input
                type="checkbox"
                data-tab-check={t.id}
                checked={!hiddenTabIds.includes(t.id)}
                onChange={() => setHiddenTabIds(toggleHiddenTab(hiddenTabIds, t.id))}
              />
              {t.title}
            </label>
          ))}
        </div>
      )}

      {result.normality && (
        <>
          <Table tab="normality"
            section="Normality"
            columns={[
              { label: "" },
              { label: "W", numeric: true },
              { label: "P value", numeric: true },
              { label: "Normal?" },
              { label: "W (log)", numeric: true },
              { label: "P value (log)", numeric: true },
              { label: "Lognormal?" },
            ]}
            rows={result.normality.map((r) => [
              r.group,
              num(r.w),
              r.p == null ? "—" : pValue(r.p),
              verdict(r.p),
              num(r.logW),
              r.logP == null ? "—" : pValue(r.logP),
              verdict(r.logP),
            ])}
          />
          {show("normality") && onCreateQQPlot && (
            <div>
              <Button variant="accent" onClick={onCreateQQPlot}>
                QQ plot
              </Button>
              <p className="mt-1 max-w-prose text-small text-secondary">
                See whether the tested values follow a normal distribution — a QQ plot of the same data, actual values
                against the values a Gaussian of their own mean and SD predicts.
              </p>
            </div>
          )}
        </>
      )}

      {result.fit && (
        <Table tab="best-fit"
          title="Best-fit values"
          columns={[{ label: "" }, ...result.fit.sets.map((s) => ({ label: s, numeric: true }))]}
          rows={result.fit.rows.map((row) => [
            <span className="text-secondary">{row.label}</span>,
            ...(row.ranges?.map(([low, high]) => (low == null && high == null ? "—" : `${num(low)} to ${num(high)}`)) ??
              row.values!.map((v) => (row.p ? <P p={v} /> : num(v)))),
          ])}
        />
      )}

      {result.curveOutliers && result.curveOutliers.length > 0 && (
        <Table tab="curve-outliers"
          title="Outliers (left out of the fit)"
          columns={[
            { label: "" },
            ...(result.fit && result.fit.sets.length > 1 ? [{ label: "Data set" }] : []),
            { label: "X", numeric: true },
            { label: "Y", numeric: true },
          ]}
          rows={result.curveOutliers.map((o) => [
            o.label,
            ...(result.fit && result.fit.sets.length > 1 ? [o.set] : []),
            num(o.x),
            num(o.y),
          ])}
        />
      )}

      {result.interpolated && result.interpolated.length > 0 && (
        <Table tab="interpolated"
          title="Interpolated values"
          columns={[
            { label: "" },
            { label: "Y", numeric: true },
            { label: "X", numeric: true },
            ...(result.interpolated[0].concentration !== undefined
              ? [{ label: "Concentration (10^X)", numeric: true }]
              : []),
            ...(result.interpolated.some((u) => u.low != null || u.high != null)
              ? [{ label: "95% CI of X", numeric: true }]
              : []),
            { label: "" },
          ]}
          rows={result.interpolated.map((u) => [
            u.label,
            num(u.y),
            num(u.x),
            ...(u.concentration !== undefined ? [num(u.concentration)] : []),
            ...(result.interpolated!.some((w) => w.low != null || w.high != null)
              ? [u.low == null && u.high == null ? "—" : `${num(u.low)} to ${num(u.high)}`]
              : []),
            <span className="text-secondary">{u.extrapolated ? "extrapolated" : ""}</span>,
          ])}
        />
      )}

      {result.transformed &&
        result.transformed.map((t) => (
          <Fragment key={t.column}>
          <Table tab={`transformed-${t.column}`}
            title={
              result.transformed!.length > 1
                ? `Transformed values — ${t.column}`
                : `Transformed values — ${t.label}(${t.column})`
            }
            columns={[
              { label: "Row" },
              { label: t.column, numeric: true },
              { label: `${t.label}(${t.column})`, numeric: true },
            ]}
            rows={t.original.flatMap((original, i) =>
              original == null
                ? []
                : [
                    [
                      String(i + 1),
                      num(original),
                      t.values[i] == null ? <span className="text-secondary">—</span> : num(t.values[i]),
                    ],
                  ],
            )}
          />
          {show(`transformed-${t.column}`) && onCreateTable && (
            <div>
              <Button variant="accent" onClick={() => {
                const m = materializeTransformed(t);
                onCreateTable(m.tableType, m.table);
              }}>
                Create table
              </Button>
            </div>
          )}
          </Fragment>
        ))}

      {/* The equation is its own wrapping block, not a row of the stats table:
          a long equation (the Operational model's is 183 chars) in a
          whitespace-nowrap table stretches the table past the window and
          pushes the right-aligned stats values off-screen (F-01). In a
          multi-tab result it renders above the strip instead (seq 344). */}
      {!multiTab && result.equation && (
        <p className="break-words">
          <span className="text-secondary">Equation: </span>
          {result.equation}
        </p>
      )}

      {result.stats.length > 0 && (
        <Table tab="statistics"
          section="Statistics"
          columns={[{ label: "" }, { label: "", numeric: true }]}
          rows={result.stats.map((s) => [
            <span className="text-secondary">{s.label}</span>,
            s.p ? <P p={s.value} /> : num(s.value),
          ])}
        />
      )}

      {result.effectSizes && result.effectSizes.length > 0 && (
        <Table tab="effect-sizes"
          title="Effect sizes"
          columns={[
            { label: "Effect" },
            { label: "Eta squared", numeric: true },
            { label: "Partial eta squared", numeric: true },
            { label: "Omega squared", numeric: true },
            { label: "Partial omega squared", numeric: true },
            { label: "Cohen's f", numeric: true },
            { label: "Partial eta squared 95% CI", numeric: true },
            { label: "Partial omega squared 95% CI", numeric: true },
            { label: "Omega squared 95% CI", numeric: true },
          ]}
          rows={result.effectSizes.map((e) => [
            e.effect,
            num(e.eta2),
            num(e.partialEta2),
            num(e.omega2),
            num(e.partialOmega2),
            num(e.cohensF),
            e.partialEta2Lo == null && e.partialEta2Hi == null
              ? "—"
              : `${num(e.partialEta2Lo)} to ${num(e.partialEta2Hi)}`,
            e.partialOmega2Lo == null && e.partialOmega2Hi == null
              ? "—"
              : `${num(e.partialOmega2Lo)} to ${num(e.partialOmega2Hi)}`,
            e.omega2Lo == null && e.omega2Hi == null
              ? "—"
              : `${num(e.omega2Lo)} to ${num(e.omega2Hi)}`,
          ])}
        />
      )}

      {result.transposed && (
        <>
        <Table tab="transposed"
          title="Transposed table"
          columns={result.transposed.columns.map((label, i) => ({ label, numeric: i > 0 }))}
          rows={result.transposed.rows.map((row) =>
            row.map((cell, j) =>
              j === 0 ? (
                cell
              ) : cell == null ? (
                <span className="text-secondary">—</span>
              ) : typeof cell === "number" ? (
                num(cell)
              ) : (
                cell
              ),
            ),
          )}
        />
        {show("transposed") && onCreateTable && (
          <div>
            <Button variant="accent" onClick={() => {
              const m = materializeTransposed(result.transposed!);
              onCreateTable(m.tableType, m.table);
            }}>
              Create table
            </Button>
          </div>
        )}
        </>
      )}

      {result.extracted && (
        <>
          <Table tab="extracted"
            title="Extracted table"
            columns={result.extracted.table.columns.map((label, i) => ({ label, numeric: i > 0 }))}
            rows={result.extracted.table.rows.map((row) =>
              row.map((cell, j) =>
                j === 0 ? (
                  (cell ?? "")
                ) : cell == null ? (
                  <span className="text-secondary">—</span>
                ) : (
                  cell
                ),
              ),
            )}
          />
          {show("extracted") && onCreateTable && (
            <div>
              <Button
                variant="accent"
                onClick={() => onCreateTable(result.extracted!.tableType, result.extracted!.table)}
              >
                Create table
              </Button>
            </div>
          )}
        </>
      )}

      {result.cleanedData && (
        <>
          <Table tab="cleaned-data"
            title="Cleaned data"
            columns={result.cleanedData.table.columns.map((label, i) => ({ label, numeric: i > 0 }))}
            rows={result.cleanedData.table.rows.map((row) =>
              row.map((cell, j) =>
                j === 0 ? (
                  (cell ?? "")
                ) : cell == null ? (
                  <span className="text-secondary">—</span>
                ) : (
                  cell
                ),
              ),
            )}
          />
          {show("cleaned-data") && onCreateTable && (
            <div>
              <Button variant="accent" onClick={() => onCreateTable("xy", result.cleanedData!.table)}>
                Create table
              </Button>
            </div>
          )}
        </>
      )}

      {result.comparisons && result.comparisons.length > 0 && (
        <Table tab="comparisons"
          title={result.comparisonsLabel ?? "Multiple comparisons"}
          columns={[
            { label: "Comparison" },
            { label: result.comparisonsEffect ?? "Difference", numeric: true },
            ...(withCi ? [{ label: "95% CI", numeric: true }] : []),
            ...(withT ? [{ label: "t", numeric: true }] : []),
            ...(withDf ? [{ label: "df", numeric: true }] : []),
            { label: "P value", numeric: true },
            ...(withAdjustedP ? [{ label: result.comparisonsQValues ? "q value" : "Adjusted P value", numeric: true }] : []),
            ...(withSignificant ? [{ label: result.comparisonsQValues ? "Discovery?" : "Significant?" }] : []),
          ]}
          rows={result.comparisons.map((c) => [
            c.group2 ? `${c.group1} vs. ${c.group2}` : c.group1,
            num(c.diff),
            ...(withCi ? [c.low == null && c.high == null ? "—" : `${num(c.low)} to ${num(c.high)}`] : []),
            ...(withT ? [num(c.t)] : []),
            ...(withDf ? [num(c.df)] : []),
            // The raw P, plain (no stars — a raw P below 0.05 is not
            // significant once corrected); the adjusted P carries the
            // significance styling. Without a correction the two are the
            // same value, so only one P column shows.
            withAdjustedP ? pValue(c.rawP) : <P p={c.p} />,
            ...(withAdjustedP ? [result.comparisonsQValues ? pValue(c.p) : <P p={c.p} />] : []),
            ...(withSignificant ? [c.significant === undefined ? "—" : c.significant ? "Yes" : "No"] : []),
          ])}
        />
      )}

      {matrix && (
        <>
          <Table tab="correlation-matrix"
            title={matrix.label ?? "Correlation matrix"}
            columns={[{ label: "" }, ...matrix.variables.map((v) => ({ label: v, numeric: true }))]}
            rows={matrix.variables.map((name, i) => [
              name,
              ...matrix.variables.map((_, j) =>
                i === j ? (
                  <span className="text-secondary">1</span>
                ) : (
                  <span className={cn(isSignificant(matrix.p[i]?.[j]) && "text-support-green")}>
                    {num(matrix.r[i]?.[j])}
                  </span>
                ),
              ),
            ])}
          />
          {show("correlation-matrix") && (
            <p className="-mt-5 text-small text-secondary">Green: a significant correlation (P &lt; 0.05).</p>
          )}
          <Table tab="p-values"
            title="P values"
            columns={[{ label: "" }, ...matrix.variables.map((v) => ({ label: v, numeric: true }))]}
            rows={matrix.variables.map((name, i) => [
              name,
              ...matrix.variables.map((_, j) =>
                i === j ? <span className="text-secondary">—</span> : <P p={matrix.p[i]?.[j]} />,
              ),
            ])}
          />
          {matrix.lo && matrix.hi && (
            <Table tab="correlation-cis"
              title="95% CIs of r"
              columns={[{ label: "" }, ...matrix.variables.map((v) => ({ label: v, numeric: true }))]}
              rows={matrix.variables.map((name, i) => [
                name,
                ...matrix.variables.map((_, j) =>
                  i === j || (matrix.lo![i]?.[j] == null && matrix.hi![i]?.[j] == null) ? (
                    <span className="text-secondary">—</span>
                  ) : (
                    `${num(matrix.lo![i]?.[j])} to ${num(matrix.hi![i]?.[j])}`
                  ),
                ),
              ])}
            />
          )}
        </>
      )}

      {result.correlations && result.correlations.length > 0 && (
        <Table tab="correlations"
          title="Correlations (X vs. each Y)"
          columns={[
            { label: "" },
            { label: "r", numeric: true },
            ...(withCorrCi ? [{ label: "95% CI", numeric: true }] : []),
            { label: "P value", numeric: true },
          ]}
          rows={result.correlations.map((c) => [
            c.variable,
            num(c.r),
            ...(withCorrCi
              ? [c.low == null && c.high == null ? "—" : `${num(c.low)} to ${num(c.high)}`]
              : []),
            <P p={c.p} />,
          ])}
        />
      )}

      {result.areas && result.areas.length > 0 && (
        <Table tab="areas"
          title="Area under the curve"
          columns={[{ label: "" }, { label: "Area", numeric: true }, { label: "N", numeric: true }]}
          rows={result.areas.map((a) => [a.variable, num(a.area), a.n])}
        />
      )}

      {result.convertedColumns &&
        result.convertedColumns.map((c) => (
          <Fragment key={c.column}>
          <Table tab={`converted-${c.column}`}
            title={`Converted concentrations — ${c.column} (${c.fromUnit} → ${c.toUnit})`}
            columns={[
              { label: "Row", numeric: true },
              { label: `Original (${c.fromUnit})`, numeric: true },
              { label: `Converted (${c.toUnit})`, numeric: true },
            ]}
            rows={c.values.map((v) => [v.row, num(v.original), num(v.converted)])}
          />
          {show(`converted-${c.column}`) && onCreateTable && (
            <div>
              <Button variant="accent" onClick={() => {
                const m = materializeConverted(c);
                onCreateTable(m.tableType, m.table);
              }}>
                Create table
              </Button>
            </div>
          )}
          </Fragment>
        ))}

      {result.prunedRows && (
        <>
          {[
            { title: "Kept rows", rows: result.prunedRows.kept },
            ...(result.prunedRows.pruned.length > 0
              ? [{ title: "Pruned rows", rows: result.prunedRows.pruned }]
              : []),
          ].map(({ title, rows }) => {
            const hasX = rows.some((r) => r.x !== undefined);
            return (
              <Table tab={title === "Kept rows" ? "kept-rows" : "pruned-rows"}
                key={title}
                title={title}
                columns={[
                  { label: "Row" },
                  ...(hasX ? [{ label: "X", numeric: true }] : []),
                  ...result.prunedRows!.columns.map((c) => ({ label: c, numeric: true })),
                ]}
                rows={rows.map((r) => [
                  r.row,
                  ...(hasX ? [num(r.x)] : []),
                  ...r.values.map((v) => num(v)),
                ])}
              />
            );
          })}
        </>
      )}

      {result.gofCategories && result.gofCategories.length > 0 && (
        <Table tab="gof"
          title="Observed vs. expected counts"
          columns={[
            { label: "Category" },
            { label: "Observed", numeric: true },
            { label: "Expected", numeric: true },
            { label: "(O − E)² / E", numeric: true },
          ]}
          rows={result.gofCategories.map((r) => [
            r.category,
            num(r.observed),
            num(r.expected),
            num(r.contribution),
          ])}
        />
      )}

      {result.fractionsOfTotal?.map((col) => {
        const hasX = col.rows.some((r) => r.x !== undefined);
        const hasCI = col.rows.some((r) => r.ciLow != null && r.ciHigh != null);
        // Seq 344: the all-three-totals grid shows all three fractions
        // side by side — one combined grid per column, not three tables.
        // A zero total blanks only that total's fraction, never the row.
        const all = col.totalBy === "all";
        const unit = col.format === "percent" ? "Percent" : "Fraction";
        return (
          <Fragment key={col.column}>
          <Table
            tab={`fraction-${col.column}`}
            title={fractionTabTitle(col)}
            columns={[
              { label: "Row" },
              ...(hasX ? [{ label: "X", numeric: true }] : []),
              { label: "Original", numeric: true },
              ...(all
                ? [
                    { label: "Column total", numeric: true },
                    { label: `${unit} of column total`, numeric: true },
                    { label: "Row total", numeric: true },
                    { label: `${unit} of row total`, numeric: true },
                    { label: "Grand total", numeric: true },
                    { label: `${unit} of grand total`, numeric: true },
                  ]
                : [
                    { label: "Total", numeric: true },
                    { label: col.format === "percent" ? "Percent of total" : "Fraction of total", numeric: true },
                    ...(hasCI ? [{ label: "95% CI of proportion", numeric: true }] : []),
                  ]),
            ]}
            rows={col.rows.map((r) => [
              r.row,
              ...(hasX ? [num(r.x)] : []),
              num(r.original),
              ...(all
                ? [num(r.total), num(r.value), num(r.rowTotal), num(r.rowValue), num(r.grandTotal), num(r.grandValue)]
                : [
                    num(r.total),
                    num(r.value),
                    ...(hasCI
                      ? [r.ciLow == null || r.ciHigh == null ? "—" : `${num(r.ciLow)} to ${num(r.ciHigh)}`]
                      : []),
                  ]),
            ])}
          />
          {show(`fraction-${col.column}`) && onCreateTable && (
            <div>
              <Button variant="accent" onClick={() => {
                const m = materializeFractionsOfTotal(col);
                onCreateTable(m.tableType, m.table);
              }}>
                Create table
              </Button>
            </div>
          )}
          </Fragment>
        );
      })}

      {result.rowMeans && result.rowMeans.length > 0 && (
        <Table tab="row-means"
          title="Row means and totals"
          columns={[
            { label: "Row" },
            ...(result.rowMeans.some((r) => r.x !== undefined) ? [{ label: "X", numeric: true }] : []),
            ...(result.rowMeans.some((r) => r.column !== undefined) ? [{ label: "Data set" }] : []),
            { label: "N", numeric: true },
            { label: "Total", numeric: true },
            { label: "Mean", numeric: true },
            { label: "SD", numeric: true },
            { label: "SEM", numeric: true },
            { label: "95% CI of mean", numeric: true },
            { label: "%CV", numeric: true },
            { label: "Median", numeric: true },
            { label: "25th percentile", numeric: true },
            { label: "75th percentile", numeric: true },
            { label: "Minimum", numeric: true },
            { label: "Maximum", numeric: true },
            { label: "10th percentile", numeric: true },
            { label: "90th percentile", numeric: true },
            { label: "Geometric mean", numeric: true },
            { label: "Geometric SD", numeric: true },
            { label: "95% CI of geometric mean", numeric: true },
          ]}
          rows={result.rowMeans.map((r) => [
            r.row,
            ...(result.rowMeans!.some((w) => w.x !== undefined) ? [num(r.x)] : []),
            ...(result.rowMeans!.some((w) => w.column !== undefined) ? [r.column ?? "—"] : []),
            r.n,
            num(r.total),
            num(r.mean),
            num(r.sd),
            num(r.sem),
            r.ciLow == null && r.ciHigh == null ? "—" : `${num(r.ciLow)} to ${num(r.ciHigh)}`,
            r.cv == null ? "—" : `${num(r.cv)}%`,
            num(r.median),
            num(r.q1),
            num(r.q3),
            num(r.min),
            num(r.max),
            num(r.p10),
            num(r.p90),
            num(r.geoMean),
            num(r.geoSd),
            r.geoCiLow == null && r.geoCiHigh == null ? "—" : `${num(r.geoCiLow)} to ${num(r.geoCiHigh)}`,
          ])}
        />
      )}

      {result.outlierGroups?.[0]?.grubbs && (
        <Table tab="outliers-by-column"
          title="Outliers by column"
          columns={[
            { label: "" },
            { label: "Points", numeric: true },
            { label: "Farthest value", numeric: true },
            { label: "G", numeric: true },
            { label: "P value", numeric: true },
          ]}
          rows={result.outlierGroups.map((g) => [
            g.group,
            g.points,
            num(g.grubbs?.extreme),
            num(g.grubbs?.g),
            <P p={g.grubbs?.p} />,
          ])}
        />
      )}

      {result.outlierGroups && result.outlierGroups.length > 0 && !result.outlierGroups[0].grubbs && (
        <Table tab="outliers-by-column"
          title="Outliers by column"
          columns={[
            { label: "" },
            { label: "Points", numeric: true },
            { label: "Outliers", numeric: true },
            { label: "%", numeric: true },
            {
              label: result.outlierGroups.some((g) => g.mean != null) ? "Mean (outliers removed)" : "Robust mean",
              numeric: true,
            },
          ]}
          rows={result.outlierGroups.map((g) => [
            g.group,
            g.points,
            g.outliers,
            num(g.percent),
            num(g.mean ?? g.robustMean),
          ])}
        />
      )}

      {result.pValueRows && result.pValueRows.length > 0 && (
        <Table tab="p-values-stack"
          title="Stack of P values"
          columns={[
            { label: "" },
            { label: "Rank", numeric: true },
            { label: "P value", numeric: true },
            { label: result.pValueAdjustedLabel ?? "Adjusted P value", numeric: true },
            { label: result.pValueFlagLabel ?? "Significant" },
          ]}
          rows={result.pValueRows.map((r) => [
            r.label,
            r.rank,
            <P p={r.p} />,
            r.adjusted == null ? "—" : <P p={r.adjusted} />,
            r.flagged ? "Yes" : "—",
          ])}
        />
      )}

      {result.survivalGroups && result.survivalGroups.length > 0 && (
        <Table tab="survival"
          title="Survival by group"
          columns={[
            { label: "" },
            { label: "Subjects", numeric: true },
            { label: "Events", numeric: true },
            { label: "Median survival", numeric: true },
            { label: "95% CI of median", numeric: true },
          ]}
          rows={result.survivalGroups.map((g) => [
            g.group,
            g.subjects,
            g.events,
            g.median == null ? "Undefined" : num(g.median),
            `${g.low == null ? "—" : num(g.low)} to ${g.high == null ? "—" : num(g.high)}`,
          ])}
        />
      )}

      {result.hazardRatios && result.hazardRatios.length > 0 && (
        <Table tab="hazard-ratios"
          title="Hazard ratios"
          columns={[
            { label: "" },
            { label: "Hazard ratio", numeric: true },
            { label: "95% CI", numeric: true },
            { label: "P value", numeric: true },
          ]}
          rows={result.hazardRatios.map((h) => [
            h.comparison,
            num(h.ratio),
            `${num(h.low)} to ${num(h.high)}`,
            <P p={h.p} />,
          ])}
        />
      )}

      {result.coefficients && result.coefficients.length > 0 && (
        <Table tab="coefficients"
          title="Coefficients"
          columns={[
            { label: "" },
            { label: "Estimate", numeric: true },
            { label: "Std. error", numeric: true },
            { label: result.statisticLabel ?? "t", numeric: true },
            ...(showDf ? [{ label: "DF", numeric: true }] : []),
            { label: "P value", numeric: true },
            { label: "95% CI", numeric: true },
            ...(showHr ? [{ label: "Hazard ratio", numeric: true }] : []),
            ...(showDependency ? [{ label: "Dependency", numeric: true }] : []),
          ]}
          rows={result.coefficients.map((c) => [
            // Prism's wording for the Hill slope (4PL and allosteric) — kept
            // for stored results predating the dedup rename.
            c.term === "HillSlope" ? "Hill slope" : c.term,
            // Seq 323: an unstable parameter's best-fit value shows
            // "Unstable" and its CI "Very wide" (Prism's display); the
            // numeric estimate stays on the result (the overlays draw the
            // curve from it), and its t/P are meaningless, so they show "—".
            // Seq 387: an ambiguous one's value and SE are preceded by ~
            // (Prism does the same) and its CI is "Very wide".
            c.unstable ? "Unstable" : c.ambiguous ? `~${num(c.estimate)}` : num(c.estimate),
            c.unstable ? "Unstable" : c.ambiguous ? `~${num(c.stdError)}` : num(c.stdError),
            c.unstable ? "—" : num(c.t),
            ...(showDf ? [num(c.df)] : []),
            <P p={c.unstable ? null : c.p} />,
            c.unstable ? "Very wide" : c.ambiguous ? "Very wide" : c.low == null && c.high == null ? "—" : `${num(c.low)} to ${num(c.high)}`,
            ...(showHr ? [num(c.hazardRatio)] : []),
            ...(showDependency ? [num(c.dependency)] : []),
          ])}
        />
      )}

      {result.vif && result.vif.length > 0 && (
        <Table tab="vif"
          title="Multicollinearity"
          columns={[{ label: "" }, { label: "VIF", numeric: true }]}
          rows={result.vif.map((row) => [row.term, num(row.vif)])}
        />
      )}

      {result.anovaTable && result.anovaTable.length > 0 && (
        <Table tab="anova"
          title="ANOVA"
          columns={[
            { label: "Source" },
            { label: "DF", numeric: true },
            { label: "Sum of squares", numeric: true },
            { label: "Mean square", numeric: true },
            { label: "F", numeric: true },
            { label: "P value", numeric: true },
          ]}
          rows={result.anovaTable.map((row) => [
            row.source,
            num(row.df),
            num(row.ss),
            num(row.ms),
            num(row.f),
            <P p={row.p} />,
          ])}
        />
      )}

      {result.covariance && result.covariance.variables.length > 0 && (
        <Table tab="covariance"
          title="Covariance matrix"
          columns={[{ label: "" }, ...result.covariance.variables.map((v) => ({ label: v, numeric: true }))]}
          rows={(result.covariance?.variables ?? []).map((name, i) => [
            name,
            ...(result.covariance?.values[i]?.map((value) => num(value)) ?? []),
          ])}
        />
      )}

      {result.residualDiagnostics && (
        <Table tab="residual-diagnostics"
          title="Residual diagnostics"
          columns={[
            { label: "Test" },
            { label: "Statistic", numeric: true },
            { label: "P value", numeric: true },
          ]}
          rows={[
            ["Durbin–Watson", num(result.residualDiagnostics.durbinWatson), "—"],
            [
              "Shapiro–Wilk",
              num(result.residualDiagnostics.shapiroWilk.statistic),
              <P p={result.residualDiagnostics.shapiroWilk.p} />,
            ],
            [
              "D'Agostino–Pearson",
              num(result.residualDiagnostics.dagostinoPearson.statistic),
              <P p={result.residualDiagnostics.dagostinoPearson.p} />,
            ],
            [
              "Anderson–Darling",
              num(result.residualDiagnostics.andersonDarling.statistic),
              <P p={result.residualDiagnostics.andersonDarling.p} />,
            ],
            [
              "Kolmogorov–Smirnov",
              num(result.residualDiagnostics.kolmogorovSmirnov.statistic),
              <P p={result.residualDiagnostics.kolmogorovSmirnov.p} />,
            ],
            [
              "Spearman (|residual| vs fitted)",
              num(result.residualDiagnostics.heteroscedasticity.rho),
              <P p={result.residualDiagnostics.heteroscedasticity.p} />,
            ],
          ]}
        />
      )}

      {result.residuals && result.residuals.length > 0 && (
        <Table tab="residuals"
          title="Residuals"
          columns={[
            { label: "Row", numeric: true },
            { label: "Observed", numeric: true },
            { label: "Fitted", numeric: true },
            { label: "Residual", numeric: true },
            { label: "Standardized residual", numeric: true },
            { label: "Leverage", numeric: true },
            { label: "Cook's distance", numeric: true },
          ]}
          rows={result.residuals.map((r) => [
            r.row,
            num(r.observed),
            num(r.fitted),
            num(r.residual),
            num(r.standardized),
            num(r.leverage),
            num(r.cooks),
          ])}
        />
      )}

      {result.varianceComponents && result.varianceComponents.length > 0 && (
        <Table tab="variance-components"
          title="Variance components"
          columns={[
            { label: "Group" },
            { label: "Component" },
            { label: "Variance", numeric: true },
            { label: "SD", numeric: true },
          ]}
          rows={result.varianceComponents.map((v) => [v.group, v.component, num(v.variance), num(v.sd)])}
        />
      )}

      {result.pcaVariance && result.pcaVariance.length > 0 && (
        <Table tab="pca-variance"
          title="Variance explained"
          columns={[
            { label: "Component" },
            { label: "SD", numeric: true },
            { label: "Eigenvalue", numeric: true },
            { label: "Proportion of variance", numeric: true },
            { label: "Cumulative proportion", numeric: true },
          ]}
          rows={result.pcaVariance.map((v) => [
            v.component,
            num(v.sd),
            num(v.eigenvalue),
            num(v.proportion),
            num(v.cumulative),
          ])}
        />
      )}

      {result.pcaLoadings && result.pcaLoadings.length > 0 && (
        <Table tab="pca-loadings"
          title="Loadings"
          columns={[
            { label: "Variable" },
            ...(result.pcaVariance ?? []).map((v) => ({ label: v.component, numeric: true })),
          ]}
          rows={result.pcaLoadings.map((row) => [row.variable, ...row.loadings.map((l) => num(l))])}
        />
      )}

      {result.pcaScores && result.pcaScores.length > 0 && (
        <Table tab="pca-scores"
          title="Scores"
          columns={[
            { label: "Row" },
            ...(result.pcaVariance ?? []).map((v) => ({ label: v.component, numeric: true })),
          ]}
          rows={result.pcaScores.map((row) => [row.row, ...row.scores.map((s) => num(s))])}
        />
      )}

      {result.kmeansClusters && result.kmeansClusters.length > 0 && (
        <Table tab="kmeans-clusters"
          title="Clusters"
          columns={[
            { label: "Cluster" },
            ...groups.map((g) => ({ label: g.name, numeric: true })),
            { label: "n", numeric: true },
            { label: "Within-cluster SS", numeric: true },
          ]}
          rows={result.kmeansClusters.map((row) => [
            row.cluster,
            ...row.centre.map((c) => num(c)),
            row.n,
            num(row.withinSs),
          ])}
        />
      )}

      {result.kmeansAssignments && result.kmeansAssignments.length > 0 && (
        <Table tab="kmeans-assignments"
          title="Cluster assignments"
          columns={[{ label: "Row" }, { label: "Cluster", numeric: true }]}
          rows={result.kmeansAssignments.map((row) => [row.row, row.cluster])}
        />
      )}

      {result.kmeansConsensusRecommendations && result.kmeansConsensusRecommendations.length > 0 && (
        <Table tab="kmeans-consensus-recommendations"
          title="Optimal number of clusters — consensus of 17 indices"
          columns={[
            { label: "Index" },
            { label: "Recommended k", numeric: true },
            { label: "Index value", numeric: true },
            { label: "Note" },
          ]}
          rows={result.kmeansConsensusRecommendations.map((row) => [
            KMEANS_CONSENSUS_LABELS[row.index],
            row.recommendedK ?? "—",
            num(row.value),
            row.recommendedK === null ? (row.note ?? "") : "",
          ])}
        />
      )}

      {result.kmeansConsensus && result.kmeansConsensus.length > 0 && (
        <Table tab="kmeans-consensus"
          title="Consensus index values by k"
          columns={[
            { label: "k", numeric: true },
            { label: "Within-cluster SS", numeric: true },
            { label: "Ball–Hall", numeric: true },
            { label: "C", numeric: true },
            { label: "Calinski–Harabasz", numeric: true },
            { label: "Davies–Bouldin", numeric: true },
            { label: "Dunn", numeric: true },
            { label: "Frey", numeric: true },
            { label: "Gamma", numeric: true },
            { label: "Gap", numeric: true },
            { label: "Gap SE", numeric: true },
            { label: "GPlus", numeric: true },
            { label: "Hartigan", numeric: true },
            { label: "Krzanowski–Lai", numeric: true },
            { label: "McClain–Rao", numeric: true },
            { label: "Point-Biserial", numeric: true },
            { label: "Ratkowsky", numeric: true },
            { label: "Silhouette", numeric: true },
            { label: "Tau", numeric: true },
            { label: "TraceW", numeric: true },
          ]}
          rows={result.kmeansConsensus.map((row) => [
            row.k,
            num(row.withinSs),
            num(row.ballHall),
            num(row.cIndex),
            num(row.calinskiHarabasz),
            num(row.daviesBouldin),
            num(row.dunn),
            num(row.frey),
            num(row.gamma),
            num(row.gap),
            num(row.gapSe),
            num(row.gplus),
            num(row.hartigan),
            num(row.krzanowskiLai),
            num(row.mcclainRao),
            num(row.pointBiserial),
            num(row.ratkowsky),
            num(row.silhouette),
            num(row.tau),
            num(row.traceW),
          ])}
        />
      )}

      {result.hclustClusters && result.hclustClusters.length > 0 && (
        <Table tab="hclust-clusters"
          title="Clusters"
          columns={[
            { label: "Cluster" },
            ...groups.map((g) => ({ label: g.name, numeric: true })),
            { label: "n", numeric: true },
            { label: "Within-cluster SS", numeric: true },
          ]}
          rows={result.hclustClusters.map((row) => [
            row.cluster,
            ...row.centroid.map((c) => num(c)),
            row.n,
            num(row.withinSs),
          ])}
        />
      )}

      {result.hclustAssignments && result.hclustAssignments.length > 0 && (
        <Table tab="hclust-assignments"
          title="Cluster assignments"
          columns={[{ label: "Row" }, { label: "Cluster", numeric: true }]}
          rows={result.hclustAssignments.map((row) => [row.row, row.cluster])}
        />
      )}

      {result.choosingK && result.choosingK.length > 0 && (
        <Table tab="choosing-k"
          title="Choosing k"
          columns={[
            { label: "k", numeric: true },
            { label: "Within-cluster SS", numeric: true },
            { label: "Average silhouette width", numeric: true },
            { label: "Gap statistic", numeric: true },
            { label: "Gap SE", numeric: true },
          ]}
          rows={result.choosingK.map((row) => [
            row.k,
            num(row.withinSs),
            num(row.avgSilhouette),
            num(row.gap),
            num(row.gapSe),
          ])}
        />
      )}

      {result.fitted && result.fitted.length > 0 && (
        <Table tab="fitted"
          title="Fitted values and residuals"
          columns={[
            { label: "X", numeric: true },
            { label: "Observed Y", numeric: true },
            { label: "Fitted Y", numeric: true },
            { label: "Residual", numeric: true },
          ]}
          rows={result.fitted.map((p) => [
            num(p.x),
            num(p.observed),
            num(p.y),
            p.observed == null ? "—" : num(p.observed - p.y),
          ])}
        />
      )}

      {result.derivedCurves?.map((c) => (
        <Table tab={`derived-${c.label} — ${c.dataset}`}
          key={`${c.label} — ${c.dataset}`}
          title={`${c.label} — ${c.dataset}`}
          columns={[
            { label: "X", numeric: true },
            { label: c.label, numeric: true },
          ]}
          rows={c.x.map((x, i) => [num(x), num(c.y[i])])}
        />
      ))}

      {result.parameterValues && result.parameterValues.length > 0 && (
        <Table tab="parameter-values"
          title="Parameter values"
          columns={[
            { label: "Curve" },
            ...result.parameterValues[0].values.map((v) => ({ label: v.name, numeric: true })),
          ]}
          rows={result.parameterValues.map((c) => [c.label, ...c.values.map((v) => num(v.value))])}
        />
      )}

      {result.generatedCurves && result.generatedCurves.curves.length > 0 && (
        <Table tab="generated-curves"
          title="Generated curves"
          columns={[
            { label: "X", numeric: true },
            ...result.generatedCurves.curves.flatMap((c) => [
              { label: c.label, numeric: true },
              ...(c.extra ? [{ label: c.extra.label, numeric: true }] : []),
            ]),
          ]}
          rows={result.generatedCurves.x.map((x, i) => [
            num(x),
            ...result.generatedCurves!.curves.flatMap((c) => [
              c.y[i] == null ? <span className="text-secondary">—</span> : num(c.y[i]),
              ...(c.extra ? [c.extra.y[i] == null ? <span className="text-secondary">—</span> : num(c.extra.y[i])] : []),
            ]),
          ])}
        />
      )}

      {result.baselineRemoved?.map((col) => {
        const hasX = col.rows.some((r) => r.x !== undefined);
        return (
          <Fragment key={col.column}>
          <Table tab={`baseline-${col.column}`}
            title={`Baseline removed — ${col.column}`}
            columns={[
              { label: "Row" },
              ...(hasX ? [{ label: "X", numeric: true }] : []),
              { label: "Original", numeric: true },
              { label: "Baseline", numeric: true },
              { label: "Baseline removed", numeric: true },
            ]}
            rows={col.rows.map((r) => [
              r.row,
              ...(hasX ? [num(r.x)] : []),
              num(r.original),
              num(r.baseline),
              num(r.subtracted),
            ])}
          />
          {show(`baseline-${col.column}`) && onCreateTable && (
            <div>
              <Button variant="accent" onClick={() => {
                const m = materializeBaselineRemoved(col);
                onCreateTable(m.tableType, m.table);
              }}>
                Create table
              </Button>
            </div>
          )}
          </Fragment>
        );
      })}

      {result.columnMath &&
        (() => {
          const math = result.columnMath!;
          const symbol = { subtract: "−", divide: "/", multiply: "×", add: "+" }[math.operation];
          const label = `${math.a} ${symbol} ${math.b}`;
          const hasX = math.rows.some((r) => r.x !== undefined);
          return (
            <>
            <Table tab="column-math"
              title={`Column math — ${label}`}
              columns={[
                { label: "Row" },
                ...(hasX ? [{ label: "X", numeric: true }] : []),
                { label: math.a, numeric: true },
                { label: math.b, numeric: true },
                { label, numeric: true },
              ]}
              rows={math.rows.map((r) => [
                r.row,
                ...(hasX ? [num(r.x)] : []),
                num(r.a),
                num(r.b),
                num(r.result),
              ])}
            />
          {show("column-math") && onCreateTable && (
            <div>
              <Button variant="accent" onClick={() => {
                const m = materializeColumnMath(math);
                onCreateTable(m.tableType, m.table);
              }}>
                Create table
              </Button>
            </div>
          )}
            </>
          );
        })()}

      {result.frequencyBins &&
        result.frequencyBins.map((f) => (
          <Table tab={`frequency-${f.column}`}
            key={f.column}
            title={result.frequencyBins!.length > 1 ? `Frequency distribution — ${f.column}` : "Frequency distribution"}
            columns={[
              { label: "Bin" },
              { label: "Count", numeric: true },
              { label: "Relative frequency", numeric: true },
              { label: "Cumulative count", numeric: true },
              { label: "Cumulative frequency", numeric: true },
            ]}
            rows={f.bins.map((b) => [
              b.bin,
              b.count,
              num(b.relativeFrequency),
              b.cumulativeCount,
              num(b.cumulativeFrequency),
            ])}
          />
        ))}

      {result.normalized?.map((col) => {
        const hasX = col.rows.some((r) => r.x !== undefined);
        const zeroToHundred = col.hundred !== undefined;
        return (
          <Fragment key={col.column}>
          <Table tab={`normalized-${col.column}`}
            title={`Normalized — ${col.column}`}
            columns={[
              { label: "Row" },
              ...(hasX ? [{ label: "X", numeric: true }] : []),
              { label: "Original", numeric: true },
              ...(zeroToHundred
                ? [
                    { label: "0% reference", numeric: true },
                    { label: "100% reference", numeric: true },
                  ]
                : [{ label: "100% reference", numeric: true }]),
              { label: col.asPercent ? "Normalized (%)" : "Normalized (fraction)", numeric: true },
            ]}
            rows={col.rows.map((r) => [
              r.row,
              ...(hasX ? [num(r.x)] : []),
              num(r.original),
              ...(zeroToHundred ? [num(col.reference), num(col.hundred)] : [num(col.reference)]),
              num(r.normalized),
            ])}
          />
          {show(`normalized-${col.column}`) && onCreateTable && (
            <div>
              <Button variant="accent" onClick={() => {
                const m = materializeNormalized(col);
                onCreateTable(m.tableType, m.table);
              }}>
                Create table
              </Button>
            </div>
          )}
          </Fragment>
        );
      })}

      {result.rocCurve && result.rocCurve.length > 0 && (
        <Table tab="roc"
          title="Sensitivity and specificity at each threshold"
          columns={[
            { label: "Threshold", numeric: true },
            { label: "Sensitivity", numeric: true },
            { label: "Specificity", numeric: true },
            { label: "Youden's J", numeric: true },
          ]}
          rows={result.rocCurve.map((p) => [
            num(p.threshold),
            num(p.sensitivity),
            num(p.specificity),
            num(p.sensitivity + p.specificity - 1),
          ])}
        />
      )}

      {groups.length > 0 &&
        (result.testType === "descriptive-statistics" ? (
          // The full summary: one column per data set, one row per statistic.
          <Table tab="descriptive-statistics"
            title="Descriptive statistics"
            columns={[{ label: "" }, ...groups.map((g) => ({ label: g.name, numeric: true }))]}
            rows={(fromSummaries ? SUMMARY_ROWS : DESCRIPTIVE_ROWS).map(([label, of]) => [label, ...groups.map(of)])}
          />
        ) : (
          <Table tab="descriptive-statistics"
            title="Descriptive statistics"
            columns={[
              { label: "" },
              { label: "Mean", numeric: true },
              { label: "SD", numeric: true },
              { label: "SEM", numeric: true },
              ...(fromSummaries ? [] : [{ label: "Median", numeric: true }]),
              { label: "N", numeric: true },
            ]}
            rows={groups.map((g) => [
              g.name,
              num(g.mean),
              num(g.sd),
              num(g.sem),
              ...(fromSummaries ? [] : [num(g.median)]),
              g.n,
            ])}
          />
        ))}

      {checkInR && isCheckInRTestType(result.testType) && (
        <CheckInRPanel result={result as AnalysisResult} data={checkInR.data} params={checkInR.params} />
      )}

      {result.notes && <p className="max-w-prose text-small text-secondary">{result.notes}</p>}
      </div>
      </ResultsTabVisibility.Provider>
    </ResultsCellColors.Provider>
  );
}
