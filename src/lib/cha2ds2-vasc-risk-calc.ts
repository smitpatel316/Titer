// CHA2DS2-VASc annual stroke risk (Lip et al. cohort rates,
// approximate), recommendation band, age points (Roadmap D4-185).
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim(); if (!s) return null;
  const n = Number(s); return Number.isFinite(n) ? n : null;
}
const RISK = [0, 1.3, 2.2, 3.2, 4.0, 6.7, 9.8, 9.6, 6.7, 15.2];
const validScore = (s: number) => Number.isInteger(s) && s >= 0 && s <= 9;
export interface ChaRiskResult { score: number; annualStrokePct: number; tableData: TableData }
export function computeCha2ds2Risk(input: { score: number }): Result<ChaRiskResult> {
  const score = input?.score;
  if (!validScore(score)) return { ok: false, error: "CHA2DS2-VASc score must be an integer in [0, 9]." };
  return { ok: true, score, annualStrokePct: RISK[score], tableData: {
    columns: ["CHA2DS2-VASc annual stroke risk", "Value"],
    rows: [["Adjusted stroke rate (%/year)", String(RISK[score])],
      ["Assumptions", "Original validation-cohort rates; modern absolute risks are lower"] ] } };
}
export interface ChaBandResult { score: number; band: string; tableData: TableData }
export function computeCha2ds2Band(input: { score: number }): Result<ChaBandResult> {
  const score = input?.score;
  if (!validScore(score)) return { ok: false, error: "CHA2DS2-VASc score must be an integer in [0, 9]." };
  const band = score === 0 ? "low" : score === 1 ? "intermediate - consider anticoagulation"
    : "high - anticoagulation generally recommended";
  return { ok: true, score, band, tableData: {
    columns: ["CHA2DS2-VASc band", "Value"],
    rows: [["Band", band],
      ["Assumptions", "Sex-specific thresholds and bleeding risk still apply; guideline judgement governs"] ] } };
}
export interface ChaAgeResult { age: number; points: number; tableData: TableData }
export function computeCha2ds2AgePoints(input: { age: number }): Result<ChaAgeResult> {
  const age = input?.age;
  if (!Number.isFinite(age) || age < 0 || age > 130) return { ok: false, error: "Age must lie in [0, 130]." };
  const points = age >= 75 ? 2 : age >= 65 ? 1 : 0;
  return { ok: true, age, points, tableData: {
    columns: ["CHA2DS2-VASc age points", "Value"],
    rows: [["Age points", String(points)],
      ["Assumptions", "Age >= 75: 2 points; 65-74: 1 point"] ] } };
}
