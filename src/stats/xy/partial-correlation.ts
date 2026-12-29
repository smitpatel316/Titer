// Partial correlation r_xy.z from the three pairwise correlations,
// with Fisher-z confidence interval (Roadmap S2-259).
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export interface PartialCorrInput { rxy: number; rxz: number; ryz: number; n: number }
export function parsePartialCorrText(raw: string): Result<PartialCorrInput> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const rows: number[][] = [];
  for (let i = 0; i < lines.length; i++) {
    if (i === 0 && /^rxy\s*[,;\t ]\s*rxz/i.test(lines[i])) continue;
    const parts = lines[i].split(/[,;\t ]+/).filter(Boolean);
    if (parts.length !== 4 || parts.some((p) => !Number.isFinite(Number(p)) || /^[+-]?(nan|inf)/i.test(p)))
      return { ok: false, error: `Row ${i + 1} must be rxy, rxz, ryz, n.` };
    rows.push(parts.map(Number));
  }
  if (rows.length !== 1) return { ok: false, error: "Provide exactly one row: rxy, rxz, ryz, n." };
  const [rxy, rxz, ryz, n] = rows[0];
  return { ok: true, rxy, rxz, ryz, n };
}
export interface PartialCorrResult {
  partialR: number; ciLo: number; ciHi: number; tStat: number; tableData: TableData;
}
export function computePartialCorrelationFromR(input: PartialCorrInput): Result<PartialCorrResult> {
  const { rxy, rxz, ryz, n } = input ?? ({} as PartialCorrInput);
  if (![rxy, rxz, ryz].every((r) => Number.isFinite(r) && Math.abs(r) < 1))
    return { ok: false, error: "Pairwise correlations must lie strictly between -1 and 1." };
  if (!Number.isInteger(n) || n <= 4) return { ok: false, error: "Sample size n must be an integer above 4." };
  const denom = Math.sqrt((1 - rxz * rxz) * (1 - ryz * ryz));
  const partialR = (rxy - rxz * ryz) / denom;
  if (!Number.isFinite(partialR) || Math.abs(partialR) >= 1)
    return { ok: false, error: "Correlations are mutually inconsistent (|partial r| >= 1)." };
  const z = Math.atanh(partialR);
  const se = 1 / Math.sqrt(n - 4);
  const ciLo = Math.tanh(z - 1.96 * se);
  const ciHi = Math.tanh(z + 1.96 * se);
  const tStat = partialR * Math.sqrt((n - 3) / (1 - partialR * partialR));
  if (![partialR, ciLo, ciHi, tStat].every(Number.isFinite))
    return { ok: false, error: "Result is not finite; check magnitudes." };
  return { ok: true, partialR, ciLo, ciHi, tStat, tableData: {
    columns: ["Partial correlation r_xy.z", "Value"],
    rows: [["Partial r", partialR.toPrecision(5)],
      ["95% CI (Fisher z)", `${ciLo.toPrecision(4)} to ${ciHi.toPrecision(4)}`],
      ["t statistic (df n-3)", tStat.toPrecision(4)],
      ["Assumptions", "One control variable z; Fisher-z SE 1/sqrt(n-4) approximation"]],
  } };
}
