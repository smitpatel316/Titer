// EWMA control chart calculator with time-varying limits (Roadmap S2-333).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseEwmaSeriesText(raw: string): Result<{ values: number[] }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length < 4) {
    return { ok: false, error: "Enter at least 4 ordered finite observations." };
  }
  const values: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const n = Number(tokens[i]);
    if (!Number.isFinite(n)) {
      return { ok: false, error: `Invalid number "${tokens[i]}" at position ${i + 1}.` };
    }
    values.push(n);
  }
  return { ok: true, values };
}

export interface EwmaResult {
  n: number;
  lastZ: number;
  uclInf: number;
  lclInf: number;
  firstOocIndex: number | null;
  oocCount: number;
  tableData: TableData;
}

export function computeEwmaControlLimits(input: {
  values: number[];
  targetMu?: number;
  sigma?: number;
  lambda?: number;
  limitL?: number;
}): Result<EwmaResult> {
  const values = input?.values;
  if (!Array.isArray(values) || values.length < 4 || values.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "Provide at least 4 finite ordered observations." };
  }
  const targetMu = input?.targetMu ?? values[0];
  const sigma = input?.sigma ?? 1.0;
  const lambda = input?.lambda ?? 0.2;
  const limitL = input?.limitL ?? 2.7;
  if (
    ![targetMu, sigma, lambda, limitL].every(Number.isFinite) ||
    sigma <= 0 || lambda <= 0 || lambda > 1 || limitL <= 0
  ) {
    return { ok: false, error: "Require sigma > 0, lambda in (0, 1], and L > 0." };
  }
  const asymFactor = Math.sqrt(lambda / (2 - lambda));
  const uclInf = targetMu + limitL * sigma * asymFactor;
  const lclInf = targetMu - limitL * sigma * asymFactor;
  let z = targetMu;
  let firstOocIndex: number | null = null;
  let oocCount = 0;
  for (let i = 0; i < values.length; i++) {
    const t = i + 1;
    z = lambda * values[i] + (1 - lambda) * z;
    const sdT = sigma * asymFactor * Math.sqrt(1 - Math.pow(1 - lambda, 2 * t));
    const uclT = targetMu + limitL * sdT;
    const lclT = targetMu - limitL * sdT;
    if (z > uclT || z < lclT) {
      oocCount++;
      if (firstOocIndex === null) firstOocIndex = t;
    }
  }
  const tableData: TableData = {
    columns: ["EWMA Control Metric", "Value", "Parameters"],
    rows: [
      ["Points (n) / Final z_n", `${values.length} / ${z.toFixed(3)}`, `λ=${lambda}, L=${limitL}`],
      ["Asymptotic LCL / UCL", `${lclInf.toFixed(3)} / ${uclInf.toFixed(3)}`, `μ=${targetMu}, σ=${sigma}`],
      ["Out-of-Control Points", String(oocCount), firstOocIndex !== null ? `First OOC at t=${firstOocIndex}` : "In control"],
    ],
  };
  return finiteOk({ ok: true, n: values.length, lastZ: z, uclInf, lclInf, firstOocIndex, oocCount, tableData });
}
