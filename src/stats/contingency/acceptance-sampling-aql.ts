// Exact Binomial Acceptance Sampling OC Curve, Alpha/Beta Risk & AOQL (Roadmap S2-206).
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function logGamma(z: number): number {
  const c = [76.1800917294715, -86.5053203294168, 24.0140982408309, -1.23173957245016, 0.00120865097386618, -5.395239384953e-6];
  let y = z; let tmp = z + 5.5; tmp -= (z + 0.5) * Math.log(tmp); let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) ser += c[j] / ++y;
  return -tmp + Math.log((2.506628274631 * ser) / z);
}

function binomAcceptProb(n: number, c: number, p: number): number {
  if (p <= 0) return 1;
  if (p >= 1) return c >= n ? 1 : 0;
  const lnN = logGamma(n + 1);
  const lnP = Math.log(p);
  const lnQ = Math.log(1 - p);
  let sum = 0;
  for (let k = 0; k <= c; k++) {
    sum += Math.exp(lnN - logGamma(k + 1) - logGamma(n - k + 1) + k * lnP + (n - k) * lnQ);
  }
  return Math.max(0, Math.min(1, sum));
}

export interface AcceptanceSamplingResult {
  n: number;
  c: number;
  aqlPct: number;
  ltpdPct: number;
  paAtAql: number;
  producerAlpha: number;
  consumerBeta: number;
  aoqlPct: number;
  aoqlDefectsPct: number;
  lotAccepted: boolean;
  tableData: TableData;
}

export function computeAcceptanceSamplingAql(input: {
  n: number;
  c: number;
  aqlPct: number;
  ltpdPct: number;
  defectsObserved?: number;
}): Result<AcceptanceSamplingResult> {
  const { n, c, aqlPct, ltpdPct } = input ?? {};
  const defects = input?.defectsObserved ?? 0;
  if ([n, c, aqlPct, ltpdPct, defects].some((v) => !Number.isFinite(v)) || !Number.isInteger(n) || !Number.isInteger(c) ||
      !Number.isInteger(defects) || n < 1 || n > 10000 || c < 0 || c >= n || defects < 0 ||
      aqlPct <= 0 || ltpdPct <= aqlPct || ltpdPct >= 100) {
    return { ok: false, error: "Require integer 0 <= c < n <= 10000, defects >= 0, and 0 < AQL < LTPD < 100%." };
  }
  const paAtAql = binomAcceptProb(n, c, aqlPct / 100);
  const producerAlpha = 1 - paAtAql;
  const consumerBeta = binomAcceptProb(n, c, ltpdPct / 100);
  let bestAoq = 0;
  let bestP = 0;
  for (let i = 1; i <= 999; i++) {
    const p = i / 1000;
    const aoq = p * binomAcceptProb(n, c, p);
    if (aoq > bestAoq) {
      bestAoq = aoq;
      bestP = p;
    }
  }
  const aoqlPct = bestAoq * 100;
  const aoqlDefectsPct = bestP * 100;
  const lotAccepted = defects <= c;

  const tableData: TableData = {
    columns: ["Metric", "Value"],
    rows: [
      ["Sampling plan (n, c)", `n=${n}, c=${c}`],
      ["P_a at AQL", `${(paAtAql * 100).toFixed(2)}%`],
      ["Producer's risk (α)", `${(producerAlpha * 100).toFixed(2)}%`],
      ["Consumer's risk (β at LTPD)", `${(consumerBeta * 100).toFixed(2)}%`],
      ["AOQL", `${aoqlPct.toFixed(2)}% (at p=${aoqlDefectsPct.toFixed(1)}%)`],
      ["Lot release verdict", `${lotAccepted ? "ACCEPT" : "REJECT"} (${defects} <= ${c})`],
    ],
  };

  return { ok: true, n, c, aqlPct, ltpdPct, paAtAql, producerAlpha, consumerBeta, aoqlPct, aoqlDefectsPct, lotAccepted, tableData };
}