// Kuder-Richardson Formula 20 (1937) dichotomous test internal consistency reliability (Roadmap S2-468).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseKr20ProbsText(raw: string): Result<{ itemProbs: number[] }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length < 2) return { ok: false, error: "Enter at least 2 item pass proportions p_i in [0, 1]." };
  const itemProbs = tokens.map(Number);
  if (!itemProbs.every((v) => Number.isFinite(v) && v >= 0 && v <= 1)) {
    return { ok: false, error: "Every item proportion p_i must be finite in [0, 1]." };
  }
  return { ok: true, itemProbs };
}

export function computeKuderRichardson20(input: { itemProbs: number[]; totalVariance: number }): Result<{
  kr20: number; kItems: number; sumPQ: number; tableData: TableData;
}> {
  const itemProbs = input?.itemProbs;
  const totalVariance = input?.totalVariance;
  if (!Array.isArray(itemProbs) || itemProbs.length < 2) {
    return { ok: false, error: "Require an array of at least 2 item proportions p_i." };
  }
  if (!itemProbs.every((v) => Number.isFinite(v) && v >= 0 && v <= 1)) {
    return { ok: false, error: "All item proportions p_i must be finite in [0, 1]." };
  }
  if (!Number.isFinite(totalVariance) || totalVariance <= 0) {
    return { ok: false, error: "Total test-score variance must be finite and > 0." };
  }
  const kItems = itemProbs.length;
  let sumPQ = 0;
  let sumSqrtPQ = 0;
  for (let i = 0; i < kItems; i++) {
    sumPQ += itemProbs[i] * (1 - itemProbs[i]);
    sumSqrtPQ += Math.sqrt(itemProbs[i] * (1 - itemProbs[i]));
  }
  // Sweep210: total variance cannot exceed (sum sqrt(p_i q_i))^2 (perfect
  // positive item correlation). Beyond a 1e-9 relative tolerance the inputs
  // are mutually inconsistent (e.g. p=[0,0] with var=1 gave KR20=2.0);
  // error loudly instead of reporting an impossible reliability.
  const maxVar = sumSqrtPQ * sumSqrtPQ;
  if (totalVariance > maxVar * (1 + 1e-9)) {
    return { ok: false, error: "Inconsistent inputs: totalVariance exceeds (sum sqrt(p_i*q_i))^2, the maximum possible total variance for these item proportions." };
  }
  const kr20 = (kItems / (kItems - 1)) * (1 - sumPQ / totalVariance);
  return finiteOk({
    ok: true, kr20, kItems, sumPQ,
    tableData: {
      columns: ["KR-20 Reliability Metric", "Value", "Notes"],
      rows: [
        ["KR-20 coefficient", kr20.toFixed(4), "(K / (K - 1)) * (1 - sum(p_i*q_i) / Var_total)"],
        ["Number of dichotomous items (K)", String(kItems), "Binary 0/1 scored items"],
        ["Sum of item variances sum(p_i*q_i)", sumPQ.toFixed(4), "Sum of Bernoulli item variances"],
        ["Total score variance", totalVariance.toFixed(4), "Observed variance of total scores"],
      ],
    },
  });
}
