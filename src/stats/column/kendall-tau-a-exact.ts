// Kendall's tau-a concordance metric with tie disclosure (Roadmap S2-325).
import type { TableData } from "../../store/types";
import { finiteOk } from "../../lib/finite-result";
import { normalCdf } from "../distributions";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseKendallTauAPairsText(raw: string): Result<{ x: number[]; y: number[] }> {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 5) {
    return { ok: false, error: "Enter at least 5 paired rows: x y." };
  }
  const x: number[] = [];
  const y: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[\t,;]+|\s+/).filter(Boolean);
    if (parts.length !== 2) {
      return { ok: false, error: `Row ${i + 1}: expected exactly 2 numbers (x y).` };
    }
    const a = Number(parts[0]);
    const b = Number(parts[1]);
    if (!Number.isFinite(a) || !Number.isFinite(b)) {
      return { ok: false, error: `Row ${i + 1}: invalid finite number.` };
    }
    x.push(a);
    y.push(b);
  }
  return finiteOk({ ok: true, x, y });
}

export interface KendallTauAResult {
  n: number;
  concordant: number;
  discordant: number;
  tiesX: number;
  tiesY: number;
  scoreS: number;
  totalPairs: number;
  tauA: number;
  zScore: number;
  pValue: number;
  tableData: TableData;
}

export function computeKendallTauAExact(input: {
  x: number[];
  y: number[];
}): Result<KendallTauAResult> {
  const { x, y } = input ?? {};
  if (!Array.isArray(x) || !Array.isArray(y) || x.length < 5 || x.length !== y.length) {
    return { ok: false, error: "Provide two equal-length arrays with at least 5 finite pairs." };
  }
  if (x.some((v) => !Number.isFinite(v)) || y.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "All observations must be finite numbers." };
  }
  const n = x.length;
  let concordant = 0;
  let discordant = 0;
  let tiesX = 0;
  let tiesY = 0;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const dx = x[j] - x[i];
      const dy = y[j] - y[i];
      if (dx === 0 && dy === 0) {
        tiesX++;
        tiesY++;
      } else if (dx === 0) {
        tiesX++;
      } else if (dy === 0) {
        tiesY++;
      } else if (dx * dy > 0) {
        concordant++;
      } else {
        discordant++;
      }
    }
  }
  const totalPairs = (n * (n - 1)) / 2;
  const scoreS = concordant - discordant;
  const tauA = scoreS / totalPairs;
  // Tie group sizes for the variance correction.
  const tieGroups = (arr: number[]): number[] => {
    const sortedArr = [...arr].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const groups: number[] = [];
    let run = 1;
    for (let i = 1; i <= sortedArr.length; i++) {
      if (i < sortedArr.length && sortedArr[i] === sortedArr[i - 1]) run++;
      else { if (run > 1) groups.push(run); run = 1; }
    }
    return groups;
  };
  const tx = tieGroups(x);
  const ty = tieGroups(y);
  const sumT = (gs: number[], f: (t: number) => number) => gs.reduce((s, t) => s + f(t), 0);
  // Tie-corrected Var(S) (Kendall); the no-tie form overstates the
  // variance under ties. z is reported for reference; the p-value is
  // exact (inversion-count DP) when there are no ties and n <= 30 —
  // the normal form fabricates significance at small n (n = 5, one
  // discordant pair: normal p = 0.050 vs exact 10/120 = 0.083).
  const varS =
    (n * (n - 1) * (2 * n + 5)
      - sumT(tx, (t) => t * (t - 1) * (2 * t + 5))
      - sumT(ty, (t) => t * (t - 1) * (2 * t + 5))) / 18
    + (sumT(tx, (t) => t * (t - 1) * (t - 2)) * sumT(ty, (t) => t * (t - 1) * (t - 2)))
      / (9 * n * (n - 1) * (n - 2))
    + (sumT(tx, (t) => t * (t - 1)) * sumT(ty, (t) => t * (t - 1))) / (2 * n * (n - 1));
  const zScore = varS > 0 ? scoreS / Math.sqrt(varS) : 0;
  let pValue: number;
  let pMethod: string;
  if (tx.length === 0 && ty.length === 0 && n <= 30) {
    // Distribution of the inversion (discordant) count: inserting the
    // s-th element adds a uniform 0..s-1 inversions. Probabilities,
    // not counts, so n = 30 cannot overflow.
    let dp = [1];
    for (let s = 2; s <= n; s++) {
      const next = new Array<number>(dp.length + s - 1).fill(0);
      for (let k = 0; k < dp.length; k++) {
        if (dp[k] === 0) continue;
        for (let add = 0; add < s; add++) next[k + add] += dp[k] / s;
      }
      dp = next;
    }
    pValue = 0;
    for (let inv = 0; inv < dp.length; inv++) {
      if (Math.abs(totalPairs - 2 * inv) >= Math.abs(scoreS)) pValue += dp[inv];
    }
    pValue = Math.min(1, pValue);
    pMethod = "exact (inversion-count DP)";
  } else {
    pValue = varS > 0
      ? Math.min(1, Math.max(0, 2 * (1 - normalCdf(Math.abs(zScore)))))
      : 1;
    pMethod = "normal approx., tie-corrected Var(S)";
  }

  const tableData: TableData = {
    columns: ["Kendall τ-a Metric", "Value", "Note"],
    rows: [
      ["Pairs (n / C / D)", `${n} / ${concordant} / ${discordant}`, `Total pairs = ${totalPairs}`],
      ["Ties (X / Y)", `${tiesX} / ${tiesY}`, "Not penalized in τ-a denom."],
      ["Kendall τ-a / z", `${tauA.toFixed(4)} / ${zScore.toFixed(4)}`, `S = ${scoreS}`],
      ["Two-sided p-value", pValue < 1e-6 ? "< 0.000001" : pValue.toFixed(6), `${pMethod}; ${pValue < 0.05 ? "Reject independence" : "Retain H₀"}`],
    ],
  };

  return finiteOk({ ok: true, n, concordant, discordant, tiesX, tiesY, scoreS, totalPairs, tauA, zScore, pValue, tableData });
}
