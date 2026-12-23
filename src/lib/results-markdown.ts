// Pure Markdown formatter for analysis results (one-click "Copy Markdown").
// Keeps numbers formatted consistently with the results view and escapes
// GFM table cell delimiters (`|`) and newlines so pasted tables render cleanly.
import type { AnalysisResult } from "../stats/types";
import { num, pValue } from "./format";

/** Inline-escape generated prose (sweep 160): the mdCell character
 *  set, but no trim and no "—" empty substitution — a Methods or
 *  Assumption Checks sentence interpolating dataset/group names is
 *  text, not Markdown, and its "[95% CI]" brackets render the same
 *  escaped. Backslashes first (CodeQL): "\|" must not become an
 *  escaped backslash followed by a live table delimiter. */
export function inlineEscape(value: string): string {
  return value
    .replace(/\r\n|[\r\n]/g, " ") // sweep 159: a lone \r is a line ending too
    .replace(/\\/g, "\\\\")
    .replace(/\|/g, "\\|")
    // Sweep 158/159/161: "[x](url)", "**x**", "<b>x</b>",
    // ~strikethrough~, &entities; and $inline math$ in a name are
    // text, not Markdown/HTML/math.
    .replace(/([*_`[\]<>~&$])/g, "\\$1");
}

export function mdCell(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "number") return num(value); // num maps NaN to — and ±Infinity to ∞/−∞ (sweep 156)
  return inlineEscape(String(value)).trim() || "—";
}

/** Inline-escape a note/summary line (sweep 160/161): "[x](url)",
 *  "<img>", "`code`", "~~gone~~", "&" and "$math$" are the user's
 *  text, not live markup — but the note markers **bold**, *italic*
 *  and __underline__ (note-format.ts) stay live, so * and _ are not
 *  escaped. A character already backslash-escaped (odd run of
 *  backslashes) is left alone, so pre-escaped text never doubles. */
function noteInlineEscape(line: string): string {
  return line.replace(/([<>[\]`~&$])/g, (ch, _group, offset: number, whole: string) => {
    let slashes = 0;
    for (let i = offset - 1; i >= 0 && whole[i] === "\\"; i--) slashes++;
    return slashes % 2 === 1 ? ch : `\\${ch}`;
  });
}

/** Leading indent in columns, tabs expanding to the next multiple
 *  of 4 (sweep 160): " \t# Head" is 4 columns — an indented code
 *  block — even though it is neither 4 spaces nor a leading tab. */
function indentColumns(line: string): number {
  let col = 0;
  for (const ch of line) {
    if (ch === " ") col++;
    else if (ch === "\t") col += 4 - (col % 4);
    else break;
  }
  return col;
}

/** Text inside a code span (equation, id, type): a backtick or a
 *  CR/LF in a hand-edited value must not break out of the span
 *  (sweep 159; the codeId pattern). */
export function codeSpanText(value: string): string {
  return value.replace(/[`\r\n]/g, "'");
}

/** Escape a note's leading Markdown structure (sweep 157): a note line
 *  starting "# …", "> …" or "- …" is the user's text, not a heading,
 *  quote or list in the report. Applied per line; the backslash renders
 *  as the literal character. Shared by the project report (sweep 159)
 *  so summary/notes escape identically everywhere. */
export function escapeNoteText(text: string): string {
  return text
    .split(/\r\n|\r|\n/) // sweep 159: a lone \r is a line ending too
    .map((rawLine) => {
      // Sweep 158/160: indented code (4+ columns, tabs expanded to
      // the next multiple of 4) is structure too; a note line is
      // the user's text. Dedent to three spaces — a backslash
      // inside an indented code block stays literal — then escape
      // the remainder's own structure (recursion inline-escapes it).
      if (indentColumns(rawLine) >= 4) {
        const rest = rawLine.replace(/^\s+/, "");
        return rest ? `   ${escapeNoteText(rest)}` : rawLine;
      }
      // Sweep 160: inline markup first, so a leading "<", "[",
      // "`" or "~" (HTML block, link/footnote reference definition,
      // fence) is already escaped and the structural checks below
      // cannot double-escape it.
      const line = noteInlineEscape(rawLine);
      // Thematic breaks (***) / (___) and GFM table lines too.
      if (/^\s*(?:(?:\*\s*){3,}|(?:_\s*){3,}|\|)/.test(line)) {
        return line.replace(/^(\s*)(.)/, "$1\\$2");
      }
      // Sweep 159: a pipe-less GFM table delimiter row ("---|---",
      // ":-- | --:") turns the line above it into a table header,
      // and a setext underline of any length ("=", "==", "--" —
      // the old patterns needed 3+) turns the line above into a
      // heading. (Link/footnote reference definitions, HTML blocks
      // and fences need no check here: noteInlineEscape above
      // already escaped their leading "[", "<", "`" and "~".)
      if (/^\s*:?-+:?(?:\s*\|\s*:?-+:?)+\s*\|?\s*$/.test(line)) {
        return line.replace(/^(\s*)(.)/, "$1\\$2");
      }
      if (/^\s*(?:=+|-+)\s*$/.test(line)) {
        return line.replace(/^(\s*)(.)/, "$1\\$2");
      }
      if (/^\s*(?:#{1,6}(?:\s|$)|>|[-*+](?:\s|$))/.test(line)) {
        return line.replace(/^(\s*)([#>+\-*])/, "$1\\$2");
      }
      // Sweep 160: a bare ordered marker ("1.", "1)" with no
      // trailing space) is an empty list item. (A leading "$$"
      // math block needs no check here: noteInlineEscape above
      // already escaped every "$", sweep 161.)
      if (/^\s*\d+[.)](?:\s|$)/.test(line)) {
        return line.replace(/^(\s*\d+)([.)])/, "$1\\$2");
      }
      if (/^\s*\$\$/.test(line)) {
        return line.replace(/^(\s*)\$\$/, "$1\\$\\$");
      }
      return line;
    })
    .join("\n");
}

function mdP(value: number | null | undefined): string {
  return pValue(value); // pValue maps null/NaN to — and ±Infinity to ∞/−∞
}

/** Sweep 162: a hand-edited cached result can carry a string where
 *  a table field is typed number (the loader admits string stat
 *  values). mdTable owns cell escaping, so a string must reach it
 *  raw — pre-escaping with mdCell double-escapes ("\\\$5" renders
 *  with a visible backslash), and running it through num/pValue
 *  mangles it ("Infinity" reads as ∞). Numeric formatting is
 *  unchanged: numbers still format here, strings pass through. */
function rawCell(value: unknown): string {
  return typeof value === "string" ? value : mdCell(value);
}

function rawP(value: unknown): string {
  return typeof value === "string" ? value : mdP(value as number | null | undefined);
}

function rawNum(value: unknown): string {
  return typeof value === "string" ? value : num(value as number | null | undefined);
}

/** Sweep 163: a hand-edited cached result can carry a blank string
 *  where a field is typed number — blank counts as absent, not
 *  present, so it adds no column/header and no composite (" to ",
 *  "[, ]", a bare "~"). */
function present(value: unknown): boolean {
  return value != null && !(typeof value === "string" && value.trim() === "");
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
    // Sweep 159/160: summary/notes are text, not report structure
    // or inline markup (conclusion names ride in via q()); the
    // note markers **bold**/*italic*/__underline__ stay live.
    sections.push(`**Summary:** ${escapeNoteText(result.summary.trim())}`);
  }
  if (result.equation?.trim()) {
    sections.push(`**Equation:** \`${codeSpanText(result.equation.trim())}\``);
  }
  if (options.methods?.trim()) {
    // Sweep 160: the Methods sentence interpolates raw dataset/
    // group names — inline-escape it like mdCell (its "[95% CI]"
    // renders the same), then escape any leading structure the
    // sentence itself starts with.
    sections.push(
      ["## Methods", "", escapeNoteText(inlineEscape(options.methods.trim()))].join("\n"),
    );
  }
  // Sweep 157: carry the "Data analyzed" section the results view
  // shows first (sets with counts, how they are read, detail, and what
  // was left out) instead of silently dropping it from the copy.
  if (result.analyzed) {
    const clean = (v: string) => inlineEscape(v).trim(); // sweep 159/160: same set as mdCell
    const { sets, how, detail, left } = result.analyzed;
    const tag = (s: (typeof sets)[number]) =>
      clean(s.name) + (s.n != null ? ` (n = ${s.n})` : "");
    const joined =
      how === "control" && sets.length > 1
        ? `${tag(sets[0])} vs. each of ${sets.slice(1).map(tag).join(", ")}`
        : sets.map(tag).join(how === "vs" ? " vs. " : how === "paired" ? " \u2192 " : ", ");
    // Sweep 161: the joined line stands alone as a paragraph, so a
    // set name like "# Head" or "1. Foo" is leading structure, not
    // just inline text — escape it like the Methods sentence above
    // (clean() already inline-escaped the names/detail).
    const lines = [
      "## Data analyzed",
      "",
      escapeNoteText(joined + (detail ? ` \u2014 ${clean(detail)}` : "")),
    ];
    if (left?.length > 0) lines.push("", `Not included: ${left.map(clean).join(", ")}`);
    sections.push(lines.join("\n"));
  }
  if (result.stats.length > 0) {
    // CodeRabbit #495 / sweep 162: mdTable owns cell escaping — a
    // raw string value ("$5") must reach it unescaped or it
    // double-escapes, p-flagged or not.
    const rows = result.stats.map((s) => [s.label, s.p ? rawP(s.value) : rawCell(s.value)]);
    sections.push(["## Summary Statistics", "", ...mdTable(["Metric", "Value"], rows)].join("\n"));
  }
  if (result.anovaTable && result.anovaTable.length > 0) {
    const rows = result.anovaTable.map((r) => [
      r.source,
      rawCell(r.df),
      rawCell(r.ss),
      rawCell(r.ms),
      rawCell(r.f),
      rawP(r.p),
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
    const showHr = result.coefficients.some((c) => present(c.hazardRatio));
    // Sweep 157: mirror the results view's DF / Dependency columns and
    // their predicates (analysis-results-view.tsx showDf /
    // showDependency) and column order — DF after the statistic,
    // Dependency last — instead of silently dropping them.
    const showDf = result.coefficients.some((c) => present(c.df));
    const showDependency =
      result.showDependency === true && result.coefficients.some((c) => present(c.dependency));
    const rows = result.coefficients.map((c) => [
      c.term,
      c.unstable
        ? "Unstable"
        : c.ambiguous
          ? present(c.estimate)
            ? `~${rawNum(c.estimate)}`
            : "—"
          : rawCell(c.estimate),
      c.unstable
        ? "Unstable"
        : c.ambiguous
          ? present(c.stdError)
            ? `~${rawNum(c.stdError)}`
            : "—"
          : rawCell(c.stdError),
      c.unstable ? "—" : rawCell(c.t),
      ...(showDf ? [rawCell(c.df)] : []),
      c.unstable ? "—" : rawP(c.p),
      c.unstable || c.ambiguous
        ? "Very wide"
        : present(c.low) && present(c.high)
          ? `${rawNum(c.low)} to ${rawNum(c.high)}`
          : "—",
      ...(showHr ? [c.unstable ? "—" : rawCell(c.hazardRatio)] : []),
      ...(showDependency ? [rawCell(c.dependency)] : []),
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
    const hasCi = result.comparisons.some((c) => present(c.low) || present(c.high));
    const headers = hasCi ? ["Comparison", effectHeader, "95% CI", pHeader] : ["Comparison", effectHeader, pHeader];
    const rows = result.comparisons.map((c) => {
      const pair = `${c.group1} vs. ${c.group2}`;
      if (hasCi) {
        const ci =
          present(c.low) && present(c.high) ? `[${rawCell(c.low)}, ${rawCell(c.high)}]` : "—";
        return [pair, rawCell(c.diff), ci, rawP(c.p)];
      }
      return [pair, rawCell(c.diff), rawP(c.p)];
    });
    const label = result.comparisonsLabel?.trim() || "Multiple Comparisons";
    sections.push([`## ${mdCell(label)}`, "", ...mdTable(headers, rows)].join("\n")); // sweep 159: label is text
  }
  if (result.groups.length > 0) {
    // Sweep 157: carry the descriptive extras the results view shows
    // (95% CI of mean, %CV, geometric mean, min/max, quartiles, and the
    // rest of DESCRIPTIVE_ROWS) as columns whenever any group carries
    // them, instead of silently dropping them from the copy. Groups
    // without extras keep the original six-column table.
    const extras: [string, (g: (typeof result.groups)[number]) => string, (g: (typeof result.groups)[number]) => boolean][] = [
      ["Sum", (g) => rawCell(g.sum), (g) => present(g.sum)],
      [
        "95% CI of mean",
        (g) =>
          present(g.ciLow) && present(g.ciHigh) ? `${rawNum(g.ciLow)} to ${rawNum(g.ciHigh)}` : "—",
        (g) => present(g.ciLow) || present(g.ciHigh),
      ],
      ["%CV", (g) => rawCell(g.cv), (g) => present(g.cv)],
      ["Geometric mean", (g) => rawCell(g.geoMean), (g) => present(g.geoMean)],
      ["Skewness", (g) => rawCell(g.skewness), (g) => present(g.skewness)],
      ["Kurtosis", (g) => rawCell(g.kurtosis), (g) => present(g.kurtosis)],
      ["Minimum", (g) => rawCell(g.min), (g) => present(g.min)],
      ["25th percentile", (g) => rawCell(g.q1), (g) => present(g.q1)],
      ["75th percentile", (g) => rawCell(g.q3), (g) => present(g.q3)],
      ["Maximum", (g) => rawCell(g.max), (g) => present(g.max)],
      ["Range", (g) => rawCell(g.range), (g) => present(g.range)],
    ];
    const shownExtras = extras.filter(([, , present]) => result.groups.some(present));
    const rows = result.groups.map((g) => [
      g.name,
      String(g.n),
      rawCell(g.mean),
      rawCell(g.sd),
      rawCell(g.sem),
      rawCell(g.median),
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
      // Sweep 160: check text interpolates raw group names.
      return `- **${status}:** ${inlineEscape(c.text).trim()}`;
    });
    sections.push(["## Assumption Checks", "", ...items].join("\n"));
  }
  if (result.notes?.trim()) {
    sections.push(["## Notes", "", escapeNoteText(result.notes.trim())].join("\n"));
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
    [result.curve, "fitted curve"], // sweep 161: was missing from the omitted list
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
