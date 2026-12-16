// Correlation for an XY table, Prism-style: correlate X against every Y series,
// two explicitly chosen data series, or a full matrix among the Y series. Bespoke
// runner (not ColumnTestSpec) since each mode's result shape differs (a per-Y
// list, a single scalar pair, or a matrix).
import type { AnalysisOutcome, Column, CorrelationRow, XYCorrelationParams } from "../types";
import { dataGroups, describe, identical, pRow, R_RCI, rVec, scaledForR } from "../column/base";
import { pairUp, splitXY, xyPoints, xyProblem } from "../../lib/dataset";
import { lineProblem, R_LINE } from "./linear-regression";
import { describeXY, rWeights, weightsOf } from "./summaries";
import { evalNamedVector } from "../webr";
import { runCorrelationMatrix } from "../multiple/correlation-matrix";

/** Minimum complete pairs before cor.test is meaningful. */
const MIN_PAIRS = 3;

/** Values as cor.test receives them: magnitude-scaled only for Pearson.
 *  Spearman and Kendall read the ranks/orderings, and `scaledForR` at
 *  extreme spreads rounds distinct tiny values to one (1e-300-scale
 *  values collapse to 0 beside a 1e300), inventing ties the ranks then
 *  carry — X=[1e-300,2e-300,3e-300,1e300] correlated 1, not ~0.77. */
const forR = (values: number[], method: string): number[] => (method === "pearson" ? scaledForR(values) : values);

export async function runXYCorrelation(
  columns: Column[],
  params: XYCorrelationParams | undefined,
): Promise<AnalysisOutcome> {
  const method = params?.method === "spearman" ? "spearman" : params?.method === "kendall" ? "kendall" : "pearson";
  const mode = params?.mode ?? "x-vs-every-y";
  const methodLabel = method === "spearman" ? "Spearman" : method === "kendall" ? "Kendall's tau" : "Pearson";
  // Kendall's tau carries no CI here: cor.test gives none, and the Fisher-z
  // variance rci applies (1.06/(n−3)) is calibrated for Spearman's r, not
  // tau — reporting it for tau would be a silent approximation. Stated in
  // the notes wherever tau is reported.
  const showCiMethod = method !== "kendall";
  const tauNote = " Kendall's tau-b (ties rank-adjusted) is reported with its P value and no confidence interval: no closed-form CI is computed for tau.";
  const vars = dataGroups(columns);
  const { x: xCol, ys: yCols } = splitXY(columns);
  // Ranks, and data sets paired row by row, need the values themselves.
  if (columns.some((c) => c.spread) && (method !== "pearson" || mode !== "x-vs-every-y"))
    return {
      error: "This correlation needs the values themselves: a table of summaries holds each data set's mean, SD and N.",
    };
  // Two data sets pair up row by row: one value each, not replicates.
  if (mode !== "x-vs-every-y" && yCols.some((y) => y.columns.length > 1)) {
    return { error: "Correlating Y data sets with each other needs one value per row: this table has replicates." };
  }

  if (mode === "matrix") {
    if (yCols.length < 2) {
      return { error: "A correlation matrix needs at least 2 Y data sets holding numbers." };
    }
    const outcome = await runCorrelationMatrix(
      yCols.map((y) => y.columns[0]),
      { method, effectSizes: params?.effectSizes },
    );
    if ("error" in outcome) return outcome;
    return {
      ...outcome,
      testType: "correlation",
      matrix: {
        ...outcome.matrix!,
        label: method === "kendall" ? "Kendall's tau-b matrix (Y variables)" : `${methodLabel} correlation matrix (Y variables)`,
      },
    };
  }

  if (mode === "two-datasets") {
    const [nameA, nameB] = params?.datasets ?? [];
    const a = vars.find((v) => v.name === nameA);
    const b = vars.find((v) => v.name === nameB);
    if (!a || !b) return { error: "Choose two data sets to correlate." };
    const { x: xs, y: ys } = pairUp(a, b);
    if (xs.length < MIN_PAIRS) {
      return { error: `Not enough complete pairs (${xs.length}) between “${a.name}” and “${b.name}”.` };
    }
    const still = identical(xs) ? a : identical(ys) ? b : undefined;
    if (still)
      return { error: `“${still.name}”'s values are all identical: a correlation needs both data sets to vary.` };
    const v = await evalNamedVector(
      `${R_RCI};ct<-suppressWarnings(cor.test(${rVec(forR(xs, method))},${rVec(forR(ys, method))},method="${method}"));ci<-rci(ct,${xs.length});` +
        `c(r=unname(ct$estimate),p=ct$p.value,lo=ci[1],hi=ci[2],r2=unname(ct$estimate)^2)`,
    );
    return {
      testType: "correlation",
      subtitle: method === "kendall" ? "Kendall's tau correlation" : `${methodLabel} correlation`,
      stats: [
        { label: method === "kendall" ? "Kendall's tau" : `${methodLabel} r`, value: v.r },
        ...(params?.effectSizes === false || !showCiMethod
          ? []
          : [
              { label: "95% CI lower", value: v.lo },
              { label: "95% CI upper", value: v.hi },
            ]),
        ...(method === "pearson" ? [{ label: "R squared", value: v.r2 }] : []),
        pRow("P value", v.p),
      ],
      groups: (await describe([a, b])).groups,
      notes:
        method === "spearman"
          ? `Spearman rank correlation between “${a.name}” and “${b.name}”; non-parametric, no linearity assumption.`
          : method === "kendall"
            ? `Kendall's tau-b between “${a.name}” and “${b.name}”; non-parametric, based on concordant and discordant pairs.${tauNote}`
            : `Pearson correlation between “${a.name}” and “${b.name}”; assumes a linear relationship.`,
    };
  }

  // "x-vs-every-y": correlate X against every Y series individually, each replicate a point.
  if (!xCol || yCols.length < 1) return { error: xyProblem(columns)! };
  const stmts: string[] = [];
  const assigns: string[] = [];
  const computed = new Set<number>();
  // A table of summaries: Pearson's r from the means, each weighted by its N, and the scatter
  // around them (xy/summaries.ts), its P the slope's (the same test), its CI cor.test's.
  let summaries = "";
  for (const [i, y] of yCols.entries()) {
    const { x: xs, y: ys, rows } = xyPoints(xCol, y);
    const weights = weightsOf(y, xCol, rows);
    if (typeof weights === "string") return { error: weights };
    if (weights) {
      if (lineProblem({ name: "", values: xs }, { name: "", values: ys }, false, weights)) continue;
      summaries = R_LINE;
      stmts.push(
        `v_${i}<-line(${rVec(xs)},${rVec(ys)},FALSE${rWeights(weights)});n_${i}<-v_${i}[["n"]];r_${i}<-v_${i}[["r"]]`,
        `ci_${i}<-if(n_${i}<4||is.na(r_${i})||abs(r_${i})>=1)c(NA,NA) else tanh(atanh(r_${i})+c(-1,1)*qnorm(0.975)/sqrt(n_${i}-3))`,
      );
      assigns.push(`r_${i}=r_${i},p_${i}=v_${i}[["p"]],lo_${i}=ci_${i}[1],hi_${i}=ci_${i}[2]`);
    } else {
      if (xs.length < MIN_PAIRS || identical(xs) || identical(ys)) continue;
      stmts.push(
        `ct_${i}<-suppressWarnings(cor.test(${rVec(forR(xs, method))},${rVec(forR(ys, method))},method="${method}"));ci_${i}<-rci(ct_${i},${xs.length})`,
      );
      assigns.push(`r_${i}=unname(ct_${i}$estimate),p_${i}=ct_${i}$p.value,lo_${i}=ci_${i}[1],hi_${i}=ci_${i}[2]`);
    }
    computed.add(i);
  }
  if (assigns.length === 0) {
    return identical(xCol.values)
      ? { error: `“${xCol.name}”'s values are all identical: a correlation needs X to vary.` }
      : {
          error: `No Y data set has ${MIN_PAIRS} complete pairs with X, with values that vary on both sides.`,
        };
  }
  const left = yCols.filter((_, i) => !computed.has(i)).map((y) => `“${y.name}”`);
  const v = await evalNamedVector(`${R_RCI};${summaries};${stmts.join(";")};c(${assigns.join(",")})`);
  const showCi = params?.effectSizes !== false && showCiMethod;
  const correlations: CorrelationRow[] = yCols.map((y, i) => ({
    variable: y.name,
    r: computed.has(i) ? (v[`r_${i}`] ?? null) : null,
    p: computed.has(i) ? (v[`p_${i}`] ?? null) : null,
    low: showCi && computed.has(i) ? (v[`lo_${i}`] ?? null) : null,
    high: showCi && computed.has(i) ? (v[`hi_${i}`] ?? null) : null,
  }));
  return {
    testType: "correlation",
    subtitle: `${methodLabel} correlation`,
    stats: [],
    groups: await describeXY(xCol, yCols),
    notes:
      (method === "spearman"
        ? "Spearman rank correlation between X and each Y data set; non-parametric, no linearity assumption."
        : method === "kendall"
          ? `Kendall's tau-b between X and each Y data set; non-parametric, based on concordant and discordant pairs.${tauNote}`
          : "Pearson correlation between X and each Y data set; assumes a linear relationship.") +
      (left.length
        ? ` Not computed for ${left.join(", ")}: fewer than ${MIN_PAIRS} points, or values all identical.`
        : ""),
    correlations,
  };
}
