// Angoff (1953) non-parallel split-half reliability 4*Cov / (Var_T - (Var_1 - Var_2)^2 / Var_T) (Roadmap S2-483).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parseAngoffSplitText(raw: string): Result<{ var1: number; var2: number; cov12: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 3) return { ok: false, error: "Enter 3 numbers: var1 var2 cov12 (e.g. 9 16 10)." };
  const [var1, var2, cov12] = tokens.map(strictNum);
  if (![var1, var2, cov12].every(Number.isFinite)) return { ok: false, error: "var1, var2, cov12 must be finite numbers." };
  return { ok: true, var1, var2, cov12 };
}

export function computeAngoffSplit(input: { var1: number; var2: number; cov12: number }): Result<{
  angoffRel: number; varTotal: number | null; tableData: TableData;
}> {
  const { var1, var2, cov12 } = input ?? {};
  if (!Number.isFinite(var1) || var1 <= 0 || !Number.isFinite(var2) || var2 <= 0) {
    return { ok: false, error: "Both half variances var1 and var2 must be finite and > 0." };
  }
  if (!Number.isFinite(cov12)) return { ok: false, error: "Half covariance cov12 must be finite." };
  const maxCov = Math.sqrt(var1) * Math.sqrt(var2);
  if (Math.abs(cov12) > maxCov * (1 + 1e-12)) {
    return { ok: false, error: "Covariance |cov12| cannot exceed sqrt(var1 * var2) (Cauchy-Schwarz)." };
  }
  const s = Math.max(var1, var2, Math.abs(cov12));
  const v1 = var1 / s; const v2 = var2 / s; const c = cov12 / s;
  const vt = v1 + v2 + 2 * c;
  if (vt <= 0) return { ok: false, error: "Total variance Var_1 + Var_2 + 2*Cov must be > 0." };
  const den = vt - ((v1 - v2) * (v1 - v2)) / vt;
  if (den <= 0) return { ok: false, error: "Degenerate denominator in Angoff-Feldt formula." };
  const angoffRel = (4 * c) / den;
  // Sweep210: reliability outside [-1, 1] (1e-9 tolerance) is impossible
  // (var1=var2=1, cov=-0.99 gave -198 as the total variance collapses);
  // error loudly. Moderate negative estimates remain reportable.
  if (angoffRel < -1 - 1e-9 || angoffRel > 1 + 1e-9) {
    return { ok: false, error: "Inconsistent inputs: Angoff reliability falls outside [-1, 1]; half variances/covariance are incompatible." };
  }
  // Raw total can overflow (var=1e308) even though the scaled reliability
  // is fine; report null instead of rejecting the whole result.
  const varTotalRaw = vt * s;
  const varTotal = Number.isFinite(varTotalRaw) ? varTotalRaw : null;
  return finiteOk({
    ok: true, angoffRel, varTotal,
    tableData: {
      columns: ["Angoff Split-Half Metric", "Value", "Notes"],
      rows: [
        ["Angoff reliability (r_AF)", angoffRel.toFixed(4), "4*Cov / (Var_T - (Var_1 - Var_2)^2 / Var_T)"],
        ["Half variances (Var_1, Var_2)", `${var1.toFixed(3)}, ${var2.toFixed(3)}`, "Allows non-parallel halves of unequal length"],
        ["Half covariance (Cov_12)", cov12.toFixed(3), "Observed covariance between halves"],
        ["Total variance Var(T)", varTotal === null ? "undefined (overflow)" : varTotal.toFixed(3), "Var_1 + Var_2 + 2*Cov_12"],
      ],
    },
  });
}
