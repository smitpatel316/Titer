// Global Moran's I & Geary's C Spatial Autocorrelation Suite (Roadmap S2-124).
import { normalCdf } from "../distributions";
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parseSpatialText(
  text: string,
): { ok: true; xs: number[]; ys: number[]; values: number[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const xs: number[] = [];
  const ys: number[] = [];
  const values: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,\s;\t]+/).filter((s) => s.length > 0);
    if (parts.length !== 3) {
      return { ok: false, error: `Line ${i + 1} must have exactly 3 numeric values (x, y, value).` };
    }
    const x = parseStrictFinite(parts[0]);
    const y = parseStrictFinite(parts[1]);
    const v = parseStrictFinite(parts[2]);
    if (x === null || y === null || v === null) {
      if (i === 0 && /[a-zA-Z]/.test(lines[i])) continue;
      return { ok: false, error: `Line ${i + 1} contains non-finite or invalid numbers.` };
    }
    xs.push(x);
    ys.push(y);
    values.push(v);
  }
  if (xs.length === 0) {
    return { ok: false, error: "No valid (x, y, value) rows found." };
  }
  return { ok: true, xs, ys, values };
}

export type SpatialAutocorrResult =
  | {
      ok: true;
      n: number;
      moranI: number;
      expectedI: number;
      varRand: number;
      zScore: number;
      pValue: number;
      gearyC: number;
      pattern: "Clustered" | "Dispersed" | "Random";
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeSpatialAutocorr(
  xs: number[],
  ys: number[],
  values: number[],
  power = 1,
): SpatialAutocorrResult {
  const n = xs.length;
  if (n !== ys.length || n !== values.length || n < 5) {
    return { ok: false, error: "At least 5 spatial points (x, y, value) are required." };
  }
  if (!Number.isFinite(power) || power <= 0) {
    return { ok: false, error: "Distance decay power must be finite and > 0." };
  }
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(xs[i]) || !Number.isFinite(ys[i]) || !Number.isFinite(values[i])) {
      return { ok: false, error: "All coordinates and values must be finite numbers." };
    }
  }

  const mean = values.reduce((s, v) => s + v, 0) / n;
  const zs = values.map((v) => v - mean);
  const m2 = zs.reduce((s, z) => s + z * z, 0);
  const m4 = zs.reduce((s, z) => s + z * z * z * z, 0);
  if (!(m2 > 1e-12)) {
    return { ok: false, error: "Observed values must have positive variance." };
  }

  // Inverse-distance row-standardized weight matrix
  const W: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  for (let i = 0; i < n; i++) {
    let rowSum = 0;
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const dx = xs[i] - xs[j];
      const dy = ys[i] - ys[j];
      const d = Math.hypot(dx, dy);
      if (!(d > 0)) {
        return { ok: false, error: `Duplicate coordinates detected at points ${i + 1} and ${j + 1}.` };
      }
      const w = 1 / (d ** power);
      W[i][j] = w;
      rowSum += w;
    }
    for (let j = 0; j < n; j++) {
      W[i][j] /= rowSum;
    }
  }

  const S0 = n;
  let S1 = 0;
  let S2 = 0;
  let crossSum = 0;
  let diffSqSum = 0;
  for (let i = 0; i < n; i++) {
    let wRow = 0;
    let wCol = 0;
    for (let j = 0; j < n; j++) {
      const wij = W[i][j];
      const wji = W[j][i];
      S1 += (wij + wji) * (wij + wji);
      wRow += wij;
      wCol += wji;
      crossSum += wij * zs[i] * zs[j];
      const dv = values[i] - values[j];
      diffSqSum += wij * dv * dv;
    }
    S2 += (wRow + wCol) * (wRow + wCol);
  }
  S1 *= 0.5;

  const moranI = (n / S0) * (crossSum / m2);
  const expectedI = -1 / (n - 1);
  const b2 = (n * m4) / (m2 * m2);
  const A = n * ((n * n - 3 * n + 3) * S1 - n * S2 + 3 * S0 * S0);
  const B = b2 * ((n * n - n) * S1 - 2 * n * S2 + 6 * S0 * S0);
  const C = (n - 1) * (n - 2) * (n - 3) * S0 * S0;
  const varRand = Math.max((A - B) / C - expectedI * expectedI, 1e-18);
  const zScore = (moranI - expectedI) / Math.sqrt(varRand);
  const pValue = 2 * (1 - normalCdf(Math.abs(zScore)));
  const gearyC = ((n - 1) / (2 * S0)) * (diffSqSum / m2);

  const pattern: "Clustered" | "Dispersed" | "Random" =
    pValue < 0.05 && moranI > expectedI
      ? "Clustered"
      : pValue < 0.05 && moranI < expectedI
        ? "Dispersed"
        : "Random";

  return {
    ok: true,
    n,
    moranI,
    expectedI,
    varRand,
    zScore,
    pValue,
    gearyC,
    pattern,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["Moran's I", moranI.toFixed(4), `E[I] = ${expectedI.toFixed(4)}`],
        ["Randomization z / p", zScore.toFixed(3), pValue < 1e-4 ? pValue.toExponential(2) : pValue.toFixed(4)],
        ["Geary's C", gearyC.toFixed(4), "<1 clustered, >1 dispersed"],
        ["Spatial pattern", pattern, `IDW power = ${power}`],
      ],
    },
  };
}
