// HPLC-to-UHPLC Method Transfer, USP <621> Suitability & Dwell Time Calculator (Roadmap D4-54).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type GeometricScaleResult =
  | {
      ok: true;
      scaledFlowMlMin: number;
      scaledInjUl: number;
      scaledGradTimeMin: number;
      ldp1: number;
      ldp2: number;
      ldpChangePct: number;
      usp621Compliant: boolean;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeGeometricScale(input: {
  l1Mm: number;
  d1Mm: number;
  dp1Um: number;
  flow1MlMin: number;
  inj1Ul: number;
  gradTime1Min: number;
  l2Mm: number;
  d2Mm: number;
  dp2Um: number;
}): GeometricScaleResult {
  const { l1Mm, d1Mm, dp1Um, flow1MlMin, inj1Ul, gradTime1Min, l2Mm, d2Mm, dp2Um } = input;
  const vals = [l1Mm, d1Mm, dp1Um, flow1MlMin, inj1Ul, gradTime1Min, l2Mm, d2Mm, dp2Um];
  if (!vals.every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "All column dimensions, particle sizes, flow, injection, and gradient time must be finite and > 0." };
  }
  const volRatio = (l2Mm * d2Mm * d2Mm) / (l1Mm * d1Mm * d1Mm);
  const scaledFlowMlMin = flow1MlMin * ((d2Mm / d1Mm) ** 2) * (dp1Um / dp2Um);
  const scaledInjUl = inj1Ul * volRatio;
  const scaledGradTimeMin = gradTime1Min * volRatio * (flow1MlMin / scaledFlowMlMin);
  const ldp1 = (l1Mm * 1000) / dp1Um;
  const ldp2 = (l2Mm * 1000) / dp2Um;
  const ldpChangePct = ((ldp2 - ldp1) / ldp1) * 100;
  const usp621Compliant = ldpChangePct >= -25 && ldpChangePct <= 50;

  return {
    ok: true,
    scaledFlowMlMin,
    scaledInjUl,
    scaledGradTimeMin,
    ldp1,
    ldp2,
    ldpChangePct,
    usp621Compliant,
    tableData: {
      columns: ["Metric", "Value", "Units / Status"],
      rows: [
        ["Scaled flow rate (F2)", scaledFlowMlMin.toFixed(3), "mL/min"],
        ["Scaled injection volume", scaledInjUl.toFixed(2), "µL"],
        ["Scaled gradient time", scaledGradTimeMin.toFixed(2), "min"],
        ["L/dp change", `${ldpChangePct >= 0 ? "+" : ""}${ldpChangePct.toFixed(1)}%`, usp621Compliant ? "USP <621> Pass" : "Outside -25%/+50%"],
      ],
    },
  };
}

export type UspSuitabilityResult =
  | {
      ok: true;
      k1: number;
      k2: number;
      selectivityAlpha: number;
      platesTangent: number;
      platesHalfHeight: number;
      resolution: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeUspSuitability(input: {
  t0Min: number;
  tR1Min: number;
  tR2Min: number;
  w1Min: number;
  w2Min: number;
  w50Min: number;
}): UspSuitabilityResult {
  const { t0Min, tR1Min, tR2Min, w1Min, w2Min, w50Min } = input;
  if (![t0Min, tR1Min, tR2Min, w1Min, w2Min, w50Min].every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "All retention times and peak widths must be finite and > 0." };
  }
  if (tR1Min <= t0Min || tR2Min <= tR1Min) {
    return { ok: false, error: "Retention times must satisfy t0 < tR1 < tR2." };
  }
  const k1 = (tR1Min - t0Min) / t0Min;
  const k2 = (tR2Min - t0Min) / t0Min;
  const selectivityAlpha = k2 / k1;
  const platesTangent = 16 * ((tR2Min / w2Min) ** 2);
  const platesHalfHeight = 5.54 * ((tR2Min / w50Min) ** 2);
  const resolution = (2 * (tR2Min - tR1Min)) / (w1Min + w2Min);

  return {
    ok: true,
    k1,
    k2,
    selectivityAlpha,
    platesTangent,
    platesHalfHeight,
    resolution,
    tableData: {
      columns: ["Metric", "Value", "Units / Notes"],
      rows: [
        ["USP Resolution (Rs)", resolution.toFixed(2), resolution >= 2.0 ? "Baseline (≥2.0)" : "Partial (<2.0)"],
        ["Retention factor k1' / k2'", `${k1.toFixed(2)} / ${k2.toFixed(2)}`, "—"],
        ["Selectivity (α)", selectivityAlpha.toFixed(3), "k2' / k1'"],
        ["Plates N (tangent / W50)", `${Math.round(platesTangent)} / ${Math.round(platesHalfHeight)}`, "peak 2"],
      ],
    },
  };
}

export type DwellDelayResult =
  | {
      ok: true;
      voidVolMl: number;
      t0Min: number;
      dwellTimeMin: number;
      dwellToVoidRatio: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeDwellDelay(input: {
  lengthMm: number;
  diameterMm: number;
  porosity?: number;
  flowMlMin: number;
  dwellVolMl: number;
}): DwellDelayResult {
  const { lengthMm, diameterMm, porosity = 0.68, flowMlMin, dwellVolMl } = input;
  if (![lengthMm, diameterMm, porosity, flowMlMin, dwellVolMl].every((v) => Number.isFinite(v))) {
    return { ok: false, error: "All dwell delay inputs must be finite numbers." };
  }
  if (lengthMm <= 0 || diameterMm <= 0 || flowMlMin <= 0 || dwellVolMl < 0 || porosity <= 0 || porosity >= 1) {
    return { ok: false, error: "Dimensions/flow must be > 0, dwell volume ≥ 0, and porosity in (0, 1)." };
  }
  // Convert mm to cm: 1 cm^3 = 1 mL
  const lenCm = lengthMm / 10;
  const radCm = diameterMm / 20;
  const voidVolMl = Math.PI * radCm * radCm * lenCm * porosity;
  const t0Min = voidVolMl / flowMlMin;
  const dwellTimeMin = dwellVolMl / flowMlMin;
  const dwellToVoidRatio = dwellVolMl / voidVolMl;

  return {
    ok: true,
    voidVolMl,
    t0Min,
    dwellTimeMin,
    dwellToVoidRatio,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Column void volume (Vm)", voidVolMl.toFixed(3), "mL"],
        ["Void time (t0)", t0Min.toFixed(3), "min"],
        ["Dwell delay time (tD)", dwellTimeMin.toFixed(3), "min"],
        ["VD / Vm ratio", dwellToVoidRatio.toFixed(2), "—"],
      ],
    },
  };
}
