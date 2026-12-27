// Brunner-Munzel Stochastic Equality & Vargha-Delaney / Cliff's Delta Suite (Roadmap S2-90).
import { centralTCdf, centralTQuantile } from "../distributions";
import type { TableData } from "../../store/types";

export interface BrunnerMunzelSuccess {
  ok: true;
  nX: number;
  nY: number;
  pHat: number;
  varghaDelaneyA12: number;
  cliffsDelta: number;
  se: number;
  df: number;
  wStat: number;
  pValue: number;
  ciLow: number;
  ciHigh: number;
  completeSeparation: boolean;
  significant: boolean;
  tableData: TableData;
}

export interface BrunnerMunzelError {
  ok: false;
  error: string;
}

export type BrunnerMunzelResult = BrunnerMunzelSuccess | BrunnerMunzelError;

function parseStrictFinite(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function parseStrictNumberList(
  text: string,
): { ok: true; values: number[] } | { ok: false; error: string } {
  const tokens = text
    .split(/[\r\n,;\t\s]+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0);
  if (tokens.length === 0) {
    return { ok: false, error: "Enter at least 3 numeric values." };
  }
  const values: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const v = parseStrictFinite(tokens[i]);
    if (v === null) {
      return { ok: false, error: `Invalid numeric value "${tokens[i]}" at position ${i + 1}.` };
    }
    values.push(v);
  }
  return { ok: true, values };
}

function midranks(values: number[]): number[] {
  const n = values.length;
  const indexed = values.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const ranks = new Array<number>(n);
  let i = 0;
  while (i < n) {
    let j = i;
    while (j + 1 < n && indexed[j + 1].v === indexed[i].v) j++;
    const avgRank = 0.5 * (i + j) + 1;
    for (let k = i; k <= j; k++) ranks[indexed[k].i] = avgRank;
    i = j + 1;
  }
  return ranks;
}

export function analyzeBrunnerMunzel(input: {
  groupX: number[];
  groupY: number[];
  alpha?: number;
}): BrunnerMunzelResult {
  const { groupX, groupY, alpha = 0.05 } = input;
  if (!Array.isArray(groupX) || !Array.isArray(groupY) || groupX.length < 3 || groupY.length < 3) {
    return { ok: false, error: "Brunner–Munzel test requires at least 3 observations in each group." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { ok: false, error: "Alpha must be strictly between 0 and 1." };
  }
  if (groupX.some((v) => !Number.isFinite(v)) || groupY.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "All observations must be finite numbers." };
  }

  const nX = groupX.length;
  const nY = groupY.length;
  const nTotal = nX + nY;

  const pooledRanks = midranks([...groupX, ...groupY]);
  const r1 = pooledRanks.slice(0, nX);
  const r2 = pooledRanks.slice(nX);
  const rx = midranks(groupX);
  const ry = midranks(groupY);

  const r1Bar = r1.reduce((a, b) => a + b, 0) / nX;
  const r2Bar = r2.reduce((a, b) => a + b, 0) / nY;
  const pHat = (r2Bar - r1Bar) / nTotal + 0.5;
  const varghaDelaneyA12 = 1 - pHat;
  // Cliff's delta is P(X > Y) - P(X < Y) = 2*A12 - 1 = 1 - 2*pHat
  // (pHat here is P(X < Y) + 0.5*P(X = Y), so the sign flips).
  const cliffsDelta = 1 - 2 * pHat;

  let ss1 = 0;
  for (let i = 0; i < nX; i++) {
    const d = r1[i] - rx[i] - r1Bar + (nX + 1) / 2;
    ss1 += d * d;
  }
  let ss2 = 0;
  for (let j = 0; j < nY; j++) {
    const d = r2[j] - ry[j] - r2Bar + (nY + 1) / 2;
    ss2 += d * d;
  }

  const s1sq = ss1 / (nX - 1);
  const s2sq = ss2 / (nY - 1);
  const v1 = s1sq / (nY * nY);
  const v2 = s2sq / (nX * nX);
  const varPHat = v1 / nX + v2 / nY;
  const se = Math.sqrt(varPHat);

  let df = nTotal - 2;
  let wStat = 0;
  let pValue = 1;
  let ciLow = 0.5;
  let ciHigh = 0.5;
  let completeSeparation = false;

  if (se <= 1e-15) {
    if (Math.abs(pHat - 0.5) > 1e-12) {
      completeSeparation = true;
      wStat = Math.sign(pHat - 0.5) * Infinity;
      // Exact permutation floor: under complete separation only 2 of
      // the C(nX+nY, nX) label assignments are as extreme, so p cannot
      // be 0 (n=3+3 floor is 0.1). CI remains degenerate at pHat and is
      // labelled as such in the table.
      let logComb = 0;
      for (let i = 1; i <= nX; i++) logComb += Math.log(nTotal - nX + i) - Math.log(i);
      pValue = Math.min(1, 2 * Math.exp(-logComb));
      ciLow = pHat;
      ciHigh = pHat;
    } else {
      wStat = 0;
      pValue = 1;
      ciLow = 0.5;
      ciHigh = 0.5;
    }
  } else {
    const t1 = v1 / nX;
    const t2 = v2 / nY;
    const dfDen = (t1 * t1) / (nX - 1) + (t2 * t2) / (nY - 1);
    df = dfDen > 1e-30 ? (varPHat * varPHat) / dfDen : nTotal - 2;
    wStat = (pHat - 0.5) / se;
    pValue = Math.min(1, Math.max(0, 2 * (1 - centralTCdf(Math.abs(wStat), df))));
    const tCrit = centralTQuantile(1 - alpha / 2, df);
    ciLow = Math.max(0, pHat - tCrit * se);
    ciHigh = Math.min(1, pHat + tCrit * se);
  }

  const significant = pValue < alpha;
  const fmtP = (p: number) => (p < 1e-4 && p > 0 ? p.toExponential(2) : p.toFixed(4));
  const tableData: TableData = {
    columns: ["Metric", "Value", "Notes"],
    rows: [
      ["P(X < Y) + 0.5·P(X = Y)", pHat.toFixed(4), se <= 1e-15 ? "CI degenerate (zero placement variance); see exact p" : `${((1 - alpha) * 100).toFixed(0)}% CI: [${ciLow.toFixed(4)}, ${ciHigh.toFixed(4)}]`],
      ["Vargha–Delaney A₁₂", varghaDelaneyA12.toFixed(4), "P(X > Y) + 0.5·P(X = Y)"],
      ["Cliff's δ", cliffsDelta.toFixed(4), "P(X > Y) − P(X < Y) = 1 − 2·p̂ in [−1, 1]"],
      ["Brunner–Munzel W", Number.isFinite(wStat) ? wStat.toFixed(3) : wStat > 0 ? "+Inf" : "−Inf", completeSeparation ? "Complete separation" : `df = ${df.toFixed(2)}`],
      ["Two-sided p-value", fmtP(pValue), significant ? `Significant (p < ${alpha})` : `Not significant (p >= ${alpha})`],
    ],
  };

  return {
    ok: true,
    nX,
    nY,
    pHat,
    varghaDelaneyA12,
    cliffsDelta,
    se,
    df,
    wStat,
    pValue,
    ciLow,
    ciHigh,
    completeSeparation,
    significant,
    tableData,
  };
}
