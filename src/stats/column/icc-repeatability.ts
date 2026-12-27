// McGraw & Wong (1996) Intraclass Correlation Coefficients & Repeatability (Roadmap S2-55).
import { centralFCdf, centralFQuantile, normalQuantile } from "../distributions";
import type { TableData } from "../../store/types";

export interface IccModelEntry {
  model: "ICC(1)" | "ICC(C,1)" | "ICC(C,k)" | "ICC(A,1)" | "ICC(A,k)";
  description: string;
  icc: number;
  ciLow: number;
  ciHigh: number;
  f: number;
  df1: number;
  df2: number;
  pValue: number;
  grade: "Poor" | "Moderate" | "Good" | "Excellent";
}

export interface IccRepeatabilityResult {
  nSubjects: number;
  kRaters: number;
  alpha: number;
  msRows: number;
  msCols: number;
  msError: number;
  msWithin: number;
  warnings: string[];
  semConsistency: number;
  semAgreement: number;
  mdc95: number;
  models: Record<IccModelEntry["model"], IccModelEntry>;
  table: TableData;
}

function kooLiGrade(icc: number): IccModelEntry["grade"] {
  if (icc < 0.5) return "Poor";
  if (icc < 0.75) return "Moderate";
  if (icc < 0.9) return "Good";
  return "Excellent";
}

function clampIcc(v: number): number {
  if (v === Infinity) return 1;
  if (v === -Infinity) return -1;
  if (!Number.isFinite(v)) return 0;
  return Math.max(-1, Math.min(1, v));
}

function fmtP(p: number): string {
  if (!Number.isFinite(p)) return "—";
  if (p > 0 && p < 0.0001) return p.toExponential(2);
  return p.toFixed(4);
}

export function runIccRepeatability(
  matrix: number[][],
  opts: { alpha?: number } = {},
): IccRepeatabilityResult | { error: string } {
  const alpha = opts.alpha ?? 0.05;
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { error: "Alpha must be strictly between 0 and 1." };
  }
  if (!Array.isArray(matrix) || matrix.length < 3) {
    return { error: "ICC requires at least 3 subjects (rows)." };
  }
  const n = matrix.length;
  const k = matrix[0]?.length ?? 0;
  if (k < 2) {
    return { error: "ICC requires at least 2 raters or replicates (columns)." };
  }
  for (let i = 0; i < n; i++) {
    if (!Array.isArray(matrix[i]) || matrix[i]!.length !== k) {
      return { error: `Row ${i + 1} has ${matrix[i]?.length ?? 0} values (expected ${k}).` };
    }
    for (let j = 0; j < k; j++) {
      if (!Number.isFinite(matrix[i]![j])) {
        return { error: `Subject ${i + 1}, rater ${j + 1} is not finite.` };
      }
    }
  }

  const rowMeans = new Array<number>(n).fill(0);
  const colMeans = new Array<number>(k).fill(0);
  let grandSum = 0;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < k; j++) {
      const v = matrix[i]![j]!;
      rowMeans[i] = rowMeans[i]! + v;
      colMeans[j] = colMeans[j]! + v;
      grandSum += v;
    }
  }
  for (let i = 0; i < n; i++) rowMeans[i] = rowMeans[i]! / k;
  for (let j = 0; j < k; j++) colMeans[j] = colMeans[j]! / n;
  const grandMean = grandSum / (n * k);

  let ssRows = 0;
  for (let i = 0; i < n; i++) {
    const d = rowMeans[i]! - grandMean;
    ssRows += k * d * d;
  }
  let ssCols = 0;
  for (let j = 0; j < k; j++) {
    const d = colMeans[j]! - grandMean;
    ssCols += n * d * d;
  }
  let ssTotal = 0;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < k; j++) {
      const d = matrix[i]![j]! - grandMean;
      ssTotal += d * d;
    }
  }
  if (ssTotal === 0) {
    return { error: "All values are identical (zero total variance); ICC is undefined (0/0), not perfect reliability." };
  }
  if (ssRows === 0 && ssTotal - ssRows - ssCols <= 0) {
    return { error: "No between-subject variance and no residual variance; ICC is undefined (0/0)." };
  }
  const ssError = Math.max(0, ssTotal - ssRows - ssCols);
  const dfR = n - 1;
  const dfC = k - 1;
  const dfE = dfR * dfC;
  const dfW = n * (k - 1);

  const msR = ssRows / dfR;
  const msC = ssCols / dfC;
  const msE = ssError / dfE;
  const msW = (ssCols + ssError) / dfW;

  const semConsistency = Math.sqrt(msE);
  const semAgreement = Math.sqrt(msW);
  const mdc95 = normalQuantile(1 - alpha / 2) * Math.SQRT2 * semConsistency;

  const makeOneWay = (): IccModelEntry => {
    if (msW === 0) {
      return {
        model: "ICC(1)",
        description: "One-way random, single",
        icc: 1,
        ciLow: 1,
        ciHigh: 1,
        f: Infinity,
        df1: dfR,
        df2: dfW,
        pValue: 0,
        grade: "Excellent",
      };
    }
    const icc = clampIcc((msR - msW) / (msR + (k - 1) * msW));
    const f = msR / msW;
    const fL = f / centralFQuantile(1 - alpha / 2, dfR, dfW);
    const fU = f * centralFQuantile(1 - alpha / 2, dfW, dfR);
    const ciLow = clampIcc((fL - 1) / (fL + k - 1));
    const ciHigh = clampIcc((fU - 1) / (fU + k - 1));
    const pValue = Math.max(0, Math.min(1, 1 - centralFCdf(f, dfR, dfW)));
    return {
      model: "ICC(1)",
      description: "One-way random, single",
      icc,
      ciLow,
      ciHigh,
      f,
      df1: dfR,
      df2: dfW,
      pValue,
      grade: kooLiGrade(icc),
    };
  };

  const makeConsistencySingle = (): IccModelEntry => {
    if (msE === 0) {
      return {
        model: "ICC(C,1)",
        description: "Two-way consistency, single",
        icc: 1,
        ciLow: 1,
        ciHigh: 1,
        f: Infinity,
        df1: dfR,
        df2: dfE,
        pValue: 0,
        grade: "Excellent",
      };
    }
    const icc = clampIcc((msR - msE) / (msR + (k - 1) * msE));
    const f = msR / msE;
    const fL = f / centralFQuantile(1 - alpha / 2, dfR, dfE);
    const fU = f * centralFQuantile(1 - alpha / 2, dfE, dfR);
    const ciLow = clampIcc((fL - 1) / (fL + k - 1));
    const ciHigh = clampIcc((fU - 1) / (fU + k - 1));
    const pValue = Math.max(0, Math.min(1, 1 - centralFCdf(f, dfR, dfE)));
    return {
      model: "ICC(C,1)",
      description: "Two-way consistency, single",
      icc,
      ciLow,
      ciHigh,
      f,
      df1: dfR,
      df2: dfE,
      pValue,
      grade: kooLiGrade(icc),
    };
  };

  const makeConsistencyAvg = (): IccModelEntry => {
    if (msE === 0) {
      return {
        model: "ICC(C,k)",
        description: "Two-way consistency, average",
        icc: 1,
        ciLow: 1,
        ciHigh: 1,
        f: Infinity,
        df1: dfR,
        df2: dfE,
        pValue: 0,
        grade: "Excellent",
      };
    }
    const icc = clampIcc((msR - msE) / msR); // MSR=0 -> -Infinity -> clamped -1
    const f = msR / msE;
    const fL = f / centralFQuantile(1 - alpha / 2, dfR, dfE);
    const fU = f * centralFQuantile(1 - alpha / 2, dfE, dfR);
    const ciLow = clampIcc(1 - 1 / fL);
    const ciHigh = clampIcc(1 - 1 / fU);
    const pValue = Math.max(0, Math.min(1, 1 - centralFCdf(f, dfR, dfE)));
    return {
      model: "ICC(C,k)",
      description: "Two-way consistency, average",
      icc,
      ciLow,
      ciHigh,
      f,
      df1: dfR,
      df2: dfE,
      pValue,
      grade: kooLiGrade(icc),
    };
  };

  // McGraw & Wong (1996) Satterthwaite CI for absolute agreement models
  const agreementSatterthwaite = (avg: boolean): IccModelEntry => {
    const model: IccModelEntry["model"] = avg ? "ICC(A,k)" : "ICC(A,1)";
    const description = avg ? "Two-way agreement, average" : "Two-way agreement, single";
    if (msE === 0 && msC === 0) {
      return { model, description, icc: 1, ciLow: 1, ciHigh: 1, f: Infinity, df1: dfR, df2: dfE, pValue: 0, grade: "Excellent" };
    }
    const rawIcc = avg
      ? (msR - msE) / (msR + (msC - msE) / n)
      : (msR - msE) / (msR + (k - 1) * msE + (k / n) * (msC - msE));
    // Negative variance component (msR < msE) with a non-positive
    // denominator flips the raw ratio positive (e.g. +5); that is
    // no reliability, never Excellent.
    const icc = msR < msE && rawIcc > 0 ? -1 : clampIcc(rawIcc);
    const f = msE > 0 ? msR / msE : Infinity;
    const pValue = Number.isFinite(f) ? Math.max(0, Math.min(1, 1 - centralFCdf(f, dfR, dfE))) : 0;

    let ciLow = icc;
    let ciHigh = icc;
    const fj = msE > 0 ? msC / msE : 0;
    const a = (k * icc) / (n * (1 - icc));
    const b = 1 + (k * icc * (n - 1)) / (n * (1 - icc));
    const numV = Math.pow(a * fj + b, 2);
    const denV = (a * a * fj * fj) / (k - 1) + (b * b) / dfE;
    const v = denV > 1e-18 ? Math.max(1, numV / denV) : dfE;
    const f1 = centralFQuantile(1 - alpha / 2, dfR, v);
    const f2 = centralFQuantile(1 - alpha / 2, v, dfR);
    const d1 = n * (msR - f1 * msE);
    const e1 = f1 * (k * msC + (k * n - k - n) * msE);
    const d2 = n * (f2 * msR - msE);
    const e2 = k * msC + (k * n - k - n) * msE;

    if (avg) {
      ciLow = clampIcc(d1 / (f1 * msC + (n - 1) * f1 * msE + n * msR));
      ciHigh = clampIcc(d2 / (msC + (n - 1) * msE + n * f2 * msR));
      // Exact McGraw-Wong (1996) Table 6 for ICC(A,k):
      const lowAk = (n * (msR - f1 * msE)) / (n * msR + f1 * (msC - msE) * (1));
      // Standard Table 6 formula: L = n(MSR - F1*MSE) / (F1(MSC - MSE) + n*MSR)
      const denomLow = f1 * (msC - msE) + n * msR;
      const denomHigh = (msC - msE) + n * f2 * msR;
      if (Number.isFinite(lowAk) && denomLow > 0) ciLow = clampIcc((n * (msR - f1 * msE)) / denomLow);
      if (denomHigh > 0) ciHigh = clampIcc((n * (f2 * msR - msE)) / denomHigh);
    } else {
      if (n * msR + e1 > 0) ciLow = clampIcc(d1 / (n * msR + e1));
      if (n * f2 * msR + e2 > 0) ciHigh = clampIcc(d2 / (n * f2 * msR + e2));
    }

    ciLow = Math.min(clampIcc(ciLow), icc);
    ciHigh = Math.max(clampIcc(ciHigh), icc);
    return { model, description, icc, ciLow, ciHigh, f, df1: dfR, df2: dfE, pValue, grade: kooLiGrade(icc) };
  };

  const warnings: string[] = [];
  if (msR < msE) {
    warnings.push(
      "Between-subject mean square is below the error mean square (negative variance-component estimate); ICCs are clamped to [-1, 1] and indicate no reliability.",
    );
  }
  const models: Record<IccModelEntry["model"], IccModelEntry> = {
    "ICC(1)": makeOneWay(),
    "ICC(C,1)": makeConsistencySingle(),
    "ICC(C,k)": makeConsistencyAvg(),
    "ICC(A,1)": agreementSatterthwaite(false),
    "ICC(A,k)": agreementSatterthwaite(true),
  };

  const order: IccModelEntry["model"][] = ["ICC(1)", "ICC(C,1)", "ICC(C,k)", "ICC(A,1)", "ICC(A,k)"];
  const ciPct = Math.round((1 - alpha) * 100);
  const table: TableData = {
    columns: ["Model", "ICC", `${ciPct}% CI Low`, `${ciPct}% CI High`, "F", "p-value", "Grade"],
    rows: order.map((m) => {
      const e = models[m];
      return [
        e.model,
        e.icc.toFixed(3),
        e.ciLow.toFixed(3),
        e.ciHigh.toFixed(3),
        Number.isFinite(e.f) ? e.f.toFixed(2) : "∞",
        fmtP(e.pValue),
        e.grade,
      ];
    }),
  };

  return {
    nSubjects: n,
    kRaters: k,
    alpha,
    msRows: msR,
    msCols: msC,
    msError: msE,
    msWithin: msW,
    warnings,
    semConsistency,
    semAgreement,
    mdc95,
    models,
    table,
  };
}
