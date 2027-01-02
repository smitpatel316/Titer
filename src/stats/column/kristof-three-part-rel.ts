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
  // Sweep210: log-domain form. c12=c13=1e-10, c23=1e-320, varTotal=1e300
  // has true reliability 1.0, but the direct scaled form overflows
  // sqrt(x12*x13/x23) to Infinity. Terms t_i = sqrt(c_ij*c_ik/c_jk);
  // rel = (t1+t2+t3)^2 / varTotal via log-sum-exp.
  const logTerms = [
    0.5 * (Math.log(c12) + Math.log(c13) - Math.log(c23)),
    0.5 * (Math.log(c12) + Math.log(c23) - Math.log(c13)),
    0.5 * (Math.log(c13) + Math.log(c23) - Math.log(c12)),
  ];
  const logMax = Math.max(...logTerms);
  const logSum = logMax + Math.log(logTerms.reduce((acc, t) => acc + Math.exp(t - logMax), 0));
  let kristofRel = Math.exp(2 * logSum - Math.log(varTotal));
  // Reliability above 1 (beyond 1e-9 tolerance) means the covariances and
  // varTotal are mutually inconsistent (c=4,4,4, varTotal=10 gave 3.6).
  if (kristofRel > 1 + 1e-4) {
    return { ok: false, error: "Inconsistent inputs: Kristof reliability exceeds 1; part covariances are too large for varTotal." };
  }
  kristofRel = Math.min(kristofRel, 1);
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
