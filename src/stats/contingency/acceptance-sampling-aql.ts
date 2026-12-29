// Exact Binomial Acceptance Sampling OC Curve, Alpha/Beta Risk & AOQL (Roadmap S2-206).
import { lgamma } from "../distributions";
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function binomAcceptProb(n: number, c: number, p: number): number {
  if (p <= 0) return 1;
  if (p >= 1) return c >= n ? 1 : 0;
  // Recurrence anchored at the largest term in [0, c] (sweep-186): starting
  // at k=0 underflows to 0 whenever (1-p)^n < 1e-308 (e.g. n=1000, c=990,
  // p=0.99: true Pa=0.543, k=0 recurrence reports 0 and AOQL ~53% not ~98%).
  const k0 = Math.min(c, Math.floor((n + 1) * p));
  const logTerm0 =
    lgamma(n + 1) - lgamma(k0 + 1) - lgamma(n - k0 + 1) +
    k0 * Math.log(p) + (n - k0) * Math.log1p(-p);
  const term0 = Math.exp(logTerm0);
  let sum = term0;
  let term = term0;
  for (let k = k0 + 1; k <= c; k++) {
    term *= ((n - k + 1) / k) * (p / (1 - p));
    sum += term;
  }
  term = term0;
  for (let k = k0 - 1; k >= 0; k--) {
    term *= ((k + 1) / (n - k)) * ((1 - p) / p);
    sum += term;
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
      !Number.isInteger(defects) || n < 1 || n > 10000 || c < 0 || c >= n || defects < 0 || defects > n ||
      aqlPct <= 0 || ltpdPct <= aqlPct || ltpdPct >= 100) {
    return { ok: false, error: "Require integer 0 <= c < n <= 10000, defects >= 0, and 0 < AQL < LTPD < 100%." };
  }
  const paAtAql = binomAcceptProb(n, c, aqlPct / 100);
  const producerAlpha = 1 - paAtAql;
  const consumerBeta = binomAcceptProb(n, c, ltpdPct / 100);
  // AOQL by golden-section maximisation of p*Pa(p) (the old 0.1% grid missed
  // the peak entirely for large n / small AQL).
  let lo = 1e-9;
  let hi = 0.999999;
  const phi = (Math.sqrt(5) - 1) / 2;
  const aoqAt = (p: number) => p * binomAcceptProb(n, c, p);
  for (let i = 0; i < 100; i++) {
    const c1 = hi - phi * (hi - lo);
    const c2 = lo + phi * (hi - lo);
    if (aoqAt(c1) < aoqAt(c2)) lo = c1;
    else hi = c2;
  }
  const bestP = (lo + hi) / 2;
  const bestAoq = aoqAt(bestP);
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