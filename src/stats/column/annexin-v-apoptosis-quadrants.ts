// Annexin V / PI apoptosis quadrant percentages: live, early
// apoptotic, late apoptotic and necrotic fractions
// (Roadmap S2-260).
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseQuadrantText(raw: string): Result<{ counts: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const counts: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (i === 0 && /^count$/i.test(lines[i])) continue;
    const parts = lines[i].split(/[,;\t ]+/).filter(Boolean);
    if (parts.length !== 1 || !Number.isFinite(Number(parts[0])) || /^[+-]?(nan|inf)/i.test(parts[0]))
      return { ok: false, error: `Row ${i + 1} must be one finite count.` };
    counts.push(Number(parts[0]));
  }
  if (counts.length !== 4)
    return { ok: false, error: "Provide exactly 4 counts: live, early apoptotic, late apoptotic, necrotic." };
  return { ok: true, counts };
}
export interface AnnexinResult {
  livePct: number; earlyPct: number; latePct: number;
  necroticPct: number; totalApoptosisPct: number; tableData: TableData;
}
export function computeAnnexinQuadrants(input: { counts: number[] }): Result<AnnexinResult> {
  const counts = input?.counts;
  if (!Array.isArray(counts) || counts.length !== 4)
    return { ok: false, error: "Provide exactly 4 quadrant counts." };
  if (counts.some((v) => !Number.isFinite(v) || v < 0))
    return { ok: false, error: "Quadrant counts must be non-negative." };
  const scale = counts.reduce((a, v) => Math.max(a, v), 0);
  if (!(scale > 0)) return { ok: false, error: "At least one quadrant count must be positive." };
  const scaled = counts.map((v) => v / scale);
  const total = scaled.reduce((a, b) => a + b, 0);
  const [livePct, earlyPct, latePct, necroticPct] = scaled.map((v) => 100 * v / total);
  const totalApoptosisPct = earlyPct + latePct;
  if (![livePct, earlyPct, latePct, necroticPct, totalApoptosisPct].every(Number.isFinite))
    return { ok: false, error: "Result is not finite; check magnitudes." };
  return { ok: true, livePct, earlyPct, latePct, necroticPct, totalApoptosisPct, tableData: {
    columns: ["Annexin V apoptosis quadrants", "Value"],
    rows: [["Live (Annexin-/PI-) %", livePct.toPrecision(4)],
      ["Early apoptotic (Annexin+/PI-) %", earlyPct.toPrecision(4)],
      ["Late apoptotic (Annexin+/PI+) %", latePct.toPrecision(4)],
      ["Necrotic (Annexin-/PI+) %", necroticPct.toPrecision(4)],
      ["Total apoptosis %", totalApoptosisPct.toPrecision(4)],
      ["Note", "Counts in order live, early, late, necrotic"]],
  } };
}
