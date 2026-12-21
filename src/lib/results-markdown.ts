// Pure Markdown formatter for analysis results (one-click "Copy Markdown").
// Keeps numbers formatted consistently with the results view and escapes
// GFM table cell delimiters (`|`) and newlines so pasted tables render cleanly.
import type { AnalysisResult } from "../stats/types";
import { num, pValue } from "./format";

export function mdCell(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "number") return Number.isFinite(value) ? num(value) : String(value);
  return String(value).replace(/\r?\n/g, " ").replace(/\|/g, "\\|").trim() || "—";
}

function mdP(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return pValue(value);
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
  const sections: string[] = [`# ${heading.replace(/\r?\n/g, " ")}`];

  if (result.subtitle && result.subtitle !== heading) {
    sections.push(`_${result.subtitle.replace(/\r?\n/g, " ")}_`);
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
    const rows = result.coefficients.map((c) => [
      c.term,
      mdCell(c.estimate),
      mdCell(c.stdError),
      mdCell(c.t),
      mdP(c.p),
    ]);
    sections.push(
      ["## Coefficients", "", ...mdTable(["Term", "Estimate", "Std. Error", statLabel, "P value"], rows)].join("\n"),
    );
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
    const rows = result.groups.map((g) => [
      g.name,
      String(g.n),
      mdCell(g.mean),
      mdCell(g.sd),
      mdCell(g.sem),
      mdCell(g.median),
    ]);
    sections.push(
      ["## Group Descriptives", "", ...mdTable(["Group", "N", "Mean", "SD", "SEM", "Median"], rows)].join("\n"),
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
  return sections.join("\n\n") + "\n";
}
