// Bacterial transformation efficiency (cfu per ug DNA) from colony
// counts, DNA amount and fraction of the recovery plated (Roadmap S2-266).
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export interface TransformRow { colonies: number; dnaUg: number; platedFraction: number }
export function parseTransformText(raw: string): Result<{ rows: TransformRow[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const rows: TransformRow[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (i === 0 && /^colonies\s*[,;\t ]\s*dna/i.test(lines[i])) continue;
    const parts = lines[i].split(/[,;\t ]+/).filter(Boolean);
    if (parts.length !== 3 || parts.some((p) => !Number.isFinite(Number(p)) || /^[+-]?(nan|inf)/i.test(p)))
      return { ok: false, error: `Row ${i + 1} must be colonies, DNA ug, plated fraction.` };
    rows.push({ colonies: Number(parts[0]), dnaUg: Number(parts[1]), platedFraction: Number(parts[2]) });
  }
  if (!rows.length) return { ok: false, error: "Provide at least one transformation row." };
  return { ok: true, rows };
}
export interface TransformResult {
  n: number; meanCfuPerUg: number; maxCfuPerUg: number; tableData: TableData;
}
export function computeBacterialTransformationEfficiency(input: { rows: TransformRow[] }): Result<TransformResult> {
  const rows = input?.rows;
  if (!Array.isArray(rows) || !rows.length) return { ok: false, error: "Provide at least one row." };
  if (rows.length > 10000) return { ok: false, error: "At most 10000 rows are supported." };
  if (rows.some((r) => !Number.isFinite(r?.colonies) || r.colonies < 0
      || !Number.isFinite(r?.dnaUg) || r.dnaUg <= 0 || r.dnaUg > 1000
      || !Number.isFinite(r?.platedFraction) || r.platedFraction <= 0 || r.platedFraction > 1))
    return { ok: false, error: "Colonies >=0, DNA in (0, 1000] ug, plated fraction in (0, 1]." };
  const tes = rows.map((r) => r.colonies / (r.dnaUg * r.platedFraction));
  if (!tes.every(Number.isFinite))
    return { ok: false, error: "Efficiency is not finite; check DNA amount/fraction magnitudes." };
  const meanCfuPerUg = tes.reduce((a, b) => a + b, 0) / tes.length;
  const maxCfuPerUg = Math.max(...tes);
  if (!Number.isFinite(meanCfuPerUg))
    return { ok: false, error: "Result is not finite; check magnitudes." };
  return { ok: true, n: rows.length, meanCfuPerUg, maxCfuPerUg, tableData: {
    columns: ["Bacterial transformation efficiency", "Value"],
    rows: [["Transformations", String(rows.length)],
      ["Mean efficiency (cfu/ug)", meanCfuPerUg.toPrecision(5)],
      ["Best efficiency (cfu/ug)", maxCfuPerUg.toPrecision(5)],
      ...tes.map((t, i) => [`Row ${i + 1} (cfu/ug)`, t.toPrecision(4)] as [string, string]),
      ["Note", "TE = colonies / (ug DNA x fraction of recovery plated); supercoiled control DNA is the usual benchmark"]],
  } };
}
