// HPLC/UHPLC Geometric Gradient Scaling, Dwell Volume & Mobile Phase Prep (Roadmap D4-81).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type GradientScaleResult =
  | {
      ok: true;
      flow2MlMin: number;
      gradTime2Min: number;
      injVol2Ul: number;
      ldp1: number;
      ldp2: number;
      pressureRatio: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeGradientScale(input: {
  len1Mm: number;
  id1Mm: number;
  dp1Um: number;
  flow1MlMin: number;
  gradTime1Min: number;
  injVol1Ul: number;
  len2Mm: number;
  id2Mm: number;
  dp2Um: number;
}): GradientScaleResult {
  const { len1Mm, id1Mm, dp1Um, flow1MlMin, gradTime1Min, injVol1Ul, len2Mm, id2Mm, dp2Um } = input;
  if (![len1Mm, id1Mm, dp1Um, flow1MlMin, gradTime1Min, injVol1Ul, len2Mm, id2Mm, dp2Um].every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "All column dimensions, flow rate, gradient time, and injection volume must be finite and > 0." };
  }
  const areaRatio = (id2Mm * id2Mm) / (id1Mm * id1Mm);
  const flow2MlMin = flow1MlMin * areaRatio * (dp1Um / dp2Um);
  const gradTime2Min = gradTime1Min * (len2Mm / len1Mm) * areaRatio * (flow1MlMin / flow2MlMin);
  const injVol2Ul = injVol1Ul * (len2Mm / len1Mm) * areaRatio;
  const ldp1 = (len1Mm * 1000) / dp1Um;
  const ldp2 = (len2Mm * 1000) / dp2Um;
  const pressureRatio = (flow2MlMin / flow1MlMin) * (len2Mm / len1Mm) * (1 / areaRatio) * ((dp1Um * dp1Um) / (dp2Um * dp2Um));

    if (![flow2MlMin, gradTime2Min, injVol2Ul, ldp1, ldp2, pressureRatio].every(Number.isFinite)) {
    return { ok: false, error: "Result is out of range (overflow); check input magnitudes." };
  }
  return {
    ok: true,
    flow2MlMin,
    gradTime2Min,
    injVol2Ul,
    ldp1,
    ldp2,
    pressureRatio,
    tableData: {
      columns: ["Parameter", "Target Value", "Units / Ratio"],
      rows: [
        ["Scaled Flow Rate (F₂)", flow2MlMin.toFixed(3), "mL/min"],
        ["Scaled Gradient Time (tG₂)", gradTime2Min.toFixed(2), "min"],
        ["Scaled Injection Vol (Vinj₂)", injVol2Ul.toFixed(2), "µL"],
        ["Efficiency Ratio (L/dp)", `${ldp2.toFixed(0)} vs ${ldp1.toFixed(0)}`, "target vs orig."],
        ["Backpressure Ratio (ΔP₂/ΔP₁)", `${pressureRatio.toFixed(2)}×`, "Kozeny–Carman"],
      ],
    },
  };
}

export type DwellVolumeResult =
  | {
      ok: true;
      columnVoidVolMl: number;
      t0Min: number;
      dwellTimeMin: number;
      gradientVolCv: number;
      slopePctBPerCv: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeDwellVolume(input: {
  dwellVolMl: number;
  lenMm: number;
  idMm: number;
  flowMlMin: number;
  startPctB: number;
  endPctB: number;
  gradTimeMin: number;
  porosity?: number;
}): DwellVolumeResult {
  const { dwellVolMl, lenMm, idMm, flowMlMin, startPctB, endPctB, gradTimeMin, porosity = 0.65 } = input;
  if (![dwellVolMl, lenMm, idMm, flowMlMin, startPctB, endPctB, gradTimeMin, porosity].every(Number.isFinite)) {
    return { ok: false, error: "All dwell volume inputs must be finite numbers." };
  }
  if (dwellVolMl < 0 || lenMm <= 0 || idMm <= 0 || flowMlMin <= 0 || gradTimeMin <= 0) {
    return { ok: false, error: "Dimensions, flow rate, and gradient time must be > 0; dwell volume ≥ 0." };
  }
  if (porosity <= 0 || porosity >= 1) {
    return { ok: false, error: "Column porosity must lie strictly in (0, 1)." };
  }
  if (!(startPctB >= 0 && startPctB < endPctB && endPctB <= 100)) {
    return { ok: false, error: "Gradient %B must satisfy 0 ≤ start < end ≤ 100." };
  }
  const rCm = idMm / 20;
  const lenCm = lenMm / 10;
  const columnVoidVolMl = Math.PI * rCm * rCm * lenCm * porosity;
  const t0Min = columnVoidVolMl / flowMlMin;
  const dwellTimeMin = dwellVolMl / flowMlMin;
  const gradientVolCv = (flowMlMin * gradTimeMin) / columnVoidVolMl;
  const slopePctBPerCv = (endPctB - startPctB) / gradientVolCv;

    if (![columnVoidVolMl, t0Min, dwellTimeMin, gradientVolCv, slopePctBPerCv].every(Number.isFinite)) {
    return { ok: false, error: "Result is out of range (overflow); check input magnitudes." };
  }
  return {
    ok: true,
    columnVoidVolMl,
    t0Min,
    dwellTimeMin,
    gradientVolCv,
    slopePctBPerCv,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Column Void Vol (VM)", columnVoidVolMl.toFixed(3), "mL"],
        ["Dead Time (t₀)", t0Min.toFixed(2), "min"],
        ["System Dwell Time (tD)", dwellTimeMin.toFixed(2), "min"],
        ["Gradient Volume (VG/VM)", gradientVolCv.toFixed(1), "CV"],
        ["Gradient Slope", slopePctBPerCv.toFixed(2), "%B / CV"],
      ],
    },
  };
}

export type MobilePhaseResult =
  | {
      ok: true;
      organicType: "ACN" | "MeOH";
      organicVolMl: number;
      aqueousVolMl: number;
      saltMassMg: number;
      estViscosityCp: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeMobilePhasePrep(input: {
  totalVolMl: number;
  organicPct: number;
  organicType: "ACN" | "MeOH";
  bufferMm: number;
  saltMwGmol: number;
}): MobilePhaseResult {
  const { totalVolMl, organicPct, organicType, bufferMm, saltMwGmol } = input;
  if (organicType !== "ACN" && organicType !== "MeOH") {
    return { ok: false, error: 'organicType must be strictly "ACN" or "MeOH".' };
  }
  if (![totalVolMl, organicPct, bufferMm, saltMwGmol].every(Number.isFinite)) {
    return { ok: false, error: "All mobile-phase inputs must be finite numbers." };
  }
  if (totalVolMl <= 0 || bufferMm < 0 || saltMwGmol <= 0 || organicPct < 0 || organicPct > 100) {
    return { ok: false, error: "Check bounds: totalVol > 0, 0 ≤ %organic ≤ 100, buffer ≥ 0, MW > 0." };
  }
  const organicVolMl = (totalVolMl * organicPct) / 100;
  const aqueousVolMl = totalVolMl - organicVolMl;
  const saltMassMg = (bufferMm / 1000) * (totalVolMl / 1000) * saltMwGmol * 1000;
  // Approximate 25 °C aqueous-organic viscosity bell curve (cP)
  const f = organicPct / 100;
  const estViscosityCp =
    organicType === "ACN"
      ? 0.89 * (1 - f) + 0.34 * f + 0.45 * f * (1 - f)
      : 0.89 * (1 - f) + 0.54 * f + 3.4 * f * (1 - f);

    if (![organicVolMl, aqueousVolMl, saltMassMg, estViscosityCp].every(Number.isFinite)) {
    return { ok: false, error: "Result is out of range (overflow); check input magnitudes." };
  }
  return {
    ok: true,
    organicType,
    organicVolMl,
    aqueousVolMl,
    saltMassMg,
    estViscosityCp,
    tableData: {
      columns: ["Component / Property", "Value", "Units"],
      rows: [
        [`${organicType} Volume`, organicVolMl.toFixed(1), "mL"],
        ["Aqueous Buffer Volume", aqueousVolMl.toFixed(1), "mL"],
        ["Buffer Salt Mass", saltMassMg.toFixed(1), "mg"],
        ["Est. Viscosity (25 °C)", estViscosityCp.toFixed(2), "cP"],
      ],
    },
  };
}
