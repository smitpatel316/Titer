// Livingston (1972) criterion-referenced reliability k^2 around clinical/mastery cutoff C (Roadmap S2-477).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parseLivingstonText(raw: string): Result<{ rxx: number; varX: number; meanX: number; cutoffC: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 numbers: rxx varX meanX cutoffC (e.g. 0.8 16 80 76)." };
  const [rxx, varX, meanX, cutoffC] = tokens.map(strictNum);
  if (![rxx, varX, meanX, cutoffC].every(Number.isFinite)) return { ok: false, error: "All 4 inputs must be finite numbers." };
  return { ok: true, rxx, varX, meanX, cutoffC };
}

export function computeLivingstonK2(input: { rxx: number; varX: number; meanX: number; cutoffC: number }): Result<{
  k2: number; deltaAbs: number; tableData: TableData;
}> {
  const { rxx, varX, meanX, cutoffC } = input ?? {};
  if (!Number.isFinite(rxx) || rxx < 0 || rxx > 1) return { ok: false, error: "Norm-referenced reliability rxx must be finite in [0, 1]." };
  if (!Number.isFinite(varX) || varX <= 0) return { ok: false, error: "Score variance varX must be finite and > 0." };
  if (!Number.isFinite(meanX) || !Number.isFinite(cutoffC)) return { ok: false, error: "meanX and cutoffC must be finite numbers." };
  // Scale before subtracting so mean=1e308, cutoff=-1e308 does not
  // overflow the span; deltaAbs saturates as an auxiliary field.
  const m = Math.max(Math.abs(meanX), Math.abs(cutoffC), Math.sqrt(varX), 1);
  const dScaled0 = meanX / m - cutoffC / m;
  const deltaAbs = Math.min(Number.MAX_VALUE, Math.abs(dScaled0) * m);
  const vScaled = varX / m / m;
  const dScaled = dScaled0 * dScaled0;
  const k2 = Math.max(0, Math.min(1, (rxx * vScaled + dScaled) / (vScaled + dScaled)));
  return finiteOk({
    ok: true, k2, deltaAbs,
    tableData: {
      columns: ["Livingston Criterion-Referenced Metric", "Value", "Notes"],
      rows: [
        ["Livingston k^2", k2.toFixed(4), "(r_xx * Var_X + (mean - C)^2) / (Var_X + (mean - C)^2)"],
        ["Norm-referenced r_xx", rxx.toFixed(4), "Baseline classical reliability"],
        ["Distance |mean - C|", deltaAbs >= 1000000 ? deltaAbs.toExponential(4) : deltaAbs.toFixed(4), "Larger offset raises decision dependability"],
        ["Score variance Var_X", varX >= 1000000 ? varX.toExponential(4) : varX.toFixed(4), "Observed score variance"],
      ],
    },
  });
}
