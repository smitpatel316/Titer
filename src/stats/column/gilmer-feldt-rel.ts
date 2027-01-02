// Gilmer & Feldt (1983) congeneric multi-part reliability coefficient for K >= 3 parts (Roadmap S2-484).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseGilmerMatrixText(raw: string): Result<{ covMatrix: number[][] }> {
  const rowStrs = raw.split(/[;\n]+/).map((s) => s.trim()).filter(Boolean);
  if (rowStrs.length < 3) return { ok: false, error: "Enter a symmetric KxK covariance matrix (K >= 3 rows separated by ';')." };
  const covMatrix: number[][] = [];
  for (const r of rowStrs) {
    const nums = r.split(/[\s,]+/).filter(Boolean).map(Number);
    if (!nums.every(Number.isFinite)) return { ok: false, error: "All covariance matrix entries must be finite numbers." };
    covMatrix.push(nums);
  }
  const k = covMatrix.length;
  if (!covMatrix.every((row) => row.length === k)) return { ok: false, error: "Covariance matrix must be square (K rows x K columns)." };
  return { ok: true, covMatrix };
}

export function computeGilmerFeldt(input: { covMatrix: number[][] }): Result<{
  gilmerFeldt: number; kParts: number; varTotal: number; tableData: TableData;
}> {
  const m = input?.covMatrix;
  if (!Array.isArray(m) || m.length < 3 || !m.every((row) => Array.isArray(row) && row.length === m.length)) {
    return { ok: false, error: "Require a square KxK covariance matrix with K >= 3 parts." };
  }
  const k = m.length;
  for (let i = 0; i < k; i++) {
    for (let j = 0; j < k; j++) {
      if (!Number.isFinite(m[i][j])) return { ok: false, error: "All matrix entries must be finite." };
      if (i === j && m[i][j] <= 0) return { ok: false, error: "Diagonal part variances must be > 0." };
      if (Math.abs(m[i][j] - m[j][i]) > 1e-6 * Math.max(1, Math.abs(m[i][j]), Math.abs(m[j][i]))) {
        return { ok: false, error: "Covariance matrix must be symmetric (C_ij == C_ji)." };
      }
    }
  }
  const offSums = new Array<number>(k).fill(0);
  let varTotal = 0;
  let offTotal = 0;
  for (let i = 0; i < k; i++) {
    for (let j = 0; j < k; j++) {
      varTotal += m[i][j];
      if (i !== j) {
        offSums[i] += m[i][j];
        offTotal += m[i][j];
      }
    }
  }
  if (varTotal <= 0) return { ok: false, error: "Total test variance must be > 0." };
  let ref = 0;
  for (let i = 1; i < k; i++) {
    if (offSums[i] > offSums[ref]) ref = i;
  }
  const w = new Array<number>(k).fill(1);
  for (let i = 0; i < k; i++) {
    if (i === ref) continue;
    const denom = offSums[ref] - m[i][ref];
    if (denom <= 0) return { ok: false, error: "Reference part off-diagonal covariance sum minus C_ir must be > 0." };
    w[i] = (offSums[i] - m[i][ref]) / denom;
  }
  let sumW = 0;
  let sumW2 = 0;
  for (let i = 0; i < k; i++) {
    sumW += w[i];
    sumW2 += w[i] * w[i];
  }
  const dFactor = sumW * sumW - sumW2;
  if (dFactor <= 0) return { ok: false, error: "Degenerate congeneric weight factor W^2 - sum(w_i^2) <= 0." };
  const gilmerFeldt = ((sumW * sumW) / dFactor) * (offTotal / varTotal);
  return finiteOk({
    ok: true, gilmerFeldt, kParts: k, varTotal,
    tableData: {
      columns: ["Gilmer-Feldt Metric", "Value", "Notes"],
      rows: [
        ["Gilmer-Feldt reliability (r_GF)", gilmerFeldt.toFixed(4), "(W^2 / (W^2 - sum(w_i^2))) * (S_off / Var_T)"],
        ["Parts (K)", String(k), "Congeneric parts with unknown lengths"],
        ["Estimated weights (w_i)", w.map((v) => v.toFixed(3)).join(", "), "Relative to reference part"],
        ["Total variance Var(T)", varTotal.toFixed(4), "Sum of all matrix entries"],
      ],
    },
  });
}
