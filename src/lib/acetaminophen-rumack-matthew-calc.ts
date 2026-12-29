// Acetaminophen Rumack-Matthew nomogram treatment line (150 line):
// 150 mcg/mL at 4 h, halving every 4 h, for single acute ingestions
// (Roadmap D4-196).
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim(); if (!s) return null;
  const n = Number(s); return Number.isFinite(n) ? n : null;
}
export interface RumackResult { aboveLine: boolean; ratioToLine: number; band: string; tableData: TableData }
function rumackAt(level: number, hours: number): Result<RumackResult> {
  if (!Number.isFinite(level) || level < 0)
    return { ok: false, error: "Acetaminophen level must be non-negative (mcg/mL)." };
  const line = 150 * 2 ** (-(hours - 4) / 4);
  const ratioToLine = level / line;
  const aboveLine = level >= line;
  const band = aboveLine ? "at/above treatment line" : "below treatment line";
  return { ok: true, aboveLine, ratioToLine, band, tableData: {
    columns: [`Rumack-Matthew at ${hours} h`, "Value"],
    rows: [["Band", band],
      ["Treatment line (mcg/mL)", line.toPrecision(4)],
      ["Level / line", ratioToLine.toPrecision(4)],
      ["Assumptions", "150 line; single acute ingestion with known time; level drawn at the stated hour; not a substitute for toxicology advice"]] } };
}
export function computeRumack4h(input: { levelMcgMl: number }): Result<RumackResult> {
  return rumackAt(input?.levelMcgMl, 4);
}
export function computeRumack8h(input: { levelMcgMl: number }): Result<RumackResult> {
  return rumackAt(input?.levelMcgMl, 8);
}
export function computeRumack12h(input: { levelMcgMl: number }): Result<RumackResult> {
  return rumackAt(input?.levelMcgMl, 12);
}
