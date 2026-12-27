// Gaussian GEE with Exchangeable Working Correlation & Liang–Zeger SE (Roadmap S2-113).
import { normalCdf } from "../distributions";
import type { TableData } from "../../store/types";

export interface GeeRow {
  cluster: string;
  x: number;
  y: number;
}

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parseGeeRows(
  text: string,
): { ok: true; rows: GeeRow[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) {
    return { ok: false, error: "Enter rows as: cluster, x, y." };
  }
  const rows: GeeRow[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[\s,;]+/).filter(Boolean);
    if (parts.length < 3) {
      if (i === 0 && /[a-zA-Z]/.test(lines[i])) continue;
      return { ok: false, error: `Line ${i + 1}: expected "cluster, x, y".` };
    }
    const x = parseStrictFinite(parts[1]);
    const y = parseStrictFinite(parts[2]);
    if (x === null || y === null) {
      if (i === 0 && rows.length === 0) continue;
      return { ok: false, error: `Line ${i + 1}: x and y must be finite numbers.` };
    }
    rows.push({ cluster: parts[0], x, y });
  }
  if (rows.length === 0) {
    return { ok: false, error: "No valid clustered observations found." };
  }
  return { ok: true, rows };
}

type Mat2 = [[number, number], [number, number]];

function inv2(M: Mat2): Mat2 | null {
  const det = M[0][0] * M[1][1] - M[0][1] * M[1][0];
  if (Math.abs(det) <= 1e-12) return null;
  return [
    [M[1][1] / det, -M[0][1] / det],
    [-M[1][0] / det, M[0][0] / det],
  ];
}

function mul2(A: Mat2, B: Mat2): Mat2 {
  return [
    [A[0][0] * B[0][0] + A[0][1] * B[1][0], A[0][0] * B[0][1] + A[0][1] * B[1][1]],
    [A[1][0] * B[0][0] + A[1][1] * B[1][0], A[1][0] * B[0][1] + A[1][1] * B[1][1]],
  ];
}

export type GeeResult =
  | {
      ok: true;
      n: number;
      nClusters: number;
      intercept: number;
      slope: number;
      workingAlpha: number;
      robustSeSlope: number;
      naiveSeSlope: number;
      ciLow: number;
      ciHigh: number;
      zStat: number;
      pValue: number;
      scalePhi: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function fitGeeExchangeable(rows: GeeRow[]): GeeResult {
  const n = rows.length;
  if (n < 12) {
    return { ok: false, error: "At least 12 total observations are required." };
  }
  const clusterMap = new Map<string, { x: number; y: number }[]>();
  for (const r of rows) {
    if (!Number.isFinite(r.x) || !Number.isFinite(r.y)) {
      return { ok: false, error: "All x and y values must be finite numbers." };
    }
    const list = clusterMap.get(r.cluster) ?? [];
    list.push({ x: r.x, y: r.y });
    clusterMap.set(r.cluster, list);
  }
  const clusters = Array.from(clusterMap.values());
  if (clusters.length < 4) {
    return { ok: false, error: "At least 4 distinct clusters are required." };
  }
  if (!clusters.some((c) => c.length >= 2)) {
    return { ok: false, error: "At least one cluster must contain ≥ 2 observations." };
  }

  const mx = rows.reduce((s, r) => s + r.x, 0) / n;
  const sxx = rows.reduce((s, r) => s + (r.x - mx) * (r.x - mx), 0);
  if (!(sxx > 1e-12)) {
    return { ok: false, error: "Predictor x must have non-zero variance." };
  }

  // Initial OLS estimate
  const my = rows.reduce((s, r) => s + r.y, 0) / n;
  const sxy = rows.reduce((s, r) => s + (r.x - mx) * (r.y - my), 0);
  let b0 = my - (sxy / sxx) * mx;
  let b1 = sxy / sxx;
  let alpha = 0;
  let phi = 1;

  for (let iter = 0; iter < 20; iter++) {
    let sumR2 = 0;
    let sumPair = 0;
    let nPairs = 0;
    for (const c of clusters) {
      const m = c.length;
      const rs = c.map((pt) => pt.y - (b0 + b1 * pt.x));
      for (let j = 0; j < m; j++) sumR2 += rs[j] * rs[j];
      for (let j = 0; j < m; j++) {
        for (let k = j + 1; k < m; k++) {
          sumPair += rs[j] * rs[k];
          nPairs++;
        }
      }
    }
    phi = Math.max(1e-12, sumR2 / (n - 2));
    if (nPairs > 2) {
      alpha = Math.max(-0.85, Math.min(0.95, sumPair / (phi * (nPairs - 2))));
    }

    // GLS update using exact closed-form inverse of exchangeable R(alpha)
    const B: Mat2 = [
      [0, 0],
      [0, 0],
    ];
    let rhs0 = 0;
    let rhs1 = 0;
    for (const c of clusters) {
      const m = c.length;
      const c1 = 1 / (1 - alpha);
      const denom = (1 - alpha) * (1 + (m - 1) * alpha);
      const c2 = denom > 1e-9 ? alpha / denom : 0;
      const sumX = c.reduce((s, pt) => s + pt.x, 0);
      const sumY = c.reduce((s, pt) => s + pt.y, 0);
      for (let j = 0; j < m; j++) {
        const xj = c[j].x;
        const yj = c[j].y;
        // (R^-1 * 1)_j = c1 - m * c2; (R^-1 * x)_j = c1*xj - c2*sumX
        const w1 = c1 - m * c2;
        const wx = c1 * xj - c2 * sumX;
        const wy = c1 * yj - c2 * sumY;
        B[0][0] += w1;
        B[0][1] += wx;
        B[1][0] += wx;
        B[1][1] += xj * wx;
        rhs0 += wy;
        rhs1 += xj * wy;
      }
    }
    const Binv = inv2(B);
    if (!Binv) break;
    const newB0 = Binv[0][0] * rhs0 + Binv[0][1] * rhs1;
    const newB1 = Binv[1][0] * rhs0 + Binv[1][1] * rhs1;
    const delta = Math.max(Math.abs(newB0 - b0), Math.abs(newB1 - b1));
    b0 = newB0;
    b1 = newB1;
    if (delta < 1e-8) break;
  }

  // Liang–Zeger cluster-robust sandwich variance
  const Bfinal: Mat2 = [
    [0, 0],
    [0, 0],
  ];
  const meat: Mat2 = [
    [0, 0],
    [0, 0],
  ];
  for (const c of clusters) {
    const m = c.length;
    const c1 = 1 / (1 - alpha);
    const denom = (1 - alpha) * (1 + (m - 1) * alpha);
    const c2 = denom > 1e-9 ? alpha / denom : 0;
    const sumX = c.reduce((s, pt) => s + pt.x, 0);
    const rs = c.map((pt) => pt.y - (b0 + b1 * pt.x));
    const sumR = rs.reduce((s, v) => s + v, 0);
    let u0 = 0;
    let u1 = 0;
    for (let j = 0; j < m; j++) {
      const xj = c[j].x;
      const w1 = c1 - m * c2;
      const wx = c1 * xj - c2 * sumX;
      const wr = c1 * rs[j] - c2 * sumR;
      Bfinal[0][0] += w1;
      Bfinal[0][1] += wx;
      Bfinal[1][0] += wx;
      Bfinal[1][1] += xj * wx;
      u0 += wr;
      u1 += xj * wr;
    }
    meat[0][0] += u0 * u0;
    meat[0][1] += u0 * u1;
    meat[1][0] += u1 * u0;
    meat[1][1] += u1 * u1;
  }

  const Binv = inv2(Bfinal);
  if (!Binv) {
    return { ok: false, error: "GEE information matrix is singular." };
  }
  const vRob = mul2(mul2(Binv, meat), Binv);
  const robustSeSlope = Math.sqrt(Math.max(0, vRob[1][1]));
  const naiveSeSlope = Math.sqrt(Math.max(0, phi * Binv[1][1]));
  const ciLow = b1 - 1.96 * robustSeSlope;
  const ciHigh = b1 + 1.96 * robustSeSlope;
  const zStat = robustSeSlope > 0 ? b1 / robustSeSlope : 0;
  const pValue =
    robustSeSlope > 0 ? Math.max(0, Math.min(1, 2 * (1 - normalCdf(Math.abs(zStat))))) : 1;
  const fmtP = pValue < 1e-4 && pValue > 0 ? pValue.toExponential(2) : pValue.toFixed(4);

  const tableData: TableData = {
    columns: ["Metric", "Estimate", "Notes"],
    rows: [
      ["Intercept (β₀)", b0.toFixed(4), `${clusters.length} clusters, n = ${n}`],
      ["Slope (β₁)", b1.toFixed(4), `95% CI [${ciLow.toFixed(3)}, ${ciHigh.toFixed(3)}]`],
      ["Robust SE (β₁)", robustSeSlope.toFixed(4), `Naive SE = ${naiveSeSlope.toFixed(4)}`],
      ["Working α (ICC)", alpha.toFixed(4), "Exchangeable correlation"],
      ["Wald z / p", zStat.toFixed(2), `p = ${fmtP}`],
    ],
  };

  return {
    ok: true,
    n,
    nClusters: clusters.length,
    intercept: b0,
    slope: b1,
    workingAlpha: alpha,
    robustSeSlope,
    naiveSeSlope,
    ciLow,
    ciHigh,
    zStat,
    pValue,
    scalePhi: phi,
    tableData,
  };
}
