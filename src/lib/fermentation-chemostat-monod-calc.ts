// Monod Chemostat Steady-State, Washout Productivity & RQ/Pirt Balance (Roadmap D4-108).
import type { TableData } from "../store/types";

export type Result<T> = { ok: true } & T | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface ChemostatSteadyResult {
  dCritPerH: number;
  sEffluentGL: number;
  xBiomassGL: number;
  productivityGLH: number;
  conversionPct: number;
  tableData: TableData;
}

export function computeChemostatSteady(input: {
  muMaxPerH: number;
  ksGL: number;
  sInGL: number;
  dilutionRatePerH: number;
  yieldXS: number;
}): Result<ChemostatSteadyResult> {
  const { muMaxPerH, ksGL, sInGL, dilutionRatePerH, yieldXS } = input ?? {};
  for (const [k, v] of [["muMaxPerH", muMaxPerH], ["ksGL", ksGL], ["sInGL", sInGL], ["dilutionRatePerH", dilutionRatePerH], ["yieldXS", yieldXS]] as const) {
    if (!Number.isFinite(v) || v <= 0) return { ok: false, error: `${k} must be finite and > 0.` };
  }
  const dCritPerH = (muMaxPerH * sInGL) / (ksGL + sInGL);
  if (dilutionRatePerH >= dCritPerH) {
    return { ok: false, error: `Dilution rate (${dilutionRatePerH} h⁻¹) exceeds critical washout rate D_crit (${dCritPerH.toFixed(4)} h⁻¹).` };
  }
  const sEffluentGL = (ksGL * dilutionRatePerH) / (muMaxPerH - dilutionRatePerH);
  const xBiomassGL = yieldXS * (sInGL - sEffluentGL);
  const productivityGLH = dilutionRatePerH * xBiomassGL;
  const conversionPct = ((sInGL - sEffluentGL) / sInGL) * 100;
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["D_crit washout (h⁻¹)", dCritPerH.toFixed(4)],
      ["Effluent substrate S (g/L)", sEffluentGL.toFixed(4)],
      ["Biomass X (g/L)", xBiomassGL.toFixed(3)],
      ["Productivity D·X (g/L·h)", productivityGLH.toFixed(3)],
      ["Substrate conversion (%)", conversionPct.toFixed(2)],
    ],
  };
  return { ok: true, dCritPerH, sEffluentGL, xBiomassGL, productivityGLH, conversionPct, tableData };
}

export interface WashoutProductivityResult {
  dCritPerH: number;
  dOptPerH: number;
  sAtOptGL: number;
  xAtOptGL: number;
  pMaxGLH: number;
  retentionTimeOptH: number;
  tableData: TableData;
}

export function computeWashoutProductivity(input: {
  muMaxPerH: number;
  ksGL: number;
  sInGL: number;
  yieldXS: number;
}): Result<WashoutProductivityResult> {
  const { muMaxPerH, ksGL, sInGL, yieldXS } = input ?? {};
  for (const [k, v] of [["muMaxPerH", muMaxPerH], ["ksGL", ksGL], ["sInGL", sInGL], ["yieldXS", yieldXS]] as const) {
    if (!Number.isFinite(v) || v <= 0) return { ok: false, error: `${k} must be finite and > 0.` };
  }
  const dCritPerH = (muMaxPerH * sInGL) / (ksGL + sInGL);
  const dOptPerH = muMaxPerH * (1 - Math.sqrt(ksGL / (ksGL + sInGL)));
  const sAtOptGL = (ksGL * dOptPerH) / (muMaxPerH - dOptPerH);
  const xAtOptGL = yieldXS * (sInGL - sAtOptGL);
  const pMaxGLH = dOptPerH * xAtOptGL;
  const retentionTimeOptH = 1 / dOptPerH;
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["D_crit (h⁻¹)", dCritPerH.toFixed(4)],
      ["D_opt (h⁻¹)", dOptPerH.toFixed(4)],
      ["P_max (g/L·h)", pMaxGLH.toFixed(3)],
      ["Optimal retention τ (h)", retentionTimeOptH.toFixed(2)],
    ],
  };
  return { ok: true, dCritPerH, dOptPerH, sAtOptGL, xAtOptGL, pMaxGLH, retentionTimeOptH, tableData };
}

export interface YieldRqResult {
  rq: number;
  qO2MmolGh: number;
  qSGgH: number;
  apparentYield: number;
  regime: "Oxidative (RQ<=1.05)" | "Overflow / Fermentative (RQ>1.05)";
  tableData: TableData;
}

export function computeYieldRqBalance(input: {
  ourMmolLh: number;
  cerMmolLh: number;
  biomassGL: number;
  muPerH: number;
  yTrue: number;
  maintenanceMs: number;
}): Result<YieldRqResult> {
  const { ourMmolLh, cerMmolLh, biomassGL, muPerH, yTrue, maintenanceMs } = input ?? {};
  if (!Number.isFinite(ourMmolLh) || ourMmolLh <= 0) return { ok: false, error: "OUR must be > 0." };
  if (!Number.isFinite(cerMmolLh) || cerMmolLh < 0) return { ok: false, error: "CER must be >= 0." };
  if (!Number.isFinite(biomassGL) || biomassGL <= 0) return { ok: false, error: "Biomass must be > 0." };
  if (!Number.isFinite(muPerH) || muPerH < 0) return { ok: false, error: "μ must be >= 0." };
  if (!Number.isFinite(yTrue) || yTrue <= 0) return { ok: false, error: "Y_true must be > 0." };
  if (!Number.isFinite(maintenanceMs) || maintenanceMs < 0) return { ok: false, error: "m_s must be >= 0." };
  const rq = cerMmolLh / ourMmolLh;
  const qO2MmolGh = ourMmolLh / biomassGL;
  const qSGgH = muPerH / yTrue + maintenanceMs;
  const apparentYield = qSGgH > 0 ? muPerH / qSGgH : 0;
  const regime = rq <= 1.05 ? "Oxidative (RQ<=1.05)" : "Overflow / Fermentative (RQ>1.05)";
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["RQ (CER / OUR)", rq.toFixed(3)],
      ["qO₂ (mmol/g·h)", qO2MmolGh.toFixed(3)],
      ["qS (g/g·h, Pirt)", qSGgH.toFixed(4)],
      ["Apparent Y_X/S", apparentYield.toFixed(3)],
      ["Regime", regime],
    ],
  };
  return { ok: true, rq, qO2MmolGh, qSGgH, apparentYield, regime, tableData };
}
