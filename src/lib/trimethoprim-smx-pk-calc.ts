// TMP-SMX dosing, renal band, and tablet calculator (Roadmap D4-303).
// No maximum dose or dosing-weight (actual vs adjusted) rule is cited in this
// file, so none is invented here: the weight dose is disclosed as uncapped
// actual-weight scaling with the SMX component shown (sweep198 LM1). The renal
// factor is combined with the weight dose when CrCl is provided, and its
// absence is disclosed when it is not (sweep198 M5).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

const CAP_DISCLOSURE = "No cap applied: dose scales uncapped with the entered weight and no dosing-weight (actual vs adjusted) guidance is cited here — verify dosing weight and any maximum before prescribing.";

export function computeTmpSmxWeightDose(input: { weightKg: number; indication?: "pjp" | "ssti"; crclMlMin?: number }): Result<{ dailyTmpMg: number; perDoseTmpMg: number; schedule: string; dosesPerDay: number; dailySmxMg: number; renalFactorPct: number | null; adjustedDailyTmpMg: number | null; adjustedPerDoseTmpMg: number | null; note: string; tableData: TableData }> {
  const w = input?.weightKg; const ind = input?.indication ?? "pjp";
  if (!Number.isFinite(w) || w <= 0) return { ok: false, error: "Weight must be finite and > 0 kg." };
  let dailyTmpMg = 0; let div = 3; let schedule = "q8h";
  if (ind === "pjp") { dailyTmpMg = 15 * w; div = 3; schedule = "q8h (15 mg/kg/day TMP)"; }
  else if (ind === "ssti") { dailyTmpMg = 8 * w; div = 2; schedule = "q12h (8 mg/kg/day TMP)"; }
  else return { ok: false, error: `Unknown indication "${String(ind)}".` };
  const perDoseTmpMg = dailyTmpMg / div;
  // SMX component at the fixed 1:5 TMP:SMX ratio of the SS/DS tablets below.
  const dailySmxMg = dailyTmpMg * 5;
  let renalFactorPct: number | null = null;
  let adjustedDailyTmpMg: number | null = null;
  let adjustedPerDoseTmpMg: number | null = null;
  let renalNote: string;
  if (input?.crclMlMin !== undefined) {
    const band = computeTmpSmxRenalBand({ crclMlMin: input.crclMlMin });
    if (!band.ok) return band;
    renalFactorPct = band.doseFactorPct;
    adjustedDailyTmpMg = (dailyTmpMg * renalFactorPct) / 100;
    adjustedPerDoseTmpMg = adjustedDailyTmpMg / div;
    renalNote = renalFactorPct === 0
      ? `Renal factor 0% at CrCl ${input.crclMlMin} mL/min — avoid or HD protocol; adjusted dose is 0, do not use the unadjusted dose.`
      : `Renal factor ${renalFactorPct}% at CrCl ${input.crclMlMin} mL/min applied: adjusted ${adjustedDailyTmpMg.toFixed(0)} mg/day TMP (${adjustedPerDoseTmpMg.toFixed(0)} mg/dose ${schedule}).`;
  } else {
    renalNote = "Renal factor NOT applied (no CrCl provided): check the renal band (CrCl >30: 100%, 15–30: 50%, <15: avoid/HD) before using this dose.";
  }
  const note = `${renalNote} ${CAP_DISCLOSURE}`;
  const rows: string[][] = [
    ["Daily TMP Total (unadjusted)", `${dailyTmpMg.toFixed(0)} mg/day`],
    ["Daily SMX Total (1:5 ratio, unadjusted)", `${dailySmxMg.toFixed(0)} mg/day`],
    ["Per Dose (unadjusted)", `${perDoseTmpMg.toFixed(0)} mg ${schedule}`],
    ["Renal adjustment", renalNote],
  ];
  if (adjustedDailyTmpMg !== null && adjustedPerDoseTmpMg !== null) rows.push(["Adjusted Daily TMP", `${adjustedDailyTmpMg.toFixed(0)} mg/day`], ["Adjusted Per Dose", `${adjustedPerDoseTmpMg.toFixed(0)} mg ${schedule}`]);
  rows.push(["Cap / dosing weight", CAP_DISCLOSURE]);
  return finiteOk({ ok: true, dailyTmpMg, perDoseTmpMg, schedule, dosesPerDay: div, dailySmxMg, renalFactorPct, adjustedDailyTmpMg, adjustedPerDoseTmpMg, note, tableData: { columns: ["TMP-SMX Weight Dosing", "Value"], rows } });
}

export function computeTmpSmxRenalBand(input: { crclMlMin: number }): Result<{ doseFactorPct: number; guidance: string; tableData: TableData }> {
  const c = input?.crclMlMin;
  if (!Number.isFinite(c) || c < 0) return { ok: false, error: "CrCl must be finite and >= 0." };
  const doseFactorPct = c > 30 ? 100 : c >= 15 ? 50 : 0;
  const guidance = c > 30 ? "Full dose (100%)" : c >= 15 ? "Reduce 50%" : "Avoid or HD protocol";
  return finiteOk({ ok: true, doseFactorPct, guidance, tableData: { columns: ["TMP-SMX Renal Band", "Guidance"], rows: [[`CrCl ${c.toFixed(0)} mL/min`, guidance]] } });
}

export function computeTmpSmxTablets(input: { dailyTmpMg: number; tabletStrength?: "ds" | "ss"; dosesPerDay?: number }): Result<{ tabletsPerDay: number; nearestHalfTabletsPerDay: number; tabletsPerDose: number | null; nearestHalfTabletsPerDose: number | null; roundingNote: string; tableData: TableData }> {
  const d = input?.dailyTmpMg; const str = input?.tabletStrength ?? "ds";
  if (!Number.isFinite(d) || d <= 0) return { ok: false, error: "Daily TMP dose must be > 0 mg." };
  if (str !== "ds" && str !== "ss") return { ok: false, error: `Unknown tablet strength "${String(str)}".` };
  const div = input?.dosesPerDay;
  if (div !== undefined && (!Number.isFinite(div) || div <= 0)) return { ok: false, error: "Doses per day must be finite and > 0 when provided." };
  const perTab = str === "ds" ? 160 : 80;
  const tabletsPerDay = d / perTab;
  const nearestHalf = (x: number) => Math.round(x * 2) / 2;
  const tabletsPerDose = div === undefined ? null : tabletsPerDay / div;
  const nearestHalfTabletsPerDose = tabletsPerDose === null ? null : nearestHalf(tabletsPerDose);
  // When a schedule is known the dispensable unit is the per-dose
  // half-tablet, so the daily nearest must be per-dose x doses/day
  // (independent rounding gave e.g. 2.5 tabs/day nearest but
  // 1.5 tabs/dose x2 = 3/day for the same regimen).
  const nearestHalfTabletsPerDay = nearestHalfTabletsPerDose !== null && div !== undefined
    ? nearestHalfTabletsPerDose * div
    : nearestHalf(tabletsPerDay);
  const belowHalf = nearestHalfTabletsPerDay === 0
    ? " WARNING: exact dose is below one half-tablet/day — nearest half-tablet arithmetic rounds to 0, do NOT dispense zero; prescriber must choose an alternative strength/formulation."
    : "";
  const roundingNote = `Exact ${tabletsPerDay.toFixed(2)} tabs/day${tabletsPerDose === null ? "" : ` (${tabletsPerDose.toFixed(2)} tabs/dose)`}; nearest half-tablet is ${nearestHalfTabletsPerDay.toFixed(1)} tabs/day${nearestHalfTabletsPerDose === null ? "" : ` (${nearestHalfTabletsPerDose.toFixed(1)} tabs/dose)`} — fractional tablets must be rounded to a whole/half tablet by the prescriber, the exact fraction is not directly dispensable.${belowHalf}`;
  const rows: string[][] = [[str === "ds" ? "DS (160/800 mg)" : "SS (80/400 mg)", `${tabletsPerDay.toFixed(1)} tabs/day exact ${tabletsPerDay.toFixed(2)}`], ["Nearest half-tablet", `${nearestHalfTabletsPerDay.toFixed(1)} tabs/day`]];
  if (tabletsPerDose !== null && nearestHalfTabletsPerDose !== null) rows.push(["Per dose", `${tabletsPerDose.toFixed(2)} tabs exact, nearest half ${nearestHalfTabletsPerDose.toFixed(1)} tabs`]);
  rows.push(["Rounding", roundingNote]);
  return finiteOk({ ok: true, tabletsPerDay, nearestHalfTabletsPerDay, tabletsPerDose, nearestHalfTabletsPerDose, roundingNote, tableData: { columns: ["TMP-SMX Tablet Count", "Value"], rows } });
}
