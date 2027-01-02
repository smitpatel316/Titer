// Cohen's f & f^2 ANOVA/regression effect-size converter from partial eta^2 or F(df1, df2) (Roadmap S2-504).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210 display: never render a small real result as 0.0000.
const fmtSig = (v: number): string =>
  v !== 0 && Math.abs(v) < 0.00005 ? v.toExponential(3) : Math.abs(v) >= 1000000 ? v.toExponential(4) : v.toFixed(4);


export function parseCohenFNum(raw: string): number | null {
  const t = raw.trim();
  if (!t || /^[+-]?0[xXbBoO]/.test(t)) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

export interface CohenFAnovaInput {
  mode: "from-eta2" | "from-f-stat";
  partialEtaSq?: number;
  fStat?: number;
  df1?: number;
  df2?: number;
  totalN: number;
}

export interface CohenFAnovaResult {
  mode: "from-eta2" | "from-f-stat";
  partialEtaSq: number;
  cohenF: number;
  cohenFSquared: number;
  totalN: number;
  noncentralityLambda: number;
  benchmarkBand: string;
  tableData: TableData;
}

export function computeCohenFAnova(input: CohenFAnovaInput): Result<CohenFAnovaResult> {
  const { mode, partialEtaSq, fStat, df1, df2, totalN } = input;
  if (mode !== "from-eta2" && mode !== "from-f-stat") {
    return { ok: false, error: "mode must be 'from-eta2' or 'from-f-stat'." };
  }
  if (!Number.isInteger(totalN) || totalN < 2 || totalN > 1e9) {
    return { ok: false, error: "totalN must be an integer >= 2." };
  }

  let eta2 = 0;
  let fSq = 0;
  if (mode === "from-eta2") {
    if (partialEtaSq === undefined || !Number.isFinite(partialEtaSq) || partialEtaSq < 0 || partialEtaSq >= 1) {
      return { ok: false, error: "partialEtaSq must be in [0, 1)." };
    }
    eta2 = partialEtaSq;
    fSq = eta2 / (1 - eta2);
  } else {
    if (fStat === undefined || !Number.isFinite(fStat) || fStat < 0) return { ok: false, error: "fStat must be finite and >= 0." };
    if (df1 === undefined || !Number.isFinite(df1) || df1 <= 0) return { ok: false, error: "df1 must be > 0." };
    if (df2 === undefined || !Number.isFinite(df2) || df2 <= 0) return { ok: false, error: "df2 must be > 0." };
    // Exact ANOVA identity: eta_p^2 = (F * df1) / (F * df1 + df2), so f^2 = eta_p^2 / (1 - eta_p^2) = F * df1 / df2
    fSq = (fStat * df1) / df2;
    eta2 = fSq / (1 + fSq);
  }

  const cohenF = Math.sqrt(fSq);
  const noncentralityLambda = totalN * fSq;
  const benchmarkBand = cohenF >= 0.40
    ? "Large (f >= 0.40)"
    : cohenF >= 0.25
      ? "Medium (0.25 <= f < 0.40)"
      : cohenF >= 0.10
        ? "Small (0.10 <= f < 0.25)"
        : "Negligible (f < 0.10)";

  return finiteOk({
    ok: true,
    mode,
    partialEtaSq: eta2,
    cohenF,
    cohenFSquared: fSq,
    totalN,
    noncentralityLambda,
    benchmarkBand,
    tableData: {
      columns: ["Cohen's f ANOVA Effect Metric", "Value", "Notes"],
      rows: [
        ["Input mode", mode, mode === "from-f-stat" ? `F=${(fStat ?? 0).toFixed(3)}, df1=${df1}, df2=${df2}` : "Direct partial eta^2"],
        ["Partial eta^2", eta2 !== 0 && Math.abs(eta2) < 0.00005 ? eta2.toExponential(3) : eta2.toFixed(6), "Proportion of effect + error variance explained"],
        ["Cohen's f", fmtSig(cohenF), benchmarkBand],
        ["Cohen's f^2", fmtSig(fSq), "eta_p^2 / (1 - eta_p^2) = F * df1 / df2"],
        ["Total N / Non-centrality lambda", `${String(totalN)} / ${noncentralityLambda.toFixed(3)}`, "lambda = N * f^2 (G*Power convention)"],
      ],
    },
  });
}
