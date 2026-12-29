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

  if (n > 10000 || K > 20) {
    return { ok: false, error: "At most 10000 observations and 20 classes are supported." };
  }
  // Exact 1-D (quasi-)separability (sweep-186): if some threshold value v
  // has disjoint class sets strictly below and strictly above it, a subset
  // of classes is separated from the rest (boundary ties at v included:
  // A=[0,1], B=[1,2], C=[2,3] is quasi-separated, sup ll finite but the MLE
  // still diverges). The sweep-184 check required no cross-class x ties, so
  // quasi-separated data fell through to an arbitrary optimizer stopping
  // point once the gradient decayed below the convergence threshold.
  {
    const byValue = new Map<number, Map<number, number>>();
    for (let i = 0; i < n; i++) {
      if (!byValue.has(xs[i])) byValue.set(xs[i], new Map());
      const m = byValue.get(xs[i])!;
      m.set(yIdx[i], (m.get(yIdx[i]) ?? 0) + 1);
    }
    const values = [...byValue.keys()].sort((a, b) => a - b);
    const rightCounts = [...counts];
    const left = new Set<number>();
    for (const v of values) {
      for (const [cls, c] of byValue.get(v)!) rightCounts[cls] -= c;
      const rightDisjoint =
        left.size > 0 &&
        rightCounts.some((c) => c > 0) &&
        ![...left].some((cls) => rightCounts[cls] > 0);
      if (rightDisjoint) {
        return {
          ok: false,
          error: "Classes are (quasi-)separated by x; multinomial MLE coefficients diverge (no finite fit).",
        };
      }
      for (const cls of byValue.get(v)!.keys()) left.add(cls);
    }
  }
  // Scale-safe standardization: the old absolute sx floor (1e-12) refused
  // x on a 1e-13 scale, and raw mean/variance overflow at |x| ~1e200.
  const xShift = xs[0];
  let xRange = 0;
  for (const v of xs) xRange = Math.max(xRange, Math.abs(v - xShift));
  if (!(xRange > 0)) {
    return { ok: false, error: "Predictor x must have positive variance." };
  }
  const xScaleFactor = Number.isFinite(xRange)
    ? xRange
    : Math.max(...xs.map((v) => Math.abs(v)));
  const xScaled = Number.isFinite(xRange)
    ? xs.map((v) => (v - xShift) / xRange)
    : xs.map((v) => v / xScaleFactor);
  const scaledMean = xScaled.reduce((s, v) => s + v, 0) / n;
  const scaledSd = Math.sqrt(
    xScaled.reduce((s, v) => s + (v - scaledMean) * (v - scaledMean), 0) / n,
  );
  if (!(scaledSd > 0)) {
    return { ok: false, error: "Predictor x must have positive variance." };
  }
  const mx = Number.isFinite(xRange) ? xShift + scaledMean * xRange : scaledMean * xScaleFactor;
  const sx = scaledSd * xScaleFactor;
  const zs = xScaled.map((v) => (v - scaledMean) / scaledSd);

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
        probs[k] = Math.exp(etas[k] - maxEta);
        sumExp += probs[k];
      }
      for (let k = 0; k < K; k++) probs[k] /= sumExp;

      const yi = yIdx[i];
      // Exact log-sum-exp log-likelihood. The old exp(-50) floor and
      // log(max(p, 1e-15)) cap reported ll >= -34.5 per observation no
      // matter how badly the model fit, corrupting AIC/pseudo-R^2.
      ll += etas[yi] - maxEta - Math.log(sumExp);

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

  // Separation / non-convergence must not be reported as an MLE fit:
  // perfectly classified data (ll ~ 0) has its MLE at |theta| = Infinity,
  // and a stalled loop leaves a large gradient outstanding.
  const finalGNorm = Math.sqrt(cur.g.reduce((s, v) => s + v * v, 0));
  if (cur.ll > -1e-7) {
    return {
      ok: false,
      error: "Classes are perfectly separated by x; multinomial MLE coefficients diverge (no finite fit).",
    };
  }
  if (!(finalGNorm < 1e-3) || !Number.isFinite(cur.ll)) {
    return { ok: false, error: "Multinomial logit did not converge; check class overlap / separation." };
  }

  const coefficients: MultinomialClassCoef[] = [];
  for (let m = 0; m < M; m++) {
    const slope = theta[2 * m + 1] / sx;
    const intercept = theta[2 * m] - slope * mx;
    coefficients.push({
      level: levels[m + 1],
      intercept,
      slope,
      // Cap at e^50 like Cox/Firth; the old e^40 cap silently contradicted
      // the printed slope for legitimately large per-unit effects.
      rrr: Math.exp(Math.min(Math.max(slope, -50), 50)),
    });
  }

  if (!coefficients.every((c) => Number.isFinite(c.intercept) && Number.isFinite(c.slope))) {
    return { ok: false, error: "Multinomial logit produced non-finite coefficients (x scale too extreme)." };
  }

  // Classification accuracy in standardized units: raw intercept +
  // slope*x overflows to Inf - Inf = NaN at extreme x scales, silently
  // classifying everything as the reference class.
  let correct = 0;
  for (let i = 0; i < n; i++) {
    let bestK = 0;
    let bestEta = 0;
    for (let m = 0; m < M; m++) {
      const e = theta[2 * m] + theta[2 * m + 1] * zs[i];
      if (e > bestEta) {
        bestEta = e;
        bestK = m + 1;
      }
    }
    if (bestK === yIdx[i]) correct++;
  }
  const accuracyPct = (100 * correct) / n;
  const pseudoR2 = llNull < 0 ? Math.min(1, Math.max(0, 1 - cur.ll / llNull)) : 0;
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
