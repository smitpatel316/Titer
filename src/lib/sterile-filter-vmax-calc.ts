// Sterile Filtration Vmax Sizing, Area Safety Factor & Darcy Flux (Roadmap D4-128).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface VmaxSizingResult {
  vMaxLM2: number;
  initialFluxLMH: number;
  minAreaCm2: number;
  tableData: TableData;
}

export function computeVmaxSizing(input: {
  time1Min: number;
  vol1Ml: number;
  time2Min: number;
  vol2Ml: number;
  testAreaCm2: number;
  batchVolL: number;
}): Result<VmaxSizingResult> {
  const { time1Min, vol1Ml, time2Min, vol2Ml, testAreaCm2, batchVolL } = input ?? {};
  if ([time1Min, vol1Ml, time2Min, vol2Ml, testAreaCm2, batchVolL].some((v) => !Number.isFinite(v) || v <= 0) || time2Min <= time1Min || vol2Ml <= vol1Ml) {
    return { ok: false, error: "Require positive finite inputs with time2 > time1 and vol2 > vol1." };
  }
  const tv1 = time1Min / vol1Ml;
  const tv2 = time2Min / vol2Ml;
  const slope = (tv2 - tv1) / (time2Min - time1Min);
  if (slope <= 0) return { ok: false, error: "No membrane fouling trend detected (t/V slope <= 0)." };
  const intercept = tv1 - slope * time1Min;
  const vMaxMl = 1 / slope;
  const vMaxLM2 = (vMaxMl / 1000) / (testAreaCm2 / 10000);
  const q0MlMin = intercept > 0 ? 1 / intercept : vol1Ml / time1Min;
  const initialFluxLMH = ((q0MlMin * 60) / 1000) / (testAreaCm2 / 10000);
  const minAreaCm2 = (batchVolL / vMaxLM2) * 10000;

  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["V_max (L/m²)", vMaxLM2.toFixed(1)],
      ["Initial flux J_0 (LMH)", initialFluxLMH.toFixed(1)],
      ["Min filter area (cm²)", minAreaCm2.toFixed(1)],
    ],
  };
  return { ok: true, vMaxLM2, initialFluxLMH, minAreaCm2, tableData };
}

export interface AreaSafetyResult {
  designAreaM2: number;
  designAreaCm2: number;
  loadingLM2: number;
  tableData: TableData;
}

export function computeAreaSafetyFactor(input: {
  batchVolL: number;
  vMaxLM2: number;
  safetyFactor?: number;
  batchTimeH?: number;
  initialFluxLMH?: number;
}): Result<AreaSafetyResult> {
  const { batchVolL, vMaxLM2 } = input ?? {};
  const sf = input?.safetyFactor ?? 1.5;
  if (!Number.isFinite(batchVolL) || batchVolL <= 0 || !Number.isFinite(vMaxLM2) || vMaxLM2 <= 0 || !Number.isFinite(sf) || sf < 1) {
    return { ok: false, error: "Require positive batchVolL, vMaxLM2, and safetyFactor >= 1." };
  }
  const designAreaM2 = (batchVolL / vMaxLM2) * sf;
  const designAreaCm2 = designAreaM2 * 10000;
  const loadingLM2 = batchVolL / designAreaM2;
  const tableData: TableData = {
    columns: ["Sizing Metric", "Value"],
    rows: [
      ["Design area (m²)", designAreaM2.toFixed(4)],
      ["Design area (cm²)", designAreaCm2.toFixed(1)],
      ["Specific load (L/m²)", loadingLM2.toFixed(1)],
    ],
  };
  return { ok: true, designAreaM2, designAreaCm2, loadingLM2, tableData };
}

export interface FluxPressureResult {
  fluxLMH: number;
  cleanWaterPerm: number;
  tableData: TableData;
}

export function computeFluxPressureDrop(input: {
  flowRateLMin: number;
  areaM2: number;
  deltaPBar: number;
}): Result<FluxPressureResult> {
  const { flowRateLMin, areaM2, deltaPBar } = input ?? {};
  if ([flowRateLMin, areaM2, deltaPBar].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Flow rate, area, and pressure drop must be positive." };
  }
  const fluxLMH = (flowRateLMin * 60) / areaM2;
  const cleanWaterPerm = fluxLMH / deltaPBar;
  const tableData: TableData = {
    columns: ["Metric", "Value"],
    rows: [
      ["Flux J (LMH)", fluxLMH.toFixed(1)],
      ["Permeability (LMH/bar)", cleanWaterPerm.toFixed(1)],
    ],
  };
  return { ok: true, fluxLMH, cleanWaterPerm, tableData };
}
