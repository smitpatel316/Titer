// Two-Sample Anderson-Darling (A²), Cramér-von Mises (T) & 1D Wasserstein-1 Suite (Roadmap S2-75).
import type { TableData } from "../../store/types";

export interface DistributionDistanceSuccess {
  ok: true;
  nA: number;
  nB: number;
  meanShift: number;
  wasserstein1: number;
  cramerVonMisesT: number;
  andersonDarlingA2: number;
  andersonDarlingT: number;
  andersonDarlingP: number;
  tableData: TableData;
}

export interface DistributionDistanceError {
  ok: false;
  error: string;
}

export type DistributionDistanceResult =
  | DistributionDistanceSuccess
  | DistributionDistanceError;

export function parseSampleList(
  text: string,
): { ok: true; values: number[] } | { ok: false; error: string } {
  const trimmed = text.trim();
  if (!trimmed) {
    return { ok: false, error: "Enter at least 3 numeric observations per sample." };
  }
  const tokens = trimmed.split(/[,\s;]+/);
  const values: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].trim() === "") {
      return { ok: false, error: `Token ${i + 1} is empty.` };
    }
    const n = Number(tokens[i]);
    if (!Number.isFinite(n)) {
      return { ok: false, error: `Value "${tokens[i]}" is not a valid finite number.` };
    }
    values.push(n);
  }
  if (values.length < 3) {
    return { ok: false, error: "Each sample must contain at least 3 observations." };
  }
  return { ok: true, values };
}

// Scholz-Stephens (1987) Table 1 knots for k=2 (m=1 degree of freedom)
const SS_KNOTS: [number, number][] = [
  [-1.2, 0.99],
  [-0.4, 0.55],
  [0.326, 0.25],
  [1.225, 0.1],
  [1.96, 0.05],
  [2.719, 0.025],
  [3.752, 0.01],
  [6.546, 0.001],
];

function scholzStephensPValue(tAd: number): number {
  if (tAd <= SS_KNOTS[0][0]) return 0.999;
  for (let i = 0; i < SS_KNOTS.length - 1; i++) {
    const [x0, p0] = SS_KNOTS[i];
    const [x1, p1] = SS_KNOTS[i + 1];
    if (tAd <= x1) {
      const frac = (tAd - x0) / (x1 - x0);
      const lnP = Math.log(p0) + frac * (Math.log(p1) - Math.log(p0));
      return Math.min(1, Math.max(1e-12, Math.exp(lnP)));
    }
  }
  // Smooth exponential tail continuation beyond T = 6.546
  const [xPrev, pPrev] = SS_KNOTS[SS_KNOTS.length - 2];
  const [xLast, pLast] = SS_KNOTS[SS_KNOTS.length - 1];
  const slope = (Math.log(pLast) - Math.log(pPrev)) / (xLast - xPrev);
  return Math.min(1, Math.max(1e-12, Math.exp(Math.log(pLast) + slope * (tAd - xLast))));
}

function scholzStephensVariance(n: number, m: number): number {
  const bigN = n + m;
  if (bigN <= 3) return 0.5797;
  const k = 2;
  const bigH = 1 / n + 1 / m;
  let h = 0;
  for (let i = 1; i <= bigN - 1; i++) h += 1 / i;
  let g = 0;
  for (let i = 1; i <= bigN - 2; i++) {
    for (let j = i + 1; j <= bigN - 1; j++) {
      g += 1 / ((bigN - i) * j);
    }
  }
  const a = (4 * g - 6) * (k - 1) + (10 - 6 * g) * bigH;
  const b =
    (2 * g - 4) * k * k +
    8 * h * k +
    (2 * g - 14 * h - 4) * bigH -
    8 * h +
    4 * g -
    6;
  const c =
    (6 * h + 2 * g - 2) * k * k +
    (4 * h - 4 * g + 6) * k +
    (2 * h - 6) * bigH +
    4 * h;
  const d = (2 * h + 6) * k * k - 4 * h * k;
  const denom = (bigN - 1) * (bigN - 2) * (bigN - 3);
  const raw = (a * bigN ** 3 + b * bigN ** 2 + c * bigN + d) / denom;
  return raw > 0.01 ? raw : 0.5797;
}

export function computeDistributionDistance(
  sampleA: number[],
  sampleB: number[],
): DistributionDistanceResult {
  if (!Array.isArray(sampleA) || sampleA.length < 3 || !Array.isArray(sampleB) || sampleB.length < 3) {
    return { ok: false, error: "Both samples require at least 3 observations." };
  }
  for (const v of sampleA) {
    if (!Number.isFinite(v)) return { ok: false, error: "Sample A contains a non-finite value." };
  }
  for (const v of sampleB) {
    if (!Number.isFinite(v)) return { ok: false, error: "Sample B contains a non-finite value." };
  }

  const n = sampleA.length;
  const m = sampleB.length;
  const bigN = n + m;
  const meanA = sampleA.reduce((a, b) => a + b, 0) / n;
  const meanB = sampleB.reduce((a, b) => a + b, 0) / m;
  const meanShift = meanB - meanA;

  // Build sorted unique pooled knots with multiplicities
  const countA = new Map<number, number>();
  const countB = new Map<number, number>();
  for (const v of sampleA) countA.set(v, (countA.get(v) ?? 0) + 1);
  for (const v of sampleB) countB.set(v, (countB.get(v) ?? 0) + 1);
  const knots = Array.from(new Set([...sampleA, ...sampleB])).sort((x, y) => x - y);
  if (knots.length < 2) {
    return { ok: false, error: "Pooled data must contain at least 2 distinct values." };
  }

  let cumA = 0;
  let cumB = 0;
  let cumF = 0;
  let wasserstein1 = 0;
  let cvmSum = 0;
  let adSumA = 0;
  let adSumB = 0;

  for (let r = 0; r < knots.length; r++) {
    const z = knots[r];
    const fA = countA.get(z) ?? 0;
    const fB = countB.get(z) ?? 0;
    const f = fA + fB;

    const midA = cumA + fA / 2;
    const midB = cumB + fB / 2;
    const midF = cumF + f / 2;

    cumA += fA;
    cumB += fB;
    cumF += f;

    const fHatA = cumA / n;
    const fHatB = cumB / m;
    if (r < knots.length - 1) {
      wasserstein1 += Math.abs(fHatA - fHatB) * (knots[r + 1] - z);
    }
    const diffE = fHatA - fHatB;
    cvmSum += f * diffE * diffE;

    const denom = midF * (bigN - midF) - (bigN * f) / 4;
    if (denom > 1e-12) {
      const devA = bigN * midA - n * midF;
      const devB = bigN * midB - m * midF;
      adSumA += (f * devA * devA) / denom;
      adSumB += (f * devB * devB) / denom;
    }
  }

  const cramerVonMisesT = ((n * m) / (bigN * bigN)) * cvmSum;
  const andersonDarlingA2 = ((bigN - 1) / bigN) * (adSumA / n + adSumB / m);
  const sigma2 = scholzStephensVariance(n, m);
  const andersonDarlingT = (andersonDarlingA2 - 1) / Math.sqrt(sigma2);
  const andersonDarlingP = scholzStephensPValue(andersonDarlingT);

  const fmtP = (p: number) => (p < 1e-4 ? p.toExponential(2) : p.toFixed(4));
  const tableData: TableData = {
    columns: ["Metric", "Value", "Notes"],
    rows: [
      ["Wasserstein-1 (EMD)", wasserstein1.toFixed(4), `Mean shift (B − A) = ${meanShift.toFixed(4)}`],
      ["Cramér-von Mises T", cramerVonMisesT.toFixed(4), `nA = ${n}, nB = ${m}`],
      ["Anderson-Darling A²", andersonDarlingA2.toFixed(4), "Scholz-Stephens (1987) tie-adjusted"],
      ["Standardized T_AD", andersonDarlingT.toFixed(3), `p = ${fmtP(andersonDarlingP)}`],
    ],
  };

  return {
    ok: true,
    nA: n,
    nB: m,
    meanShift,
    wasserstein1,
    cramerVonMisesT,
    andersonDarlingA2,
    andersonDarlingT,
    andersonDarlingP,
    tableData,
  };
}
