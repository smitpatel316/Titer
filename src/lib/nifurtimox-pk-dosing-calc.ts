// Nifurtimox Chagas disease weight-tiered dosing, CNS/neuropathy gate, and porphyria/alcohol gate (Roadmap D4-417).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s || /^[+-]?0[xXbBoO]/.test(s)) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeNfxWtDose(input: { weightKg?: number }): Result<{ dailyMinMg: number; dailyMaxMg: number; tier: string; tableData: TableData }> {
  const wt = input?.weightKg ?? 50;
  if (!Number.isFinite(wt) || wt < 2.5 || wt > 200) return { ok: false, error: "Weight must be finite in [2.5, 200] kg (FDA labeled >= 2.5 kg)." };
  const isChildBand = wt < 40;
  const dailyMinMg = wt * (isChildBand ? 10 : 8);
  const dailyMaxMg = wt * (isChildBand ? 20 : 10);
  const tier = isChildBand ? "10-20 mg/kg/day PO divided TID with food x 60d (< 40 kg)" : "8-10 mg/kg/day PO divided TID with food x 60d (>= 40 kg)";
  return finiteOk({ ok: true, dailyMinMg, dailyMaxMg, tier, tableData: { columns: ["Nifurtimox Dosing", "Value"], rows: [["Weight (kg)", wt.toFixed(1)], ["Daily total range", `${dailyMinMg.toFixed(0)}-${dailyMaxMg.toFixed(0)} mg/day`], ["Schedule", tier]] } });
}

export function computeNfxNeuroGate(input: { neuroSymptom?: string }): Result<{ neuroSymptom: string; status: string; tableData: TableData }> {
  const sym = input?.neuroSymptom ?? "none";
  if (sym !== "none" && sym !== "mild_headache" && sym !== "seizure_psychosis_neuropathy") {
    return { ok: false, error: "Symptom must be 'none', 'mild_headache', or 'seizure_psychosis_neuropathy'." };
  }
  const status = sym === "seizure_psychosis_neuropathy" ? "HOLD / DISCONTINUE (CNS toxicity, behavioral change, seizure, or peripheral neuropathy)" : sym === "mild_headache" ? "MONITOR CLOSELY & CHECK WEIGHT/APPETITE q14d" : "CONTINUE (weigh every 14 days; screen CNS & neuropathy)";
  return finiteOk({ ok: true, neuroSymptom: sym, status, tableData: { columns: ["Nifurtimox CNS/Neuropathy Gate", "Value"], rows: [["Neurologic status", sym], ["Verdict", status]] } });
}

export function computeNfxContraGate(input: { riskFactor?: string }): Result<{ riskFactor: string; status: string; tableData: TableData }> {
  const rf = input?.riskFactor ?? "none";
  if (rf !== "none" && rf !== "alcohol" && rf !== "porphyria") {
    return { ok: false, error: "Risk factor must be 'none', 'alcohol', or 'porphyria'." };
  }
  const status = rf === "alcohol" ? "CONTRAINDICATED (FDA contraindication: concurrent alcohol worsens neuro/GI toxicity)" : rf === "porphyria" ? "AVOID / WARNING (acute porphyria attack precipitation risk)" : "ELIGIBLE (administer with food; verify negative pregnancy test in WOCBP)";
  return finiteOk({ ok: true, riskFactor: rf, status, tableData: { columns: ["Nifurtimox Contraindication Gate", "Value"], rows: [["Risk factor", rf], ["Verdict", status]] } });
}
