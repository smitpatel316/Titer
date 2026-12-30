// p-Aminosalicylic acid (PAS) 4 g packet dosing, CrCl caution, and TSH/GI gate (Roadmap D4-359).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computePasPacketDose(input: { weightKg?: number }): Result<{ dailyG: number; packets4g: number; roundedG: number; tableData: TableData }> {
  const w = input?.weightKg ?? 60;
  if (!Number.isFinite(w) || w < 20 || w > 200) return { ok: false, error: "Weight must be finite in [20, 200] kg." };
  const dailyG = Math.min(12, Math.max(4, w * 0.15));
  const packets4g = Math.max(1, Math.round(dailyG / 4));
  // Sweep197: disclose actual whole-packet dose (40 kg: 6 g target
  // but 2 packets = 8 g; 60 kg: 9 g target but 2 packets = 8 g).
  const roundedG = packets4g * 4;
  return finiteOk({ ok: true, dailyG, packets4g, roundedG, tableData: { columns: ["PAS TB Dosing", "Value"], rows: [["Weight (kg)", w.toFixed(1)], ["Target daily dose", `${dailyG.toFixed(1)} g/day (max 12 g)`], ["4 g packets/day", String(packets4g)], ["Whole-packet dose", `${roundedG} g/day (${(roundedG * 1000 / w).toFixed(0)} mg/kg)`]] } });
}

export function computePasRenalGate(input: { crcl?: number }): Result<{ crcl: number; guidance: string; tableData: TableData }> {
  const c = input?.crcl ?? 80;
  if (!Number.isFinite(c) || c < 1 || c > 200) return { ok: false, error: "CrCl must be finite in [1, 200] mL/min." };
  const guidance = c >= 30 ? "STANDARD (8-12 g/day divided)" : "CAUTION (max 4 g BID; crystalluria risk)";
  return finiteOk({ ok: true, crcl: c, guidance, tableData: { columns: ["PAS Renal Gate", "Value"], rows: [["CrCl (mL/min)", c.toFixed(1)], ["Guidance", guidance]] } });
}

export function computePasTshGiGate(input: { tshMiul?: number; giGrade?: number }): Result<{ tshMiul: number; giGrade: number; status: string; tableData: TableData }> {
  const tsh = input?.tshMiul ?? 2.5;
  const grade = input?.giGrade ?? 1;
  if (!Number.isFinite(tsh) || tsh < 0 || tsh > 200) return { ok: false, error: "TSH must be finite in [0, 200] mIU/L." };
  if (!Number.isFinite(grade) || !Number.isInteger(grade) || grade < 0 || grade > 4) return { ok: false, error: "GI grade must be integer in [0, 4]." };
  const status = grade >= 3 ? "HOLD (severe GI intolerance)" : (grade === 2 || tsh > 10) ? "MONITOR (GI support / TSH follow-up)" : "CONTINUE (routine TSH/GI check)";
  return finiteOk({ ok: true, tshMiul: tsh, giGrade: grade, status, tableData: { columns: ["PAS TSH/GI Gate", "Value"], rows: [["TSH (mIU/L)", tsh.toFixed(2)], ["GI Grade", String(grade)], ["Status", status]] } });
}
