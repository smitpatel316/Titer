// Exact Optimal-Partitioning Changepoint Detection (Poisson / Normal BIC) (Roadmap S2-142).
import { centralChiSquareCdf, lgamma } from "../distributions";
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parseChangepointSeries(
  text: string,
): { ok: true; values: number[] } | { ok: false; error: string } {
  const tokens = text
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  if (tokens.length === 0) {
    return { ok: false, error: "Enter at least 8 numeric observations." };
  }
  const values: number[] = [];
  for (const tok of tokens) {
    const v = parseStrictFinite(tok);
    if (v === null) {
      return { ok: false, error: `Invalid numeric value: "${tok}".` };
    }
    values.push(v);
  }
  return { ok: true, values };
}

export type ChangepointSegment = {
  startIdx: number; // 1-based inclusive
  endIdx: number;   // 1-based inclusive
  length: number;
  mean: number;
};

export type ChangepointResult =
  | {
      ok: true;
      n: number;
      model: "poisson" | "normal";
      changepoints: number[]; // 1-based start of each new segment
      segments: ChangepointSegment[];
      nullBic: number;
      optimalBic: number;
      deltaBic: number;
      topSplitIdx: number;
      topSplitChiSq: number;
      topSplitPValue: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function detectChangepoints(input: {
  values: number[];
  model: "poisson" | "normal";
  minSegLen?: number;
}): ChangepointResult {
  const { values, model, minSegLen = 2 } = input;
  if (model !== "poisson" && model !== "normal") {
    return { ok: false, error: 'Model must be strictly "poisson" or "normal".' };
  }
  if (!Array.isArray(values) || values.length < 8 || values.length > 500) {
    return { ok: false, error: "Series length must be between 8 and 500 observations." };
  }
  if (values.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "All observations must be finite numbers." };
  }
  const n = values.length;
  if (!Number.isInteger(minSegLen) || minSegLen < 2 || minSegLen > Math.floor(n / 2)) {
    return { ok: false, error: `minSegLen must be an integer between 2 and ${Math.floor(n / 2)}.` };
  }

  if (model === "poisson") {
    if (values.some((v) => v < 0 || !Number.isInteger(v))) {
      return { ok: false, error: "Poisson model requires non-negative integer counts." };
    }
    const total = values.reduce((a, b) => a + b, 0);
    if (!(total > 0)) {
      return { ok: false, error: "Poisson series sum must be > 0." };
    }
  }

  // Work in rescaled units. Normal: centre + scale by max deviation, so
  // the (scale-invariant) segmentation survives values ~1e200 (prefix
  // squares overflowed to NaN costs / a silent no-changepoint answer)
  // and ~1e-200 (variance underflowed to a spurious "constant" refusal).
  // Poisson: scale counts by their max; the DP objective is divided by
  // that factor (penalty likewise) and BICs are multiplied back, so huge
  // counts cannot overflow the prefix sums.
  const center = model === "normal" ? values[0] : 0;
  let scale = 0;
  for (const v of values) scale = Math.max(scale, Math.abs(v - center));
  if (model === "normal" && !(scale > 0)) {
    return { ok: false, error: "Normal series must not be constant." };
  }
  let effCenter = center;
  if (!Number.isFinite(scale)) {
    // Opposite-sign extremes: centre on 0 and scale by max |value|.
    scale = Math.max(...values.map((v) => Math.abs(v)));
    effCenter = 0;
  }
  const scaled = values.map((v) => (v - effCenter) / scale);

  const pref = new Float64Array(n + 1);
  const prefSq = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) {
    pref[i + 1] = pref[i] + scaled[i];
    prefSq[i + 1] = prefSq[i] + scaled[i] * scaled[i];
  }

  // Robust difference-based noise variance for Normal model so step shifts don't mask signal.
  let normalVar = 1;
  if (model === "normal") {
    let diffSq = 0;
    for (let i = 1; i < n; i++) {
      const d = scaled[i] - scaled[i - 1];
      diffSq += d * d;
    }
    const globalVar = Math.max(0, (prefSq[n] - (pref[n] * pref[n]) / n) / n);
    normalVar = diffSq > 0 ? diffSq / (2 * (n - 1)) : globalVar;
    if (!(normalVar > 0)) {
      return { ok: false, error: "Normal series must not be constant." };
    }
  }

  // Segment cost in DP units: NLL (normal, scaled) or NLL/scale (poisson),
  // each omitting constants that are restored in the BICs below.
  function segCost(i: number, j: number): number {
    const m = j - i;
    const sum = pref[j] - pref[i];
    if (model === "poisson") {
      if (sum <= 0) return 0;
      const lam = sum / m;
      // (sum*scale - sum*scale*log(lam*scale)) / scale
      return sum - sum * Math.log(lam * scale);
    }
    const sumSq = prefSq[j] - prefSq[i];
    const sse = Math.max(0, sumSq - (sum * sum) / m);
    return sse / (2 * normalVar);
  }

  // BIC penalty per segment: ln(n), in DP units.
  const pen = Math.log(n) / (model === "poisson" ? scale : 1);
  const dp = new Float64Array(n + 1).fill(Infinity);
  const prev = new Int32Array(n + 1).fill(-1);
  dp[0] = -pen;

  for (let j = minSegLen; j <= n; j++) {
    for (let i = 0; i <= j - minSegLen; i++) {
      if (!Number.isFinite(dp[i])) continue;
      const cand = dp[i] + pen + 2 * segCost(i, j);
      if (cand < dp[j]) {
        dp[j] = cand;
        prev[j] = i;
      }
    }
  }

  const bounds: number[] = [];
  let cur = n;
  while (cur > 0) {
    const p = prev[cur];
    if (p < 0) break;
    bounds.push(cur);
    cur = p;
  }
  bounds.push(0);
  bounds.reverse();

  const segments: ChangepointSegment[] = [];
  const changepoints: number[] = [];
  for (let k = 0; k < bounds.length - 1; k++) {
    const s = bounds[k];
    const e = bounds[k + 1];
    if (k > 0) changepoints.push(s + 1);
    segments.push({
      startIdx: s + 1,
      endIdx: e,
      length: e - s,
      mean: effCenter + scale * ((pref[e] - pref[s]) / (e - s)),
    });
  }

  if (!Number.isFinite(dp[n])) {
    return { ok: false, error: "Changepoint optimisation produced non-finite costs; check observation scale." };
  }

  // Restore omitted NLL constants so nullBic/optimalBic are actual BICs
  // (deltaBic was already correct): Poisson 2*sum(log(x!)); Normal
  // n*log(2*pi*var) with var in original units, plus the variance
  // parameter in the penalty count.
  const nullCost = segCost(0, n);
  let bicConstant = 0;
  if (model === "poisson") {
    for (const v of values) bicConstant += 2 * lgamma(v + 1);
  } else {
    bicConstant = n * (Math.log(2 * Math.PI * normalVar) + 2 * Math.log(scale)) + Math.log(n);
  }
  const toBic = (dpUnits: number) =>
    model === "poisson" ? dpUnits * scale + bicConstant : dpUnits + bicConstant;
  const nullBic = toBic(2 * nullCost + pen);
  const optimalBic = toBic(dp[n] + pen);
  // Direct difference: nullBic - optimalBic is Inf - Inf = NaN when the
  // BIC constant itself overflows (astronomical Poisson counts).
  const deltaUnits = Math.max(0, 2 * nullCost + pen - (dp[n] + pen));
  const deltaBic = model === "poisson" ? deltaUnits * scale : deltaUnits;

  let topSplitIdx = minSegLen + 1;
  let topSplitChiSq = 0;
  for (let s = minSegLen; s <= n - minSegLen; s++) {
    // LRT in original units (poisson DP costs are divided by scale).
    const lrtUnits = Math.max(0, 2 * (nullCost - (segCost(0, s) + segCost(s, n))));
    const lrt = model === "poisson" ? lrtUnits * scale : lrtUnits;
    if (lrt > topSplitChiSq) {
      topSplitChiSq = lrt;
      topSplitIdx = s + 1;
    }
  }
  // The top split is the maximum over all candidate splits, so a naive
  // chi-square(1) p-value is anti-conservative; Bonferroni over the
  // candidate count is a conservative correction.
  const nCandidates = Math.max(1, n - 2 * minSegLen + 1);
  const naiveP =
    topSplitChiSq === Infinity
      ? 0
      : Math.min(1, Math.max(0, 1 - centralChiSquareCdf(topSplitChiSq, 1)));
  const topSplitPValue = Math.min(1, naiveP * nCandidates);

  return {
    ok: true,
    n,
    model,
    changepoints,
    segments,
    nullBic,
    optimalBic,
    deltaBic,
    topSplitIdx,
    topSplitChiSq,
    topSplitPValue,
    tableData: {
      columns: ["Segment", "Range (1-based)", "Length", model === "poisson" ? "Rate (λ)" : "Mean (µ)"],
      rows: segments.map((seg, i) => [
        String(i + 1),
        `${seg.startIdx}–${seg.endIdx}`,
        String(seg.length),
        seg.mean.toFixed(3),
      ]),
    },
  };
}
