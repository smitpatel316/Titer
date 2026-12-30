// Glucose-to-lactate metabolic flux: lactate yield per glucose
// consumed against the theoretical maximum of 2 (Roadmap S2-268).
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export interface FluxRow { glucoseConsumedMm: number; lactateProducedMm: number }
export function parseFluxText(raw: string): Result<{ rows: FluxRow[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const rows: FluxRow[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (i === 0 && /^glucose\s*[,;\t ]\s*lactate/i.test(lines[i])) continue;
    const parts = lines[i].split(/[,;\t ]+/).filter(Boolean);
    if (parts.length !== 2 || parts.some((p) => !Number.isFinite(Number(p)) || /^[+-]?(nan|inf)/i.test(p)))
      return { ok: false, error: `Row ${i + 1} must be glucose consumed mM, lactate produced mM.` };
    rows.push({ glucoseConsumedMm: Number(parts[0]), lactateProducedMm: Number(parts[1]) });
  }
  if (!rows.length) return { ok: false, error: "Provide at least one flux row." };
  return { ok: true, rows };
}
export interface FluxResult {
  n: number; meanYield: number; pctTheoreticalMax: number;
  totalGlucoseMm: number; totalLactateMm: number; tableData: TableData;
}
export function computeGlucoseLactateFlux(input: { rows: FluxRow[] }): Result<FluxResult> {
  const rows = input?.rows;
  if (!Array.isArray(rows) || !rows.length) return { ok: false, error: "Provide at least one row." };
  if (rows.length > 10000) return { ok: false, error: "At most 10000 rows are supported." };
  if (rows.some((r) => !Number.isFinite(r?.glucoseConsumedMm) || r.glucoseConsumedMm < 0
      || !Number.isFinite(r?.lactateProducedMm) || r.lactateProducedMm < 0))
    return { ok: false, error: "Glucose consumed and lactate produced must be non-negative (mM)." };
  const scale = rows.reduce((a, r) => Math.max(a, r.glucoseConsumedMm, r.lactateProducedMm), 0);
  if (!(scale > 0)) return { ok: false, error: "At least one value must be positive." };
  const totalGlucoseScaled = rows.reduce((a, r) => a + r.glucoseConsumedMm / scale, 0);
  const totalLactateScaled = rows.reduce((a, r) => a + r.lactateProducedMm / scale, 0);
  if (!(totalGlucoseScaled > 0))
    return { ok: false, error: "Total glucose consumed is zero; yield is undefined." };
  const meanYield = totalLactateScaled / totalGlucoseScaled;
  const pctTheoreticalMax = 100 * meanYield / 2;
  const totalGlucoseMm = totalGlucoseScaled * scale;
  const totalLactateMm = totalLactateScaled * scale;
  if (![meanYield, pctTheoreticalMax, totalGlucoseMm, totalLactateMm].every(Number.isFinite))
    return { ok: false, error: "Result is not finite; check magnitudes." };
  return { ok: true, n: rows.length, meanYield, pctTheoreticalMax, totalGlucoseMm, totalLactateMm, tableData: {
    columns: ["Glucose-lactate flux", "Value"],
    rows: [["Intervals", String(rows.length)],
      ["Lactate yield (mol/mol glucose)", meanYield.toPrecision(5)],
      ["% of theoretical maximum (2.0)", pctTheoreticalMax.toPrecision(4)],
      ["Total glucose consumed (mM)", totalGlucoseMm.toPrecision(5)],
      ["Total lactate produced (mM)", totalLactateMm.toPrecision(5)],
      ["Note", "Yield near 2 = fully glycolytic (Warburg); other carbon sources can push apparent yield above 2"]],
  } };
}
