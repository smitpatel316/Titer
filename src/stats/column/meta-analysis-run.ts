// Meta-analysis as a first-class analysis (post-2.23.0 wiring of the
// pure engine in meta-analysis.ts): a Column table whose first chosen
// column holds each study's effect size and whose second holds its
// standard error; row titles name the studies. Fixed-effects,
// DerSimonian-Laird and REML pooling with Cochran's Q, I², tau², a
// prediction interval and Egger's asymmetry test.
import type { AnalysisOutcome, Column, MetaAnalysisParams, StatRow } from "../types";
import { runMetaAnalysis, type MetaStudy } from "./meta-analysis";


// Pure-TS descriptives: these engines need no R, so the analysis must
// not boot webR just to describe its input columns.
const describePure = (cols: Column[]) =>
  cols.map((c) => {
    const v = c.values;
    const n = v.length;
    const mean = n ? v.reduce((a, b) => a + b, 0) / n : null;
    const sd = n > 1 && mean != null ? Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)) : null;
    const sorted = [...v].sort((a, b) => a - b);
    const median = n ? (n % 2 ? sorted[(n - 1) / 2]! : (sorted[n / 2 - 1]! + sorted[n / 2]!) / 2) : null;
    return { name: c.name, mean, sd, sem: sd != null ? sd / Math.sqrt(n) : null, median, n, sum: v.reduce((a, b) => a + b, 0) };
  });

const row = (label: string, value: number | null, p = false): StatRow =>
  p ? { label, value, p: true } : { label, value };

export async function runMetaAnalysisAnalysis(
  columns: Column[],
  params: MetaAnalysisParams = {},
  rowTitles: (string | null)[] = [],
): Promise<AnalysisOutcome> {
  const [effectCol, seCol] = columns;
  if (!effectCol || !seCol) {
    return { error: "Meta-analysis needs two columns: each study's effect size and its standard error." };
  }
  const studies: MetaStudy[] = [];
  const n = Math.max(effectCol.byRow.length, seCol.byRow.length);
  for (let i = 0; i < n; i++) {
    const effect = effectCol.byRow[i];
    const se = seCol.byRow[i];
    if (effect == null && se == null) continue;
    const name = rowTitles[i]?.trim() || `Study ${studies.length + 1}`;
    if (effect == null || se == null) {
      return { error: `Study "${name}" needs both an effect size and a standard error (one is blank).` };
    }
    studies.push({ name, effect, se });
  }
  const method = params.method ?? "reml";
  if (method !== "fixed" && method !== "dl" && method !== "reml") {
    return { error: `Unknown meta-analysis method "${String(method)}" — use "fixed", "dl" or "reml".` };
  }
  const r = runMetaAnalysis(studies, { method });
  if ("error" in r) return r;
  const methodLabel =
    method === "fixed" ? "fixed-effects" : method === "dl" ? "DerSimonian-Laird random-effects" : "REML random-effects";
  const stats: StatRow[] = [
    row("Pooled effect", r.estimate),
    row("Pooled effect SE", r.se),
    row("Pooled effect 95% CI lower", r.ciLow),
    row("Pooled effect 95% CI upper", r.ciHigh),
    row("z", r.z),
    row("P value (pooled effect)", r.pValue, true),
    row("Studies (k)", r.k),
    row("Cochran's Q", r.q),
    row("Q degrees of freedom", r.df),
    row("P value (heterogeneity, Q)", r.qPValue, true),
    row("I² (%)", r.i2),
    row("H²", r.h2),
    row("tau² (between-study variance)", r.tau2),
    row("tau", r.tau),
    row("Prediction interval lower", r.predLow),
    row("Prediction interval upper", r.predHigh),
    ...(r.egger
      ? [
          row("Egger intercept", r.egger.intercept),
          row("Egger intercept SE", r.egger.se),
          row("Egger t", r.egger.t),
          row("P value (Egger asymmetry)", r.egger.pValue, true),
        ]
      : []),
    ...r.studies.flatMap((s) => [
      row(`${s.name}: effect`, s.effect),
      row(`${s.name}: 95% CI lower`, s.ciLow),
      row(`${s.name}: 95% CI upper`, s.ciHigh),
      row(`${s.name}: weight (%)`, s.weightPct),
    ]),
  ];
  return {
    testType: "meta-analysis",
    subtitle: `Meta-analysis (${methodLabel})`,
    stats,
    groups: describePure(columns.slice(0, 2)),
    notes:
      `Each row is one study: "${effectCol.name}" holds its effect size (for ratio measures, enter the log ratio) ` +
      `and "${seCol.name}" its standard error. The pooled effect is the ${methodLabel} estimate; ` +
      "I² is the share of variation due to heterogeneity rather than sampling error, tau² the between-study " +
      "variance, and the prediction interval where a future study's true effect is expected to lie. " +
      (r.egger
        ? "Egger's test regresses the standardised effect on precision; a significant intercept suggests funnel-plot asymmetry (small-study effects)."
        : "Egger's asymmetry test needs at least 3 studies."),
  };
}
