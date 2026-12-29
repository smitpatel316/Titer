// Tablet film-coating weight gain, coating mass and batch yield
// (Roadmap D4-186).
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim(); if (!s) return null;
  const n = Number(s); return Number.isFinite(n) ? n : null;
}
const pos = (v: number) => Number.isFinite(v) && v > 0;
export interface GainResult { gainPct: number; tableData: TableData }
export function computeCoatingGain(input: { coatedMg: number; coreMg?: number }): Result<GainResult> {
  const coated = input?.coatedMg, core = input?.coreMg ?? 500;
  if (!(Number.isFinite(coated) && coated >= 0) || !pos(core)) return { ok: false, error: "Coated weight must be non-negative and core weight positive." };
  const gainPct = (coated - core) / core * 100;
  if (!Number.isFinite(gainPct)) return { ok: false, error: "Result is not finite; check magnitudes." };
  return { ok: true, gainPct, tableData: {
    columns: ["Tablet coating weight gain", "Value"],
    rows: [["Weight gain (%)", gainPct.toPrecision(4)],
      ["Assumptions", `Core weight ${core} mg; gain relative to core${gainPct < 0 ? "; warning: coated weight below core (net loss/attrition or wrong core weight)" : ""}`]] } };
}
export interface MassResult { coatingMg: number; tableData: TableData }
export function computeCoatingMass(input: { gainPct: number; coreMg?: number }): Result<MassResult> {
  const gain = input?.gainPct, core = input?.coreMg ?? 500;
  if (!pos(core) || !(Number.isFinite(gain) && gain >= 0))
    return { ok: false, error: "Gain (%) must be non-negative and core weight positive." };
  const coatingMg = Number.isFinite(core * gain) ? core * gain / 100 : core / 100 * gain;
  if (!Number.isFinite(coatingMg)) return { ok: false, error: "Result is not finite; check magnitudes." };
  return { ok: true, coatingMg, tableData: {
    columns: ["Coating mass per tablet", "Value"],
    rows: [["Coating mass (mg)", coatingMg.toPrecision(4)],
      ["Assumptions", `Core weight ${core} mg`]] } };
}
export interface YieldResult { yieldPct: number; tableData: TableData }
export function computeCoatingYield(input: { coatedBatchKg: number; theoreticalKg?: number }): Result<YieldResult> {
  const actual = input?.coatedBatchKg, theoretical = input?.theoreticalKg ?? 50;
  if (!(Number.isFinite(actual) && actual >= 0) || !pos(theoretical)) return { ok: false, error: "Coated batch weight must be non-negative and theoretical weight positive." };
  const yieldPct = actual / theoretical * 100;
  if (!Number.isFinite(yieldPct)) return { ok: false, error: "Result is not finite; check magnitudes." };
  return { ok: true, yieldPct, tableData: {
    columns: ["Coating batch yield", "Value"],
    rows: [["Yield (%)", yieldPct.toPrecision(4)],
      ["Assumptions", `Theoretical coated batch ${theoretical} kg (cores + target coating)`]] } };
}
