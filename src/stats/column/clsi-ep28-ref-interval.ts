// CLSI EP28-A3c reference interval verification & Reed-Dixon outlier screen (Roadmap S2-278).
import type { TableData } from "../../store/types";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export interface ClsiEp28Result {
  n: number;
  refLow: number;
  refHigh: number;
  outsideCount: number;
  outsidePct: number;
  p2_5: number;
  p97_5: number;
  reedLowRatio: number;
  reedHighRatio: number;
  outlierFlag: boolean;
  verified: boolean;
  tableData: TableData;
}

export function parseRefSampleText(raw: string): Result<{ values: number[] }> {
  const tokens = raw
    .split(/[\s,;]+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0);
  if (tokens.length === 0) {
    return { ok: false, error: "Enter at least 5 finite numeric reference values." };
  }
  const values: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const num = Number(tokens[i]);
    if (!Number.isFinite(num)) {
      return { ok: false, error: `Invalid numeric token at position ${i + 1}: "${tokens[i]}".` };
    }
    values.push(num);
  }
  return finiteOk({ ok: true, values });
}

function quantileLinear(sorted: number[], p: number): number {
  const n = sorted.length;
  if (n === 1) return sorted[0];
  const h = (n - 1) * p;
  const lo = Math.floor(h);
  const hi = Math.ceil(h);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (h - lo);
}

export function computeClsiEp28RefInterval(input: {
  values: number[];
  refLow: number;
  refHigh: number;
}): Result<ClsiEp28Result> {
  const { values, refLow, refHigh } = input ?? {};
  if (!Array.isArray(values) || values.length < 5) {
    return { ok: false, error: "Provide at least 5 reference values (20 recommended for CLSI EP28-A3c)." };
  }
  if (!Number.isFinite(refLow) || !Number.isFinite(refHigh) || refLow >= refHigh) {
    return { ok: false, error: "Require finite claimed limits with Lower < Upper." };
  }
  if (values.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "All reference values must be finite numbers." };
  }
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  const outsideCount = sorted.filter((v) => v < refLow || v > refHigh).length;
  const outsidePct = (outsideCount / n) * 100;
  // Scale before quantile/Reed arithmetic so extreme-magnitude values
  // (e.g. +/-1e308) cannot overflow the range or interpolation gap.
  const scale = Math.max(Math.abs(sorted[0]), Math.abs(sorted[n - 1]));
  const scaled = scale > 0 ? sorted.map((v) => v / scale) : sorted;
  const p2_5 = quantileLinear(scaled, 0.025) * scale;
  const p97_5 = quantileLinear(scaled, 0.975) * scale;
  const range = scaled[n - 1] - scaled[0];
  const reedLowRatio = range > 0 ? (scaled[1] - scaled[0]) / range : 0;
  const reedHighRatio = range > 0 ? (scaled[n - 1] - scaled[n - 2]) / range : 0;
  const outlierFlag = reedLowRatio > 1 / 3 || reedHighRatio > 1 / 3;
  // CLSI EP28-A3c verification uses 20 reference individuals (<= 2 outside
  // passes); fewer than 20 cannot verify, however few fall outside.
  const verified = n === 20 ? outsideCount <= 2 : n > 20 ? outsidePct <= 10 : false;

  const tableData: TableData = {
    columns: ["EP28-A3c Metric", "Value", "Note"],
    rows: [
      ["Claimed Interval", `[${refLow}, ${refHigh}]`, `n = ${n}`],
      ["Outside Claimed Limits", `${outsideCount} (${outsidePct.toFixed(1)}%)`, n < 20 ? "n < 20: cannot verify" : n === 20 ? "Pass if ≤ 2" : "Pass if ≤ 10%"],
      ["Empirical 2.5th / 97.5th", `${p2_5.toFixed(3)} / ${p97_5.toFixed(3)}`, "Linear quantile"],
      ["Reed-Dixon Ratio (Low / High)", `${reedLowRatio.toFixed(3)} / ${reedHighRatio.toFixed(3)}`, outlierFlag ? "FLAG (> 0.333)" : "OK (≤ 0.333)"],
      ["Verification Verdict", verified ? "VERIFIED" : "NOT VERIFIED", "CLSI EP28-A3c"],
    ],
  };

  return finiteOk({
    ok: true,
    n,
    refLow,
    refHigh,
    outsideCount,
    outsidePct,
    p2_5,
    p97_5,
    reedLowRatio,
    reedHighRatio,
    outlierFlag,
    verified,
    tableData,
  });
}
