// Mutual information between two categorical variables from a
// contingency table: MI (bits), entropies and normalized MI
// (Roadmap S2-255).
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseCountMatrixText(raw: string): Result<{ counts: number[][] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const counts: number[][] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,;\t ]+/).filter(Boolean);
    if (parts.some((p) => !Number.isFinite(Number(p)) || /^[+-]?(nan|inf)/i.test(p)))
      return { ok: false, error: `Row ${i + 1} must be finite counts.` };
    counts.push(parts.map(Number));
  }
  if (counts.length < 2 || counts[0].length < 2)
    return { ok: false, error: "Provide at least a 2x2 count table." };
  if (counts.some((r) => r.length !== counts[0].length))
    return { ok: false, error: "All rows must have the same number of columns." };
  return { ok: true, counts };
}
export interface MutualInfoResult {
  total: number; miBits: number; entropyRowBits: number;
  entropyColBits: number; normalizedMi: number; tableData: TableData;
}
export function computeMutualInformation(input: { counts: number[][] }): Result<MutualInfoResult> {
  const counts = input?.counts;
  if (!Array.isArray(counts) || counts.length < 2 || !Array.isArray(counts[0]) || counts[0].length < 2)
    return { ok: false, error: "Provide at least a 2x2 count table." };
  if (counts.length > 1000 || counts[0].length > 1000)
    return { ok: false, error: "At most 1000 rows/columns are supported." };
  if (counts.some((r) => !Array.isArray(r) || r.length !== counts[0].length
      || r.some((v) => !Number.isFinite(v) || v < 0)))
    return { ok: false, error: "Counts must be non-negative and rectangular." };
  const scale = counts.flat().reduce((a, v) => Math.max(a, v), 0);
  if (!(scale > 0)) return { ok: false, error: "At least one count must be positive." };
  const scaled = counts.map((r) => r.map((v) => v / scale));
  const rowTot = scaled.map((r) => r.reduce((a, b) => a + b, 0));
  const colTot = scaled[0].map((_, j) => scaled.reduce((a, r) => a + r[j], 0));
  const totalScaled = rowTot.reduce((a, b) => a + b, 0);
  const total = totalScaled * scale;
  const entropy = (tots: number[]) => tots.reduce((a, t) => {
    const p = t / totalScaled;
    return p > 0 ? a - p * Math.log2(p) : a;
  }, 0);
  const entropyRowBits = entropy(rowTot);
  const entropyColBits = entropy(colTot);
  let miBits = 0;
  for (let i = 0; i < scaled.length; i++) for (let j = 0; j < scaled[0].length; j++) {
    const c = scaled[i][j];
    if (c <= 0) continue;
    const pxy = c / totalScaled;
    miBits += pxy * Math.log2(pxy / ((rowTot[i] / totalScaled) * (colTot[j] / totalScaled)));
  }
  if (miBits < 0 && miBits > -1e-9) miBits = 0; // MI >= 0; negative here is summation noise
  const denom = Math.sqrt(entropyRowBits * entropyColBits);
  // Sweep192: clamp float dust so normalized MI never displays above 1.
  const normalizedMi = denom > 0 ? Math.min(1, Math.max(0, miBits / denom)) : 0;
  if (![total, miBits, normalizedMi].every(Number.isFinite))
    return { ok: false, error: "Result is not finite; check magnitudes." };
  return { ok: true, total, miBits, entropyRowBits, entropyColBits, normalizedMi, tableData: {
    columns: ["Mutual information (contingency)", "Value"],
    rows: [["Total count", total.toPrecision(5)],
      ["Mutual information (bits)", miBits.toPrecision(5)],
      ["Entropy rows / cols (bits)", `${entropyRowBits.toPrecision(4)} / ${entropyColBits.toPrecision(4)}`],
      ["Normalized MI", normalizedMi.toPrecision(4)],
      ["Note", "0 = independent; 1 = one variable determines the other"]],
  } };
}
