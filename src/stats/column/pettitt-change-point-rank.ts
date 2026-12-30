// Pettitt nonparametric single change-point rank test (Roadmap S2-289).
import type { TableData } from "../../store/types";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parsePettittSeriesText(raw: string): Result<{ values: number[] }> {
  const tokens = raw
    .split(/[\s,;]+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0);
  if (tokens.length < 6) {
    return { ok: false, error: "Enter at least 6 finite numeric observations in time order." };
  }
  const values: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const n = Number(tokens[i]);
    if (!Number.isFinite(n)) {
      return { ok: false, error: `Invalid numeric token at position ${i + 1}: "${tokens[i]}".` };
    }
    values.push(n);
  }
  return finiteOk({ ok: true, values });
}

export interface PettittResult {
  n: number;
  kT: number;
  uAtStar: number;
  tStar: number; // 1-based index of most likely change point
  pValue: number;
  shiftDirection: string;
  tableData: TableData;
}

export function computePettittChangePointRank(input: {
  values: number[];
}): Result<PettittResult> {
  const values = input?.values;
  if (!Array.isArray(values) || values.length < 6) {
    return { ok: false, error: "Provide at least 6 finite observations in time order." };
  }
  if (values.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "All observations must be finite numbers." };
  }
  const n = values.length;
  let allSame = true;
  for (let i = 1; i < n; i++) {
    if (values[i] !== values[0]) {
      allSame = false;
      break;
    }
  }
  if (allSame) {
    return { ok: false, error: "Series is constant (no rank variation)." };
  }

  let kT = 0;
  let uAtStar = 0;
  let tStar = 1;
  for (let t = 1; t <= n - 1; t++) {
    let ut = 0;
    for (let i = 0; i < t; i++) {
      for (let j = t; j < n; j++) {
        if (values[i] > values[j]) ut += 1;
        else if (values[i] < values[j]) ut -= 1;
      }
    }
    const absU = Math.abs(ut);
    if (absU > kT) {
      kT = absU;
      uAtStar = ut;
      tStar = t;
    }
  }

  const pValue = Math.min(1, 2 * Math.exp((-6 * kT * kT) / (n * n * n + n * n)));
  const shiftDirection =
    pValue >= 0.05 ? "No significant shift (α=0.05)" : uAtStar < 0 ? "Upward shift after t*" : "Downward shift after t*";

  const tableData: TableData = {
    columns: ["Pettitt Change-Point Metric", "Value", "Note"],
    rows: [
      ["Series Length (n)", `${n}`, "Nonparametric U_t scan"],
      ["K_T = max|U_t|", `${kT}`, `Signed U(t*) = ${uAtStar}`],
      ["Change-Point Index t*", `${tStar} (1-based)`, `Between obs ${tStar} and ${tStar + 1}`],
      ["Asymptotic p-value", pValue < 0.00001 ? "<0.00001" : pValue.toFixed(5), shiftDirection],
    ],
  };

  return finiteOk({ ok: true, n, kT, uAtStar, tStar, pValue, shiftDirection, tableData });
}
