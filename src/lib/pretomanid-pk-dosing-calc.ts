// Pretomanid BPaL/BPaLM dosing, tablet count & ALT hepatotoxicity gate (Roadmap D4-343).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computePretoRegimen(input: { regimen?: "bpal" | "bpalm" }): Result<{ dailyMg: number; weeks: number; schedule: string; tableData: TableData }> {
  const r = input?.regimen ?? "bpal";
  if (r === "bpal") return finiteOk({ ok: true, dailyMg: 200, weeks: 26, schedule: "200 mg PO qd + bedaquiline + linezolid × 26w", tableData: { columns: ["Pretomanid", "Regimen"], rows: [["BPaL", "200 mg PO qd × 26w"]] } });
  if (r === "bpalm") return finiteOk({ ok: true, dailyMg: 200, weeks: 26, schedule: "200 mg PO qd + bedaquiline + linezolid + moxifloxacin × 26w", tableData: { columns: ["Pretomanid", "Regimen"], rows: [["BPaLM", "200 mg PO qd × 26w"]] } });
  return { ok: false, error: `Unknown regimen "${String(r)}".` };
}

export function computePretoCourseTabs(input: { weeks?: number }): Result<{ tablets200: number; tableData: TableData }> {
  const w = input?.weeks ?? 26;
  if (!Number.isFinite(w) || !Number.isInteger(w) || w < 1) return { ok: false, error: "Weeks must be a positive integer." };
  const tablets200 = w * 7;
  return finiteOk({ ok: true, tablets200, tableData: { columns: ["Pretomanid Tablets", "Count"], rows: [[`${w}-week course`, `${tablets200} × 200 mg tabs`]] } });
}

export function computePretoAltGate(input: { altOverUln: number; symptomatic?: boolean }): Result<{ hold: boolean; status: string; tableData: TableData }> {
  const ratio = input?.altOverUln;
  if (!Number.isFinite(ratio) || ratio < 0) return { ok: false, error: "ALT/ULN ratio must be finite and >= 0." };
  const hold = ratio >= 5 || (ratio >= 3 && Boolean(input?.symptomatic));
  const status = hold ? "HOLD (hepatotoxicity threshold)" : ratio >= 3 ? "MONITOR closely (asymptomatic 3–5× ULN)" : "CONTINUE (<3× ULN)";
  return finiteOk({ ok: true, hold, status, tableData: { columns: ["Pretomanid ALT Gate", "Status"], rows: [[`${ratio.toFixed(2)}× ULN`, status]] } });
}
