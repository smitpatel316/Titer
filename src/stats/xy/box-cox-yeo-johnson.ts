// Box–Cox & Yeo–Johnson Power Transformations (Roadmap S2-98).
import { centralChiSquareCdf, centralChiSquareQuantile } from "../distributions";
import type { TableData } from "../../store/types";

export type TransformMethod = "box-cox" | "yeo-johnson";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parseNumericSeries(
  text: string,
): { ok: true; values: number[] } | { ok: false; error: string } {
  const tokens = text
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  if (tokens.length === 0) {
    return { ok: false, error: "Enter at least 5 numeric values." };
  }
  const values: number[] = [];
  for (const tok of tokens) {
    const v = parseStrictFinite(tok);
    if (v === null) {
      return { ok: false, error: `Invalid numeric token: "${tok}".` };
    }
    values.push(v);
  }
  return { ok: true, values };
}

function transformValues(values: number[], lambda: number, method: TransformMethod): number[] {
  if (method === "box-cox") {
    if (Math.abs(lambda) < 1e-8) {
      return values.map((y) => Math.log(y));
    }
    return values.map((y) => (Math.pow(y, lambda) - 1) / lambda);
  }
  return values.map((y) => {
    if (y >= 0) {
      if (Math.abs(lambda) < 1e-8) return Math.log(y + 1);
      return (Math.pow(y + 1, lambda) - 1) / lambda;
    }
    const twoMinus = 2 - lambda;
    if (Math.abs(twoMinus) < 1e-8) return -Math.log(-y + 1);
    return -(Math.pow(-y + 1, twoMinus) - 1) / twoMinus;
  });
}

function profileLogLik(
  values: number[],
  jacobianSum: number,
  lambda: number,
  method: TransformMethod,
): number {
  const n = values.length;
  const z = transformValues(values, lambda, method);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(z[i])) return -Infinity;
    sum += z[i];
  }
  const mean = sum / n;
  let sse = 0;
  for (let i = 0; i < n; i++) {
    const d = z[i] - mean;
    sse += d * d;
  }
  const variance = sse / n;
  if (!(variance > 0) || !Number.isFinite(variance)) return -Infinity;
  return -0.5 * n * Math.log(variance) + (lambda - 1) * jacobianSum;
}

function jarqueBera(arr: number[]): { jb: number; pValue: number; skewness: number; kurtosis: number } {
  const n = arr.length;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += arr[i];
  const mean = sum / n;
  let m2 = 0;
  let m3 = 0;
  let m4 = 0;
  for (let i = 0; i < n; i++) {
    const d = arr[i] - mean;
    const d2 = d * d;
    m2 += d2;
    m3 += d2 * d;
    m4 += d2 * d2;
  }
  m2 /= n;
  m3 /= n;
  m4 /= n;
  if (m2 <= 0) {
    return { jb: 0, pValue: 1, skewness: 0, kurtosis: 3 };
  }
  const skewness = m3 / Math.pow(m2, 1.5);
  const kurtosis = m4 / (m2 * m2);
  const jb = (n / 6) * (skewness * skewness + Math.pow(kurtosis - 3, 2) / 4);
  const pValue = Math.max(0, Math.min(1, 1 - centralChiSquareCdf(jb, 2)));
  return { jb, pValue, skewness, kurtosis };
}

const STANDARD_LAMBDAS = [-1, -0.5, 0, 0.5, 1, 2] as const;

export type PowerTransformResult =
  | {
      ok: true;
      method: TransformMethod;
      n: number;
      lambdaHat: number;
      llMax: number;
      ciLow: number;
      ciHigh: number;
      recommendedLambda: number;
      jbBefore: number;
      pJbBefore: number;
      jbAfter: number;
      pJbAfter: number;
      transformed: number[];
      tableData: TableData;
    }
  | { ok: false; error: string };

export function fitPowerTransform(
  values: number[],
  method: TransformMethod = "box-cox",
): PowerTransformResult {
  if (values.length < 5) {
    return { ok: false, error: "At least 5 observations are required." };
  }
  for (let i = 0; i < values.length; i++) {
    if (!Number.isFinite(values[i])) {
      return { ok: false, error: "All observations must be finite numbers." };
    }
    if (method === "box-cox" && values[i] <= 0) {
      return {
        ok: false,
        error: "Box–Cox requires strictly positive values (use Yeo–Johnson for zero/negative data).",
      };
    }
  }

  const jbRaw = jarqueBera(values);
  if (jbRaw.jb === 0 && values.every((v) => v === values[0])) {
    return { ok: false, error: "Data must have non-zero variance." };
  }

  const jacobianSum =
    method === "box-cox"
      ? values.reduce((acc, y) => acc + Math.log(y), 0)
      : values.reduce((acc, y) => acc + Math.sign(y) * Math.log(Math.abs(y) + 1), 0);

  const lMin = -3;
  const lMax = 3;
  const gridSteps = 240;
  const step = (lMax - lMin) / gridSteps;

  let bestLam = 1;
  let bestLl = -Infinity;
  for (let k = 0; k <= gridSteps; k++) {
    const lam = lMin + k * step;
    const ll = profileLogLik(values, jacobianSum, lam, method);
    if (ll > bestLl) {
      bestLl = ll;
      bestLam = lam;
    }
  }

  // 40-iteration golden-section refinement around best grid point
  let a = Math.max(lMin, bestLam - step);
  let b = Math.min(lMax, bestLam + step);
  const phi = (Math.sqrt(5) - 1) / 2;
  let c = b - phi * (b - a);
  let d = a + phi * (b - a);
  let fc = profileLogLik(values, jacobianSum, c, method);
  let fd = profileLogLik(values, jacobianSum, d, method);
  for (let iter = 0; iter < 40; iter++) {
    if (fc < fd) {
      a = c;
      c = d;
      fc = fd;
      d = a + phi * (b - a);
      fd = profileLogLik(values, jacobianSum, d, method);
    } else {
      b = d;
      d = c;
      fd = fc;
      c = b - phi * (b - a);
      fc = profileLogLik(values, jacobianSum, c, method);
    }
  }
  const lambdaHat = 0.5 * (a + b);
  const llMax = profileLogLik(values, jacobianSum, lambdaHat, method);

  // 95% profile-likelihood confidence interval
  const threshold = llMax - 0.5 * centralChiSquareQuantile(0.95, 1);

  const findBound = (dir: -1 | 1): number => {
    const edge = dir === -1 ? lMin : lMax;
    const steps = 120;
    let prevX = lambdaHat;
    for (let s = 1; s <= steps; s++) {
      const x = lambdaHat + (edge - lambdaHat) * (s / steps);
      const ll = profileLogLik(values, jacobianSum, x, method);
      if (ll < threshold) {
        let lo = dir === -1 ? x : prevX;
        let hi = dir === -1 ? prevX : x;
        for (let bIter = 0; bIter < 40; bIter++) {
          const mid = 0.5 * (lo + hi);
          const llMid = profileLogLik(values, jacobianSum, mid, method);
          if (dir === -1) {
            if (llMid < threshold) lo = mid;
            else hi = mid;
          } else {
            if (llMid < threshold) hi = mid;
            else lo = mid;
          }
        }
        return 0.5 * (lo + hi);
      }
      prevX = x;
    }
    return edge;
  };

  const ciLow = findBound(-1);
  const ciHigh = findBound(1);

  let recommendedLambda: number = STANDARD_LAMBDAS[0];
  let minDist = Math.abs(lambdaHat - recommendedLambda);
  for (const cand of STANDARD_LAMBDAS) {
    const dist = Math.abs(lambdaHat - cand);
    if (dist < minDist) {
      minDist = dist;
      recommendedLambda = cand;
    }
  }

  const transformed = transformValues(values, lambdaHat, method);
  const jbTrans = jarqueBera(transformed);

  const tableData: TableData = {
    columns: ["Index", "Raw Value", "Transformed (λ̂)"],
    rows: values.map((v, i) => [String(i + 1), v.toFixed(4), transformed[i].toFixed(4)]),
  };

  return {
    ok: true,
    method,
    n: values.length,
    lambdaHat,
    llMax,
    ciLow,
    ciHigh,
    recommendedLambda,
    jbBefore: jbRaw.jb,
    pJbBefore: jbRaw.pValue,
    jbAfter: jbTrans.jb,
    pJbAfter: jbTrans.pValue,
    transformed,
    tableData,
  };
}
