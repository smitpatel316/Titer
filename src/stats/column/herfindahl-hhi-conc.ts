// Herfindahl-Hirschman Index (HHI), normalized H*, effective entity count 1/HHI & CR1/CR4 (Roadmap S2-502).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parseHhiValuesText(raw: string): Result<{ values: number[] }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length < 2) return { ok: false, error: "Enter at least 2 non-negative entity abundances or shares (e.g. 420 280 150 90 60)." };
  if (tokens.length > 10000) return { ok: false, error: "At most 10000 entities supported." };
  const values: number[] = [];
  for (const tok of tokens) {
    const v = strictNum(tok);
    if (!Number.isFinite(v) || v < 0) return { ok: false, error: "Every value must be a finite number >= 0." };
    values.push(v);
  }
  return { ok: true, values };
}

export interface HerfindahlHhiInput {
  values: number[];
}

export interface HerfindahlHhiResult {
  entityCount: number;
  nonZeroCount: number;
  hhiUnit: number;
  hhi10000: number;
  normalizedHStar: number;
  effectiveEntities: number;
  cr1Pct: number;
  cr4Pct: number;
  concentrationBand: string;
  tableData: TableData;
}

export function computeHerfindahlHhi(input: HerfindahlHhiInput): Result<HerfindahlHhiResult> {
  const { values } = input;
  if (!Array.isArray(values) || values.length < 2 || values.length > 10000) {
    return { ok: false, error: "values must contain 2 to 10000 finite numbers >= 0." };
  }
  let maxVal = 0;
  let nonZeroCount = 0;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (!Number.isFinite(v) || v < 0) return { ok: false, error: "All values must be finite and >= 0." };
    if (v > 0) nonZeroCount++;
    if (v > maxVal) maxVal = v;
  }
  if (maxVal === 0) return { ok: false, error: "Sum of values must be > 0." };

  // Overflow-safe normalization by maxVal
  let scaledSum = 0;
  const scaled = new Float64Array(values.length);
  for (let i = 0; i < values.length; i++) {
    scaled[i] = values[i] / maxVal;
    scaledSum += scaled[i];
  }
  const shares: number[] = [];
  let hhiUnit = 0;
  for (let i = 0; i < values.length; i++) {
    const p = scaled[i] / scaledSum;
    shares.push(p);
    hhiUnit += p * p;
  }
  shares.sort((a, b) => b - a);
  const k = values.length;
  const hhi10000 = hhiUnit * 10000;
  // Sweep210: normalized H* is defined over entities that actually hold
  // share; zero-share entries must not change it ([1,1,0] gave 0.25 vs
  // [1,1] giving 0). A single non-zero entity is a monopoly: H* = 1.
  const normalizedHStar = nonZeroCount <= 1
    ? 1
    : Math.max(0, Math.min(1, (hhiUnit - 1 / nonZeroCount) / (1 - 1 / nonZeroCount)));
  const effectiveEntities = 1 / hhiUnit;
  const cr1Pct = shares[0] * 100;
  let cr4Sum = 0;
  for (let i = 0; i < Math.min(4, shares.length); i++) cr4Sum += shares[i];
  const cr4Pct = cr4Sum * 100;
  const concentrationBand = hhi10000 >= 2500
    ? "Highly concentrated (HHI >= 2500)"
    : hhi10000 >= 1500
      ? "Moderately concentrated (1500-2499)"
      : "Unconcentrated / diverse (< 1500)";

  return finiteOk({
    ok: true,
    entityCount: k,
    nonZeroCount,
    hhiUnit,
    hhi10000,
    normalizedHStar,
    effectiveEntities,
    cr1Pct,
    cr4Pct,
    concentrationBand,
    tableData: {
      columns: ["Herfindahl-Hirschman Concentration Metric", "Value", "Notes"],
      rows: [
        ["Entities (K) / Non-zero", `${String(k)} / ${String(nonZeroCount)}`, "Input vector size"],
        ["HHI (0 to 1 scale)", hhiUnit.toFixed(4), "Sum p_i^2 (range [1/K_nonzero, 1])"],
        ["HHI (0 to 10,000 scale)", hhi10000.toFixed(1), concentrationBand],
        ["Normalized H* (0 to 1)", normalizedHStar.toFixed(4), "(HHI - 1/K_nonzero) / (1 - 1/K_nonzero)"],
        ["Effective equal entities (1 / HHI)", effectiveEntities.toFixed(3), "Inverse concentration (Hill q = 2)"],
        ["Top-1 (CR1) / Top-4 (CR4) share (%)", `${cr1Pct.toFixed(2)}% / ${cr4Pct.toFixed(2)}%`, "Cumulative top shares"],
      ],
    },
  });
}
