// Meglumine Antimoniate (Glucantime) 20 mg SbV/kg/day dosing & ECG/organ safety gate (Roadmap D4-447).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const t = raw.trim();
  if (!t || /^[+-]?0[xXbBoO]/.test(t)) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

export type MaIndication = "cutaneous-20d" | "mucocutaneous-28d" | "visceral-28d";

export interface MaSbvDoseInput {
  indication: MaIndication;
  weightKg: number;
  applyWho850MgCap: "no" | "yes";
}
export interface MaSbvDoseResult {
  uncappedDailySbvMg: number;
  dailySbvMg: number;
  capHit: boolean;
  dailyVolumeMl: number;
  durationDays: number;
  cumulativeSbvMg: number;
  ampoules5MlPerDay: number;
  totalAmpoules: number;
  note: string;
  tableData: TableData;
}
export function computeMaSbvDose(input: MaSbvDoseInput): Result<MaSbvDoseResult> {
  const { indication, weightKg, applyWho850MgCap } = input;
  if (indication !== "cutaneous-20d" && indication !== "mucocutaneous-28d" && indication !== "visceral-28d") {
    return { ok: false, error: "indication must be 'cutaneous-20d', 'mucocutaneous-28d', or 'visceral-28d'." };
  }
  if (applyWho850MgCap !== "no" && applyWho850MgCap !== "yes") {
    return { ok: false, error: "applyWho850MgCap must be 'no' or 'yes'." };
  }
  if (!Number.isFinite(weightKg) || weightKg <= 0 || weightKg > 250) {
    return { ok: false, error: "weightKg must be > 0 and <= 250." };
  }
  const uncappedDailySbvMg = 20 * weightKg;
  const capHit = applyWho850MgCap === "yes" && uncappedDailySbvMg > 850;
  const dailySbvMg = capHit ? 850 : uncappedDailySbvMg;
  // Standard Glucantime ampoule: 1.5 g meglumine antimoniate in 5 mL = 405 mg SbV (81 mg SbV/mL)
  const dailyVolumeMl = dailySbvMg / 81;
  const durationDays = indication === "cutaneous-20d" ? 20 : 28;
  const cumulativeSbvMg = dailySbvMg * durationDays;
  const ampoules5MlPerDay = Math.ceil(dailySbvMg / 405 - 1e-12);
  const totalAmpoules = ampoules5MlPerDay * durationDays;
  const note = "Glucantime contains 81 mg pentavalent antimony (SbV)/mL (405 mg SbV per 5 mL ampoule). Verify local protocol on whether to cap at 850 mg SbV/day vs uncapped 20 mg SbV/kg/day.";
  return finiteOk({
    ok: true, uncappedDailySbvMg, dailySbvMg, capHit, dailyVolumeMl, durationDays, cumulativeSbvMg, ampoules5MlPerDay, totalAmpoules, note,
    tableData: {
      columns: ["Meglumine Antimoniate Parameter", "Value", "Notes"],
      rows: [
        ["Daily SbV dose (mg/day)", dailySbvMg.toFixed(1), capHit ? `850 mg SbV WHO cap hit (uncapped ${uncappedDailySbvMg.toFixed(1)} mg)` : "20 mg SbV/kg/day (uncapped)"],
        ["Daily volume (mL at 81 mg SbV/mL)", dailyVolumeMl.toFixed(2), "Deep IM (split sites if >5 mL) or slow IV"],
        ["Course duration (days) / Total SbV (mg)", `${String(durationDays)} d / ${cumulativeSbvMg.toFixed(0)} mg`, indication],
        ["5 mL (405 mg SbV) ampoules (daily / total)", `${String(ampoules5MlPerDay)} / ${String(totalAmpoules)}`, note],
      ],
    },
  });
}

export interface MaQtcGateInput {
  qtcfMs: number;
  potassiumMmolL: number;
  magnesiumMgDl: number;
}
export interface MaQtcGateResult {
  action: string;
  rationale: string;
  tableData: TableData;
}
export function computeMaQtcGate(input: MaQtcGateInput): Result<MaQtcGateResult> {
  const { qtcfMs, potassiumMmolL, magnesiumMgDl } = input;
  if (!Number.isFinite(qtcfMs) || qtcfMs < 250 || qtcfMs > 800) return { ok: false, error: "qtcfMs must be 250-800." };
  if (!Number.isFinite(potassiumMmolL) || potassiumMmolL <= 0 || potassiumMmolL > 10) return { ok: false, error: "potassiumMmolL must be > 0 and <= 10." };
  if (!Number.isFinite(magnesiumMgDl) || magnesiumMgDl <= 0 || magnesiumMgDl > 10) return { ok: false, error: "magnesiumMgDl must be > 0 and <= 10." };
  const flags: string[] = [];
  if (qtcfMs >= 500) flags.push(`QTcF ${qtcfMs.toFixed(0)} ms >= 500 ms: HOLD meglumine antimoniate (torsades de pointes risk)`);
  else if (qtcfMs >= 470) flags.push(`Borderline QTcF ${qtcfMs.toFixed(0)} ms: repeat ECG & avoid co-prescribed QT-prolonging drugs`);
  if (potassiumMmolL < 3.5) flags.push(`Hypokalemia K+ ${potassiumMmolL.toFixed(1)} mmol/L: replete before dosing`);
  if (magnesiumMgDl < 1.8) flags.push(`Hypomagnesemia Mg2+ ${magnesiumMgDl.toFixed(1)} mg/dL: replete before dosing`);
  const action = qtcfMs >= 500
    ? "HOLD — SEVERE QTc PROLONGATION"
    : potassiumMmolL < 3.5 || magnesiumMgDl < 1.8
      ? "REPLETION / CLOSE ECG MONITORING"
      : qtcfMs >= 470
        ? "CLOSE ECG MONITORING (borderline QTcF 470-499 ms — repeat ECG, avoid QT-prolonging drugs)"
        : "PROCEED WITH WEEKLY ECG";
  const rationale = flags.length > 0 ? flags.join("; ") : "QTcF and serum K+/Mg2+ within safe range for pentavalent antimonial therapy.";
  return finiteOk({
    ok: true, action, rationale,
    tableData: {
      columns: ["Meglumine Antimoniate ECG Gate", "Value", "Notes"],
      rows: [
        ["QTcF (ms)", qtcfMs.toFixed(0), "Hold threshold >= 500 ms"],
        ["Serum K+ / Mg2+", `${potassiumMmolL.toFixed(1)} mmol/L / ${magnesiumMgDl.toFixed(1)} mg/dL`, "Keep K+ >= 3.5 & Mg2+ >= 1.8"],
        ["Action", action, rationale],
      ],
    },
  });
}

export interface MaOrganGateInput {
  lipaseXuln: number;
  altXuln: number;
  crclMlMin: number;
}
export interface MaOrganGateResult {
  action: string;
  rationale: string;
  tableData: TableData;
}
export function computeMaOrganGate(input: MaOrganGateInput): Result<MaOrganGateResult> {
  const { lipaseXuln, altXuln, crclMlMin } = input;
  if (!Number.isFinite(lipaseXuln) || lipaseXuln < 0 || lipaseXuln > 100) return { ok: false, error: "lipaseXuln must be 0-100." };
  if (!Number.isFinite(altXuln) || altXuln < 0 || altXuln > 100) return { ok: false, error: "altXuln must be 0-100." };
  if (!Number.isFinite(crclMlMin) || crclMlMin < 0 || crclMlMin > 300) return { ok: false, error: "crclMlMin must be >= 0 and <= 300." };
  const flags: string[] = [];
  if (lipaseXuln >= 4) flags.push(`Lipase ${lipaseXuln.toFixed(1)}x ULN (>= 4x): HOLD for chemical/clinical pancreatitis`);
  if (altXuln >= 5) flags.push(`ALT ${altXuln.toFixed(1)}x ULN (>= 5x): HOLD for antimonial hepatotoxicity`);
  if (crclMlMin < 30) flags.push(`CrCl ${crclMlMin.toFixed(0)} mL/min${crclMlMin === 0 ? " (anuric)" : ""} (< 30): avoid pentavalent antimony (renal accumulation); consider liposomal amphotericin B`);
  const action = flags.length > 0 ? "HOLD OR SWITCH AGENT" : "PROCEED WITH WEEKLY LABS";
  const rationale = flags.length > 0 ? flags.join("; ") : "Pancreatic, hepatic, and renal parameters acceptable for continued dosing.";
  return finiteOk({
    ok: true, action, rationale,
    tableData: {
      columns: ["Meglumine Antimoniate Organ Gate", "Value", "Notes"],
      rows: [
        ["Lipase (x ULN) / ALT (x ULN)", `${lipaseXuln.toFixed(1)}x / ${altXuln.toFixed(1)}x`, "Hold if lipase >= 4x or ALT >= 5x ULN"],
        ["CrCl (mL/min)", crclMlMin.toFixed(0), "Renally eliminated (>80% unchanged)"],
        ["Action", action, rationale],
      ],
    },
  });
}
