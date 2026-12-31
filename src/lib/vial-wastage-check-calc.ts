// Batch 218: vial count, waste mg/% and waste gate.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const pos = (x: number) => Number.isFinite(x) && x > 0 && x <= 1e12;

export function computeViaVials(input: { doseMg?: number; vialMg?: number; patients?: number }): Result<{ vialsNeeded: number; wasteMg: number; wastePct: number; tableData: TableData }> {
  const dose = input?.doseMg ?? 350, vial = input?.vialMg ?? 500, patients = input?.patients ?? 4;
  if (!pos(dose) || !pos(vial) || !Number.isFinite(patients) || !Number.isInteger(patients) || patients < 1 || patients > 1e6)
    return { ok: false, error: "Require doseMg, vialMg > 0 and integer patients >= 1." };
  const totalDose = dose * patients;
  // Snap only within float roundoff of an integer: 0.1mg x3 /
  // 0.3mg vial = 1.0000000000000002 fabricates a second vial with
  // a bare ceil, but a fixed epsilon erases genuine excess and
  // can zero the count for a tiny positive dose.
  const q = totalDose / vial, nearest = Math.round(q);
  const vialsNeeded = Math.max(1, Math.abs(q - nearest) <= 8 * Number.EPSILON * Math.max(1, Math.abs(q)) ? nearest : Math.ceil(q));
  const dispensed = vialsNeeded * vial;
  const rawWaste = dispensed - totalDose;
  const wasteMg = Math.abs(rawWaste) <= 8 * Number.EPSILON * Math.max(dispensed, totalDose) ? 0 : rawWaste;
  const wastePct = (wasteMg / dispensed) * 100;
  return finiteOk({ ok: true, vialsNeeded, wasteMg, wastePct, tableData: { columns: ["Vial Wastage", "Value"], rows: [["Vials needed", String(vialsNeeded)], ["Waste (mg)", String(Number(wasteMg.toPrecision(6)))], ["Waste % of dispensed", `${wastePct.toFixed(1)}%`]] } });
}

export function computeViaWasteGate(input: { wasteMg?: number; totalMg?: number; maxWastePct?: number }): Result<{ wastePct: number; status: string; tableData: TableData }> {
  const waste = input?.wasteMg ?? 100, total = input?.totalMg ?? 1500, max = input?.maxWastePct ?? 10;
  if (!Number.isFinite(waste) || waste < 0 || waste > 1e12 || !pos(total) || waste > total || !pos(max) || max > 100)
    return { ok: false, error: "Require 0 <= wasteMg <= totalMg, totalMg > 0, maxWastePct in (0, 100]." };
  const wastePct = (waste / total) * 100;
  const status = wastePct <= max ? `PASS (waste <= ${max}%)` : `CHECK (waste > ${max}% — consider vial sharing/banding)`;
  return finiteOk({ ok: true, wastePct, status, tableData: { columns: ["Vial Waste Gate", "Value"], rows: [["Waste %", `${wastePct.toFixed(2)}%`], ["Status", status]] } });
}
