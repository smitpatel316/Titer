// Quinine Dihydrochloride (IV Severe Malaria) & Quinine Sulfate (Oral) PK & Safety Gate (Roadmap D4-453).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const t = raw.trim();
  if (!t || /^[+-]?0[xXbBoO]/.test(t)) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

export interface QnIvSevereInput {
  weightKg: number;
  priorQuinineOrMefloquine24h: "no" | "yes";
  after48hWithRenalOrSevereDysfunction: "no" | "yes";
}
export interface QnIvSevereResult {
  loadingDoseSaltMg: number;
  loadingCapHit: boolean;
  maintenanceDoseSaltMg: number;
  maintenanceCapHit: boolean;
  maintenanceIntervalHours: number;
  note: string;
  tableData: TableData;
}
export function computeQnIvSevere(input: QnIvSevereInput): Result<QnIvSevereResult> {
  const { weightKg, priorQuinineOrMefloquine24h, after48hWithRenalOrSevereDysfunction } = input;
  if (!Number.isFinite(weightKg) || weightKg <= 0 || weightKg > 250) {
    return { ok: false, error: "weightKg must be > 0 and <= 250." };
  }
  if ((priorQuinineOrMefloquine24h !== "no" && priorQuinineOrMefloquine24h !== "yes") || (after48hWithRenalOrSevereDysfunction !== "no" && after48hWithRenalOrSevereDysfunction !== "yes")) {
    return { ok: false, error: "Flag fields must be 'no' or 'yes'." };
  }
  // WHO severe malaria IV quinine dihydrochloride: 20 mg salt/kg over 4 h (max 1400 mg; omit if prior quinine/mefloquine within 24h), then 10 mg salt/kg over 4 h q8h (max 700 mg). After 48h with acute renal failure / persistent severe disease, reduce the maintenance dose by 1/3 OR extend the interval to q12h — never stack both; this calculator applies the 1/3 reduction and keeps q8h.
  const uncappedLoadingMg = 20 * weightKg;
  const loadingCapHit = priorQuinineOrMefloquine24h !== "yes" && uncappedLoadingMg > 1400;
  const loadingDoseSaltMg = priorQuinineOrMefloquine24h === "yes" ? 0 : Math.min(1400, uncappedLoadingMg);
  const baseMaint = 10 * weightKg;
  const reducedMaint = after48hWithRenalOrSevereDysfunction === "yes" ? baseMaint * (2 / 3) : baseMaint;
  const maintenanceCapHit = reducedMaint > 700;
  const maintenanceDoseSaltMg = Math.min(700, reducedMaint);
  const maintenanceIntervalHours = 8;
  const note = "IV artesunate is first-line for severe malaria; use IV quinine dihydrochloride (infuse over 4 h in 5% dextrose — NEVER bolus!) only when artesunate is unavailable. Loading capped at 1400 mg and maintenance at 700 mg."
    + (after48hWithRenalOrSevereDysfunction === "yes" ? " Renal/severe dysfunction >48h: maintenance reduced by 1/3 keeping q8h (alternative: extend to q12h at the full dose — do NOT stack both adjustments)." : "");
  return finiteOk({
    ok: true, loadingDoseSaltMg, loadingCapHit, maintenanceDoseSaltMg, maintenanceCapHit, maintenanceIntervalHours, note,
    tableData: {
      columns: ["IV Quinine Dihydrochloride Regimen", "Value", "Notes"],
      rows: [
        ["Loading dose (mg salt over 4 h)", loadingDoseSaltMg.toFixed(0), priorQuinineOrMefloquine24h === "yes" ? "OMIT loading (prior quinine/mefloquine in 24h)" : loadingCapHit ? `1400 mg cap hit (uncapped ${uncappedLoadingMg.toFixed(0)} mg) in 5% dextrose over 4 h` : "20 mg salt/kg (max 1400 mg) in 5% dextrose over 4 h"],
        ["Maintenance dose (mg salt over 4 h)", `${maintenanceDoseSaltMg.toFixed(0)} mg q${String(maintenanceIntervalHours)}h`, (after48hWithRenalOrSevereDysfunction === "yes" ? "Reduced by 1/3, keeping q8h (>48h renal/severe; alternative q12h full dose — never both)" : "10 mg salt/kg q8h starting 8 h after loading start") + (maintenanceCapHit ? `; 700 mg cap hit (uncapped ${reducedMaint.toFixed(0)} mg)` : "; max 700 mg")],
        ["Clinical priority", "Second-line to IV artesunate", note],
      ],
    },
  });
}

export interface QnOralUncompInput {
  weightKg: number;
  region: "se-asia-7d" | "other-3d";
}
export interface QnOralUncompResult {
  dosePer8hSaltMg: number;
  capHit: boolean;
  durationDays: number;
  totalDoses: number;
  capsules324MgPerDose: number;
  note: string;
  tableData: TableData;
}
export function computeQnOralUncomp(input: QnOralUncompInput): Result<QnOralUncompResult> {
  const { weightKg, region } = input;
  if (!Number.isFinite(weightKg) || weightKg <= 0 || weightKg > 250) return { ok: false, error: "weightKg must be > 0 and <= 250." };
  if (region !== "se-asia-7d" && region !== "other-3d") return { ok: false, error: "region must be 'se-asia-7d' or 'other-3d'." };
  const uncapped = 10 * weightKg;
  const capHit = uncapped > 648;
  const dosePer8hSaltMg = capHit ? 648 : uncapped;
  const durationDays = region === "se-asia-7d" ? 7 : 3;
  const totalDoses = durationDays * 3;
  const capsules324MgPerDose = dosePer8hSaltMg / 324;
  const note = "Always combine oral quinine sulfate (10 mg salt/kg, max 648 mg q8h) with a partner antibiotic (doxycycline, tetracycline, or clindamycin in pregnancy/children < 8 yr).";
  return finiteOk({
    ok: true, dosePer8hSaltMg, capHit, durationDays, totalDoses, capsules324MgPerDose, note,
    tableData: {
      columns: ["Oral Quinine Sulfate Regimen", "Value", "Notes"],
      rows: [
        ["Dose q8h (mg quinine sulfate)", dosePer8hSaltMg.toFixed(0), capHit ? "Adult max 648 mg (2 x 324 mg capsules) q8h" : "10 mg salt/kg q8h"],
        ["324 mg capsules per dose", capsules324MgPerDose.toFixed(2), "Round to nearest practical pediatric dose"],
        ["Duration / Total doses", `${String(durationDays)} d (${String(totalDoses)} doses)`, note],
      ],
    },
  });
}

export interface QnSafetyGateInput {
  bloodGlucoseMgDl: number;
  qtcfMs: number;
  g6pdOrBlackwaterFever: "no" | "yes";
}
export interface QnSafetyGateResult {
  action: string;
  rationale: string;
  tableData: TableData;
}
export function computeQnSafetyGate(input: QnSafetyGateInput): Result<QnSafetyGateResult> {
  const { bloodGlucoseMgDl, qtcfMs, g6pdOrBlackwaterFever } = input;
  if (!Number.isFinite(bloodGlucoseMgDl) || bloodGlucoseMgDl < 0 || bloodGlucoseMgDl > 1000) {
    return { ok: false, error: "bloodGlucoseMgDl must be >= 0 and <= 1000." };
  }
  if (!Number.isFinite(qtcfMs) || qtcfMs < 250 || qtcfMs > 800) {
    return { ok: false, error: "qtcfMs must be 250-800." };
  }
  if (g6pdOrBlackwaterFever !== "no" && g6pdOrBlackwaterFever !== "yes") {
    return { ok: false, error: "g6pdOrBlackwaterFever must be 'no' or 'yes'." };
  }
  const flags: string[] = [];
  if (bloodGlucoseMgDl < 70) flags.push(`HYPOGLYCEMIA (${bloodGlucoseMgDl.toFixed(0)} mg/dL): quinine stimulates pancreatic insulin release — give IV dextrose bolus + continuous D5W/D10W & check glucose q2-4h`);
  if (qtcfMs >= 500) flags.push(`QTcF ${qtcfMs.toFixed(0)} ms >= 500 ms: HOLD/slow quinine & switch to IV artesunate (arrhythmia risk)`);
  if (g6pdOrBlackwaterFever === "yes") flags.push("Hemolysis / blackwater fever / G6PD alert: stop quinine and switch to artemisinin therapy");
  const action = qtcfMs >= 500 || g6pdOrBlackwaterFever === "yes"
    ? "HOLD QUININE — SWITCH TO ARTESUNATE"
    : bloodGlucoseMgDl < 70
      ? "TREAT HYPOGLYCEMIA IMMEDIATELY"
      : "PROCEED WITH Q4H GLUCOSE & ECG MONITORING";
  const rationale = flags.length > 0 ? flags.join("; ") : "Glucose, QTcF, and hemolysis screens acceptable; monitor for cinchonism (tinnitus, dizziness).";
  return finiteOk({
    ok: true, action, rationale,
    tableData: {
      columns: ["Quinine Safety Gate", "Value", "Notes"],
      rows: [
        ["Blood glucose (mg/dL) / QTcF (ms)", `${bloodGlucoseMgDl.toFixed(0)} mg/dL / ${qtcfMs.toFixed(0)} ms`, "Hypoglycemia < 70 mg/dL; QTcF hold >= 500 ms"],
        ["Action", action, rationale],
      ],
    },
  });
}
