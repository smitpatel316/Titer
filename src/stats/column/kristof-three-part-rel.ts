// Kristof (1974) congeneric three-part reliability from covariances c12, c13, c23 and Var(T) (Roadmap S2-476).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseKristofText(raw: string): Result<{ c12: number; c13: number; c23: number; varTotal: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 positive numbers: c12 c13 c23 varTotal (e.g. 4 4 4 45)." };
  const [c12, c13, c23, varTotal] = tokens.map(Number);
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
        ["Kristof reliability (r_K)", kristofRel.toFixed(4), "((c12*c13 + c12*c23 + c13*c23)^2 / (c12*c13*c23)) / Var_total"],
        ["Part covariances (c12,c13,c23)", `${c12.toFixed(2)}, ${c13.toFixed(2)}, ${c23.toFixed(2)}`, "Congeneric tri-split (unequal part lengths allowed)"],
        ["Total variance Var(T)", varTotal.toFixed(4), "Observed total-score variance"],
      ],
    },
  });
}
