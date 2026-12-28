// CLSI EP17-A2 Limit of Blank (LoB) & Limit of Detection (LoD) (Roadmap S2-149).
import { normalQuantile } from "../distributions";
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parseBlankSeries(
  text: string,
): { ok: true; values: number[] } | { ok: false; error: string } {
  const tokens = text
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  if (tokens.length === 0) return { ok: false, error: "Enter at least 10 blank measurements." };
  const values: number[] = [];
  for (const tok of tokens) {
    const v = parseStrictFinite(tok);
    if (v === null) return { ok: false, error: `Invalid blank measurement: "${tok}".` };
    values.push(v);
  }
  return { ok: true, values };
}

export type LowSampleRow = { sample: string; value: number };

export function parseLowSamplesText(
  text: string,
): { ok: true; rows: LowSampleRow[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const rows: LowSampleRow[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(",").map((s) => s.trim());
    if (parts.length !== 2) {
      return { ok: false, error: `Line ${i + 1} must be: sample, value.` };
    }
    if (
      i === 0 &&
      !/^-?\d/.test(parts[1]) &&
      /[a-zA-Z]/.test(parts[1]) &&
      !/^(nan|inf)/i.test(parts[1])
    ) {
      continue;
    }
    if (!parts[0]) return { ok: false, error: `Line ${i + 1} sample label is required.` };
    const value = parseStrictFinite(parts[1]);
    if (value === null) return { ok: false, error: `Line ${i + 1} value must be a finite number.` };
    rows.push({ sample: parts[0], value });
  }
  if (rows.length === 0) return { ok: false, error: "No valid low-level sample rows found." };
  return { ok: true, rows };
}

export type Ep17Result =
  | {
      ok: true;
      nBlank: number;
      nLowSamples: number;
      nLowTotal: number;
      blankMean: number;
      blankSd: number;
      blankSkewness: number;
      lobParametric: number;
      lobNonparametric: number;
      pooledLowSd: number;
      dfLow: number;
      cpFactor: number;
      lodParametric: number;
      lodNonparametric: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeClsiEp17LobLod(input: {
  blankValues: number[];
  lowSamples: LowSampleRow[];
  alpha?: number;
  beta?: number;
}): Ep17Result {
  const { blankValues, lowSamples, alpha = 0.05, beta = 0.05 } = input;
  if (!Array.isArray(blankValues) || blankValues.length < 10) {
    return { ok: false, error: "At least 10 blank measurements are required." };
  }
  if (blankValues.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "All blank measurements must be finite numbers." };
  }
  if (!Number.isFinite(alpha) || !Number.isFinite(beta) || alpha <= 0 || alpha >= 0.25 || beta <= 0 || beta >= 0.25) {
    return { ok: false, error: "Alpha and beta must lie strictly in (0, 0.25)." };
  }
  if (!Array.isArray(lowSamples) || lowSamples.length < 6) {
    return { ok: false, error: "At least 6 low-level measurements across ≥ 2 samples are required." };
  }

  const bySample = new Map<string, number[]>();
  for (let i = 0; i < lowSamples.length; i++) {
    const r = lowSamples[i];
    const lbl = (r.sample ?? "").trim();
    if (!lbl) return { ok: false, error: `Low sample row ${i + 1} label is required.` };
    if (!Number.isFinite(r.value)) return { ok: false, error: `Low sample row ${i + 1} value must be finite.` };
    const list = bySample.get(lbl) ?? [];
    list.push(r.value);
    bySample.set(lbl, list);
  }
  if (bySample.size < 2) {
    return { ok: false, error: "At least 2 distinct low-level samples are required." };
  }
  for (const [lbl, vals] of bySample.entries()) {
    if (vals.length < 3) {
      return { ok: false, error: `Low sample "${lbl}" requires at least 3 replicates.` };
    }
  }

  const nB = blankValues.length;
  const blankMean = blankValues.reduce((a, b) => a + b, 0) / nB;
  const blankVar = blankValues.reduce((s, v) => s + (v - blankMean) ** 2, 0) / (nB - 1);
  const blankSd = Math.sqrt(blankVar);
  // Standardized deviations: m3 / m2^1.5 underflows to 0/0 = NaN for
  // blank values ~1e-108 (population m2 denominator, sweep 184).
  const sdPop = Math.sqrt(blankVar * (nB - 1) / nB);
  const blankSkewness = sdPop > 0
    ? blankValues.reduce((s, v) => s + ((v - blankMean) / sdPop) ** 3, 0) / nB
    : 0;

  const zAlpha = normalQuantile(1 - alpha);
  const zBeta = normalQuantile(1 - beta);
  const lobParametric = blankMean + zAlpha * blankSd;

  const sortedB = [...blankValues].sort((a, b) => a - b);
  const rankPos = nB * (1 - alpha) + 0.5;
  const idxLo = Math.max(0, Math.min(nB - 1, Math.floor(rankPos) - 1));
  const idxHi = Math.max(0, Math.min(nB - 1, Math.ceil(rankPos) - 1));
  const frac = rankPos - Math.floor(rankPos);
  const lobNonparametric =
    idxLo === idxHi ? sortedB[idxLo] : sortedB[idxLo] + frac * (sortedB[idxHi] - sortedB[idxLo]);

  let ssPooled = 0;
  let dfLow = 0;
  for (const vals of bySample.values()) {
    const m = vals.reduce((a, b) => a + b, 0) / vals.length;
    ssPooled += vals.reduce((s, v) => s + (v - m) ** 2, 0);
    dfLow += vals.length - 1;
  }
  const pooledLowSd = Math.sqrt(ssPooled / dfLow);
  const cpFactor = zBeta / (1 - 1 / (4 * dfLow));
  const lodParametric = lobParametric + cpFactor * pooledLowSd;
  if (![blankMean, blankSd, blankSkewness, lobParametric, lobNonparametric, pooledLowSd, lodParametric].every(Number.isFinite)) {
    return { ok: false, error: "Blank/low measurements overflow double precision; rescale units and retry." };
  }
  const lodNonparametric = lobNonparametric + cpFactor * pooledLowSd;

  return {
    ok: true,
    nBlank: nB,
    nLowSamples: bySample.size,
    nLowTotal: lowSamples.length,
    blankMean,
    blankSd,
    blankSkewness,
    lobParametric,
    lobNonparametric,
    pooledLowSd,
    dfLow,
    cpFactor,
    lodParametric,
    lodNonparametric,
    tableData: {
      columns: ["Metric", "Parametric", "Nonparametric (EP17)"],
      rows: [
        ["Limit of Blank (LoB)", lobParametric.toFixed(4), lobNonparametric.toFixed(4)],
        ["Limit of Detection (LoD)", lodParametric.toFixed(4), lodNonparametric.toFixed(4)],
        ["Blank Mean / SD", blankMean.toFixed(4), `SD = ${blankSd.toFixed(4)}`],
        ["Pooled Low SD / cp", pooledLowSd.toFixed(4), `cp = ${cpFactor.toFixed(3)} (df=${dfLow})`],
      ],
    },
  };
}
