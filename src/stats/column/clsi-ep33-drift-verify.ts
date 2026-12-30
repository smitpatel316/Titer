// CLSI EP33 analytical drift verification (Roadmap S2-348).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseDriftSeriesText(raw: string): Result<{ values: number[] }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length < 4) return { ok: false, error: "Enter at least 4 ordered finite measurements." };
  const values: number[] = [];
  for (const tok of tokens) {
    const v = Number(tok);
    if (!Number.isFinite(v)) return { ok: false, error: `Invalid number "${tok}".` };
    values.push(v);
  }
  return { ok: true, values };
}

export interface Ep33DriftResult {
  n: number;
  slopePerRun: number;
  totalDrift: number;
  driftPct: number;
  verdict: "Pass" | "Fail (Exceeds Limit)";
  tableData: TableData;
}

export function computeClsiEp33DriftVerify(input: { values: number[]; allowableDriftPct?: number }): Result<Ep33DriftResult> {
  const values = input?.values;
  const limit = input?.allowableDriftPct ?? 5;
  if (!Array.isArray(values) || values.length < 4 || values.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "Provide at least 4 finite ordered measurements." };
  }
  if (!Number.isFinite(limit) || limit <= 0) {
    return { ok: false, error: "Allowable drift limit (%) must be finite and > 0." };
  }
  const n = values.length;
  const meanY = values.reduce((s, v) => s + v, 0) / n;
  if (!Number.isFinite(meanY) || meanY === 0) {
    return { ok: false, error: "Mean measurement is zero; percent drift is undefined." };
  }
  const meanX = (n - 1) / 2;
  let sxy = 0, sxx = 0;
  for (let i = 0; i < n; i++) {
    const dx = i - meanX;
    sxy += dx * (values[i] - meanY);
    sxx += dx * dx;
  }
  const slopePerRun = sxy / sxx;
  const totalDrift = slopePerRun * (n - 1);
  const driftPct = (Math.abs(totalDrift) / Math.abs(meanY)) * 100;
  const verdict: Ep33DriftResult["verdict"] = driftPct <= limit ? "Pass" : "Fail (Exceeds Limit)";
  const tableData: TableData = {
    columns: ["CLSI EP33 Drift Metric", "Value", "Notes"],
    rows: [
      ["Slope per Run", slopePerRun.toFixed(4), `n=${n}`],
      ["Total Modeled Drift", totalDrift.toFixed(4), `Mean=${meanY.toFixed(3)}`],
      ["% Drift / Verdict", `${driftPct.toFixed(2)}% · ${verdict}`, `Limit=${limit}%`],
    ],
  };
  return finiteOk({ ok: true, n, slopePerRun, totalDrift, driftPct, verdict, tableData });
}
