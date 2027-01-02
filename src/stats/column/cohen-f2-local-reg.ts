// Cohen's local f^2, partial R^2, and incremental F for hierarchical multiple regression (Roadmap S2-508).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parseCohenF2BlockText(raw: string): Result<{ r2Reduced: number; r2Full: number; basePredictors: number; addedPredictors: number; totalN: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 5) return { ok: false, error: "Enter 5 numbers: r2Reduced r2Full basePredictors addedPredictors totalN (e.g. 0.22 0.36 3 2 120)." };
  const [r2Reduced, r2Full, basePredictors, addedPredictors, totalN] = tokens.map(strictNum);
  if (![r2Reduced, r2Full, basePredictors, addedPredictors, totalN].every(Number.isFinite)) {
    return { ok: false, error: "All 5 hierarchical regression parameters must be finite numbers." };
  }
  return { ok: true, r2Reduced, r2Full, basePredictors, addedPredictors, totalN };
}

export interface CohenF2LocalRegInput {
  r2Reduced: number;
  r2Full: number;
  basePredictors: number;
  addedPredictors: number;
  totalN: number;
}

export interface CohenF2LocalRegResult {
  deltaR2: number;
  localF2: number;
  partialR2: number;
  dfNum: number;
  dfDen: number;
  incrementalF: number;
  benchmarkBand: string;
  tableData: TableData;
}

export function computeCohenF2LocalReg(input: CohenF2LocalRegInput): Result<CohenF2LocalRegResult> {
  const { r2Reduced, r2Full, basePredictors, addedPredictors, totalN } = input;
  if (!Number.isFinite(r2Reduced) || r2Reduced < 0 || r2Reduced >= 1) return { ok: false, error: "r2Reduced (R^2_A) must be in [0, 1)." };
  if (!Number.isFinite(r2Full) || r2Full < r2Reduced || r2Full >= 1) return { ok: false, error: "r2Full (R^2_AB) must be in [r2Reduced, 1)." };
  if (!Number.isInteger(basePredictors) || basePredictors < 0 || basePredictors > 1000) return { ok: false, error: "basePredictors (p_A) must be an integer 0-1000." };
  if (!Number.isInteger(addedPredictors) || addedPredictors < 1 || addedPredictors > 1000) return { ok: false, error: "addedPredictors (u) must be an integer 1-1000." };
  const dfDen = totalN - basePredictors - addedPredictors - 1;
  if (!Number.isInteger(totalN) || totalN > 10000000 || dfDen < 1) {
    return { ok: false, error: "totalN must be an integer <= 10000000 and > basePredictors + addedPredictors + 1 (df2 >= 1)." };
  }

  const deltaR2 = r2Full - r2Reduced;
  const localF2 = deltaR2 / (1 - r2Full);
  const partialR2 = deltaR2 / (1 - r2Reduced);
  const dfNum = addedPredictors;
  const incrementalF = (localF2 * dfDen) / dfNum;
  const benchmarkBand = localF2 >= 0.35
    ? "Large (f^2 >= 0.35)"
    : localF2 >= 0.15
      ? "Medium (0.15 <= f^2 < 0.35)"
      : localF2 >= 0.02
        ? "Small (0.02 <= f^2 < 0.15)"
        : "Negligible (f^2 < 0.02)";

  return finiteOk({
    ok: true,
    deltaR2, localF2, partialR2, dfNum, dfDen, incrementalF, benchmarkBand,
    tableData: {
      columns: ["Cohen's Local f^2 Regression Metric", "Value", "Notes"],
      rows: [
        ["R^2_A (reduced) -> R^2_AB (full)", `${r2Reduced.toFixed(4)} -> ${r2Full.toFixed(4)}`, `Delta R^2 = ${deltaR2.toFixed(4)}`],
        ["Cohen's local f^2", localF2.toFixed(4), benchmarkBand],
        ["Partial R^2 (block B | A)", partialR2.toFixed(4), "Delta R^2 / (1 - R^2_A)"],
        ["Incremental F(df1, df2)", `${incrementalF.toFixed(4)} (df = ${String(dfNum)}, ${String(dfDen)})`, `N = ${String(totalN)}, p_A = ${String(basePredictors)}, u = ${String(addedPredictors)}`],
      ],
    },
  });
}
