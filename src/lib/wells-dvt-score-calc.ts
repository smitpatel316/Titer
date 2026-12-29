// Wells DVT score: two-tier and three-tier probability bands and
// the calf-swelling criterion (Roadmap D4-189).
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim(); if (!s) return null;
  const n = Number(s); return Number.isFinite(n) ? n : null;
}
const valid = (s: number) => Number.isInteger(s) && s >= -2 && s <= 9;
export interface WellsTwoTierResult { score: number; band: string; tableData: TableData }
export function computeWellsTwoTier(input: { score: number }): Result<WellsTwoTierResult> {
  const score = input?.score;
  if (!valid(score)) return { ok: false, error: "Wells score must be an integer in [-2, 9]." };
  const band = score >= 2 ? "DVT likely" : "DVT unlikely";
  return { ok: true, score, band, tableData: {
    columns: ["Wells DVT two-tier band", "Value"],
    rows: [["Band", band],
      ["Assumptions", "Two-tier: >= 2 likely, <= 1 unlikely; pair with D-dimer per local pathway"] ] } };
}
export interface WellsThreeTierResult { score: number; band: string; tableData: TableData }
export function computeWellsThreeTier(input: { score: number }): Result<WellsThreeTierResult> {
  const score = input?.score;
  if (!valid(score)) return { ok: false, error: "Wells score must be an integer in [-2, 9]." };
  const band = score >= 3 ? "high probability" : score >= 1 ? "moderate probability" : "low probability";
  return { ok: true, score, band, tableData: {
    columns: ["Wells DVT three-tier band", "Value"],
    rows: [["Band", band],
      ["Assumptions", "Three-tier: >= 3 high, 1-2 moderate, <= 0 low"] ] } };
}
export interface WellsCalfResult { differenceCm: number; points: number; tableData: TableData }
export function computeWellsCalf(input: { calfDifferenceCm: number }): Result<WellsCalfResult> {
  const d = input?.calfDifferenceCm;
  if (!Number.isFinite(d) || d < 0) return { ok: false, error: "Calf circumference difference must be non-negative (cm)." };
  const points = d > 3 ? 1 : 0;
  return { ok: true, differenceCm: d, points, tableData: {
    columns: ["Wells calf-swelling criterion", "Value"],
    rows: [["Calf points", String(points)],
      ["Assumptions", "1 point when calf swelling > 3 cm vs the asymptomatic leg (10 cm below tibial tuberosity)"] ] } };
}
