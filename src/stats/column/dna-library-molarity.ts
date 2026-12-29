// DNA library molarity from mass concentration and average fragment
// size: nM = (ng/uL x 10^6) / (660 x bp), with dilution factor to a
// target loading concentration (Roadmap S2-256).
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export interface LibraryRow { concNgUl: number; sizeBp: number }
export function parseLibraryText(raw: string): Result<{ libraries: LibraryRow[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const libraries: LibraryRow[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (i === 0 && /^conc\s*[,;\t ]\s*size$/i.test(lines[i])) continue;
    const parts = lines[i].split(/[,;\t ]+/).filter(Boolean);
    if (parts.length !== 2 || parts.some((p) => !Number.isFinite(Number(p)) || /^[+-]?(nan|inf)/i.test(p)))
      return { ok: false, error: `Row ${i + 1} must be concentration (ng/uL), size (bp).` };
    libraries.push({ concNgUl: Number(parts[0]), sizeBp: Number(parts[1]) });
  }
  if (!libraries.length) return { ok: false, error: "Provide at least one library." };
  return { ok: true, libraries };
}
export interface LibraryMolarityResult {
  n: number; meanNm: number; minNm: number; maxNm: number;
  dilutionFactor: number; tableData: TableData;
}
export function computeDnaLibraryMolarityPanel(input: {
  libraries: LibraryRow[]; targetNm?: number;
}): Result<LibraryMolarityResult> {
  const libraries = input?.libraries;
  const targetNm = input?.targetNm ?? 4;
  if (!Array.isArray(libraries) || !libraries.length)
    return { ok: false, error: "Provide at least one library." };
  if (libraries.length > 10000) return { ok: false, error: "At most 10000 libraries are supported." };
  if (!Number.isFinite(targetNm) || targetNm <= 0)
    return { ok: false, error: "Target concentration must be positive (nM)." };
  if (libraries.some((l) => !Number.isFinite(l?.concNgUl) || l.concNgUl < 0 || l.concNgUl > 10000
      || !Number.isFinite(l?.sizeBp) || l.sizeBp < 50 || l.sizeBp > 100000))
    return { ok: false, error: "Concentration must be 0-10000 ng/uL and size 50-100000 bp." };
  const nms = libraries.map((l) => (l.concNgUl / l.sizeBp) * (1e6 / 660));
  const meanNm = nms.reduce((a, b) => a + b, 0) / nms.length;
  const minNm = Math.min(...nms);
  const maxNm = Math.max(...nms);
  const dilutionFactor = meanNm / targetNm;
  if (![meanNm, minNm, maxNm, dilutionFactor].every(Number.isFinite))
    return { ok: false, error: "Result is not finite; check magnitudes." };
  return { ok: true, n: libraries.length, meanNm, minNm, maxNm, dilutionFactor, tableData: {
    columns: ["DNA library molarity", "Value"],
    rows: [["Libraries", String(libraries.length)],
      ["Mean molarity (nM)", meanNm.toPrecision(5)],
      ["Range (nM)", `${minNm.toPrecision(4)} to ${maxNm.toPrecision(4)}`],
      [`Dilution factor to ${targetNm} nM (mean)`, dilutionFactor >= 1
        ? dilutionFactor.toPrecision(4) : "below target; cannot dilute up"],
      ["Assumptions", "660 g/mol per bp dsDNA; average fragment size per library"]],
  } };
}
