// Cohen's h effect size between two proportions (arcsine-square-root
// transformation), with risk difference and odds ratio (Roadmap S2-265).
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export interface CohenHInput { p1: number; p2: number }
export function parseCohenHText(raw: string): Result<CohenHInput> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const rows: number[][] = [];
  for (let i = 0; i < lines.length; i++) {
    if (i === 0 && /^p1\s*[,;\t ]\s*p2$/i.test(lines[i])) continue;
    const parts = lines[i].split(/[,;\t ]+/).filter(Boolean);
    if (parts.length !== 2 || parts.some((p) => !Number.isFinite(Number(p)) || /^[+-]?(nan|inf)/i.test(p)))
      return { ok: false, error: `Row ${i + 1} must be p1, p2.` };
    rows.push(parts.map(Number));
  }
  if (rows.length !== 1) return { ok: false, error: "Provide exactly one row: p1, p2." };
  return { ok: true, p1: rows[0][0], p2: rows[0][1] };
}
export interface CohenHResult {
  h: number; riskDifference: number; oddsRatio: number | null; tableData: TableData;
}
export function computeCohenH(input: CohenHInput): Result<CohenHResult> {
  const { p1, p2 } = input ?? ({} as CohenHInput);
  if (![p1, p2].every((p) => Number.isFinite(p) && p >= 0 && p <= 1))
    return { ok: false, error: "Proportions must lie in [0, 1]." };
  const h = 2 * Math.asin(Math.sqrt(p1)) - 2 * Math.asin(Math.sqrt(p2));
  const riskDifference = p1 - p2;
  const oddsRatio = p1 === 0 || p1 === 1 || p2 === 0 || p2 === 1 ? null
    : (p1 / (1 - p1)) / (p2 / (1 - p2));
  if (!Number.isFinite(h) || (oddsRatio !== null && !Number.isFinite(oddsRatio)))
    return { ok: false, error: "Result is not finite; check magnitudes." };
  const size = Math.abs(h) < 0.2 ? "below small" : Math.abs(h) < 0.5 ? "small"
    : Math.abs(h) < 0.8 ? "medium" : "large";
  return { ok: true, h, riskDifference, oddsRatio, tableData: {
    columns: ["Cohen h (proportions)", "Value"],
    rows: [["Cohen h", h.toPrecision(5)],
      ["Magnitude (0.2/0.5/0.8 conventions)", size],
      ["Risk difference p1-p2", riskDifference.toPrecision(4)],
      ["Odds ratio", oddsRatio === null ? "n/a (proportion at 0 or 1)" : oddsRatio.toPrecision(4)],
      ["Note", "h = 2 asin(sqrt(p1)) - 2 asin(sqrt(p2)); sign follows p1 vs p2"]],
  } };
}
