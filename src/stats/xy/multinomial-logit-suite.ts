// Baseline-Category Multinomial Logistic Regression Suite (Roadmap S2-135).
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parseMultinomialText(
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
      return { ok: false, error: `Line ${i + 1} must have exactly 2 numeric values (x, class).` };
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
    return { ok: false, error: "No valid (x, class) rows found." };
  }
  return { ok: true, xs, ys };
}

function solveLinear(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
    }
    if (Math.abs(M[pivot][col]) < 1e-12) return null;
    if (pivot !== col) [M[col], M[pivot]] = [M[pivot], M[col]];
    const diag = M[col][col];
    for (let c = col; c <= n; c++) M[col][c] /= diag;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let c = col; c <= n; c++) M[r][c] -= factor * M[col][c];
    }
  }
  return M.map((row) => row[n]);
}

export type MultinomialClassCoef = {
  level: number;
  intercept: number;
  slope: number;
  rrr: number;
};

export type MultinomialLogitResult =
  | {
      ok: true;
      n: number;
      levels: number[];
      referenceLevel: number;
      coefficients: MultinomialClassCoef[];
      logLik: number;
      llNull: number;
      pseudoR2: number;
      aic: number;
      accuracyPct: number;
      iterations: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function fitMultinomialLogit(xs: number[], ys: number[]): MultinomialLogitResult {
  const n = xs.length;
  if (n !== ys.length || n < 9) {
    return { ok: false, error: "At least 9 paired (x, class) observations are required." };
  }
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(xs[i]) || !Number.isFinite(ys[i])) {
      return { ok: false, error: "All x and class values must be finite numbers." };
    }
    if (!Number.isInteger(ys[i])) {
      return { ok: false, error: `Class label must be an integer (got ${ys[i]}).` };
    }
  }
  const levels = Array.from(new Set(ys)).sort((a, b) => a - b);
  const K = levels.length;
  if (K < 3) {
    return { ok: false, error: "At least 3 distinct integer outcome classes are required." };
  }
  const levelMap = new Map(levels.map((l, idx) => [l, idx]));
  const yIdx = ys.map((y) => levelMap.get(y)!);
  const counts = new Array<number>(K).fill(0);
  for (const idx of yIdx) counts[idx]++;

  const mx = xs.reduce((s, v) => s + v, 0) / n;
  const sx = Math.sqrt(xs.reduce((s, v) => s + (v - mx) * (v - mx), 0) / n);
  if (!(sx > 1e-12)) {
    return { ok: false, error: "Predictor x must have positive variance." };
  }
  const zs = xs.map((x) => (x - mx) / sx);

  let llNull = 0;
  for (const c of counts) {
    if (c > 0) llNull += c * Math.log(c / n);
  }

  const M = K - 1;
  const dim = 2 * M;
  let theta = new Array<number>(dim).fill(0);
  for (let m = 0; m < M; m++) {
    theta[2 * m] = Math.log(Math.max(counts[m + 1], 0.5) / Math.max(counts[0], 0.5));
  }

  const evalAll = (params: number[]) => {
    let ll = 0;
    const g = new Array<number>(dim).fill(0);
    const info: number[][] = Array.from({ length: dim }, () => new Array<number>(dim).fill(0));
    const probs = new Array<number>(K);
    const etas = new Array<number>(K);

    for (let i = 0; i < n; i++) {
      const z = zs[i];
      etas[0] = 0;
      let maxEta = 0;
      for (let m = 0; m < M; m++) {
        const e = params[2 * m] + params[2 * m + 1] * z;
        etas[m + 1] = e;
        if (e > maxEta) maxEta = e;
      }
      let sumExp = 0;
      for (let k = 0; k < K; k++) {
        probs[k] = Math.exp(Math.max(etas[k] - maxEta, -50));
        sumExp += probs[k];
      }
      for (let k = 0; k < K; k++) probs[k] /= sumExp;

      const yi = yIdx[i];
      ll += Math.log(Math.max(probs[yi], 1e-15));

      for (let m = 0; m < M; m++) {
        const ind = yi === m + 1 ? 1 : 0;
        const diff = ind - probs[m + 1];
        g[2 * m] += diff;
        g[2 * m + 1] += diff * z;

        for (let l = m; l < M; l++) {
          const w = probs[m + 1] * ((m === l ? 1 : 0) - probs[l + 1]);
          const wz = w * z;
          const wzz = wz * z;
          info[2 * m][2 * l] += w;
          info[2 * m][2 * l + 1] += wz;
          info[2 * m + 1][2 * l] += wz;
          info[2 * m + 1][2 * l + 1] += wzz;
          if (l !== m) {
            info[2 * l][2 * m] += w;
            info[2 * l][2 * m + 1] += wz;
            info[2 * l + 1][2 * m] += wz;
            info[2 * l + 1][2 * m + 1] += wzz;
          }
        }
      }
    }
    return { ll, g, info };
  };

  let cur = evalAll(theta);
  let iterations = 0;
  for (let iter = 1; iter <= 80; iter++) {
    iterations = iter;
    const gNorm = Math.sqrt(cur.g.reduce((s, v) => s + v * v, 0));
    if (gNorm < 1e-6) break;

    let moved = false;
    for (const damp of [1e-6, 1e-4, 1e-2, 0.1, 1, 10]) {
      const A = cur.info.map((row, r) => row.map((v, c) => v + (r === c ? damp : 0)));
      const d = solveLinear(A, cur.g);
      if (!d) continue;
      const gdotd = cur.g.reduce((s, v, i) => s + v * d[i], 0);
      if (!(gdotd > 0)) continue;
      const maxD = Math.max(...d.map((v) => Math.abs(v)));
      const scale = maxD > 4 ? 4 / maxD : 1;
      let step = 1.0;
      for (let ls = 0; ls < 12; ls++) {
        const cand = theta.map((v, i) => v + step * scale * d[i]);
        const next = evalAll(cand);
        if (Number.isFinite(next.ll) && next.ll > cur.ll + 1e-10) {
          theta = cand;
          cur = next;
          moved = true;
          break;
        }
        step *= 0.5;
      }
      if (moved) break;
    }
    if (!moved) break;
  }

  const coefficients: MultinomialClassCoef[] = [];
  for (let m = 0; m < M; m++) {
    const slope = theta[2 * m + 1] / sx;
    const intercept = theta[2 * m] - slope * mx;
    coefficients.push({
      level: levels[m + 1],
      intercept,
      slope,
      rrr: Math.exp(Math.min(Math.max(slope, -40), 40)),
    });
  }

  // Classification accuracy
  let correct = 0;
  for (let i = 0; i < n; i++) {
    let bestK = 0;
    let bestEta = 0;
    for (let m = 0; m < M; m++) {
      const e = coefficients[m].intercept + coefficients[m].slope * xs[i];
      if (e > bestEta) {
        bestEta = e;
        bestK = m + 1;
      }
    }
    if (bestK === yIdx[i]) correct++;
  }
  const accuracyPct = (100 * correct) / n;
  const pseudoR2 = llNull < 0 ? 1 - cur.ll / llNull : 0;
  const aic = 4 * M - 2 * cur.ll;

  return {
    ok: true,
    n,
    levels,
    referenceLevel: levels[0],
    coefficients,
    logLik: cur.ll,
    llNull,
    pseudoR2,
    aic,
    accuracyPct,
    iterations,
    tableData: {
      columns: ["Class (vs Ref)", "Intercept", "Slope (β1)", "RRR (exp β1)"],
      rows: [
        ...coefficients.map((c) => [
          `${c.level} vs ${levels[0]}`,
          c.intercept.toFixed(4),
          c.slope.toFixed(4),
          c.rrr.toFixed(3),
        ]),
        ["Summary", `pseudo-R² = ${pseudoR2.toFixed(3)}`, `AIC = ${aic.toFixed(1)}`, `${accuracyPct.toFixed(1)}% acc`],
      ],
    },
  };
}
