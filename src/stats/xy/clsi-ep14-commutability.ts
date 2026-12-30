// CLSI EP14-A3 reference material commutability via OLS prediction interval (Roadmap S2-300).
import type { TableData } from "../../store/types";
import { centralTQuantile } from "../distributions";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export interface Ep14Pair {
  x: number;
  y: number;
}

export function parseEp14PairsText(raw: string): Result<{ pairs: Ep14Pair[] }> {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 10) {
    return { ok: false, error: "Enter at least 10 clinical patient pairs (x, y)." };
  }
  const pairs: Ep14Pair[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[\t,;]+|\s+/).filter(Boolean);
    if (parts.length !== 2) {
      return { ok: false, error: `Row ${i + 1}: expected exactly 2 finite numbers (methodX methodY).` };
    }
    const x = Number(parts[0]);
    const y = Number(parts[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      return { ok: false, error: `Row ${i + 1}: values must be finite numbers.` };
    }
    pairs.push({ x, y });
  }
  return { ok: true, pairs };
}

export interface ClsiEp14Result {
  n: number;
  slope: number;
  intercept: number;
  syx: number;
  yPredicted: number;
  piLow: number;
  piHigh: number;
  commutable: boolean;
  logTransform: boolean;
  tableData: TableData;
}

export function computeClsiEp14Commutability(input: {
  pairs: Ep14Pair[];
  xRm: number;
  yRm: number;
  alpha?: number;
  logTransform?: boolean;
}): Result<ClsiEp14Result> {
  const pairs = input?.pairs;
  const alpha = input?.alpha ?? 0.05;
  const logTransform = input?.logTransform ?? false;
  if (!Array.isArray(pairs) || pairs.length < 10) {
    return { ok: false, error: "Provide at least 10 clinical patient sample pairs." };
  }
  if (!Number.isFinite(input?.xRm) || !Number.isFinite(input?.yRm)) {
    return { ok: false, error: "Reference material values (xRM, yRM) must be finite." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 0.5) {
    return { ok: false, error: "Significance level α must lie in (0, 0.5)." };
  }
  const tx: number[] = [];
  const ty: number[] = [];
  for (let i = 0; i < pairs.length; i++) {
    const p = pairs[i];
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) {
      return { ok: false, error: `Pair ${i + 1}: values must be finite.` };
    }
    if (logTransform && (p.x <= 0 || p.y <= 0)) {
      return { ok: false, error: `Pair ${i + 1}: log transform requires strictly positive values.` };
    }
    tx.push(logTransform ? Math.log(p.x) : p.x);
    ty.push(logTransform ? Math.log(p.y) : p.y);
  }
  if (logTransform && (input.xRm <= 0 || input.yRm <= 0)) {
    return { ok: false, error: "Log transform requires strictly positive xRM and yRM." };
  }
  const x0 = logTransform ? Math.log(input.xRm) : input.xRm;
  const y0 = logTransform ? Math.log(input.yRm) : input.yRm;

  const n = tx.length;
  const xBar = tx.reduce((s, v) => s + v, 0) / n;
  const yBar = ty.reduce((s, v) => s + v, 0) / n;
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    const dx = tx[i] - xBar;
    sxx += dx * dx;
    sxy += dx * (ty[i] - yBar);
  }
  if (sxx <= 1e-12) {
    return { ok: false, error: "Method X values have zero variance; cannot fit OLS." };
  }
  const slope = sxy / sxx;
  const intercept = yBar - slope * xBar;
  let sse = 0;
  for (let i = 0; i < n; i++) {
    const err = ty[i] - (intercept + slope * tx[i]);
    sse += err * err;
  }
  const syx = Math.sqrt(sse / (n - 2));
  const tCrit = centralTQuantile(1 - alpha / 2, n - 2);
  const yHat = intercept + slope * x0;
  const halfWidth = tCrit * syx * Math.sqrt(1 + 1 / n + ((x0 - xBar) * (x0 - xBar)) / sxx);
  const loT = yHat - halfWidth;
  const hiT = yHat + halfWidth;

  const yPredicted = logTransform ? Math.exp(yHat) : yHat;
  const piLow = logTransform ? Math.exp(loT) : loT;
  const piHigh = logTransform ? Math.exp(hiT) : hiT;
  const commutable = y0 >= loT && y0 <= hiT;

  const tableData: TableData = {
    columns: ["CLSI EP14 Commutability", "Value", "Verdict"],
    rows: [
      ["Clinical Pairs (n)", String(n), logTransform ? "Log-OLS" : "Linear OLS"],
      ["Slope / Intercept", `${slope.toFixed(4)} / ${intercept.toFixed(4)}`, `Sy|x = ${syx.toFixed(4)}`],
      ["Predicted y at xRM", yPredicted.toFixed(4), `Observed yRM = ${input.yRm}`],
      [`${((1 - alpha) * 100).toFixed(0)}% Prediction Interval`, `[${piLow.toFixed(4)}, ${piHigh.toFixed(4)}]`, commutable ? "COMMUTABLE" : "NON-COMMUTABLE"],
    ],
  };

  return { ok: true, n, slope, intercept, syx, yPredicted, piLow, piHigh, commutable, logTransform, tableData };
}
