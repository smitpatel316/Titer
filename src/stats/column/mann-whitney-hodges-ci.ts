// Tie-Corrected Mann-Whitney U, Exact Hodges-Lehmann Shift + Moses CI & Vargha-Delaney A12 (Roadmap S2-163).
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parseTwoGroupText(text: string): { ok: true; groupA: number[]; groupB: number[] } | { ok: false; error: string } {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return { ok: false, error: "Provide 2 lines: Group A values and Group B values." };
  const parseLine = (line: string, label: string) => {
    const colon = line.indexOf(":");
    const body = colon >= 0 ? line.slice(colon + 1) : line;
    const tokens = body.split(/[\s,;]+/).map((t) => t.trim()).filter(Boolean);
    const vals: number[] = [];
    for (let i = 0; i < tokens.length; i++) {
      const v = parseStrictFinite(tokens[i]);
      if (v === null) return { ok: false as const, error: `${label} token ${i + 1} ("${tokens[i]}") is not finite.` };
      vals.push(v);
    }
    if (vals.length < 2) return { ok: false as const, error: `${label} needs at least 2 observations.` };
    return { ok: true as const, vals };
  };
  const a = parseLine(lines[0], "Group A");
  if (!a.ok) return a;
  const b = parseLine(lines[1], "Group B");
  if (!b.ok) return b;
  return { ok: true, groupA: a.vals, groupB: b.vals };
}

function erf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const poly = ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t;
  return sign * (1 - poly * Math.exp(-ax * ax));
}
const normCdf = (x: number) => 0.5 * (1 + erf(x / Math.SQRT2));

function normInv(p: number): number {
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const plow = 0.02425;
  if (p < plow) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p <= 1 - plow) {
    const q = p - 0.5; const r = q * q;
    return ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }
  const q = Math.sqrt(-2 * Math.log(1 - p));
  return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
}

export type MannWhitneyHodgesResult =
  | {
      ok: true;
      uA: number;
      uB: number;
      zStat: number;
      pValue: number;
      hodgesLehmannShift: number;
      ciLow: number;
      ciHigh: number;
      rankBiserial: number;
      varghaDelaneyA12: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeMannWhitneyHodges(input: {
  groupA: number[];
  groupB: number[];
  alpha?: number;
}): MannWhitneyHodgesResult {
  const { groupA, groupB, alpha = 0.05 } = input;
  if (!Array.isArray(groupA) || !Array.isArray(groupB) || groupA.length < 2 || groupB.length < 2) {
    return { ok: false, error: "Each group must have at least 2 observations." };
  }
  if (!groupA.every(Number.isFinite) || !groupB.every(Number.isFinite)) {
    return { ok: false, error: "All observations must be finite numbers." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 0.5) {
    return { ok: false, error: "alpha must lie in (0, 0.5)." };
  }

  const nA = groupA.length;
  const nB = groupB.length;
  const N = nA + nB;
  const combined = [
    ...groupA.map((v) => ({ v, grp: "A" as const })),
    ...groupB.map((v) => ({ v, grp: "B" as const })),
  ].sort((x, y) => x.v - y.v);

  let rA = 0;
  let tieSum = 0;
  let i = 0;
  while (i < N) {
    let j = i;
    while (j < N && combined[j].v === combined[i].v) j++;
    const avgRank = 0.5 * (i + 1 + j);
    const t = j - i;
    if (t > 1) tieSum += t * t * t - t;
    for (let k = i; k < j; k++) if (combined[k].grp === "A") rA += avgRank;
    i = j;
  }

  const uA = rA - (nA * (nA + 1)) / 2;
  const uB = nA * nB - uA;
  const meanU = (nA * nB) / 2;
  const varU = ((nA * nB) / 12) * (N + 1 - tieSum / (N * (N - 1)));
  if (!(varU > 0)) return { ok: false, error: "All values across both groups are identical." };
  const sdU = Math.sqrt(varU);
  const diff = uA - meanU;
  const zStat = (Math.abs(diff) > 0.5 ? diff - Math.sign(diff) * 0.5 : 0) / sdU;
  const pValue = 2 * (1 - normCdf(Math.abs(zStat)));

  const diffs: number[] = [];
  for (const a of groupA) for (const b of groupB) diffs.push(a - b);
  diffs.sort((x, y) => x - y);
  const m = diffs.length;
  const hodgesLehmannShift = m % 2 === 1 ? diffs[m >> 1] : 0.5 * (diffs[(m >> 1) - 1] + diffs[m >> 1]);

  const zCrit = normInv(1 - alpha / 2);
  const kIdx = Math.max(0, Math.min(m - 1, Math.ceil(meanU - zCrit * sdU - 0.5) - 1));
  const hiIdx = Math.max(0, Math.min(m - 1, m - 1 - kIdx));
  const ciLow = diffs[kIdx];
  const ciHigh = diffs[hiIdx];

  const varghaDelaneyA12 = uA / (nA * nB);
  const rankBiserial = 2 * varghaDelaneyA12 - 1;

  return {
    ok: true,
    uA,
    uB,
    zStat,
    pValue,
    hodgesLehmannShift,
    ciLow,
    ciHigh,
    rankBiserial,
    varghaDelaneyA12,
    tableData: {
      columns: ["Metric", "Value", "Note"],
      rows: [
        ["Mann–Whitney U_A / U_B", `${uA.toFixed(1)} / ${uB.toFixed(1)}`, `nA=${nA}, nB=${nB}`],
        ["Tie-corrected z / p", `${zStat.toFixed(3)} / ${pValue < 0.0001 ? "<0.0001" : pValue.toFixed(4)}`, "Continuity corrected"],
        ["Hodges–Lehmann Shift (A−B)", hodgesLehmannShift.toFixed(4), `${((1 - alpha) * 100).toFixed(0)}% CI [${ciLow.toFixed(4)}, ${ciHigh.toFixed(4)}]`],
        ["Rank-biserial r / A₁₂", `${rankBiserial.toFixed(3)} / ${varghaDelaneyA12.toFixed(3)}`, "Effect size"],
      ],
    },
  };
}
