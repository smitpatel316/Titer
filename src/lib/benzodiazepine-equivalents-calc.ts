// Benzodiazepine approximate dose equivalents relative to diazepam
// (Roadmap D4-204).
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim(); if (!s) return null;
  const n = Number(s); return Number.isFinite(n) ? n : null;
}
export interface BenzoResult { band: string; value: number; tableData: TableData }
function equiv(mg: number, factor: number, drug: string, target: string): Result<BenzoResult> {
  if (!Number.isFinite(mg) || mg < 0 || mg > 1000)
    return { ok: false, error: `${drug} dose must lie in [0, 1000] mg/day.` };
  const value = mg * factor;
  return { ok: true, band: `${value.toPrecision(4)} mg ${target} equivalent`, value, tableData: {
    columns: [`${drug} to ${target} equivalent`, "Value"],
    rows: [[`${target} equivalent (mg/day)`, value.toPrecision(4)],
      ["Assumptions", "Approximate equivalence tables vary; half-life, age and tapering context matter - not a switching prescription"]] } };
}
export function computeAlprazolamDiazepamEquiv(input: { mgPerDay: number }): Result<BenzoResult> {
  return equiv(input?.mgPerDay, 20, "Alprazolam", "diazepam");
}
export function computeClonazepamDiazepamEquiv(input: { mgPerDay: number }): Result<BenzoResult> {
  return equiv(input?.mgPerDay, 20, "Clonazepam", "diazepam");
}
export function computeLorazepamDiazepamEquiv(input: { mgPerDay: number }): Result<BenzoResult> {
  return equiv(input?.mgPerDay, 10, "Lorazepam", "diazepam");
}
