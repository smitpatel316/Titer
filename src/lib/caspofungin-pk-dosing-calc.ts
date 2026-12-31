// Caspofungin echinocandin hepatic & BSA dosing calculator (Roadmap D4-301).
// Adult escalation rules are the label rules already cited in this file:
// weight >80 kg -> maint 70 mg/day (EU SmPC), rifampin -> maint 70 mg/day
// (US label), other enzyme inducers -> consider maint 70 mg/day. No source
// cited here covers combining that escalation with the Child-Pugh B/C hepatic
// reduction, so for B/C the hepatic maint is retained and the uncombined
// interaction is disclosed instead of inventing a combined dose (sweep198 M1).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export type CaspofunginInducer = "none" | "rifampin" | "other";

export function computeCaspofunginAdultDose(input: { childPugh?: "A" | "B" | "C"; weightKg?: number; inducer?: CaspofunginInducer }): Result<{ loadMg: number; maintMg: number; note: string; escalationApplied: boolean; tableData: TableData }> {
  const cp = input?.childPugh ?? "A";
  if (cp !== "A" && cp !== "B" && cp !== "C") return { ok: false, error: `Unknown Child-Pugh class "${String(cp)}".` };
  const w = input?.weightKg;
  if (w !== undefined && (!Number.isFinite(w) || w <= 0)) return { ok: false, error: "Weight must be finite and > 0 kg when provided." };
  const inducer = input?.inducer ?? "none";
  if (inducer !== "none" && inducer !== "rifampin" && inducer !== "other") return { ok: false, error: `Unknown enzyme inducer "${String(inducer)}".` };
  const heavy = w !== undefined && w > 80;
  const induced = inducer !== "none";
  const escalationTrigger = heavy || induced;
  // Escalation is applied only where the cited label rules state it plainly
  // (standard hepatic function). In B/C it is surfaced, not combined.
  const escalationApplied = cp === "A" && escalationTrigger;
  const maintMg = cp === "A" ? (escalationApplied ? 70 : 50) : 35;
  const triggerText = [heavy ? `weight ${w} kg >80 kg (EU SmPC)` : null, inducer === "rifampin" ? "rifampin (US label)" : inducer === "other" ? "other enzyme inducer (consider 70 mg/day)" : null].filter(Boolean).join(" + ");
  const hepaticNote = cp === "A" ? "Standard hepatic function" : cp === "B" ? "Moderate hepatic impairment — reduced maint" : "Severe hepatic impairment — labels state no clinical experience in severe hepatic impairment; 35 mg maint shown with caution, monitor closely";
  const escalationNote = escalationApplied
    ? `Maint raised to 70 mg/day for ${triggerText}.`
    : escalationTrigger
      ? `Escalation trigger present (${triggerText}) but NOT combined with the Child-Pugh ${cp} hepatic reduction — no cited source covers the combination; hepatic maint ${maintMg} mg retained, specialist review needed.`
      : "Weight >80 kg (EU SmPC), rifampin (US label), or other enzyme inducers would raise/consider maint 70 mg/day in Child-Pugh A — enter weight/inducer to apply.";
  const note = `${hepaticNote}. ${escalationNote}`;
  const rows: string[][] = [
    ["Load / Maint q24h", `70 mg / ${maintMg} mg`],
    [`Child-Pugh ${cp}`, hepaticNote],
    ["Weight >80 kg (EU SmPC)", heavy ? (cp === "A" ? "Maint 70 mg/day — applied above" : "Maint 70 mg/day rule NOT combined with hepatic reduction — see note") : w === undefined ? "Maint 70 mg/day if >80 kg — weight not provided, not applied above" : `Weight ${w} kg ≤80 kg — not triggered`],
    ["Rifampin (US label)", inducer === "rifampin" ? (cp === "A" ? "Maint 70 mg/day — applied above" : "Maint 70 mg/day rule NOT combined with hepatic reduction — see note") : "Maint 70 mg/day if on rifampin — not selected, not applied above"],
    ["Other enzyme inducers", inducer === "other" ? (cp === "A" ? "Consider maint 70 mg/day — applied above" : "Consider maint 70 mg/day — NOT combined with hepatic reduction, see note") : "Consider maint 70 mg/day — not selected, not applied above"],
  ];
  return finiteOk({ ok: true, loadMg: 70, maintMg, note, escalationApplied, tableData: { columns: ["Caspofungin Adult", "Dose"], rows } });
}

export function computeCaspofunginPedsBsa(input: { bsaM2: number }): Result<{ loadMg: number; maintMg: number; tableData: TableData }> {
  const bsa = input?.bsaM2;
  if (!Number.isFinite(bsa) || bsa <= 0) return { ok: false, error: "BSA must be finite and > 0 m²." };
  const loadMg = Math.min(70, 70 * bsa);
  const maintMg = Math.min(70, 50 * bsa);
  return finiteOk({ ok: true, loadMg, maintMg, tableData: { columns: ["Caspofungin Pediatric BSA", "Dose"], rows: [["Day 1 Load (70 mg/m²)", `${loadMg.toFixed(1)} mg (cap 70)`], ["Maint (50 mg/m²)", `${maintMg.toFixed(1)} mg (cap 70)`]] } });
}

export function computeCaspofunginInfusion(input: { doseMg: number; volumeMl?: number; durationMin?: number }): Result<{ rateMlHr: number; concMgMl: number; tableData: TableData }> {
  const d = input?.doseMg; const v = input?.volumeMl ?? 250; const min = input?.durationMin ?? 60;
  if (![d, v, min].every(Number.isFinite) || d <= 0 || v <= 0 || min <= 0) return { ok: false, error: "Dose, volume, and duration must be > 0." };
  const rateMlHr = (v / min) * 60;
  const concMgMl = d / v;
  return finiteOk({ ok: true, rateMlHr, concMgMl, tableData: { columns: ["Caspofungin Infusion", "Value"], rows: [["Pump Rate", `${rateMlHr.toFixed(1)} mL/hr`], ["Concentration", `${concMgMl.toFixed(2)} mg/mL`]] } });
}
