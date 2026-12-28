// Ocular Intravitreal PK Half-Life, Trough Interval & Injection Volume Safety (Roadmap D4-141).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface VitrealThalfResult {
  tHalfDays: number;
  kePerDay: number;
  tableData: TableData;
}

export function computeVitrealThalfMw(input: { mwKda: number; species?: "human" | "rabbit" | "nhp" }): Result<VitrealThalfResult> {
  const mwKda = input?.mwKda;
  const species = input?.species ?? "human";
  if (species !== "human" && species !== "rabbit" && species !== "nhp") {
    return { ok: false, error: 'species must be "human", "rabbit", or "nhp".' };
  }
  if (!Number.isFinite(mwKda) || mwKda < 0.1 || mwKda > 1000) {
    return { ok: false, error: "MW must be in [0.1, 1000] kDa." };
  }
  // Empirical intravitreal scaling vs MW^(1/3) (hydrodynamic radius)
  const scale = species === "human" ? 1.8 : species === "nhp" ? 1.25 : 0.95;
  const tHalfDays = scale * Math.pow(mwKda, 0.3);
  const kePerDay = Math.LN2 / tHalfDays;
  const tableData: TableData = {
    columns: ["Vitreal PK", "Value"],
    rows: [
      ["Species", species],
      ["Est. vitreal t½", `${tHalfDays.toFixed(2)} days`],
      ["Elimination rate k_e", `${kePerDay.toFixed(4)} day⁻¹`],
    ],
  };
  return { ok: true, tHalfDays, kePerDay, tableData };
}

export interface TroughIntervalResult {
  c0UgMl: number;
  intervalDays: number;
  intervalWeeks: number;
  tableData: TableData;
}

export function computeTroughIntervalIc90(input: {
  doseMg: number;
  vitreousVolMl?: number;
  tHalfDays: number;
  ic90UgMl: number;
}): Result<TroughIntervalResult> {
  const { doseMg, tHalfDays, ic90UgMl } = input ?? {};
  const vol = input?.vitreousVolMl ?? 4.0;
  if ([doseMg, vol, tHalfDays, ic90UgMl].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "All intravitreal dosing inputs must be positive." };
  }
  const c0UgMl = (doseMg * 1000) / vol;
  if (c0UgMl <= ic90UgMl) return { ok: false, error: "Initial concentration C0 is already <= IC90." };
  const ke = Math.LN2 / tHalfDays;
  const intervalDays = Math.log(c0UgMl / ic90UgMl) / ke;
  const intervalWeeks = intervalDays / 7;
  const tableData: TableData = {
    columns: ["Dosing Interval", "Value"],
    rows: [
      ["Initial C0 (µg/mL)", c0UgMl.toFixed(1)],
      ["Time above IC90 (days)", intervalDays.toFixed(1)],
      ["Est. dosing interval (wks)", intervalWeeks.toFixed(1)],
    ],
  };
  return { ok: true, c0UgMl, intervalDays, intervalWeeks, tableData };
}

export interface InjectionVolSafetyResult {
  pctOfVitreous: number;
  safe: boolean;
  tableData: TableData;
}

export function computeInjectionVolSafety(input: {
  injectionVolUl: number;
  vitreousVolMl?: number;
}): Result<InjectionVolSafetyResult> {
  const { injectionVolUl } = input ?? {};
  const volMl = input?.vitreousVolMl ?? 4.0;
  if (!Number.isFinite(injectionVolUl) || injectionVolUl <= 0 || !Number.isFinite(volMl) || volMl <= 0) {
    return { ok: false, error: "Injection and vitreous volumes must be positive." };
  }
  const pctOfVitreous = (injectionVolUl / (volMl * 1000)) * 100;
  const safe = pctOfVitreous <= 2.5;
  const tableData: TableData = {
    columns: ["IOP Safety Check", "Value"],
    rows: [
      ["Injection / vitreous %", `${pctOfVitreous.toFixed(2)}%`],
      ["Guideline (<= 2.5%)", safe ? "ACCEPTABLE" : "HIGH IOP RISK"],
    ],
  };
  return { ok: true, pctOfVitreous, safe, tableData };
}
