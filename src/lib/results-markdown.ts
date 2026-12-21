// Pure Markdown formatter for analysis results (one-click "Copy Markdown").
// Keeps numbers formatted consistently with the results view and escapes
// GFM table cell delimiters (`|`) and newlines so pasted tables render cleanly.
import type { AnalysisResult } from "../stats/types";
import { num, pValue } from "./format";

export function mdCell(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "number") return num(value); // num maps NaN to — and ±Infinity to ∞/−∞ (sweep 156)
  // Backslashes first (CodeQL): "\|" must not become an escaped
  // backslash followed by a live table delimiter.
  // Sweep 158: "[x](url)", "**x**", "<b>x</b>" in a name are text,
  // not a link/emphasis/HTML, wherever mdCell lands (headings,
  // parents, columns, cells).
  return (
    String(value)
      .replace(/\r?\n/g, " ")
      .replace(/\\/g, "\\\\")
      .replace(/\|/g, "\\|")
      .replace(/([*_`[\]<>])/g, "\\$1")
      .trim() || "—"
  );
}

function mdP(value: number | null | undefined): string {
  return pValue(value); // pValue maps null/NaN to — and ±Infinity to ∞/−∞
}

export function mdTable(headers: string[], rows: string[][]): string[] {
  if (!rows.length) return [];
  const head = `| ${headers.map(mdCell).join(" | ")} |`;
  const sep = `| ${headers.map(() => "---").join(" | ")} |`;
  const body = rows.map((row) => `| ${row.map(mdCell).join(" | ")} |`);
  return [head, sep, ...body];
}

export interface AnalysisMarkdownOptions {
  /** Optional manuscript Methods sentence (e.g. from `methodsSentence`). */
  methods?: string;
}

/** Format an `AnalysisResult` as GitHub-Flavored Markdown for reports, PRs, or lab notebooks. */
export function formatAnalysisMarkdown(
  title: string,
  result: AnalysisResult,
  options: AnalysisMarkdownOptions = {},
): string {
  const heading = title.trim() || result.subtitle || result.testType;
  const sections: string[] = [`# ${mdCell(heading)}`]; // sweep 158: title is text, not Markdown

  if (result.subtitle && result.subtitle !== heading) {
    sections.push(`_${mdCell(result.subtitle)}_`);
  }
  if (result.summary?.trim()) {
    sections.push(`**Summary:** ${result.summary.trim()}`);
  }
  if (result.equation?.trim()) {
    sections.push(`**Equation:** \`${result.equation.trim()}\``);
  }
  if (options.methods?.trim()) {
    sections.push(["## Methods", "", options.methods.trim()].join("\n"));
  }
  // Sweep 157: carry the "Data analyzed" section the results view
  // shows first (sets with counts, how they are read, detail, and what
  // was left out) instead of silently dropping it from the copy.
  if (result.analyzed) {
    const clean = (v: string) =>
      v
        .replace(/\r?\n/g, " ")
        .replace(/\\/g, "\\\\")
        .replace(/\|/g, "\\|")
        .replace(/([*_`[\]<>])/g, "\\$1")
        .trim();
    const { sets, how, detail, left } = result.analyzed;
    const tag = (s: (typeof sets)[number]) =>
      clean(s.name) + (s.n != null ? ` (n = ${s.n})` : "");
    const joined =
      how === "control" && sets.length > 1
        ? `${tag(sets[0])} vs. each of ${sets.slice(1).map(tag).join(", ")}`
        : sets.map(tag).join(how === "vs" ? " vs. " : how === "paired" ? " \u2192 " : ", ");
    const lines = ["## Data analyzed", "", joined + (detail ? ` \u2014 ${clean(detail)}` : "")];
    if (left?.length > 0) lines.push("", `Not included: ${left.map(clean).join(", ")}`);
    sections.push(lines.join("\n"));
  }
  if (result.stats.length > 0) {
    const rows = result.stats.map((s) => [s.label, s.p ? mdP(s.value) : mdCell(s.value)]);
    sections.push(["## Summary Statistics", "", ...mdTable(["Metric", "Value"], rows)].join("\n"));
  }
  if (result.anovaTable && result.anovaTable.length > 0) {
    const rows = result.anovaTable.map((r) => [
      r.source,
      mdCell(r.df),
      mdCell(r.ss),
      mdCell(r.ms),
      mdCell(r.f),
      mdP(r.p),
    ]);
    sections.push(["## ANOVA Table", "", ...mdTable(["Source", "df", "SS", "MS", "F", "P value"], rows)].join("\n"));
  }
  if (result.coefficients && result.coefficients.length > 0) {
    const statLabel = result.statisticLabel ?? "t";
    // Sweep 156: mirror the results view (seq 323/387) — an unstable
    // parameter shows "Unstable"/"Very wide" with t/P as —, an ambiguous
    // one is ~-prefixed with a "Very wide" CI; never paste the raw
    // numeric estimate the app itself flags as undetermined.
    // CodeRabbit #460: a Cox coefficient's estimate is the log hazard but
    // its CI bounds are on the hazard-ratio scale — name the scale, and
    // carry the hazard ratio itself like the results view does.
    const showHr = result.coefficients.some((c) => c.hazardRatio != null);
    // Sweep 157: mirror the results view's DF / Dependency columns and
    // their predicates (analysis-results-view.tsx showDf /
    // showDependency) and column order — DF after the statistic,
    // Dependency last — instead of silently dropping them.
    const showDf = result.coefficients.some((c) => c.df != null);
    const showDependency =
      result.showDependency === true && result.coefficients.some((c) => c.dependency != null);
    const rows = result.coefficients.map((c) => [
      c.term,
      c.unstable ? "Unstable" : c.ambiguous ? `~${num(c.estimate)}` : mdCell(c.estimate),
      c.unstable ? "Unstable" : c.ambiguous ? `~${num(c.stdError)}` : mdCell(c.stdError),
      c.unstable ? "—" : mdCell(c.t),
      ...(showDf ? [mdCell(c.df)] : []),
      c.unstable ? "—" : mdP(c.p),
      c.unstable || c.ambiguous
        ? "Very wide"
        : c.low == null && c.high == null
          ? "—"
          : `${num(c.low)} to ${num(c.high)}`,
      ...(showHr ? [c.unstable ? "—" : mdCell(c.hazardRatio)] : []),
      ...(showDependency ? [mdCell(c.dependency)] : []),
    ]);
    const headers = [
      "Term",
      showHr ? "Estimate (log hazard)" : "Estimate",
      "Std. Error",
      statLabel,
      ...(showDf ? ["DF"] : []),
      "P value",
      showHr ? "95% CI (hazard ratio)" : "95% CI",
      ...(showHr ? ["Hazard ratio"] : []),
      ...(showDependency ? ["Dependency"] : []),
    ];
    sections.push(["## Coefficients", "", ...mdTable(headers, rows)].join("\n"));
  }
  if (result.comparisons && result.comparisons.length > 0) {
    const effectHeader = result.comparisonsEffect ?? "Diff";
    const pHeader = result.comparisonsQValues ? "q value" : "Adjusted P";
    const hasCi = result.comparisons.some((c) => c.low !== undefined || c.high !== undefined);
    const headers = hasCi ? ["Comparison", effectHeader, "95% CI", pHeader] : ["Comparison", effectHeader, pHeader];
    const rows = result.comparisons.map((c) => {
      const pair = `${c.group1} vs. ${c.group2}`;
      if (hasCi) {
        const ci = c.low != null && c.high != null ? `[${mdCell(c.low)}, ${mdCell(c.high)}]` : "—";
        return [pair, mdCell(c.diff), ci, mdP(c.p)];
      }
      return [pair, mdCell(c.diff), mdP(c.p)];
    });
    const label = result.comparisonsLabel?.trim() || "Multiple Comparisons";
    sections.push([`## ${label}`, "", ...mdTable(headers, rows)].join("\n"));
  }
  if (result.groups.length > 0) {
    // Sweep 157: carry the descriptive extras the results view shows
    // (95% CI of mean, %CV, geometric mean, min/max, quartiles, and the
    // rest of DESCRIPTIVE_ROWS) as columns whenever any group carries
    // them, instead of silently dropping them from the copy. Groups
    // without extras keep the original six-column table.
    const extras: [string, (g: (typeof result.groups)[number]) => string, (g: (typeof result.groups)[number]) => boolean][] = [
      ["Sum", (g) => mdCell(g.sum), (g) => g.sum != null],
      [
        "95% CI of mean",
        (g) => (g.ciLow == null && g.ciHigh == null ? "—" : `${num(g.ciLow)} to ${num(g.ciHigh)}`),
        (g) => g.ciLow != null || g.ciHigh != null,
      ],
      ["%CV", (g) => mdCell(g.cv), (g) => g.cv != null],
      ["Geometric mean", (g) => mdCell(g.geoMean), (g) => g.geoMean != null],
      ["Skewness", (g) => mdCell(g.skewness), (g) => g.skewness != null],
      ["Kurtosis", (g) => mdCell(g.kurtosis), (g) => g.kurtosis != null],
      ["Minimum", (g) => mdCell(g.min), (g) => g.min != null],
      ["25th percentile", (g) => mdCell(g.q1), (g) => g.q1 != null],
      ["75th percentile", (g) => mdCell(g.q3), (g) => g.q3 != null],
      ["Maximum", (g) => mdCell(g.max), (g) => g.max != null],
      ["Range", (g) => mdCell(g.range), (g) => g.range != null],
    ];
    const shownExtras = extras.filter(([, , present]) => result.groups.some(present));
    const rows = result.groups.map((g) => [
      g.name,
      String(g.n),
      mdCell(g.mean),
      mdCell(g.sd),
      mdCell(g.sem),
      mdCell(g.median),
      ...shownExtras.map(([, cell]) => cell(g)),
    ]);
    sections.push(
      [
        "## Group Descriptives",
        "",
        ...mdTable(
          ["Group", "N", "Mean", "SD", "SEM", "Median", ...shownExtras.map(([label]) => label)],
          rows,
        ),
      ].join("\n"),
    );
  }
  if (result.checks && result.checks.length > 0) {
    const items = result.checks.map((c) => {
      const status = c.ok ? "Pass" : "Warning";
      return `- **${status}:** ${c.text.replace(/\r?\n/g, " ").trim()}`;
    });
    sections.push(["## Assumption Checks", "", ...items].join("\n"));
  }
  if (result.notes?.trim()) {
    sections.push(["## Notes", "", result.notes.trim()].join("\n"));
  }
  // Sweep 156: never silently omit the result's other tables — name the
  // ones this copy does not include so a pasted report can't pass as the
  // whole result (correlation matrix, PCA, best-fit values, …).
  const omitted: [unknown, string][] = [
    [result.normality, "normality"],
    [result.matrix, "correlation matrix"],
    [result.effectSizes, "effect sizes"],
    [result.vif, "multicollinearity (VIF)"],
    [result.covariance, "covariance matrix"],
    [result.residuals, "residuals"],
    [result.residualDiagnostics, "residual diagnostics"],
    [result.fit, "best-fit values"],
    [result.interpolated, "interpolated unknowns"],
    [result.varianceComponents, "variance components"],
    [result.correlations, "correlations"],
    [result.areas, "areas under curve"],
    [result.gofCategories, "goodness-of-fit categories"],
    [result.survivalGroups, "survival groups"],
    [result.hazardRatios, "hazard ratios"],
    [result.rocCurve, "ROC curve"],
    [result.pcaVariance, "PCA variance"],
    [result.pcaLoadings, "PCA loadings"],
    [result.pcaScores, "PCA scores"],
    [result.kmeansClusters, "K-means clusters"],
    [result.kmeansAssignments, "K-means assignments"],
    [result.hclustClusters, "hierarchical clusters"],
    [result.hclustAssignments, "hierarchical assignments"],
    [result.choosingK, "choosing K"],
    [result.frequencyBins, "frequency distribution"],
    [result.curveOutliers, "curve outliers"],
    [result.fractionsOfTotal, "fractions of total"],
    [result.rowMeans, "row means"],
    [result.outlierGroups, "outlier groups"],
    [result.fitted, "fitted values"],
    [result.normalized, "normalized values"],
    [result.transformed, "transformed values"],
    [result.transposed, "transposed table"],
    [result.extracted, "extracted table"],
    [result.cleanedData, "cleaned data"],
    [result.convertedColumns, "converted columns"],
    [result.prunedRows, "pruned rows"],
    [result.baselineRemoved, "baseline-removed values"],
    [result.columnMath, "column math"],
    [result.pValueRows, "stack of P values"],
    [result.kmeansConsensus, "K-means consensus"],
    [result.kmeansConsensusRecommendations, "K-means consensus recommendations"],
    [result.hclustDendrogram, "hierarchical dendrogram"],
    [result.derivedCurves, "derived curves"],
    [result.generatedCurves, "generated curves"],
    [result.parameterValues, "parameter values"],
    [result.monteCarlo, "Monte Carlo"],
    [result.difference, "difference"],
  ];
  const missing = omitted
    .filter(([v]) => v != null && (!Array.isArray(v) || v.length > 0))
    .map(([, label]) => label);
  if (missing.length > 0) {
    sections.push(`_Additional result tables in Titer are not included in this copy: ${missing.join(", ")}._`);
  }
  return sections.join("\n\n") + "\n";
}
