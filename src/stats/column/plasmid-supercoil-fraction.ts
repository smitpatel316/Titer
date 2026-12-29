// Plasmid topology fractions from gel densitometry replicates:
// supercoiled / nicked / linear shares (Roadmap S2-250).
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export interface TopologyRow { supercoiled: number; nicked: number; linear: number }
export function parseTopologyText(raw: string): Result<{ rows: TopologyRow[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const rows: TopologyRow[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (i === 0 && /^supercoiled\s*[,;\t ]\s*nicked/i.test(lines[i])) continue;
    const parts = lines[i].split(/[,;\t ]+/).filter(Boolean);
    if (parts.length !== 3 || parts.some((p) => !Number.isFinite(Number(p)) || /^[+-]?(nan|inf)/i.test(p)))
      return { ok: false, error: `Row ${i + 1} must be supercoiled, nicked, linear intensities.` };
    rows.push({ supercoiled: Number(parts[0]), nicked: Number(parts[1]), linear: Number(parts[2]) });
  }
  if (!rows.length) return { ok: false, error: "Provide at least one replicate row." };
  return { ok: true, rows };
}
export interface TopologyResult { replicates: number; meanSupercoiledPct: number; sdSupercoiledPct: number; tableData: TableData }
export function computeSupercoilFraction(input: { rows: TopologyRow[] }): Result<TopologyResult> {
  const rows = input?.rows;
  if (!Array.isArray(rows) || !rows.length) return { ok: false, error: "Provide at least one replicate row." };
  if (rows.length > 50000) return { ok: false, error: "At most 50000 replicates are supported." };
  if (rows.some((r) => ![r?.supercoiled, r?.nicked, r?.linear]
      .every((v) => Number.isFinite(v) && v >= 0)
      || Math.max(r.supercoiled, r.nicked, r.linear) <= 0))
    return { ok: false, error: "Intensities must be non-negative with a positive row total." };
  // Scale each row by its largest band: raw row totals overflow to
  // Infinity (pct then NaN) for large-but-finite intensities.
  const pcts = rows.map((r) => {
    const m = Math.max(r.supercoiled, r.nicked, r.linear);
    return 100 * (r.supercoiled / m) / (r.supercoiled / m + r.nicked / m + r.linear / m);
  });
  const mean = pcts.reduce((a, b) => a + b, 0) / pcts.length;
  const sd = pcts.length > 1
    ? Math.sqrt(pcts.reduce((a, p) => a + (p - mean) ** 2, 0) / (pcts.length - 1)) : 0;
  if (![mean, sd].every(Number.isFinite))
    return { ok: false, error: "Result is not finite; check magnitudes." };
  return { ok: true, replicates: rows.length, meanSupercoiledPct: mean, sdSupercoiledPct: sd, tableData: {
    columns: ["Plasmid supercoil fraction", "Value"],
    rows: [["Replicates", String(rows.length)],
      ["Supercoiled (% , mean +/- SD)", `${mean.toPrecision(4)} +/- ${pcts.length > 1 ? sd.toPrecision(3) : "n/a (single replicate)"}`],
      ["Note", "Raw band intensities; correct for differential dye binding if your method requires it"]],
  } };
}
