// Bray-Curtis, Jaccard/Ruzicka, Sorensen and Morisita-Horn similarity
// between two abundance vectors (Roadmap S2-223).
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseAbundancePairText(raw: string): Result<{ a: number[]; b: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length !== 2) return { ok: false, error: "Provide exactly two rows: 'A: counts...' then 'B: counts...'." };
  const rows: number[][] = [];
  for (let i = 0; i < 2; i++) {
    const label = i === 0 ? "A" : "B";
    const line = lines[i];
    const colon = line.indexOf(":");
    if (colon >= 0) {
      const prefix = line.slice(0, colon).trim();
      if (/^[ab]$/i.test(prefix) && prefix.toUpperCase() !== label) {
        return { ok: false, error: `Expected an '${label}:' row but found '${prefix}:'.` };
      }
    }
    const body = colon >= 0 ? line.slice(colon + 1) : line;
    const toks = body.split(/[,;\t\s]+/).filter(Boolean);
    if (toks.length < 2) return { ok: false, error: `Row ${label} needs at least 2 counts.` };
    const vals: number[] = [];
    for (const t of toks) {
      if (/^[+-]?(nan|inf(inity)?)$/i.test(t) || !Number.isFinite(Number(t))) {
        return { ok: false, error: `Row ${label} contains an invalid value "${t}".` };
      }
      vals.push(Number(t));
    }
    rows.push(vals);
  }
  return { ok: true, a: rows[0], b: rows[1] };
}

export interface DissimilarityResult {
  taxa: number;
  brayCurtis: number;
  ruzicka: number;
  jaccardBinary: number;
  sorensenBinary: number;
  morisitaHorn: number;
  tableData: TableData;
}

export function computeDissimilarity(input: { a: number[]; b: number[] }): Result<DissimilarityResult> {
  const { a, b } = input ?? ({} as never);
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || a.length < 2) {
    return { ok: false, error: "Provide two equal-length abundance vectors with at least 2 taxa." };
  }
  if (a.length > 10000) return { ok: false, error: "At most 10000 taxa are supported." };
  if ([...a, ...b].some((v) => !Number.isFinite(v) || v < 0)) {
    return { ok: false, error: "Abundances must be finite and non-negative." };
  }
  const scale = Math.max(...a, ...b);
  if (!(scale > 0)) return { ok: false, error: "At least one abundance must be positive." };
  // Normalize by the maximum so squares/sums cannot overflow.
  const as = a.map((v) => v / scale);
  const bs = b.map((v) => v / scale);
  let sumA = 0, sumB = 0, sumAbsDiff = 0, sumMin = 0, sumMax = 0, sumAB = 0, sumA2 = 0, sumB2 = 0;
  let presentA = 0, presentB = 0, presentBoth = 0;
  for (let i = 0; i < a.length; i++) {
    sumA += as[i]; sumB += bs[i];
    sumAbsDiff += Math.abs(as[i] - bs[i]);
    sumMin += Math.min(as[i], bs[i]);
    sumMax += Math.max(as[i], bs[i]);
    sumAB += as[i] * bs[i];
    sumA2 += as[i] * as[i];
    sumB2 += bs[i] * bs[i];
    if (a[i] > 0) presentA++;
    if (b[i] > 0) presentB++;
    if (a[i] > 0 && b[i] > 0) presentBoth++;
  }
  if (!(sumA > 0) || !(sumB > 0)) return { ok: false, error: "Each sample needs a positive total abundance." };
  const brayCurtis = sumAbsDiff / (sumA + sumB);
  const ruzicka = sumMax > 0 ? sumMin / sumMax : 0;
  const union = presentA + presentB - presentBoth;
  const jaccardBinary = union > 0 ? presentBoth / union : 0;
  const sorensenBinary = presentA + presentB > 0 ? (2 * presentBoth) / (presentA + presentB) : 0;
  const morisitaHorn = (2 * sumAB) / ((sumA2 / (sumA * sumA) + sumB2 / (sumB * sumB)) * sumA * sumB);
  const vals = [brayCurtis, ruzicka, jaccardBinary, sorensenBinary, morisitaHorn];
  if (!vals.every(Number.isFinite)) return { ok: false, error: "Result is not finite; check input magnitudes." };
  const tableData: TableData = {
    columns: ["Community dissimilarity", "Value"],
    rows: [
      ["Taxa", String(a.length)],
      ["Bray-Curtis dissimilarity", brayCurtis.toFixed(4)],
      ["Ruzicka (abundance Jaccard) similarity", ruzicka.toFixed(4)],
      ["Jaccard (presence) similarity", jaccardBinary.toFixed(4)],
      ["Sorensen (presence) similarity", sorensenBinary.toFixed(4)],
      ["Morisita-Horn similarity", morisitaHorn.toFixed(4)],
    ],
  };
  return { ok: true, taxa: a.length, brayCurtis, ruzicka, jaccardBinary, sorensenBinary, morisitaHorn, tableData };
}
