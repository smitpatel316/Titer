// Sucrose/CsCl Density Gradient & Rotor k-Factor Scaling Calculator (Roadmap D4-101).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function computeSucroseDensity(input: { pctWw: number }): {
  ok: true; densityGMl: number; molarityM: number; refractiveIndex: number; tableData: TableData;
} | { ok: false; error: string } {
  const { pctWw } = input;
  if (!Number.isFinite(pctWw) || pctWw < 0 || pctWw > 70) {
    return { ok: false, error: "Sucrose % w/w must lie in [0, 70]." };
  }
  // 20 °C sucrose density polynomial (g/mL)
  const w = pctWw / 100;
  const densityGMl = 0.9982 + 0.3869 * w + 0.145 * w * w + 0.045 * w ** 3;
  const molarityM = (densityGMl * pctWw * 10) / 342.3;
  const refractiveIndex = 1.333 + 0.1429 * w + 0.052 * w * w;

  return {
    ok: true,
    densityGMl,
    molarityM,
    refractiveIndex,
    tableData: {
      columns: ["Metric", "Value", "Units / Note"],
      rows: [
        ["Density (20 °C)", densityGMl.toFixed(4), "g/mL"],
        ["Molarity", molarityM.toFixed(3), "mol/L (MW 342.3)"],
        ["Refractive Index (n_D)", refractiveIndex.toFixed(4), "approx. @ 20 °C"],
      ],
    },
  };
}

export function computeCsclDensityFromRi(input: { refractiveIndex: number }): {
  ok: true; densityGMl: number; approxPctWw: number; tableData: TableData;
} | { ok: false; error: string } {
  const { refractiveIndex } = input;
  if (!Number.isFinite(refractiveIndex) || refractiveIndex < 1.333 || refractiveIndex > 1.42) {
    return { ok: false, error: "CsCl refractive index n_D must lie in [1.333, 1.42]." };
  }
  // Standard Ifft / Vinograd relation at 25 °C
  const densityGMl = 10.8601 * refractiveIndex - 13.4974;
  const approxPctWw = Math.max(0, Math.min(70, ((densityGMl - 0.997) / densityGMl) * 135));

  return {
    ok: true,
    densityGMl,
    approxPctWw,
    tableData: {
      columns: ["Metric", "Value", "Units / Note"],
      rows: [
        ["CsCl Density (25 °C)", densityGMl.toFixed(4), "g/mL"],
        ["Approx. Concentration", `${approxPctWw.toFixed(1)}% w/w`, "estimate"],
      ],
    },
  };
}

export function computeKFactorRunTime(input: {
  sourceK: number;
  targetK: number;
  sourceTimeMin: number;
  svedbergS?: number;
}): { ok: true; targetTimeMin: number; pelletTimeHr: number | null; tableData: TableData } | { ok: false; error: string } {
  const { sourceK, targetK, sourceTimeMin, svedbergS } = input;
  if (![sourceK, targetK, sourceTimeMin].every(Number.isFinite) || sourceK <= 0 || targetK <= 0 || sourceTimeMin <= 0) {
    return { ok: false, error: "sourceK, targetK, and sourceTimeMin must be > 0." };
  }
  if (svedbergS !== undefined && (!Number.isFinite(svedbergS) || svedbergS <= 0)) {
    return { ok: false, error: "svedbergS must be finite and > 0." };
  }
  const targetTimeMin = sourceTimeMin * (targetK / sourceK);
  const pelletTimeHr = svedbergS !== undefined ? targetK / svedbergS : null;

  return {
    ok: true,
    targetTimeMin,
    pelletTimeHr,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Scaled Run Time", targetTimeMin.toFixed(1), "min"],
        ...(pelletTimeHr !== null ? [["Pelleting Time (k/S)", pelletTimeHr.toFixed(2), "h"]] : []),
      ],
    },
  };
}
