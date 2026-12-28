// TEV / HRV-3C Protease Cleavage Ratio, Temp Scaling & IMAC Recovery (Roadmap D4-140).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface TevMolarResult {
  substrateNmol: number;
  proteaseMg: number;
  proteaseVolUl: number;
  tableData: TableData;
}

export function computeTevMolarRatio(input: {
  substrateMg: number;
  substrateMwKda: number;
  proteaseMwKda?: number;
  substrateToProteaseRatio?: number;
  proteaseStockMgMl: number;
}): Result<TevMolarResult> {
  const { substrateMg, substrateMwKda, proteaseStockMgMl } = input ?? {};
  const proteaseMwKda = input?.proteaseMwKda ?? 27;
  const ratio = input?.substrateToProteaseRatio ?? 50;
  if ([substrateMg, substrateMwKda, proteaseMwKda, ratio, proteaseStockMgMl].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "All protease cleavage inputs must be positive finite numbers." };
  }
  const substrateNmol = (substrateMg / substrateMwKda) * 1000;
  const proteaseNmol = substrateNmol / ratio;
  const proteaseMg = (proteaseNmol * proteaseMwKda) / 1000;
  const proteaseVolUl = (proteaseMg / proteaseStockMgMl) * 1000;
  const tableData: TableData = {
    columns: ["Cleavage Setup", "Value"],
    rows: [
      ["Fusion protein", `${substrateNmol.toFixed(1)} nmol`],
      [`Protease mass (1:${ratio} molar)`, `${proteaseMg.toFixed(3)} mg`],
      ["Protease stock volume", `${proteaseVolUl.toFixed(1)} µL`],
    ],
  };
  return { ok: true, substrateNmol, proteaseMg, proteaseVolUl, tableData };
}

export interface TempTimeResult {
  estimatedHours: number;
  rateFold: number;
  tableData: TableData;
}

export function computeTempTimeScaling(input: {
  refTimeH: number;
  refTempC: number;
  targetTempC: number;
  q10?: number;
}): Result<TempTimeResult> {
  const { refTimeH, refTempC, targetTempC } = input ?? {};
  const q10 = input?.q10 ?? 2.0;
  if ([refTimeH, refTempC, targetTempC, q10].some((v) => !Number.isFinite(v)) || refTimeH <= 0 || q10 <= 1) {
    return { ok: false, error: "Require refTimeH > 0 and Q10 > 1." };
  }
  const rateFold = Math.pow(q10, (targetTempC - refTempC) / 10);
  const estimatedHours = refTimeH / rateFold;
  const tableData: TableData = {
    columns: ["Temperature Scaling", "Value"],
    rows: [
      ["Relative rate factor", `${rateFold.toFixed(2)}×`],
      [`Est. time at ${targetTempC}°C`, `${estimatedHours.toFixed(1)} h`],
    ],
  };
  return { ok: true, estimatedHours, rateFold, tableData };
}

export interface CleavedImacResult {
  targetYieldMg: number;
  tagMassRemovedMg: number;
  tableData: TableData;
}

export function computeCleavedBandImac(input: {
  fusionMg: number;
  fusionMwKda: number;
  tagMwKda: number;
  cleavageEffPct?: number;
}): Result<CleavedImacResult> {
  const { fusionMg, fusionMwKda, tagMwKda } = input ?? {};
  const eff = input?.cleavageEffPct ?? 90;
  if ([fusionMg, fusionMwKda, tagMwKda, eff].some((v) => !Number.isFinite(v) || v <= 0) || tagMwKda >= fusionMwKda || eff > 100) {
    return { ok: false, error: "Require positive masses with tagMw < fusionMw and efficiency <= 100%." };
  }
  const targetFrac = (fusionMwKda - tagMwKda) / fusionMwKda;
  const targetYieldMg = fusionMg * targetFrac * (eff / 100);
  const tagMassRemovedMg = fusionMg * (tagMwKda / fusionMwKda) * (eff / 100);
  const tableData: TableData = {
    columns: ["Reverse IMAC Yield", "Value"],
    rows: [
      ["Cleaved target MW", `${(fusionMwKda - tagMwKda).toFixed(1)} kDa`],
      ["Flow-through target yield", `${targetYieldMg.toFixed(2)} mg`],
      ["His-tag bound/removed", `${tagMassRemovedMg.toFixed(2)} mg`],
    ],
  };
  return { ok: true, targetYieldMg, tagMassRemovedMg, tableData };
}
