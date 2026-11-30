// The AI Chat panel's one optional attachment (Plane seq 462): a
// read-only snapshot of the active analysis result summary. Built from
// the result data with the same formatters the results view uses, so the
// values match what the user sees — but only the visible summary: the
// method, the data analyzed, the plain-words summary, the checks, and
// the Statistics rows. The per-part tables (comparisons, descriptives,
// coefficients, fit, normality, transformed, extracted) are full tables
// and stay out, as do source cells, file paths, project metadata, and
// hidden results. The exact text is previewed in the panel before the
// user includes it, and the payload carries exactly that text.

import { ANALYSES } from "../stats";
import { isSignificant, num, pStars, pValue } from "./format";
import { parsePluginAnalysisId, resolveAnalysis } from "../plugins/registry";
import type { ProjectNode } from "../store/types";
import type { AnalysisResult } from "../stats/types";

/** A plugin result carries its namespaced id as `testType` but otherwise
 *  shares the first-party shape (the results view renders both the same
 *  way). */
type AnyAnalysisResult = AnalysisResult | (Omit<AnalysisResult, "testType"> & { testType: string });

export interface ResultSnapshot {
  /** The analysis node's id, so the panel can drop the attachment when
   *  the active analysis changes. */
  analysisId: string;
  label: string;
  text: string;
}

function resultLabel(result: AnyAnalysisResult): string {
  if (parsePluginAnalysisId(result.testType) !== null) {
    return resolveAnalysis(result.testType)?.label ?? result.testType;
  }
  return ANALYSES[result.testType as AnalysisResult["testType"]]?.label ?? result.testType;
}

/** The snapshot text for an analysis node, or null when it has no
 *  computed result to summarize. */
export function buildResultSnapshot(node: ProjectNode): ResultSnapshot | null {
  const result = node.cachedResult as AnyAnalysisResult | undefined;
  if (!result || !result.stats) return null;
  const label = resultLabel(result);
  const subtitle = result.subtitle ? ` — ${result.subtitle}` : "";
  const lines: string[] = [`${label}${subtitle}`];

  if (result.analyzed) {
    const { sets, how, detail, left } = result.analyzed;
    const tag = (s: { name: string; n?: number }) => (s.n != null ? `${s.name} (n = ${s.n})` : s.name);
    const between = how === "vs" ? " vs. " : how === "paired" ? " → " : null;
    let analyzed: string;
    if (how === "control" && sets.length > 1) {
      analyzed = `${tag(sets[0])} vs. each of ${sets.slice(1).map(tag).join(", ")}`;
    } else {
      analyzed = sets.map((s, i) => (i > 0 && between ? `${between}${tag(s)}` : tag(s))).join("");
    }
    if (detail) analyzed += ` (${detail})`;
    lines.push(`Data analyzed: ${analyzed}`);
    if (left.length > 0) lines.push(`Not included: ${left.join(", ")}`);
  }

  if (result.summary) {
    lines.push(`In plain words: ${result.summary}`);
  }

  const pRow = result.stats.find((row) => row.p === true && row.value != null);
  if (pRow?.value != null) {
    lines.push(
      `Significance: ${isSignificant(pRow.value) ? "Significant" : "Not significant"} (P = ${pValue(pRow.value)}, ${pStars(pRow.value)})`,
    );
  }

  if (result.checks && result.checks.length > 0) {
    lines.push("Checks:");
    for (const check of result.checks) {
      lines.push(`${check.ok ? "✓" : "⚠"} ${check.text}`);
    }
  }

  lines.push("Statistics:");
  for (const row of result.stats) {
    const value = row.value == null ? "—" : row.p === true ? `${pValue(row.value)} (${pStars(row.value)})` : num(row.value);
    lines.push(`${row.label}: ${value}`);
  }

  return { analysisId: node.id, label, text: lines.join("\n") };
}
