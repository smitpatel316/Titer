// Lepage two-sample joint location-and-scale nonparametric test (Roadmap S2-282).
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

export function parseTwoGroupText(raw: string): Result<{ x: number[]; y: number[] }> {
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

export interface LepageResult {
  n1: number;
  n2: number;
  zWilcoxon: number;
  zAnsari: number;
  lepageD: number;
  pValue: number;
  tableData: TableData;
}

export function computeLepageLocationScale(input: { x: number[]; y: number[] }): Result<LepageResult> {
  const { x, y } = input ?? {};
  if (!Array.isArray(x) || !Array.isArray(y) || x.length < 3 || y.length < 3) {
    return { ok: false, error: "Each group must contain at least 3 finite observations." };
  }
  if (x.some((v) => !Number.isFinite(v)) || y.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "All observations must be finite numbers." };
  }
  const n1 = x.length;
  const n2 = y.length;
  const N = n1 + n2;
  const pooled = [
    ...x.map((v) => ({ v, g: 1 })),
    ...y.map((v) => ({ v, g: 2 })),
  ].sort((a, b) => a.v - b.v);

  // Midrank Wilcoxon and Ansari-Bradley scores across tie groups
  const wRanks = new Array<number>(N);
  const abScores = new Array<number>(N);
  let i = 0;
  while (i < N) {
    let j = i;
    while (j + 1 < N && pooled[j + 1].v === pooled[i].v) j++;
    let sumW = 0;
    let sumAb = 0;
    for (let k = i; k <= j; k++) {
      const pos = k + 1;
      sumW += pos;
      sumAb += Math.min(pos, N + 1 - pos);
    }
    const cnt = j - i + 1;
    for (let k = i; k <= j; k++) {
      wRanks[k] = sumW / cnt;
      abScores[k] = sumAb / cnt;
    }
    i = j + 1;
  }

  let wObs = 0;
  let abObs = 0;
  let sumW = 0;
  let sumW2 = 0;
  let sumAb = 0;
  let sumAb2 = 0;
  for (let k = 0; k < N; k++) {
    sumW += wRanks[k];
    sumW2 += wRanks[k] * wRanks[k];
    sumAb += abScores[k];
    sumAb2 += abScores[k] * abScores[k];
    if (pooled[k].g === 1) {
      wObs += wRanks[k];
      abObs += abScores[k];
    }
  }
  const ew = (n1 / N) * sumW;
  const vw = ((n1 * n2) / (N * (N - 1))) * (sumW2 - (sumW * sumW) / N);
  const eab = (n1 / N) * sumAb;
  const vab = ((n1 * n2) / (N * (N - 1))) * (sumAb2 - (sumAb * sumAb) / N);
  if (vw <= 1e-15 || vab <= 1e-15) {
    return { ok: false, error: "Rank variance is zero (all values identical or degenerate ties)." };
  }
  const zWilcoxon = (wObs - ew) / Math.sqrt(vw);
  const zAnsari = (abObs - eab) / Math.sqrt(vab);
  const lepageD = zWilcoxon * zWilcoxon + zAnsari * zAnsari;
  const pValue = Math.exp(-lepageD / 2); // Exact survival function of chi2(df=2)

  const tableData: TableData = {
    columns: ["Lepage Test Component", "Statistic", "Note"],
    rows: [
      ["Group Sizes (n₁ / n₂)", `${n1} / ${n2}`, `N = ${N}`],
      ["Wilcoxon Location Z_W", zWilcoxon.toFixed(4), "Shift in location"],
      ["Ansari-Bradley Scale Z_AB", zAnsari.toFixed(4), "Shift in dispersion"],
      ["Lepage D = Z_W² + Z_AB²", lepageD.toFixed(4), "χ²(df = 2)"],
      ["Asymptotic p-value", pValue === 0 ? "<1e-300" : pValue < 0.00001 ? pValue.toExponential(2) : pValue.toFixed(5), pValue < 0.05 ? "Reject H₀ (α=0.05)" : "Retain H₀"],
    ],
  };

  return finiteOk({ ok: true, n1, n2, zWilcoxon, zAnsari, lepageD, pValue, tableData });
}
