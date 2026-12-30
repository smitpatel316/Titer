// Eta-squared, partial eta-squared and omega-squared from an ANOVA
// F statistic and its degrees of freedom (Roadmap S2-263).
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export interface EtaInput { fStat: number; df1: number; df2: number }
export function parseEtaText(raw: string): Result<EtaInput> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const rows: number[][] = [];
  for (let i = 0; i < lines.length; i++) {
    if (i === 0 && /^f\s*[,;\t ]\s*df1/i.test(lines[i])) continue;
    const parts = lines[i].split(/[,;\t ]+/).filter(Boolean);
    if (parts.length !== 3 || parts.some((p) => !Number.isFinite(Number(p)) || /^[+-]?(nan|inf)/i.test(p)))
      return { ok: false, error: `Row ${i + 1} must be F, df1, df2.` };
    rows.push(parts.map(Number));
  }
  if (rows.length !== 1) return { ok: false, error: "Provide exactly one row: F, df1, df2." };
  return { ok: true, fStat: rows[0][0], df1: rows[0][1], df2: rows[0][2] };
}
export interface EtaResult {
  partialEtaSq: number; omegaSq: number; cohenF: number | null; tableData: TableData;
}
export function computeEtaOmega(input: EtaInput): Result<EtaResult> {
  const { fStat, df1, df2 } = input ?? ({} as EtaInput);
  if (!Number.isFinite(fStat) || fStat < 0) return { ok: false, error: "F must be non-negative." };
  if (!Number.isInteger(df1) || df1 < 1 || df1 > 10000) return { ok: false, error: "df1 must be an integer 1-10000." };
  if (!Number.isInteger(df2) || df2 < 1 || df2 > 10000000) return { ok: false, error: "df2 must be an integer 1-10000000." };
  // Work with the ratio x = F*df1/df2 in log space when F is extreme so
  // partial eta-squared saturates at 1 instead of overflowing.
  const logX = fStat === 0 ? -Infinity : Math.log(fStat) + Math.log(df1) - Math.log(df2);
  const x = logX > 700 ? Infinity : Math.exp(logX);
  const partialEtaSq = x === Infinity ? 1 : x / (1 + x);
  const omegaSqRaw = x === Infinity ? 1 : (x - df1 / df2) / (1 + x + 1 / df2);
  const omegaSq = Math.max(0, omegaSqRaw);
  const cohenF = partialEtaSq >= 1 ? null : Math.sqrt(partialEtaSq / (1 - partialEtaSq));
  if (![partialEtaSq, omegaSq].every(Number.isFinite))
    return { ok: false, error: "Result is not finite; check magnitudes." };
  return { ok: true, partialEtaSq, omegaSq, cohenF, tableData: {
    columns: ["Eta / omega squared from F", "Value"],
    rows: [["Partial eta-squared", partialEtaSq.toPrecision(5)],
      ["Omega-squared (floored at 0)", omegaSq.toPrecision(5)],
      ["Cohen f", cohenF !== null ? cohenF.toPrecision(4) : "unbounded (eta-squared = 1)"],
      ["Note", "One-way layout: eta-squared = partial eta-squared; omega-squared is the less biased estimate"]],
  } };
}
