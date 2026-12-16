// Correlation matrix for a Multiple Variables table: Pearson or Spearman r (with
// P value) between every pair of data-bearing variables, computed pairwise-complete.
// Bespoke runner (not ColumnTestSpec) — its result is a matrix, not a scalar set.
import type { AnalysisOutcome, Column, CorrelationParams } from "../types";
import { dataGroups, describe, identical, pairIndices, R_RCI, rVec, scaledForR } from "../column/base";
import { pairUp } from "../../lib/dataset";
import { evalNamedVector } from "../webr";

/** Minimum complete pairs before cor.test is meaningful; fewer → leave the cell blank. */
const MIN_PAIRS = 3;

export async function runCorrelationMatrix(
  columns: Column[],
  params: CorrelationParams | undefined,
): Promise<AnalysisOutcome> {
  const method = params?.method === "spearman" ? "spearman" : params?.method === "kendall" ? "kendall" : "pearson";
  const vars = dataGroups(columns);
  if (vars.length < 2) {
    return { error: "A correlation matrix needs at least 2 columns containing numeric data." };
  }

  const pairs = pairIndices(vars.length);
  // One cor.test per pair, keyed by explicit r_i_j / p_i_j names (flat-map rule —
  // no matrices cross the WebR boundary, only a named vector does). Each pair
  // also carries its r's 95% CI (seq 199 residual: the matrix showed r + p
  // only) — `rci`, shared with the XY correlation runner: Pearson's from
  // cor.test, Spearman's on Fisher's z.
  const stmts: string[] = [];
  const assigns: string[] = [];
  let blank = false;
  for (const [i, j] of pairs) {
    const { x: xs, y: ys } = pairUp(vars[i], vars[j]);
    // Too few complete pairs, or a variable that doesn't vary on them: a blank cell.
    if (xs.length < MIN_PAIRS || identical(xs) || identical(ys)) {
      blank = true;
      continue;
    }
    const ct = `ct_${i}_${j}`;
    // Magnitude-scaled only for Pearson: Spearman/Kendall read ranks, and
    // scaling at extreme spreads invents ties (see xy/correlation.ts).
    const fx = method === "pearson" ? scaledForR(xs) : xs;
    const fy = method === "pearson" ? scaledForR(ys) : ys;
    stmts.push(`${ct}<-cor.test(${rVec(fx)},${rVec(fy)},method="${method}");ci_${i}_${j}<-rci(${ct},${xs.length})`);
    assigns.push(
      `r_${i}_${j}=unname(${ct}$estimate),p_${i}_${j}=${ct}$p.value,lo_${i}_${j}=ci_${i}_${j}[1],hi_${i}_${j}=ci_${i}_${j}[2]`,
    );
  }

  const v = assigns.length
    ? await evalNamedVector(`${R_RCI};${stmts.join(";")};c(${assigns.join(",")})`)
    : {};
  const r: (number | null)[][] = vars.map((_, i) => vars.map((__, j) => (i === j ? 1 : null)));
  const p: (number | null)[][] = vars.map(() => vars.map(() => null));
  const lo: (number | null)[][] = vars.map(() => vars.map(() => null));
  const hi: (number | null)[][] = vars.map(() => vars.map(() => null));
  for (const [i, j] of pairs) {
    r[i][j] = r[j][i] = v[`r_${i}_${j}`] ?? null;
    p[i][j] = p[j][i] = v[`p_${i}_${j}`] ?? null;
    lo[i][j] = lo[j][i] = v[`lo_${i}_${j}`] ?? null;
    hi[i][j] = hi[j][i] = v[`hi_${i}_${j}`] ?? null;
  }
  const { groups: described } = await describe(vars);
  // effectSizes false: r and P only — the CI arrays stay out of the matrix,
  // so the results view renders no CI table for it. Kendall's tau never
  // carries a CI (see xy/correlation.ts): tau and P only.
  const showCi = params?.effectSizes !== false && method !== "kendall";
  return {
    testType: "correlation-matrix",
    subtitle:
      method === "spearman" ? "Spearman correlation matrix" : method === "kendall" ? "Kendall's tau-b matrix" : "Pearson correlation matrix",
    stats: [],
    groups: described,
    notes:
      (method === "spearman"
        ? "Spearman rank correlation between every pair of variables, computed on pairwise-complete rows; non-parametric, no linearity assumption."
        : method === "kendall"
          ? "Kendall's tau-b between every pair of variables, computed on pairwise-complete rows (ties rank-adjusted); non-parametric, based on concordant and discordant pairs. No confidence interval is computed for tau."
          : "Pearson correlation between every pair of variables, computed on pairwise-complete rows; assumes linear relationships.") +
      (showCi ? " Each r carries its 95% confidence interval." : "") +
      (blank
        ? ` A blank cell: fewer than ${MIN_PAIRS} complete rows, or a variable whose values are identical on them.`
        : ""),
    matrix: {
      variables: vars.map((c) => c.name),
      r,
      p,
      ...(showCi ? { lo, hi } : {}),
      label: method === "kendall" ? "Kendall's tau-b matrix (tau)" : "Correlation matrix (r)",
    },
  };
}
