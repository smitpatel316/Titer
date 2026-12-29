// ChIP-qPCR percent-input and fold enrichment over IgG
// (Roadmap S2-246). Adjusted input Ct subtracts log2(dilution).
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export interface ChipSite { ctIp: number; ctInput: number; ctIgg?: number }
export function parseChipText(raw: string): Result<{ sites: ChipSite[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const sites: ChipSite[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (i === 0 && /^ctip\s*[,;\t ]\s*ctinput/i.test(lines[i])) continue;
    const parts = lines[i].split(/[,;\t ]+/).filter(Boolean);
    if ((parts.length !== 2 && parts.length !== 3)
      || parts.some((p) => !Number.isFinite(Number(p)) || /^[+-]?(nan|inf)/i.test(p)))
      return { ok: false, error: `Row ${i + 1} must be Ct(IP), Ct(input)[, Ct(IgG)].` };
    sites.push({ ctIp: Number(parts[0]), ctInput: Number(parts[1]),
      ...(parts.length === 3 ? { ctIgg: Number(parts[2]) } : {}) });
  }
  if (!sites.length) return { ok: false, error: "Provide at least one site." };
  return { ok: true, sites };
}
export interface ChipResult { n: number; meanPercentInput: number; meanFoldOverIgg: number | null; foldSites: number; tableData: TableData }
export function computeChipQpcrPercentInput(input: { sites: ChipSite[]; inputDilution?: number }): Result<ChipResult> {
  const sites = input?.sites; const dilution = input?.inputDilution ?? 100;
  if (!Array.isArray(sites) || !sites.length) return { ok: false, error: "Provide at least one site." };
  if (sites.length > 50000) return { ok: false, error: "At most 50000 sites are supported." };
  if (!Number.isFinite(dilution) || dilution < 1)
    return { ok: false, error: "Input dilution factor must be at least 1 (100 for 1% input)." };
  if (sites.some((s) => ![s?.ctIp, s?.ctInput].every((v) => Number.isFinite(v) && v > 0 && v <= 60)
      || (s.ctIgg !== undefined && !(Number.isFinite(s.ctIgg) && s.ctIgg > 0 && s.ctIgg <= 60))))
    return { ok: false, error: "Ct values must lie in (0, 60]." };
  const adj = Math.log2(dilution);
  const pct = sites.map((s) => 100 * 2 ** ((s.ctInput - adj) - s.ctIp));
  const folds = sites.filter((s) => s.ctIgg !== undefined).map((s) => 2 ** ((s.ctIgg as number) - s.ctIp));
  const meanPercentInput = pct.reduce((a, b) => a + b, 0) / pct.length;
  const meanFoldOverIgg = folds.length ? folds.reduce((a, b) => a + b, 0) / folds.length : null;
  if (!Number.isFinite(meanPercentInput) || (meanFoldOverIgg !== null && !Number.isFinite(meanFoldOverIgg)))
    return { ok: false, error: "Result is not finite; check Ct magnitudes." };
  return { ok: true, n: sites.length, meanPercentInput, meanFoldOverIgg, foldSites: folds.length, tableData: {
    columns: ["ChIP-qPCR percent input", "Value"],
    rows: [["Sites", String(sites.length)],
      ["Mean % input", meanPercentInput.toPrecision(4)],
      [`Mean fold over IgG (n=${folds.length})`, meanFoldOverIgg === null ? "no IgG Ct given" : meanFoldOverIgg.toPrecision(4)],
      ["Assumptions", `Input dilution ${dilution}x; 100% PCR efficiency (doubling per cycle)`]],
  } };
}
