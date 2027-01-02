// Chloroquine Base 3-Day Malaria Treatment, Weekly Prophylaxis, & Safety Gate (Roadmap D4-449).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const t = raw.trim();
  if (!t || /^[+-]?0[xXbBoO]/.test(t)) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

export interface CqMalariaDoseInput {
  weightKg: number;
  applyAdultCaps: "yes" | "no";
}
export interface CqMalariaDoseResult {
  day1BaseMg: number;
  day2BaseMg: number;
  day3BaseMg: number;
  totalBaseMg: number;
  totalPhosphateSaltMg: number;
  tablets150MgBaseTotal: number;
  tablets150MgBaseTotalCeil: number;
  capHit: boolean;
  note: string;
  tableData: TableData;
}
export function computeCqMalariaDose(input: CqMalariaDoseInput): Result<CqMalariaDoseResult> {
  const { weightKg, applyAdultCaps } = input;
  if (!Number.isFinite(weightKg) || weightKg <= 0 || weightKg > 250) {
    return { ok: false, error: "weightKg must be > 0 and <= 250." };
  }
  if (applyAdultCaps !== "yes" && applyAdultCaps !== "no") {
    return { ok: false, error: "applyAdultCaps must be 'yes' or 'no'." };
  }
  const unc1 = 10 * weightKg;
  const unc2 = 10 * weightKg;
  const unc3 = 5 * weightKg;
  const capHit = applyAdultCaps === "yes" && unc1 > 600;
  const day1BaseMg = applyAdultCaps === "yes" ? Math.min(600, unc1) : unc1;
  const day2BaseMg = applyAdultCaps === "yes" ? Math.min(600, unc2) : unc2;
  const day3BaseMg = applyAdultCaps === "yes" ? Math.min(300, unc3) : unc3;
  const totalBaseMg = day1BaseMg + day2BaseMg + day3BaseMg;
  // 150 mg chloroquine base = 250 mg chloroquine phosphate salt (exact 5/3 ratio)
  const totalPhosphateSaltMg = (totalBaseMg * 250) / 150;
  const tablets150MgBaseTotal = totalBaseMg / 150;
  const tablets150MgBaseTotalCeil = Math.ceil(tablets150MgBaseTotal - 1e-12);
  const note = "WHO 25 mg base/kg over 3 days (10/10/5 mg base/kg; adult cap 600/600/300 = 1,500 mg base) for chloroquine-sensitive P. vivax/P. ovale/P. malariae/P. knowlesi. NEVER confuse mg base with mg phosphate salt (150 mg base = 250 mg salt)."
    + (Number.isInteger(tablets150MgBaseTotal) ? "" : ` Tablet total is fractional (${tablets150MgBaseTotal.toFixed(2)} tablets) and is NOT an exact supply count — dispense ${String(tablets150MgBaseTotalCeil)} whole tablets and split/round per local protocol.`);
  return finiteOk({
    ok: true, day1BaseMg, day2BaseMg, day3BaseMg, totalBaseMg, totalPhosphateSaltMg, tablets150MgBaseTotal, tablets150MgBaseTotalCeil, capHit, note,
    tableData: {
      columns: ["Chloroquine 3-Day Regimen", "Value", "Notes"],
      rows: [
        ["Day 1 / Day 2 / Day 3 (mg base)", `${day1BaseMg.toFixed(0)} / ${day2BaseMg.toFixed(0)} / ${day3BaseMg.toFixed(0)}`, capHit ? "Adult cap 600/600/300 mg base applied" : "10 / 10 / 5 mg base/kg"],
        ["Total course (mg base)", totalBaseMg.toFixed(0), "Target 25 mg base/kg (max 1,500 mg base)"],
        ["Equivalent phosphate salt (mg)", totalPhosphateSaltMg.toFixed(0), "250 mg phosphate salt = 150 mg base"],
        ["150 mg base (250 mg salt) tablets (exact / dispense whole)", `${tablets150MgBaseTotal.toFixed(2)} / ${String(tablets150MgBaseTotalCeil)}`, note],
      ],
    },
  });
}

export interface CqProphylaxisInput {
  weightKg: number;
  travelWeeks: number;
}
export interface CqProphylaxisResult {
  weeklyBaseMg: number;
  weeklyPhosphateSaltMg: number;
  totalDosingWeeks: number;
  totalBaseMg: number;
  totalTablets150MgBase: number;
  capHit: boolean;
  note: string;
  tableData: TableData;
}
export function computeCqProphylaxis(input: CqProphylaxisInput): Result<CqProphylaxisResult> {
  const { weightKg, travelWeeks } = input;
  if (!Number.isFinite(weightKg) || weightKg <= 0 || weightKg > 250) return { ok: false, error: "weightKg must be > 0 and <= 250." };
  if (!Number.isFinite(travelWeeks) || !Number.isInteger(travelWeeks) || travelWeeks < 1 || travelWeeks > 52) {
    return { ok: false, error: "travelWeeks must be an integer 1-52." };
  }
  const unc = 5 * weightKg;
  const capHit = unc > 300;
  const weeklyBaseMg = capHit ? 300 : unc;
  const weeklyPhosphateSaltMg = (weeklyBaseMg * 250) / 150;
  // Start 1 week before arrival, weekly during stay, and 4 weeks after departure
  const totalDosingWeeks = travelWeeks + 5;
  const totalBaseMg = weeklyBaseMg * totalDosingWeeks;
  const totalTablets150MgBase = Math.ceil(totalBaseMg / 150 - 1e-12);
  const note = "Chloroquine-sensitive areas ONLY: 5 mg base/kg once weekly (max 300 mg base = 500 mg salt), starting 1 week before travel and continuing 4 weeks after return.";
  return finiteOk({
    ok: true, weeklyBaseMg, weeklyPhosphateSaltMg, totalDosingWeeks, totalBaseMg, totalTablets150MgBase, capHit, note,
    tableData: {
      columns: ["Chloroquine Prophylaxis", "Value", "Notes"],
      rows: [
        ["Weekly dose (mg base / mg salt)", `${weeklyBaseMg.toFixed(0)} mg / ${weeklyPhosphateSaltMg.toFixed(0)} mg`, capHit ? "Adult max 300 mg base/week" : "5 mg base/kg/week"],
        ["Total weekly doses (1 pre + travel + 4 post)", String(totalDosingWeeks), `Travel duration = ${String(travelWeeks)} wk`],
        ["Total 150 mg base tablets needed", String(totalTablets150MgBase), note],
      ],
    },
  });
}

export interface CqSafetyGateInput {
  qtcfMs: number;
  cumulativeBaseGrams: number;
  suspectedCqResistantFalciparum: "no" | "yes";
  retinalOrPsoriasisRisk: "no" | "yes";
}
export interface CqSafetyGateResult {
  action: string;
  rationale: string;
  tableData: TableData;
}
export function computeCqSafetyGate(input: CqSafetyGateInput): Result<CqSafetyGateResult> {
  const { qtcfMs, cumulativeBaseGrams, suspectedCqResistantFalciparum, retinalOrPsoriasisRisk } = input;
  if (!Number.isFinite(qtcfMs) || qtcfMs < 250 || qtcfMs > 800) return { ok: false, error: "qtcfMs must be 250-800." };
  if (!Number.isFinite(cumulativeBaseGrams) || cumulativeBaseGrams < 0 || cumulativeBaseGrams > 5000) {
    return { ok: false, error: "cumulativeBaseGrams must be 0-5000." };
  }
  if ((suspectedCqResistantFalciparum !== "no" && suspectedCqResistantFalciparum !== "yes") || (retinalOrPsoriasisRisk !== "no" && retinalOrPsoriasisRisk !== "yes")) {
    return { ok: false, error: "Flag fields must be 'no' or 'yes'." };
  }
  const flags: string[] = [];
  if (suspectedCqResistantFalciparum === "yes") flags.push("CONTRAINDICATED for chloroquine-resistant P. falciparum: switch immediately to an artemisinin-based combination therapy (ACT)");
  if (qtcfMs >= 500) flags.push(`QTcF ${qtcfMs.toFixed(0)} ms >= 500 ms: HOLD chloroquine (cardiotoxicity/torsades risk)`);
  if (cumulativeBaseGrams >= 460) flags.push(`Cumulative base ${cumulativeBaseGrams.toFixed(0)} g >= 460 g: macular SD-OCT/visual field retinopathy screening required`);
  if (retinalOrPsoriasisRisk === "yes") flags.push("Pre-existing retinopathy, psoriasis, or porphyria: avoid or require specialist review");
  const action = suspectedCqResistantFalciparum === "yes"
    ? "SWITCH TO ACT — CQ RESISTANT"
    : qtcfMs >= 500
      ? "HOLD — QTc PROLONGATION"
      : flags.length > 0
        ? "CAUTION — OPHTHALMIC / SPECIALIST REVIEW"
        : "PROCEED WITH STANDARD MONITORING";
  const rationale = flags.length > 0 ? flags.join("; ") : "No resistance, QTc, cumulative retinal, or psoriasis/porphyria flags.";
  return finiteOk({
    ok: true, action, rationale,
    tableData: {
      columns: ["Chloroquine Safety Gate", "Value", "Notes"],
      rows: [
        ["QTcF (ms) / Cumulative base (g)", `${qtcfMs.toFixed(0)} ms / ${cumulativeBaseGrams.toFixed(0)} g`, "Retinal toxicity risk rises >= 460 g cumulative base"],
        ["Action", action, rationale],
      ],
    },
  });
}
