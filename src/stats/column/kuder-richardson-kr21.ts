// Kuder-Richardson Formula 21 (1937) rapid dichotomous test reliability (Roadmap S2-470).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210 display: never render a small real result as 0.0000.
const fmtSig = (v: number): string =>
  v !== 0 && Math.abs(v) < 0.00005 ? v.toExponential(3) : Math.abs(v) >= 1000000 ? v.toExponential(4) : v.toFixed(4);

// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parseKr21SummaryText(raw: string): Result<{ kItems: number; meanScore: number; totalVariance: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 3) return { ok: false, error: "Enter 3 numbers: K meanScore totalVariance (e.g. 10 5 10)." };
  const [kItems, meanScore, totalVariance] = tokens.map(strictNum);
  if (![kItems, meanScore, totalVariance].every(Number.isFinite)) return { ok: false, error: "All 3 inputs must be finite numbers." };
  return { ok: true, kItems, meanScore, totalVariance };
}

export function computeKuderRichardson21(input: { kItems: number; meanScore: number; totalVariance: number }): Result<{
  kr21: number; meanP: number; tableData: TableData;
}> {
  const kItems = input?.kItems;
  const meanScore = input?.meanScore;
  const totalVariance = input?.totalVariance;
  if (!Number.isFinite(kItems) || !Number.isInteger(kItems) || kItems < 2) {
    return { ok: false, error: "Number of items K must be an integer >= 2." };
  }
  if (!Number.isFinite(meanScore) || meanScore < 0 || meanScore > kItems) {
    return { ok: false, error: "Mean test score must be finite in [0, K]." };
  }
  if (!Number.isFinite(totalVariance) || totalVariance <= 0) {
    return { ok: false, error: "Total test-score variance must be finite and > 0." };
  }
  // Sweep210: Bhatia-Davis bound for a score in [0, K]:
  // Var <= M*(K-M). Beyond 1e-9 relative tolerance the inputs are
  // inconsistent (k=10, M=0, var=10 gave KR21=1.111); error, not ok.
  if (totalVariance > meanScore * (kItems - meanScore) * (1 + 1e-9)) {
    return { ok: false, error: "Inconsistent inputs: totalVariance exceeds the Bhatia-Davis bound M*(K-M) for a score in [0, K]." };
  }
  const meanP = meanScore / kItems;
  const kr21 = (kItems / (kItems - 1)) * (1 - (kItems * meanP * (1 - meanP)) / totalVariance);
  return finiteOk({
    ok: true, kr21, meanP,
    tableData: {
      columns: ["KR-21 Reliability Metric", "Value", "Notes"],
      rows: [
        ["KR-21 coefficient", fmtSig(kr21), "(K / (K - 1)) * (1 - M*(K - M) / (K * Var_total))"],
        ["Items (K)", String(kItems), "Assumes equal item difficulty p_bar = M/K"],
        ["Mean score (M) / Mean p", `${meanScore.toFixed(2)} (p=${meanP.toFixed(4)})`, "Lower bound on KR-20"],
        ["Total score variance", fmtSig(totalVariance), "Observed variance of total scores"],
      ],
    },
  });
}
