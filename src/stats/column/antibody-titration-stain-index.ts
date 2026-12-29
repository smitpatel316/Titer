// Flow antibody titration: stain index per concentration and the
// optimal (max stain index) concentration (Roadmap S2-252).
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export interface TitrationPoint { concentration: number; mfiPositive: number; mfiNegative: number; sdNegative: number }
export function parseTitrationText(raw: string): Result<{ points: TitrationPoint[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const points: TitrationPoint[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (i === 0 && /^concentration\s*[,;\t ]/i.test(lines[i])) continue;
    const parts = lines[i].split(/[,;\t ]+/).filter(Boolean);
    if (parts.length !== 4 || parts.some((p) => !Number.isFinite(Number(p)) || /^[+-]?(nan|inf)/i.test(p)))
      return { ok: false, error: `Row ${i + 1} must be concentration, MFI+, MFI-, SD-.` };
    points.push({ concentration: Number(parts[0]), mfiPositive: Number(parts[1]),
      mfiNegative: Number(parts[2]), sdNegative: Number(parts[3]) });
  }
  if (points.length < 2) return { ok: false, error: "Provide at least 2 titration points." };
  return { ok: true, points };
}
export interface TitrationResult { optimalConcentration: number; maxStainIndex: number; tableData: TableData }
export function computeTitrationStainIndex(input: { points: TitrationPoint[] }): Result<TitrationResult> {
  const pts = input?.points;
  if (!Array.isArray(pts) || pts.length < 2) return { ok: false, error: "Provide at least 2 titration points." };
  if (pts.length > 50000) return { ok: false, error: "At most 50000 points are supported." };
  if (pts.some((p) => !(Number.isFinite(p?.concentration) && p.concentration > 0)
      || !Number.isFinite(p?.mfiPositive) || !Number.isFinite(p?.mfiNegative)
      || !(Number.isFinite(p?.sdNegative) && p.sdNegative > 0)))
    return { ok: false, error: "Concentrations and SD- must be positive; MFIs finite." };
  const sis = pts.map((p) => (p.mfiPositive - p.mfiNegative) / (2 * p.sdNegative));
  let best = 0;
  sis.forEach((si, i) => { if (si > sis[best]) best = i; });
  if (!sis.every(Number.isFinite))
    return { ok: false, error: "Result is not finite; check magnitudes." };
  return { ok: true, optimalConcentration: pts[best].concentration, maxStainIndex: sis[best], tableData: {
    columns: ["Antibody titration stain index", "Value"],
    rows: [["Optimal concentration", pts[best].concentration.toPrecision(4)],
      ["Max stain index", sis[best].toPrecision(4)],
      ["Note", "SI = (MFI+ - MFI-) / (2 x SD-); prefer the lowest concentration near the SI plateau"]],
  } };
}
