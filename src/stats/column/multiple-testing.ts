// Pure multiple-hypothesis p-value adjustment (BH, BY, Holm, Bonferroni, Sidak)
// and Volcano hit classifier (Roadmap S2-10). Zero external dependencies.

export type PAdjustMethod = "bh" | "by" | "holm" | "bonferroni" | "sidak";

export interface VolcanoFeatureInput {
  feature: string;
  log2Fc: number;
  pValue: number;
}

export type VolcanoHitClass = "up" | "down" | "ns";

export interface VolcanoClassifiedRow {
  feature: string;
  log2Fc: number;
  pValue: number;
  adjustedP: number;
  negLog10P: number;
  negLog10AdjP: number;
  hitClass: VolcanoHitClass;
}

export interface VolcanoSummaryResult {
  method: PAdjustMethod;
  alpha: number;
  fcThreshold: number;
  total: number;
  upCount: number;
  downCount: number;
  nsCount: number;
  rows: VolcanoClassifiedRow[];
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Adjust p-values matching R `p.adjust` (BH, BY, Holm, Bonferroni) plus Sidak. */
export function adjustPValues(
  pValues: readonly number[],
  method: PAdjustMethod,
): number[] {
  const m = pValues.length;
  if (m === 0) return [];
  for (let i = 0; i < m; i++) {
    const p = pValues[i]!;
    if (typeof p !== "number" || !Number.isFinite(p) || p < 0 || p > 1) {
      throw new Error(`Invalid p-value at index ${i}: ${String(p)} (expected finite number in [0, 1]).`);
    }
  }

  if (method === "bonferroni") {
    return pValues.map((p) => clamp01(p * m));
  }
  if (method === "sidak") {
    return pValues.map((p) => clamp01(1 - Math.pow(1 - p, m)));
  }

  const order = pValues.map((p, idx) => ({ p, idx })).sort((a, b) => a.p - b.p);
  const out = new Array<number>(m);

  if (method === "holm") {
    let runningMax = 0;
    for (let i = 0; i < m; i++) {
      const adj = clamp01((m - i) * order[i]!.p);
      runningMax = Math.max(runningMax, adj);
      out[order[i]!.idx] = runningMax;
    }
    return out;
  }

  // BH (Benjamini-Hochberg) & BY (Benjamini-Yekutieli)
  let qFactor = 1;
  if (method === "by") {
    let harmonic = 0;
    for (let i = 1; i <= m; i++) harmonic += 1 / i;
    qFactor = harmonic;
  }

  let runningMin = 1;
  for (let i = m - 1; i >= 0; i--) {
    const rank = i + 1;
    const raw = (qFactor * m * order[i]!.p) / rank;
    runningMin = Math.min(runningMin, clamp01(raw));
    out[order[i]!.idx] = runningMin;
  }
  return out;
}

const negLog10 = (p: number): number => -Math.log10(Math.max(p, 1e-300));

export function classifyVolcanoHits(
  inputs: readonly VolcanoFeatureInput[],
  opts?: { method?: PAdjustMethod; alpha?: number; fcThreshold?: number },
): VolcanoSummaryResult | { error: string } {
  const method = opts?.method ?? "bh";
  const alpha = opts?.alpha ?? 0.05;
  const fcThreshold = opts?.fcThreshold ?? 1.0;

  if (inputs.length === 0) {
    return { error: "At least one feature is required." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { error: "Significance threshold alpha must lie strictly between 0 and 1." };
  }
  if (!Number.isFinite(fcThreshold) || fcThreshold < 0) {
    return { error: "|log2FC| threshold must be a non-negative finite number." };
  }
  for (const row of inputs) {
    if (!Number.isFinite(row.log2Fc)) {
      return { error: `Feature "${row.feature}" has a non-finite log2FC.` };
    }
  }

  let adjusted: number[];
  try {
    adjusted = adjustPValues(inputs.map((r) => r.pValue), method);
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }

  let upCount = 0;
  let downCount = 0;
  let nsCount = 0;

  const rows: VolcanoClassifiedRow[] = inputs.map((item, i) => {
    const adjustedP = adjusted[i]!;
    let hitClass: VolcanoHitClass = "ns";
    // log2Fc exactly 0 is no change, never an up-hit even at a 0 threshold.
    if (adjustedP <= alpha && item.log2Fc !== 0 && Math.abs(item.log2Fc) >= fcThreshold) {
      hitClass = item.log2Fc > 0 ? "up" : "down";
    }
    if (hitClass === "up") upCount++;
    else if (hitClass === "down") downCount++;
    else nsCount++;

    return {
      feature: item.feature,
      log2Fc: item.log2Fc,
      pValue: item.pValue,
      adjustedP,
      negLog10P: negLog10(item.pValue),
      negLog10AdjP: negLog10(adjustedP),
      hitClass,
    };
  });

  rows.sort((a, b) => a.adjustedP - b.adjustedP || Math.abs(b.log2Fc) - Math.abs(a.log2Fc));

  return {
    method,
    alpha,
    fcThreshold,
    total: rows.length,
    upCount,
    downCount,
    nsCount,
    rows,
  };
}
