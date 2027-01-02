// Flanagan (1937) / Rulon (1939) split-half reliability 1 - Var(D) / Var(T) (Roadmap S2-475).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parseFlanaganRulonText(raw: string): Result<{ varDiff: number; varTotal: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 2) return { ok: false, error: "Enter 2 numbers: varDiff varTotal (e.g. 4 25)." };
  const [varDiff, varTotal] = tokens.map(strictNum);
  if (![varDiff, varTotal].every(Number.isFinite)) return { ok: false, error: "Both variances must be finite numbers." };
  return { ok: true, varDiff, varTotal };
}

export function computeFlanaganRulon(input: { varDiff: number; varTotal: number }): Result<{
  reliability: number; errorSd: number; trueVarRatio: number; tableData: TableData;
}> {
  const varDiff = input?.varDiff;
  const varTotal = input?.varTotal;
  if (!Number.isFinite(varDiff) || varDiff < 0) return { ok: false, error: "Half-difference variance Var(D) must be finite and >= 0." };
  if (!Number.isFinite(varTotal) || varTotal <= 0) return { ok: false, error: "Total-score variance Var(T) must be finite and > 0." };
  const reliability = 1 - varDiff / varTotal;
  const errorSd = Math.sqrt(varDiff);
  const trueVarRatio = reliability;
  return finiteOk({
    ok: true, reliability, errorSd, trueVarRatio,
    tableData: {
      columns: ["Flanagan-Rulon Metric", "Value", "Notes"],
      rows: [
        ["Split-half reliability (r_tt)", reliability.toFixed(4), "1 - Var(H1 - H2) / Var(H1 + H2)"],
        ["Standard error of measurement", errorSd.toFixed(4), "sqrt(Var(D))"],
        ["Half-difference variance Var(D)", varDiff.toFixed(4), "Does not assume equal half variances"],
        ["Total-score variance Var(T)", varTotal.toFixed(4), "Observed test-score variance"],
      ],
    },
  });
}
