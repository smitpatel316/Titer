// Cucconi two-sample joint location-and-scale rank test (Roadmap S2-284).
import type { TableData } from "../../store/types";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

function parseList(line: string, label: string): Result<{ values: number[] }> {
  const tokens = line.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length < 3) {
    return { ok: false, error: `${label}: enter at least 3 finite numbers.` };
  }
  const values: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const n = Number(tokens[i]);
    if (!Number.isFinite(n)) {
      return { ok: false, error: `${label}: invalid number "${tokens[i]}".` };
    }
    values.push(n);
  }
  return finiteOk({ ok: true, values });
}

export function parseCucconiGroupsText(raw: string): Result<{ x: number[]; y: number[] }> {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length !== 2) {
    return { ok: false, error: "Enter exactly 2 lines (line 1 = Group X, line 2 = Group Y)." };
  }
  const rx = parseList(lines[0], "Group X");
  if (!rx.ok) return rx;
  const ry = parseList(lines[1], "Group Y");
  if (!ry.ok) return ry;
  return finiteOk({ ok: true, x: rx.values, y: ry.values });
}

export interface CucconiResult {
  m: number;
  n: number;
  uStat: number;
  vStat: number;
  rho: number;
  cucconiC: number;
  pValue: number;
  tableData: TableData;
}

export function computeCucconiLocationScale(input: {
  x: number[];
  y: number[];
}): Result<CucconiResult> {
  const { x, y } = input ?? {};
  if (!Array.isArray(x) || !Array.isArray(y) || x.length < 3 || y.length < 3) {
    return { ok: false, error: "Each group must contain at least 3 finite observations." };
  }
  if (x.some((v) => !Number.isFinite(v)) || y.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "All observations must be finite numbers." };
  }
  const m = x.length;
  const n = y.length;
  const N = m + n;
  const pooled = [
    ...x.map((v) => ({ v, g: 1 })),
    ...y.map((v) => ({ v, g: 2 })),
  ].sort((a, b) => a.v - b.v);

  if (pooled[0].v === pooled[N - 1].v) {
    return { ok: false, error: "Pooled observations are all identical (no rank variation)." };
  }

  // Assign midranks to ties
  const ranks = new Array<number>(N);
  let i = 0;
  while (i < N) {
    let j = i;
    while (j + 1 < N && pooled[j + 1].v === pooled[i].v) j++;
    const mid = (i + 1 + j + 1) / 2;
    for (let k = i; k <= j; k++) ranks[k] = mid;
    i = j + 1;
  }

  let sumS2 = 0;
  let sumCompS2 = 0;
  for (let k = 0; k < N; k++) {
    if (pooled[k].g === 2) {
      const s = ranks[k];
      const cs = N + 1 - s;
      sumS2 += s * s;
      sumCompS2 += cs * cs;
    }
  }

  // Exact permutation moments of the squared-midrank scores under
  // random assignment of n of the N scores to group Y. The textbook
  // no-tie mu/sigma/rho are wrong under ties (midranks shrink the
  // score variance); these reduce to them when there are no ties.
  let meanA = 0;
  let meanB = 0;
  for (let k = 0; k < N; k++) {
    meanA += ranks[k] * ranks[k];
    const cs = N + 1 - ranks[k];
    meanB += cs * cs;
  }
  meanA /= N;
  meanB /= N;
  let ssA = 0;
  let ssB = 0;
  let ssAB = 0;
  for (let k = 0; k < N; k++) {
    const da = ranks[k] * ranks[k] - meanA;
    const cs = N + 1 - ranks[k];
    const db = cs * cs - meanB;
    ssA += da * da;
    ssB += db * db;
    ssAB += da * db;
  }
  const sampleFactor = (n * (N - n)) / (N * (N - 1));
  const varA = sampleFactor * ssA;
  const varB = sampleFactor * ssB;
  if (!(varA > 0) || !(varB > 0)) {
    return { ok: false, error: "Squared-rank score variance is zero (degenerate ties)." };
  }
  const uStat = (sumS2 - n * meanA) / Math.sqrt(varA);
  const vStat = (sumCompS2 - n * meanB) / Math.sqrt(varB);
  const rho = (sampleFactor * ssAB) / Math.sqrt(varA * varB);
  const denom = 2 * (1 - rho * rho);
  if (denom <= 1e-12) {
    return { ok: false, error: "Degenerate Cucconi correlation denominator." };
  }
  const cucconiC = Math.max(0, (uStat * uStat + vStat * vStat - 2 * rho * uStat * vStat) / denom);
  const pValue = Math.exp(-cucconiC); // Cucconi (1968): asymptotic Exp(1) null

  const tableData: TableData = {
    columns: ["Cucconi Test Metric", "Value", "Note"],
    rows: [
      ["Group Sizes (m / n)", `${m} / ${n}`, `N = ${N}`],
      ["U / V Standardized Scores", `${uStat.toFixed(4)} / ${vStat.toFixed(4)}`, `ρ = ${rho.toFixed(4)}`],
      ["Cucconi C Statistic", cucconiC.toFixed(4), "Joint location & scale"],
      ["Asymptotic p-value (Exp(1))", pValue === 0 ? "<1e-300" : pValue < 0.00001 ? pValue.toExponential(2) : pValue.toFixed(5), pValue < 0.05 ? "Reject H₀ (α=0.05)" : "Retain H₀"],
    ],
  };

  return finiteOk({ ok: true, m, n, uStat, vStat, rho, cucconiC, pValue, tableData });
}
