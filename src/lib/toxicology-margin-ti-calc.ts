// Toxicology Therapeutic Index (TI), Certain Safety Factor (CSF), Exposure MoS & hERG Margin (Roadmap D4-113).
import type { TableData } from "../store/types";

export type Result<T> = { ok: true } & T | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface TiCsfResult {
  therapeuticIndex: number;
  certainSafetyFactor: number | null;
  windowVerdict: string;
  tableData: TableData;
}

export function computeTiCsf(input: {
  td50: number;
  ed50: number;
  td01?: number;
  ed99?: number;
}): Result<TiCsfResult> {
  const { td50, ed50, td01, ed99 } = input ?? {};
  if (!Number.isFinite(td50) || td50 <= 0 || !Number.isFinite(ed50) || ed50 <= 0) {
    return { ok: false, error: "TD50 and ED50 must be finite and > 0." };
  }
  const hasCsf = td01 !== undefined || ed99 !== undefined;
  if (hasCsf && (td01 === undefined || ed99 === undefined || !Number.isFinite(td01) || !Number.isFinite(ed99) || td01 <= 0 || ed99 <= 0)) {
    return { ok: false, error: "Provide both positive td01 and ed99, or omit both." };
  }
  // Sweep 185: TD1 > TD50 or ED99 < ED50 is internally inconsistent.
  if (hasCsf && (td01! > td50 || ed99! < ed50)) {
    return { ok: false, error: "Require td01 <= td50 and ed99 >= ed50 for a certain safety factor." };
  }
  const therapeuticIndex = td50 / ed50;
  const certainSafetyFactor = hasCsf ? td01! / ed99! : null;
  const windowVerdict = therapeuticIndex >= 10 ? "Wide window (TI ≥ 10)" : therapeuticIndex >= 3 ? "Moderate window (3–10)" : "Narrow TI (< 3)";
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["Therapeutic Index (TD₅₀ / ED₅₀)", therapeuticIndex.toFixed(2)],
      ["Certain Safety Factor (TD₁ / ED₉₉)", certainSafetyFactor === null ? "—" : certainSafetyFactor.toFixed(2)],
      ["Assessment", windowVerdict],
    ],
  };
  return { ok: true, therapeuticIndex, certainSafetyFactor, windowVerdict, tableData };
}

export interface ExposureMosResult {
  mosCmax: number;
  mosAuc: number;
  limitingMos: number;
  verdict: string;
  tableData: TableData;
}

export function computeExposureMos(input: {
  noaelCmax: number;
  clinicalCmax: number;
  noaelAuc: number;
  clinicalAuc: number;
}): Result<ExposureMosResult> {
  const { noaelCmax, clinicalCmax, noaelAuc, clinicalAuc } = input ?? {};
  for (const [k, v] of [["noaelCmax", noaelCmax], ["clinicalCmax", clinicalCmax], ["noaelAuc", noaelAuc], ["clinicalAuc", clinicalAuc]] as const) {
    if (!Number.isFinite(v) || v <= 0) return { ok: false, error: `${k} must be finite and > 0.` };
  }
  const mosCmax = noaelCmax / clinicalCmax;
  const mosAuc = noaelAuc / clinicalAuc;
  const limitingMos = Math.min(mosCmax, mosAuc);
  const verdict = limitingMos >= 10 ? "Adequate MoS (≥ 10×)" : limitingMos >= 3 ? "Narrow MoS (3–10×)" : "Low MoS (< 3×)";
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["MoS (C_max ratio)", `${mosCmax.toFixed(2)}×`],
      ["MoS (AUC ratio)", `${mosAuc.toFixed(2)}×`],
      ["Limiting MoS", `${limitingMos.toFixed(2)}× (${verdict})`],
    ],
  };
  return { ok: true, mosCmax, mosAuc, limitingMos, verdict, tableData };
}

export interface HergMarginResult {
  freeCmaxNm: number;
  safetyMargin: number;
  redfernStatus: "Adequate (≥30×)" | "Borderline (10–30×)" | "High QT risk (<10×)";
  tableData: TableData;
}

export function computeHergSafetyMargin(input: {
  hergIc50Nm: number;
  totalCmaxNm: number;
  fuPlasma: number;
}): Result<HergMarginResult> {
  const { hergIc50Nm, totalCmaxNm, fuPlasma } = input ?? {};
  if (!Number.isFinite(hergIc50Nm) || hergIc50Nm <= 0) return { ok: false, error: "hERG IC50 must be > 0 nM." };
  if (!Number.isFinite(totalCmaxNm) || totalCmaxNm <= 0) return { ok: false, error: "Total C_max must be > 0 nM." };
  if (!Number.isFinite(fuPlasma) || fuPlasma <= 0 || fuPlasma > 1) return { ok: false, error: "fu_plasma must be in (0, 1]." };
  const freeCmaxNm = totalCmaxNm * fuPlasma;
  const safetyMargin = hergIc50Nm / freeCmaxNm;
  const redfernStatus = safetyMargin >= 30 ? "Adequate (≥30×)" : safetyMargin >= 10 ? "Borderline (10–30×)" : "High QT risk (<10×)";
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["Free C_max (nM)", freeCmaxNm.toFixed(2)],
      ["hERG IC₅₀ / free C_max", `${safetyMargin.toFixed(1)}×`],
      ["Redfern (2003) QT status", redfernStatus],
    ],
  };
  return { ok: true, freeCmaxNm, safetyMargin, redfernStatus, tableData };
}
