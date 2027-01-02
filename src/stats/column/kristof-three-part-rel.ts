// Kristof (1974) congeneric three-part reliability from covariances c12, c13, c23 and Var(T) (Roadmap S2-476).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210 display: never render a small real result as 0.0000.
const fmtSig = (v: number): string =>
  v !== 0 && Math.abs(v) < 0.00005 ? v.toExponential(3) : Math.abs(v) >= 1000000 ? v.toExponential(4) : v.toFixed(4);

// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parseKristofText(raw: string): Result<{ c12: number; c13: number; c23: number; varTotal: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 positive numbers: c12 c13 c23 varTotal (e.g. 4 4 4 45)." };
  const [c12, c13, c23, varTotal] = tokens.map(strictNum);
  if (![c12, c13, c23, varTotal].every(Number.isFinite)) return { ok: false, error: "All 4 inputs must be finite numbers." };
  return { ok: true, c12, c13, c23, varTotal };
}

export function computeKristofThreePart(input: { c12: number; c13: number; c23: number; varTotal: number }): Result<{
  kristofRel: number; trueVarRatio: number; tableData: TableData;
}> {
  const { c12, c13, c23, varTotal } = input ?? {};
  if (![c12, c13, c23, varTotal].every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "All three part covariances (c12, c13, c23) and varTotal must be finite and > 0." };
  }
  const s = Math.max(c12, c13, c23);
  const x12 = c12 / s; const x13 = c13 / s; const x23 = c23 / s;
  const sumSqrt =
    Math.sqrt((x12 * x13) / x23) +
    Math.sqrt((x12 * x23) / x13) +
    Math.sqrt((x13 * x23) / x12);
  const kristofRel = (s / varTotal) * sumSqrt * sumSqrt;
  const trueVarRatio = kristofRel;
  return finiteOk({
    ok: true, kristofRel, trueVarRatio,
    tableData: {
      columns: ["Kristof Three-Part Metric", "Value", "Notes"],
      rows: [
        ["Kristof reliability (r_K)", fmtSig(kristofRel), "((c12*c13 + c12*c23 + c13*c23)^2 / (c12*c13*c23)) / Var_total"],
        ["Part covariances (c12,c13,c23)", `${fmtSig(c12)}, ${fmtSig(c13)}, ${fmtSig(c23)}`, "Congeneric tri-split (unequal part lengths allowed)"],
        ["Total variance Var(T)", fmtSig(varTotal), "Observed total-score variance"],
      ],
    },
  });
}
