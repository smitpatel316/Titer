// Cohen's f & f^2 ANOVA/regression effect-size converter from partial eta^2 or F(df1, df2) (Roadmap S2-504).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseCohenFNum(raw: string): number | null {
  const t = raw.trim();
  if (!t) return null;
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
  cohenF: number | null;
  cohenFSquared: number | null;
  totalN: number;
  noncentralityLambda: number | null;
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

  // Sweep210: log-domain f^2. (F * df1) overflowed for F=1e308, df1=10,
  // df2=1e308 (correct f^2=10, eta^2=10/11). Quantities beyond the
  // finite range are null rather than Infinity.
  let eta2 = 0;
  let logFSq = Number.NEGATIVE_INFINITY;
  if (mode === "from-eta2") {
    if (partialEtaSq === undefined || !Number.isFinite(partialEtaSq) || partialEtaSq < 0 || partialEtaSq >= 1) {
      return { ok: false, error: "partialEtaSq must be in [0, 1)." };
    }
    eta2 = partialEtaSq;
    if (eta2 > 0) logFSq = Math.log(eta2) - Math.log1p(-eta2);
  } else {
    if (fStat === undefined || !Number.isFinite(fStat) || fStat < 0) return { ok: false, error: "fStat must be finite and >= 0." };
    if (df1 === undefined || !Number.isFinite(df1) || df1 <= 0) return { ok: false, error: "df1 must be > 0." };
    if (df2 === undefined || !Number.isFinite(df2) || df2 <= 0) return { ok: false, error: "df2 must be > 0." };
    // Exact ANOVA identity: f^2 = F * df1 / df2, eta_p^2 = f^2 / (1 + f^2)
    if (fStat > 0) logFSq = Math.log(fStat) + Math.log(df1) - Math.log(df2);
    eta2 = logFSq === Number.NEGATIVE_INFINITY ? 0 : 1 / (1 + Math.exp(-logFSq));
  }
  const expOrNull = (logV: number) => (logV > 709.782712893384 ? null : Math.exp(logV));
  const fSq = logFSq === Number.NEGATIVE_INFINITY ? 0 : expOrNull(logFSq);
  const cohenF = logFSq === Number.NEGATIVE_INFINITY ? 0 : expOrNull(logFSq / 2);
  const noncentralityLambda = logFSq === Number.NEGATIVE_INFINITY ? 0 : expOrNull(Math.log(totalN) + logFSq);
  const benchmarkBand = (cohenF ?? Number.POSITIVE_INFINITY) >= 0.40
    ? "Large (f >= 0.40)"
    : (cohenF ?? Number.POSITIVE_INFINITY) >= 0.25
      ? "Medium (0.25 <= f < 0.40)"
      : (cohenF ?? Number.POSITIVE_INFINITY) >= 0.10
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
        ["Cohen's f", cohenF === null ? "undefined (overflow)" : cohenF.toFixed(4), benchmarkBand],
        ["Cohen's f^2", fSq === null ? "undefined (overflow)" : fSq.toFixed(4), "eta_p^2 / (1 - eta_p^2) = F * df1 / df2"],
        ["Total N / Non-centrality lambda", `${String(totalN)} / ${noncentralityLambda === null ? "undefined (overflow)" : noncentralityLambda.toFixed(3)}`, "lambda = N * f^2 (G*Power convention)"],
      ],
    },
  });
}
