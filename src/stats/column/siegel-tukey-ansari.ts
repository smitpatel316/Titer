// Siegel-Tukey & Ansari-Bradley Nonparametric Scale Dispersion Tests (Roadmap S2-195).
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseTwoSampleListsText(raw: string): Result<{ x: number[]; y: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length !== 2) return { ok: false, error: "Provide exactly 2 lines (one per sample)." };
  const parseLine = (l: string) => {
    const body = l.includes(":") ? l.slice(l.indexOf(":") + 1) : l;
    const toks = body.split(/[,\t;\s]+/).map((s) => s.trim()).filter(Boolean);
    const vals: number[] = [];
    for (const tok of toks) {
      const n = Number(tok);
      if (!Number.isFinite(n)) return null;
      vals.push(n);
    }
    return vals;
  };
  const x = parseLine(lines[0]);
  const y = parseLine(lines[1]);
  if (!x || !y) return { ok: false, error: "All sample values must be finite numbers." };
  if (x.length < 4 || y.length < 4) return { ok: false, error: "Each sample needs at least 4 observations." };
  return { ok: true, x, y };
}

function normalCdf(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const poly = t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  const pdf = Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
  return z >= 0 ? 1 - pdf * poly : pdf * poly;
}

function median(v: number[]): number {
  const s = [...v].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function variance(v: number[]): number {
  const m = v.reduce((a, b) => a + b, 0) / v.length;
  return v.reduce((s, x) => s + (x - m) ** 2, 0) / (v.length - 1);
}

export interface SiegelTukeyAnsariResult {
  n1: number;
  n2: number;
  ansariStat: number;
  ansariZ: number;
  ansariP: number;
  siegelTukeyStat: number;
  siegelTukeyZ: number;
  siegelTukeyP: number;
  varianceRatioF: number;
  tableData: TableData;
}

export function computeSiegelTukeyAnsari(input: {
  x: number[];
  y: number[];
  alignMedians?: boolean;
}): Result<SiegelTukeyAnsariResult> {
  const { x, y } = input ?? {};
  const alignMedians = input?.alignMedians ?? true;
  if (!Array.isArray(x) || !Array.isArray(y) || x.length < 4 || y.length < 4) {
    return { ok: false, error: "Each sample requires at least 4 finite numbers." };
  }
  if (x.some((v) => !Number.isFinite(v)) || y.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "Non-finite value detected in input samples." };
  }
  const n1 = x.length;
  const n2 = y.length;
  const n = n1 + n2;
  const medX = median(x);
  const medY = median(y);
  const xa = alignMedians ? x.map((v) => v - medX) : x;
  const ya = alignMedians ? y.map((v) => v - medY) : y;

  const combined = [
    ...xa.map((v) => ({ v, grp: 1 })),
    ...ya.map((v) => ({ v, grp: 2 })),
  ].sort((a, b) => a.v - b.v);

  // Ansari-Bradley symmetric scores: 1, 2, ..., k, k, ..., 2, 1
  const abScores = Array.from({ length: n }, (_, i) => Math.min(i + 1, n - i));
  // Siegel-Tukey alternating extreme ranks: 1, 4, 5, ..., 6, 3, 2
  const stScores = Array<number>(n).fill(0);
  let lo = 0;
  let hi = n - 1;
  let r = 1;
  while (lo <= hi) {
    if (lo === hi) { stScores[lo] = r++; break; }
    stScores[lo++] = r++;
    if (lo <= hi) stScores[hi--] = r++;
    if (lo <= hi) stScores[hi--] = r++;
    if (lo <= hi) stScores[lo++] = r++;
  }

  // Tie-averaged assignment for both score vectors
  let ansariStat = 0;
  let siegelTukeyStat = 0;
  const abAssigned = Array<number>(n).fill(0);
  const stAssigned = Array<number>(n).fill(0);
  for (let i = 0; i < n; ) {
    let j = i;
    while (j < n && combined[j].v === combined[i].v) j++;
    const cnt = j - i;
    const abAvg = abScores.slice(i, j).reduce((a, b) => a + b, 0) / cnt;
    const stAvg = stScores.slice(i, j).reduce((a, b) => a + b, 0) / cnt;
    for (let t = i; t < j; t++) {
      abAssigned[t] = abAvg;
      stAssigned[t] = stAvg;
      if (combined[t].grp === 1) {
        ansariStat += abAvg;
        siegelTukeyStat += stAvg;
      }
    }
    i = j;
  }

  // Finite-population hypergeometric mean/variance for sum of scores in sample 1
  const statsFor = (scores: number[]) => {
    const mu = scores.reduce((a, b) => a + b, 0) / n;
    const varPop = scores.reduce((s, a) => s + (a - mu) ** 2, 0) / (n - 1);
    const mean1 = n1 * mu;
    const var1 = (n1 * n2 * varPop) / n;
    return { mean1, var1 };
  };
  const abDist = statsFor(abAssigned);
  const stDist = statsFor(stAssigned);
  const ansariZ = abDist.var1 > 1e-12 ? (ansariStat - abDist.mean1) / Math.sqrt(abDist.var1) : 0;
  const siegelTukeyZ = stDist.var1 > 1e-12 ? (siegelTukeyStat - stDist.mean1) / Math.sqrt(stDist.var1) : 0;
  const ansariP = Math.min(1, Math.max(0, 2 * (1 - normalCdf(Math.abs(ansariZ)))));
  const siegelTukeyP = Math.min(1, Math.max(0, 2 * (1 - normalCdf(Math.abs(siegelTukeyZ)))));
  const vx = variance(x);
  const vy = variance(y);
  const varianceRatioF = vy > 0 ? vx / vy : vx > 0 ? Infinity : 1;

  const tableData: TableData = {
    columns: ["Test", "Statistic / Z", "Two-sided p"],
    rows: [
      ["Ansari-Bradley", `AB=${ansariStat.toFixed(1)} (Z=${ansariZ.toFixed(3)})`, ansariP.toFixed(4)],
      ["Siegel-Tukey", `ST=${siegelTukeyStat.toFixed(1)} (Z=${siegelTukeyZ.toFixed(3)})`, siegelTukeyP.toFixed(4)],
      ["Variance ratio F", Number.isFinite(varianceRatioF) ? varianceRatioF.toFixed(3) : "Inf", `n1=${n1}, n2=${n2}`],
    ],
  };

  return { ok: true, n1, n2, ansariStat, ansariZ, ansariP, siegelTukeyStat, siegelTukeyZ, siegelTukeyP, varianceRatioF, tableData };
}
