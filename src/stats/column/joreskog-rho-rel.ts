// Werts, Linn & Joreskog (1974) composite reliability (rho_c) and Fornell-Larcker AVE (Roadmap S2-474).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parseJoreskogLoadingsText(raw: string): Result<{ loadings: number[] }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length < 2) return { ok: false, error: "Enter at least 2 standardized factor loadings in (0, 1)." };
  const loadings = tokens.map(strictNum);
  if (!loadings.every((v) => Number.isFinite(v) && v > 0 && v < 1)) {
    return { ok: false, error: "All standardized loadings must be finite strictly inside (0, 1)." };
  }
  return { ok: true, loadings };
}

export function computeJoreskogRho(input: { loadings: number[] }): Result<{
  rhoC: number; ave: number; kIndicators: number; tableData: TableData;
}> {
  const loadings = input?.loadings;
  if (!Array.isArray(loadings) || loadings.length < 2) {
    return { ok: false, error: "Require an array of at least 2 standardized factor loadings." };
  }
  if (!loadings.every((v) => Number.isFinite(v) && v > 0 && v < 1)) {
    return { ok: false, error: "Every standardized loading lambda_i must be finite in (0, 1)." };
  }
  const kIndicators = loadings.length;
  let sumL = 0;
  let sumL2 = 0;
  let sumTheta = 0;
  for (let i = 0; i < kIndicators; i++) {
    const l = loadings[i];
    sumL += l;
    sumL2 += l * l;
    sumTheta += 1 - l * l;
  }
  const sumLSq = sumL * sumL;
  const rhoC = sumLSq / (sumLSq + sumTheta);
  const ave = sumL2 / (sumL2 + sumTheta);
  return finiteOk({
    ok: true, rhoC, ave, kIndicators,
    tableData: {
      columns: ["Joreskog Composite Reliability", "Value", "Notes"],
      rows: [
        ["Composite reliability (rho_c)", rhoC.toFixed(4), "(sum(lambda))^2 / ((sum(lambda))^2 + sum(1 - lambda^2))"],
        ["Average Variance Extracted (AVE)", ave.toFixed(4), "Fornell-Larcker convergent validity (>= 0.50 target)"],
        ["Indicators (K)", String(kIndicators), "Standardized congeneric loadings"],
        ["Sum of error variances", sumTheta.toFixed(4), "sum(theta_i) = sum(1 - lambda_i^2)"],
      ],
    },
  });
}
