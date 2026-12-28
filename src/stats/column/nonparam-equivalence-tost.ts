// Nonparametric Mann-Whitney / Hodges-Lehmann Equivalence (TOST) (Roadmap S2-148).
import { normalCdf, normalQuantile } from "../distributions";
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parseNumberSeries(
  text: string,
): { ok: true; values: number[] } | { ok: false; error: string } {
  const tokens = text
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  if (tokens.length === 0) return { ok: false, error: "Enter at least 4 numeric observations." };
  const values: number[] = [];
  for (const tok of tokens) {
    const v = parseStrictFinite(tok);
    if (v === null) return { ok: false, error: `Invalid numeric value: "${tok}".` };
    values.push(v);
  }
  return { ok: true, values };
}

function mannWhitneyZ(a: number[], b: number[]): number {
  const nA = a.length;
  const nB = b.length;
  const N = nA + nB;
  const combined = [
    ...a.map((v) => ({ v, grp: 0 as const })),
    ...b.map((v) => ({ v, grp: 1 as const })),
  ].sort((x, y) => x.v - y.v);

  let rankSumB = 0;
  let tieSum = 0;
  let i = 0;
  while (i < N) {
    let j = i;
    while (j + 1 < N && combined[j + 1].v === combined[i].v) j++;
    const avgRank = (i + j) / 2 + 1;
    const t = j - i + 1;
    if (t > 1) tieSum += t * t * t - t;
    for (let k = i; k <= j; k++) {
      if (combined[k].grp === 1) rankSumB += avgRank;
    }
    i = j + 1;
  }
  const uB = rankSumB - (nB * (nB + 1)) / 2;
  const mu = (nA * nB) / 2;
  const varU = ((nA * nB) / 12) * (N + 1 - tieSum / (N * (N - 1)));
  if (!(varU > 0)) return uB > mu ? Infinity : uB < mu ? -Infinity : 0;
  return (uB - mu) / Math.sqrt(varU);
}

export type NonparamTostResult =
  | {
      ok: true;
      nA: number;
      nB: number;
      margin: number;
      alpha: number;
      hodgesLehmann: number;
      ciLow: number;
      ciHigh: number;
      zLow: number;
      pLow: number;
      zHigh: number;
      pHigh: number;
      pTost: number;
      equivalent: boolean;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeNonparamTost(input: {
  groupA: number[];
  groupB: number[];
  margin: number;
  alpha?: number;
}): NonparamTostResult {
  const { groupA, groupB, margin, alpha = 0.05 } = input;
  if (!Array.isArray(groupA) || !Array.isArray(groupB) || groupA.length < 4 || groupB.length < 4) {
    return { ok: false, error: "Each group requires at least 4 observations." };
  }
  if (groupA.length * groupB.length > 250_000) {
    return { ok: false, error: "Pairwise product nA × nB exceeds 250,000 cap." };
  }
  if (groupA.some((v) => !Number.isFinite(v)) || groupB.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "All observations must be finite numbers." };
  }
  if (!Number.isFinite(margin) || margin <= 0) {
    return { ok: false, error: "Equivalence margin must be finite and > 0." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 0.25) {
    return { ok: false, error: "Alpha must lie strictly in (0, 0.25)." };
  }

  const nA = groupA.length;
  const nB = groupB.length;
  const diffs: number[] = new Array(nA * nB);
  let idx = 0;
  for (let i = 0; i < nA; i++) {
    for (let j = 0; j < nB; j++) {
      diffs[idx++] = groupB[j] - groupA[i];
    }
  }
  if (diffs.some((d) => !Number.isFinite(d))) return { ok: false, error: "Group values overflow double precision; rescale units and retry." };
  diffs.sort((x, y) => x - y);
  const m = diffs.length;
  const hodgesLehmann =
    m % 2 === 1 ? diffs[(m - 1) / 2] : (diffs[m / 2 - 1] + diffs[m / 2]) / 2;

  const zCrit = normalQuantile(1 - alpha);
  const sdU = Math.sqrt((nA * nB * (nA + nB + 1)) / 12);
  const rawLo = Math.floor(m / 2 - zCrit * sdU);
  const rawHi = Math.ceil(m / 2 + zCrit * sdU) - 1;
  const ciLow = diffs[Math.max(0, Math.min(m - 1, rawLo))];
  const ciHigh = diffs[Math.max(0, Math.min(m - 1, rawHi))];

  // H01: delta <= -margin  => test B vs (A - margin), upper tail
  const zLow = mannWhitneyZ(groupA.map((x) => x - margin), groupB);
  const pLow = Math.max(0, Math.min(1, 1 - normalCdf(zLow)));
  // H02: delta >= +margin  => test B vs (A + margin), lower tail
  const zHigh = mannWhitneyZ(groupA.map((x) => x + margin), groupB);
  const pHigh = Math.max(0, Math.min(1, normalCdf(zHigh)));

  const pTost = Math.max(pLow, pHigh);
  const equivalent = pTost < alpha;

  return {
    ok: true,
    nA,
    nB,
    margin,
    alpha,
    hodgesLehmann,
    ciLow,
    ciHigh,
    zLow,
    pLow,
    zHigh,
    pHigh,
    pTost,
    equivalent,
    tableData: {
      columns: ["Metric", "Value", "Detail"],
      rows: [
        ["Verdict", equivalent ? "Equivalent" : "Not Equivalent", `±${margin} margin, α = ${alpha}`],
        ["Hodges–Lehmann Shift (B − A)", hodgesLehmann.toFixed(4), `${(100 * (1 - 2 * alpha)).toFixed(0)}% CI [${ciLow.toFixed(4)}, ${ciHigh.toFixed(4)}]`],
        ["Lower Bound (Δ > −m)", `z = ${zLow.toFixed(2)}`, `p = ${pLow < 1e-4 ? pLow.toExponential(2) : pLow.toFixed(4)}`],
        ["Upper Bound (Δ < +m)", `z = ${zHigh.toFixed(2)}`, `p = ${pHigh < 1e-4 ? pHigh.toExponential(2) : pHigh.toFixed(4)}`],
        ["TOST p-value (max)", pTost < 1e-4 ? pTost.toExponential(2) : pTost.toFixed(4), `nA=${nA}, nB=${nB}`],
      ],
    },
  };
}
