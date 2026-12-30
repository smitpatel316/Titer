// CLSI EP34 extended measuring interval dilution recovery & bias CI (Roadmap S2-290).
import type { TableData } from "../../store/types";
import { centralTQuantile } from "../distributions";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export interface Ep34Point {
  observed: number;
  expected: number;
}

export interface ClsiEp34Result {
  n: number;
  dilutionFactor: number;
  meanRecoveryPct: number;
  meanBiasPct: number;
  ciLowBiasPct: number;
  ciHighBiasPct: number;
  allowablePct: number;
  passed: boolean;
  ciPass: boolean;
  tableData: TableData;
}

export function parseEp34DilutionText(raw: string): Result<{ points: Ep34Point[] }> {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 3) {
    return { ok: false, error: "Enter at least 3 rows: observedDiluted, expectedDiluted." };
  }
  const points: Ep34Point[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[\t,;]+|\s+/).filter(Boolean);
    if (parts.length !== 2) {
      return { ok: false, error: `Row ${i + 1}: expected exactly 2 finite numbers (observed expected).` };
    }
    const observed = Number(parts[0]);
    const expected = Number(parts[1]);
    if (!Number.isFinite(observed) || !Number.isFinite(expected)) {
      return { ok: false, error: `Row ${i + 1}: values must be finite numbers.` };
    }
    points.push({ observed, expected });
  }
  return finiteOk({ ok: true, points });
}

export function computeClsiEp34ExtendedDilution(input: {
  points: Ep34Point[];
  dilutionFactor: number;
  allowablePct?: number;
  alpha?: number;
}): Result<ClsiEp34Result> {
  const points = input?.points;
  const dilutionFactor = input?.dilutionFactor;
  const allowablePct = input?.allowablePct ?? 10;
  const alpha = input?.alpha ?? 0.05;
  if (!Array.isArray(points) || points.length < 3) {
    return { ok: false, error: "Provide at least 3 (observed, expected) dilution pairs." };
  }
  if (!Number.isFinite(dilutionFactor) || dilutionFactor <= 1) {
    return { ok: false, error: "Dilution factor must be finite and > 1." };
  }
  if (!Number.isFinite(allowablePct) || allowablePct <= 0) {
    return { ok: false, error: "Allowable recovery error % must be finite and > 0." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { ok: false, error: "Significance level α must lie strictly in (0, 1)." };
  }
  const recoveries: number[] = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (!p || !Number.isFinite(p.observed) || p.observed < 0 || !Number.isFinite(p.expected) || p.expected <= 0) {
      return { ok: false, error: `Pair ${i + 1}: expected value must be > 0 and observed must be finite and >= 0.` };
    }
    const recovery = (p.observed / p.expected) * 100;
    if (!Number.isFinite(recovery)) {
      return { ok: false, error: `Pair ${i + 1}: recovery is not finite (overflow).` };
    }
    recoveries.push(recovery);
  }
  const n = recoveries.length;
  const meanRecoveryPct = recoveries.reduce((s, v) => s + v, 0) / n;
  const meanBiasPct = meanRecoveryPct - 100;
  const biases = recoveries.map((r) => r - 100);
  const varBias = biases.reduce((s, v) => s + (v - meanBiasPct) * (v - meanBiasPct), 0) / (n - 1);
  const seBias = Math.sqrt(varBias / n);
  const tCrit = centralTQuantile(1 - alpha / 2, n - 1);
  const ciLowBiasPct = meanBiasPct - tCrit * seBias;
  const ciHighBiasPct = meanBiasPct + tCrit * seBias;
  if (![meanRecoveryPct, meanBiasPct, ciLowBiasPct, ciHighBiasPct].every(Number.isFinite)) {
    return { ok: false, error: "Recovery/bias CI is not finite (overflow or alpha too small)." };
  }
  const passed = Math.abs(meanBiasPct) <= allowablePct;
  const ciPass = ciLowBiasPct >= -allowablePct && ciHighBiasPct <= allowablePct;

  const tableData: TableData = {
    columns: ["CLSI EP34 Dilution Metric", "Value", "Verdict / Note"],
    rows: [
      ["Dilution Factor / n", `${dilutionFactor}× (n=${n})`, `Allowable ±${allowablePct}%`],
      ["Mean Recovery (%)", `${meanRecoveryPct.toFixed(2)}%`, "Target = 100%"],
      ["Mean Bias (%)", `${meanBiasPct.toFixed(2)}%`, passed ? (ciPass ? "PASS" : "PASS (mean); CI exceeds limit") : "EXCEEDS LIMIT"],
      [`${((1 - alpha) * 100).toFixed(0)}% CI for Bias (%)`, `[${ciLowBiasPct.toFixed(2)}%, ${ciHighBiasPct.toFixed(2)}%]`, `df = ${n - 1}`],
    ],
  };

  return finiteOk({
    ok: true,
    n,
    dilutionFactor,
    meanRecoveryPct,
    meanBiasPct,
    ciLowBiasPct,
    ciHighBiasPct,
    allowablePct,
    passed,
    ciPass,
    tableData,
  });
}
