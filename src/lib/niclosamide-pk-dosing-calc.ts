// Niclosamide cestode weight-tiered dosing, T. solium cysticercosis/purgative gate, and chew/counseling gate (Roadmap D4-439).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const t = raw.trim();
  if (!t || /^[+-]?0[xXbBoO]/.test(t)) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

export type NiclosamideSpecies = "taenia-saginata" | "diphyllobothrium-latum" | "hymenolepis-nana";

export interface NicCestodeDoseInput {
  species: NiclosamideSpecies;
  weightKg: number;
  patientGroup: "adult" | "pediatric";
}
export interface NicCestodeDoseResult {
  species: NiclosamideSpecies;
  day1DoseMg: number;
  followUpDailyMg: number;
  totalDays: number;
  cumulativeMg: number;
  totalTablets500Mg: number;
  note: string;
  tableData: TableData;
}
export function computeNicCestodeDose(input: NicCestodeDoseInput): Result<NicCestodeDoseResult> {
  const { species, weightKg, patientGroup } = input;
  if (species !== "taenia-saginata" && species !== "diphyllobothrium-latum" && species !== "hymenolepis-nana") {
    return { ok: false, error: "species must be taenia-saginata, diphyllobothrium-latum, or hymenolepis-nana." };
  }
  if (patientGroup !== "adult" && patientGroup !== "pediatric") {
    return { ok: false, error: "patientGroup must be 'adult' or 'pediatric'." };
  }
  let day1DoseMg = 2000;
  let followUpDailyMg = 0;
  if (patientGroup === "pediatric") {
    if (!Number.isFinite(weightKg) || weightKg < 11 || weightKg > 150) {
      return { ok: false, error: "Pediatric weightKg must be 11-150 kg (<11 kg: specialist dosing)." };
    }
    day1DoseMg = weightKg > 34 ? 1500 : 1000;
  } else {
    if (!Number.isFinite(weightKg) || weightKg <= 0 || weightKg > 300) {
      return { ok: false, error: "weightKg must be > 0 and <= 300." };
    }
    day1DoseMg = 2000;
  }
  const isHnana = species === "hymenolepis-nana";
  const totalDays = isHnana ? 7 : 1;
  if (isHnana) {
    // Explicit per-band follow-up: adult 2000, pediatric >34 kg 1000,
    // pediatric 11-34 kg 500 mg/day on Days 2-7.
    followUpDailyMg = patientGroup === "adult" ? 2000 : weightKg > 34 ? 1000 : 500;
  }
  const cumulativeMg = day1DoseMg + followUpDailyMg * (totalDays - 1);
  const totalTablets500Mg = cumulativeMg / 500;
  const note = isHnana
    ? "H. nana 7-day regimen: Day-1 dose then daily Days 2-7 (adult 2000 mg/d; pediatric >34 kg 1500 mg Day 1 then 1000 mg/d; pediatric 11-34 kg 1000 mg Day 1 then 500 mg/d) to clear emerging cysticercoids."
    : "Single oral dose after a light breakfast; chew 500 mg tablets thoroughly before swallowing with a small amount of water.";
  return finiteOk({
    ok: true, species, day1DoseMg, followUpDailyMg, totalDays, cumulativeMg, totalTablets500Mg, note,
    tableData: {
      columns: ["Niclosamide Cestode Dosing Parameter", "Value", "Notes"],
      rows: [
        ["Species & group", `${species} (${patientGroup})`, note],
        ["Day-1 dose (mg)", String(day1DoseMg), `${String(day1DoseMg / 500)} x 500 mg chewable tablets`],
        ["Days 2-7 daily dose (mg)", isHnana ? String(followUpDailyMg) : "None (1-day course)", `Total duration: ${String(totalDays)} day(s)`],
        ["Cumulative course (mg) / 500 mg tabs", `${String(cumulativeMg)} mg / ${String(totalTablets500Mg)} tabs`, "Chew thoroughly or crush in water for young children"],
      ],
    },
  });
}

export interface NicCysticercosisGateInput {
  suspectedTaeniaSolium: "no" | "yes";
  neurocysticercosisSymptoms: "no" | "yes";
  purgativePlannedAt2h: "yes" | "no";
}
export interface NicCysticercosisGateResult {
  action: string;
  rationale: string;
  tableData: TableData;
}
export function computeNicCysticercosisGate(input: NicCysticercosisGateInput): Result<NicCysticercosisGateResult> {
  const { suspectedTaeniaSolium, neurocysticercosisSymptoms, purgativePlannedAt2h } = input;
  if (suspectedTaeniaSolium !== "no" && suspectedTaeniaSolium !== "yes") return { ok: false, error: "suspectedTaeniaSolium must be 'no' or 'yes'." };
  if (neurocysticercosisSymptoms !== "no" && neurocysticercosisSymptoms !== "yes") return { ok: false, error: "neurocysticercosisSymptoms must be 'no' or 'yes'." };
  if (purgativePlannedAt2h !== "yes" && purgativePlannedAt2h !== "no") return { ok: false, error: "purgativePlannedAt2h must be 'yes' or 'no'." };
  const notes: string[] = [];
  if (neurocysticercosisSymptoms === "yes") notes.push("Active CNS lesions/seizures: niclosamide is non-absorbed (does NOT treat parenchymal neurocysticercosis); evaluate neuroimaging & cysticidal therapy");
  if (suspectedTaeniaSolium === "yes") {
    notes.push("T. solium intestinal taeniasis: niclosamide kills adult worm without destroying ova in disintegrating proglottids");
    if (purgativePlannedAt2h === "no") notes.push("ADD gentle saline purgative 2h post-dose + antiemetic if needed to prevent retrograde cysticercosis autoinfection");
  }
  const action = neurocysticercosisSymptoms === "yes"
    ? "SPECIALIST NEURO-ID EVALUATION (niclosamide treats luminal worm only)"
    : suspectedTaeniaSolium === "yes" && purgativePlannedAt2h === "no"
      ? "ADD 2h PURGATIVE PROTOCOL FOR T. SOLIUM"
      : "PROCEED WITH LUMINAL NICLOSAMIDE";
  const rationale = notes.length > 0 ? notes.join("; ") : "No T. solium cysticercosis flags.";
  return finiteOk({
    ok: true, action, rationale,
    tableData: {
      columns: ["Niclosamide T. solium Safety Gate", "Value", "Notes"],
      rows: [
        ["Action", action, rationale],
      ],
    },
  });
}

export interface NicCounselGateInput {
  patientAgeYears: number;
  ableToChewTablets: "yes" | "no";
  ethanolDuringTreatment: "no" | "yes";
}
export interface NicCounselGateResult {
  administrationMethod: string;
  counselingNote: string;
  tableData: TableData;
}
export function computeNicCounselGate(input: NicCounselGateInput): Result<NicCounselGateResult> {
  const { patientAgeYears, ableToChewTablets, ethanolDuringTreatment } = input;
  if (!Number.isFinite(patientAgeYears) || patientAgeYears < 0 || patientAgeYears > 120) {
    return { ok: false, error: "patientAgeYears must be 0-120." };
  }
  if (ableToChewTablets !== "yes" && ableToChewTablets !== "no") return { ok: false, error: "ableToChewTablets must be 'yes' or 'no'." };
  if (ethanolDuringTreatment !== "no" && ethanolDuringTreatment !== "yes") return { ok: false, error: "ethanolDuringTreatment must be 'no' or 'yes'." };
  const administrationMethod = ableToChewTablets === "yes"
    ? "Chew tablets thoroughly to a fine paste before swallowing with small sip of water"
    : "Crush tablets completely into fine powder and suspend in small volume of water";
  const notes: string[] = [];
  if (patientAgeYears < 2) notes.push("Age < 2 years: consult pediatric ID specialist");
  if (ethanolDuringTreatment === "yes") notes.push("Avoid ethanol during therapy and for 24h afterward (GI distress / absorption)");
  const counselingNote = notes.length > 0 ? notes.join("; ") : "Standard post-breakfast administration; negligible systemic absorption.";
  return finiteOk({
    ok: true, administrationMethod, counselingNote,
    tableData: {
      columns: ["Niclosamide Administration Gate", "Value", "Notes"],
      rows: [
        ["Preparation", administrationMethod, `Age ${patientAgeYears.toFixed(1)}y`],
        ["Counseling", counselingNote, "Ensure maximal luminal mucosal contact"],
      ],
    },
  });
}
