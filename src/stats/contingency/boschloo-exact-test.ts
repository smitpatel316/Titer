// Boschloo unconditional exact test for 2x2 tables: Fisher p-value as
// the ordering statistic, maximised over the common-probability
// nuisance parameter (Roadmap S2-225).
import type { TableData } from "../../store/types";
import { lgamma } from "../distributions";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseTwoByTwoText(raw: string): Result<{ a: number; b: number; c: number; d: number }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length !== 2) return { ok: false, error: "Provide two rows: 'successes, failures' per group." };
  const cells: number[] = [];
  for (let i = 0; i < 2; i++) {
    const parts = lines[i].split(/[,;\t\s]+/).filter(Boolean);
    if (parts.length !== 2) return { ok: false, error: `Row ${i + 1} must be: successes, failures.` };
    for (const t of parts) {
      if (!/^\d+$/.test(t)) return { ok: false, error: `Count "${t}" must be a non-negative integer.` };
      cells.push(Number(t));
    }
  }
  return { ok: true, a: cells[0], b: cells[1], c: cells[2], d: cells[3] };
}

function logChoose(n: number, k: number): number {
  return lgamma(n + 1) - lgamma(k + 1) - lgamma(n - k + 1);
}

/** Two-sided Fisher exact p for table (x, n1-x; y, n2-y). */
function fisherP(x: number, n1: number, y: number, n2: number): number {
  const s = x + y;
  const lo = Math.max(0, s - n2);
  const hi = Math.min(n1, s);
  const logDenom = logChoose(n1 + n2, s);
  const probs: number[] = [];
  for (let k = lo; k <= hi; k++) {
    probs.push(Math.exp(logChoose(n1, k) + logChoose(n2, s - k) - logDenom));
  }
  const pObs = probs[x - lo];
  return Math.min(1, probs.filter((p) => p <= pObs * (1 + 1e-9)).reduce((acc, p) => acc + p, 0));
}

export interface BoschlooResult {
  fisherP: number;
  boschlooP: number;
  nuisanceAtMax: number;
  tableData: TableData;
}

export function computeBoschloo(input: { a: number; b: number; c: number; d: number }): Result<BoschlooResult> {
  const { a, b, c, d } = input ?? ({} as never);
  if ([a, b, c, d].some((v) => !Number.isInteger(v) || v < 0)) {
    return { ok: false, error: "All four counts must be non-negative integers." };
  }
  const n1 = a + b;
  const n2 = c + d;
  if (n1 < 1 || n2 < 1) return { ok: false, error: "Each group needs at least 1 observation." };
  if (n1 > 100 || n2 > 100) return { ok: false, error: "At most 100 observations per group are supported." };
  const pObs = fisherP(a, n1, c, n2);
  // Rejection region: tables whose Fisher p is at most the observed.
  // Group region weights by total successes s so the nuisance
  // probability is a short polynomial in pi.
  const logWeightByS = new Array<number>(n1 + n2 + 1).fill(-Infinity);
  for (let x = 0; x <= n1; x++) {
    for (let y = 0; y <= n2; y++) {
      if (fisherP(x, n1, y, n2) <= pObs * (1 + 1e-9)) {
        const s = x + y;
        const lw = logChoose(n1, x) + logChoose(n2, y);
        logWeightByS[s] = logWeightByS[s] === -Infinity
          ? lw
          : Math.max(logWeightByS[s], lw) + Math.log1p(Math.exp(-Math.abs(logWeightByS[s] - lw)));
      }
    }
  }
  const n = n1 + n2;
  const probAt = (pi: number): number => {
    if (pi <= 0) return logWeightByS[0] === -Infinity ? 0 : Math.exp(logWeightByS[0]);
    if (pi >= 1) return logWeightByS[n] === -Infinity ? 0 : Math.exp(logWeightByS[n]);
    let maxLog = -Infinity;
    const terms: number[] = [];
    for (let s = 0; s <= n; s++) {
      if (logWeightByS[s] === -Infinity) continue;
      const t = logWeightByS[s] + s * Math.log(pi) + (n - s) * Math.log(1 - pi);
      terms.push(t);
      if (t > maxLog) maxLog = t;
    }
    return Math.exp(maxLog) * terms.reduce((acc, t) => acc + Math.exp(t - maxLog), 0);
  };
  // Grid search then golden-section refinement around the best cell.
  let bestPi = 0.5;
  let bestP = -1;
  const grid = 2000;
  for (let i = 0; i <= grid; i++) {
    const pi = i / grid;
    const p = probAt(pi);
    if (p > bestP) { bestP = p; bestPi = pi; }
  }
  let lo = Math.max(0, bestPi - 1 / grid);
  let hi = Math.min(1, bestPi + 1 / grid);
  const invPhi = (Math.sqrt(5) - 1) / 2;
  let x1 = hi - invPhi * (hi - lo);
  let x2 = lo + invPhi * (hi - lo);
  for (let iter = 0; iter < 80; iter++) {
    if (probAt(x1) < probAt(x2)) { lo = x1; x1 = x2; x2 = lo + invPhi * (hi - lo); }
    else { hi = x2; x2 = x1; x1 = hi - invPhi * (hi - lo); }
  }
  let nuisanceAtMax = (lo + hi) / 2;
  const refinedP = probAt(nuisanceAtMax);
  if (bestP > refinedP) nuisanceAtMax = bestPi;
  let boschlooP = Math.min(1, Math.max(bestP, refinedP));
  if (pObs > 0.999999) {
    // Every table is in the region; probability is 1 for all pi.
    boschlooP = 1;
    nuisanceAtMax = (a + c) / n;
  }
  if (![pObs, boschlooP, nuisanceAtMax].every(Number.isFinite)) {
    return { ok: false, error: "Result is not finite; check input magnitudes." };
  }
  const tableData: TableData = {
    columns: ["Boschloo exact test", "Value"],
    rows: [
      ["Table", `[[${a}, ${b}], [${c}, ${d}]]`],
      ["Fisher exact P (two-sided)", pObs.toExponential(4)],
      ["Boschloo P (unconditional)", boschlooP.toExponential(4)],
      ["Nuisance pi at maximum", nuisanceAtMax.toFixed(4)],
    ],
  };
  return { ok: true, fisherP: pObs, boschlooP, nuisanceAtMax, tableData };
}
