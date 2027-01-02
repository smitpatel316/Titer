// Artesunate-Amodiaquine (ASAQ) WHO Fixed-Dose Weight-Band PK & Safety Gate (Roadmap D4-455).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const t = raw.trim();
  if (!t || /^[+-]?0[xXbBoO]/.test(t)) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

export interface AqWhoBandInput {
  weightKg: number;
}
export interface AqWhoBandResult {
  bandLabel: string;
  dailyArtesunateMg: number;
  dailyAmodiaquineBaseMg: number;
  tabletStrength: string;
  tabletsPerDay: number;
  totalTablets3Days: number;
  asMgPerKgDay: number;
  aqMgPerKgDay: number;
  note: string;
  tableData: TableData;
}
export function computeAqWhoBand(input: AqWhoBandInput): Result<AqWhoBandResult> {
  const { weightKg } = input;
  if (!Number.isFinite(weightKg) || weightKg < 4.5 || weightKg > 250) {
    return { ok: false, error: "weightKg must be >= 4.5 and <= 250 kg for WHO ASAQ fixed-dose bands." };
  }
  let bandLabel: string;
  let dailyArtesunateMg: number;
  let dailyAmodiaquineBaseMg: number;
  let tabletStrength: string;
  let tabletsPerDay: number;
  if (weightKg < 9) {
    bandLabel = "4.5 to <9 kg"; dailyArtesunateMg = 25; dailyAmodiaquineBaseMg = 67.5; tabletStrength = "25/67.5 mg"; tabletsPerDay = 1;
  } else if (weightKg < 18) {
    bandLabel = "9 to <18 kg"; dailyArtesunateMg = 50; dailyAmodiaquineBaseMg = 135; tabletStrength = "50/135 mg"; tabletsPerDay = 1;
  } else if (weightKg < 36) {
    bandLabel = "18 to <36 kg"; dailyArtesunateMg = 100; dailyAmodiaquineBaseMg = 270; tabletStrength = "100/270 mg"; tabletsPerDay = 1;
  } else {
    bandLabel = ">=36 kg"; dailyArtesunateMg = 200; dailyAmodiaquineBaseMg = 540; tabletStrength = "100/270 mg"; tabletsPerDay = 2;
  }
  const totalTablets3Days = tabletsPerDay * 3;
  const asMgPerKgDay = dailyArtesunateMg / weightKg;
  const aqMgPerKgDay = dailyAmodiaquineBaseMg / weightKg;
  const note = "WHO 3-day once-daily fixed-dose ASAQ (target AS 2-10 mg/kg/d, AQ base 7.5-15 mg/kg/d). For treatment only — NEVER use amodiaquine for weekly prophylaxis.";
  return finiteOk({
    ok: true, bandLabel, dailyArtesunateMg, dailyAmodiaquineBaseMg, tabletStrength, tabletsPerDay, totalTablets3Days, asMgPerKgDay, aqMgPerKgDay, note,
    tableData: {
      columns: ["WHO ASAQ 3-Day Dosing", "Value", "Notes"],
      rows: [
        ["Weight band", bandLabel, `Patient weight = ${String(weightKg)} kg`],
        ["Daily dose (AS / AQ base)", `${dailyArtesunateMg.toFixed(0)} mg / ${dailyAmodiaquineBaseMg.toFixed(1)} mg`, `${asMgPerKgDay.toFixed(2)} / ${aqMgPerKgDay.toFixed(2)} mg/kg/d`],
        ["Tablets (daily / 3-day total)", `${String(tabletsPerDay)} / ${String(totalTablets3Days)} (${tabletStrength})`, note],
      ],
    },
  });
}

export type AqBandKey = "4.5-9" | "9-18" | "18-36" | "36+";
export interface AqSupplyInput {
  patientCount: number;
  band: AqBandKey;
  bufferPct: number;
}
export interface AqSupplyResult {
  tabletsPerCourse: number;
  tabletStrength: string;
  totalTabletsWithBuffer: number;
  tableData: TableData;
}
export function computeAqSupply(input: AqSupplyInput): Result<AqSupplyResult> {
  const { patientCount, band, bufferPct } = input;
  if (!Number.isFinite(patientCount) || !Number.isInteger(patientCount) || patientCount < 1 || patientCount > 100000) {
    return { ok: false, error: "patientCount must be an integer 1-100000." };
  }
  if (!Number.isFinite(bufferPct) || bufferPct < 0 || bufferPct > 50) {
    return { ok: false, error: "bufferPct must be 0-50." };
  }
  const map: Record<AqBandKey, { perCourse: number; strength: string }> = {
    "4.5-9": { perCourse: 3, strength: "25/67.5 mg" },
    "9-18": { perCourse: 3, strength: "50/135 mg" },
    "18-36": { perCourse: 3, strength: "100/270 mg" },
    "36+": { perCourse: 6, strength: "100/270 mg" },
  };
  if (!Object.hasOwn(map, band)) return { ok: false, error: "band must be '4.5-9', '9-18', '18-36', or '36+'." };
  const { perCourse, strength } = map[band];
  const totalTabletsWithBuffer = Math.ceil(patientCount * perCourse * (1 + bufferPct / 100) - 1e-12);
  return finiteOk({
    ok: true, tabletsPerCourse: perCourse, tabletStrength: strength, totalTabletsWithBuffer,
    tableData: {
      columns: ["ASAQ Supply Planning", "Value", "Notes"],
      rows: [
        ["Band / Strength", `${band} kg (${strength})`, `${String(perCourse)} tablets per 3-day blister`],
        ["Patients / Buffer (%)", `${String(patientCount)} / ${bufferPct.toFixed(1)}%`, "Clinic procurement calculation"],
        ["Total tablets required", String(totalTabletsWithBuffer), "Rounded up to whole tablets"],
      ],
    },
  });
}

export interface AqSafetyGateInput {
  useForProphylaxis: "no" | "yes";
  onEfavirenzOrZidovudine: "no" | "yes";
  baselineAltXuln: number;
  ancPerUl: number;
}
export interface AqSafetyGateResult {
  action: string;
  rationale: string;
  tableData: TableData;
}
export function computeAqSafetyGate(input: AqSafetyGateInput): Result<AqSafetyGateResult> {
  const { useForProphylaxis, onEfavirenzOrZidovudine, baselineAltXuln, ancPerUl } = input;
  if ((useForProphylaxis !== "no" && useForProphylaxis !== "yes") || (onEfavirenzOrZidovudine !== "no" && onEfavirenzOrZidovudine !== "yes")) {
    return { ok: false, error: "Flag fields must be 'no' or 'yes'." };
  }
  if (!Number.isFinite(baselineAltXuln) || baselineAltXuln < 0 || baselineAltXuln > 100) return { ok: false, error: "baselineAltXuln must be 0-100." };
  if (!Number.isFinite(ancPerUl) || ancPerUl < 0 || ancPerUl > 50000) return { ok: false, error: "ancPerUl must be 0-50000." };
  const flags: string[] = [];
  if (useForProphylaxis === "yes") flags.push("CONTRAINDICATED for chemoprophylaxis (fatal agranulocytosis & hepatotoxicity risk)");
  if (onEfavirenzOrZidovudine === "yes") flags.push("AVOID ASAQ with efavirenz (severe hepatotoxicity) or zidovudine (additive neutropenia): switch to artemether-lumefantrine");
  if (baselineAltXuln >= 3) flags.push(`Baseline ALT ${String(baselineAltXuln)}x ULN (>= 3x): avoid amodiaquine`);
  if (ancPerUl < 1000) flags.push(`Baseline ANC ${String(ancPerUl)}/uL (< 1000): avoid amodiaquine (neutropenia/agranulocytosis risk)`);
  const action = flags.length > 0 ? "AVOID AMODIAQUINE — USE ALTERNATIVE ACT" : "CLEARED FOR 3-DAY ASAQ";
  const rationale = flags.length > 0 ? flags.join("; ") : "No prophylaxis misuse, HIV ART hepatotoxic/neutropenic DDI, transaminitis, or neutropenia flags.";
  return finiteOk({
    ok: true, action, rationale,
    tableData: {
      columns: ["Amodiaquine Safety Gate", "Value", "Notes"],
      rows: [
        ["ALT (x ULN) / ANC (/uL)", `${String(baselineAltXuln)}x / ${String(ancPerUl)}`, "Avoid if ALT >= 3x or ANC < 1000/uL"],
        ["Action", action, rationale],
      ],
    },
  });
}
