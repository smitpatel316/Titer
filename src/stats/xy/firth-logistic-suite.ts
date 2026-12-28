// Firth (1993) Bias-Reduced Penalized Logistic Regression Suite (Roadmap S2-123).
import { normalCdf } from "../distributions";
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parseBinaryText(
  text: string,
): { ok: true; xs: number[]; ys: number[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,\s;\t]+/).filter((s) => s.length > 0);
    if (parts.length !== 2) {
      return { ok: false, error: `Line ${i + 1} must have exactly 2 values (x, y ∈ {0, 1}).` };
    }
    const x = parseStrictFinite(parts[0]);
    const y = parseStrictFinite(parts[1]);
    if (x === null || y === null) {
      if (i === 0 && /[a-zA-Z]/.test(lines[i])) continue;
      return { ok: false, error: `Line ${i + 1} contains non-finite or invalid numbers.` };
    }
    xs.push(x);
    ys.push(y);
  }
  if (xs.length === 0) {
    return { ok: false, error: "No valid (x, y) rows found." };
  }
  return { ok: true, xs, ys };
}

function sigmoid(u: number): number {
  if (u >= 0) {
    const e = Math.exp(-Math.min(u, 40));
    return 1 / (1 + e);
  }
  const e = Math.exp(Math.max(u, -40));
  return e / (1 + e);
}

function fisher2x2(xs: number[], b0: number, b1: number) {
  const n = xs.length;
  const pis = new Array<number>(n);
  const ws = new Array<number>(n);
  let i00 = 0;
  let i01 = 0;
  let i11 = 0;
  for (let i = 0; i < n; i++) {
    const p = Math.min(Math.max(sigmoid(b0 + b1 * xs[i]), 1e-12), 1 - 1e-12);
    const w = p * (1 - p);
    pis[i] = p;
    ws[i] = w;
    i00 += w;
    i01 += w * xs[i];
    i11 += w * xs[i] * xs[i];
  }
  const det = i00 * i11 - i01 * i01;
  return { pis, ws, i00, i01, i11, det };
}

export type FirthLogisticResult =
  | {
      ok: true;
      n: number;
      b0: number;
      b1: number;
      seB0: number;
      seB1: number;
      zB1: number;
      pValue: number;
      oddsRatio: number;
      orCiLow: number;
      orCiHigh: number;
      llPenalized: number;
      completeSeparation: boolean;
      iterations: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function fitFirthLogistic(xs: number[], ys: number[]): FirthLogisticResult {
  const n = xs.length;
  if (n !== ys.length || n < 6) {
    return { ok: false, error: "At least 6 paired binary (x, y) observations are required." };
  }
  let nPos = 0;
  let nNeg = 0;
  let minPos = Infinity;
  let maxPos = -Infinity;
  let minNeg = Infinity;
  let maxNeg = -Infinity;
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(xs[i]) || !Number.isFinite(ys[i])) {
      return { ok: false, error: "All x and y values must be finite numbers." };
    }
    if (ys[i] !== 0 && ys[i] !== 1) {
      return { ok: false, error: `Binary response y must be 0 or 1 (got ${ys[i]}).` };
    }
    if (ys[i] === 1) {
      nPos++;
      if (xs[i] < minPos) minPos = xs[i];
      if (xs[i] > maxPos) maxPos = xs[i];
    } else {
      nNeg++;
      if (xs[i] < minNeg) minNeg = xs[i];
      if (xs[i] > maxNeg) maxNeg = xs[i];
    }
  }
  if (nPos === 0 || nNeg === 0) {
    return { ok: false, error: "Both outcome classes (0 and 1) must be present." };
  }
  const mx = xs.reduce((s, v) => s + v / n, 0);
  // Scale-safe sd (raw squared deviations overflow at |x| ~ 1e200 and
  // underflow at |x| ~ 1e-200); no absolute sx floor, so x measured on
  // a 1e-13 scale standardizes exactly like x on a unit scale. Exact
  // constant x is still refused via dmax = 0.
  const dmax = xs.every((v) => v === xs[0]) ? 0 : xs.reduce((m, v) => Math.max(m, Math.abs(v - mx)), 0);
  const sx = dmax > 0 ? dmax * Math.sqrt(xs.reduce((s, v) => s + ((v - mx) / dmax) ** 2, 0) / n) : 0;
  if (!(sx > 0) || !Number.isFinite(sx)) {
    return { ok: false, error: "Predictor x must have positive variance." };
  }
  // Include the quasi-complete case (ranges touching at a shared x):
  // the unpenalized MLE diverges there too.
  const completeSeparation = maxNeg <= minPos || maxPos <= minNeg;
  const zs = xs.map((x) => (x - mx) / sx);

  const penLogLik = (b0: number, b1: number): number => {
    const { pis, det } = fisher2x2(zs, b0, b1);
    if (!(det > 1e-30)) return -Infinity;
    let ll = 0;
    for (let i = 0; i < n; i++) {
      ll += ys[i] * Math.log(pis[i]) + (1 - ys[i]) * Math.log(1 - pis[i]);
    }
    return ll + 0.5 * Math.log(det);
  };

  let b0s = 0;
  let b1s = 0;
  let iterations = 0;
  let curPenLl = penLogLik(b0s, b1s);

  for (let iter = 1; iter <= 100; iter++) {
    iterations = iter;
    const { pis, ws, i00, i01, i11, det } = fisher2x2(zs, b0s, b1s);
    if (!(det > 1e-30)) break;
    const inv00 = i11 / det;
    const inv01 = -i01 / det;
    const inv11 = i00 / det;

    let u0 = 0;
    let u1 = 0;
    for (let i = 0; i < n; i++) {
      const z = zs[i];
      const h = ws[i] * (inv00 + 2 * inv01 * z + inv11 * z * z);
      const adj = ys[i] - pis[i] + h * (0.5 - pis[i]);
      u0 += adj;
      u1 += adj * z;
    }

    let d0 = inv00 * u0 + inv01 * u1;
    let d1 = inv01 * u0 + inv11 * u1;
    const maxD = Math.max(Math.abs(d0), Math.abs(d1));
    if (maxD < 1e-8) break;
    if (maxD > 2.0) {
      const s = 2.0 / maxD;
      d0 *= s;
      d1 *= s;
    }

    let step = 1.0;
    let moved = false;
    for (let ls = 0; ls < 12; ls++) {
      const c0 = b0s + step * d0;
      const c1 = b1s + step * d1;
      const cLl = penLogLik(c0, c1);
      if (Number.isFinite(cLl) && cLl >= curPenLl - 1e-10) {
        b0s = c0;
        b1s = c1;
        curPenLl = cLl;
        moved = true;
        break;
      }
      step *= 0.5;
    }
    if (!moved) break;
  }

  const b1 = b1s / sx;
  const b0 = b0s - b1 * mx;
  // SEs from the standardized information, transformed back (as in the
  // beta suite): the raw-x determinant scales as sx^2 and underflows
  // into the old 1e-30 floor at tiny x scales, fabricating the SE.
  const zInfo = fisher2x2(zs, b0s, b1s);
  if (!(zInfo.det > 1e-30)) {
    return {
      ok: false,
      error: "Firth fit did not yield estimable standard errors (singular information matrix).",
    };
  }
  const inv00 = zInfo.i11 / zInfo.det;
  const inv01 = -zInfo.i01 / zInfo.det;
  const inv11 = zInfo.i00 / zInfo.det;
  const ratio = mx / sx;
  const varB1 = inv11 / (sx * sx);
  const varB0 = inv00 - 2 * ratio * inv01 + ratio * ratio * inv11;
  if (!(varB0 > 0) || !(varB1 > 0) || !Number.isFinite(varB0) || !Number.isFinite(varB1)) {
    return {
      ok: false,
      error: "Firth fit did not yield estimable standard errors (singular information matrix).",
    };
  }
  const seB0 = Math.sqrt(varB0);
  const seB1 = Math.sqrt(varB1);
  const zB1 = b1 / seB1;
  const pValue = Math.min(1, Math.max(0, 2 * (1 - normalCdf(Math.abs(zB1)))));
  // Cap the exponent symmetrically for the OR and both CI ends: the old
  // one-sided caps inverted the CI (low > OR > high) whenever |b1| > 50,
  // which happens purely from measuring x on a tiny scale.
  const clampExp = (v: number) => Math.exp(Math.min(Math.max(v, -50), 50));
  const oddsRatio = clampExp(b1);
  const orCiLow = clampExp(b1 - 1.95996398454 * seB1);
  const orCiHigh = clampExp(b1 + 1.95996398454 * seB1);
  // curPenLl is the penalized log-likelihood in the standardized-z
  // parameterization; det(I) picks up a factor 1/sx^2 under z = (x-mx)/sx,
  // so the raw-x penalized log-likelihood is larger by log(sx).
  const llPenalized = curPenLl + Math.log(sx);

  return {
    ok: true,
    n,
    b0,
    b1,
    seB0,
    seB1,
    zB1,
    pValue,
    oddsRatio,
    orCiLow,
    orCiHigh,
    llPenalized,
    completeSeparation,
    iterations,
    tableData: {
      columns: ["Parameter", "Firth Estimate", "Details"],
      rows: [
        ["Intercept (β0)", b0.toFixed(4), `SE = ${seB0.toFixed(4)}`],
        ["Slope (β1)", b1.toFixed(4), `SE = ${seB1.toFixed(4)}`],
        ["Odds Ratio (per +1 x)", oddsRatio.toFixed(3), `95% CI [${orCiLow.toFixed(3)}, ${orCiHigh.toFixed(3)}]`],
        ["Wald z / p-value", zB1.toFixed(3), pValue < 1e-4 ? pValue.toExponential(2) : pValue.toFixed(4)],
        ["Separation detected", completeSeparation ? "Yes (Firth stabilized)" : "No", `ll* = ${llPenalized.toFixed(2)}`],
      ],
    },
  };
}
