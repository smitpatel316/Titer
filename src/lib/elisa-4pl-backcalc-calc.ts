// ELISA 4PL Back-Calculation & Dilution Linearity (Roadmap D4-68).
// Standard curve y = d + (a - d) / (1 + (x/c)^b) with a = lower
// asymptote, d = upper, c = EC50, b = Hill slope. Back-calculation
// inverts it: x = c * ((a - d)/(y - d) - 1)^(1/b), then applies the
// sample dilution factor. Dilution linearity regresses observed on
// expected concentration across a dilution series (recovery %,
// slope, R^2); 80-120% recovery is the usual acceptance band.
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parseSignalsText(
  text: string,
): { ok: true; values: number[] } | { ok: false; error: string } {
  const parts = text.split(/[,\s;\t]+/).map((s) => s.trim()).filter((s) => s.length > 0);
  const values: number[] = [];
  for (const p of parts) {
    const v = parseStrictFinite(p);
    if (v === null) return { ok: false, error: `Invalid number "${p}" in signals.` };
    values.push(v);
  }
  if (values.length === 0) return { ok: false, error: "No valid signals found." };
  return { ok: true, values };
}

export type ElisaBackcalcResult =
  | {
      ok: true;
      samples: Array<{ signal: number; concentration: number; corrected: number }>;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeElisaBackcalc(input: {
  bottom: number; top: number; ec50: number; hill: number;
  signals: number[]; dilutionFactor?: number;
}): ElisaBackcalcResult {
  const { bottom: a, top: d, ec50: c, hill: b } = input;
  const dilution = input.dilutionFactor ?? 1;
  if (![a, d, c, b, dilution].every(Number.isFinite))
    return { ok: false, error: "Curve parameters and dilution factor must be finite." };
  if (!(c > 0)) return { ok: false, error: "EC50 must be > 0." };
  if (b === 0) return { ok: false, error: "Hill slope must be nonzero." };
  if (a === d) return { ok: false, error: "Lower and upper asymptotes must differ." };
  if (!(dilution > 0)) return { ok: false, error: "Dilution factor must be > 0." };
  if (!Array.isArray(input.signals) || input.signals.length === 0)
    return { ok: false, error: "At least one sample signal is required." };
  const lo = Math.min(a, d); const hi = Math.max(a, d);
  const samples = [];
  for (let i = 0; i < input.signals.length; i++) {
    const y = input.signals[i];
    if (!Number.isFinite(y)) return { ok: false, error: `Signal ${i + 1} is not finite.` };
    if (y <= lo || y >= hi)
      return { ok: false, error: `Signal ${i + 1} (${y}) is outside the asymptote range (${lo} to ${hi}); back-calculation is undefined — re-dilute and re-read.` };
    const ratio = (a - d) / (y - d) - 1;
    if (!(ratio > 0)) return { ok: false, error: `Signal ${i + 1} does not invert on this curve.` };
    const concentration = c * ratio ** (1 / b);
    if (!Number.isFinite(concentration) || !Number.isFinite(concentration * dilution))
      return { ok: false, error: `Signal ${i + 1} back-calculates outside the finite range.` };
    samples.push({ signal: y, concentration, corrected: concentration * dilution });
  }
  return {
    ok: true, samples,
    tableData: {
      columns: ["Signal", "Back-calculated conc.", `x dilution (${dilution})`],
      rows: samples.map((s) => [s.signal.toPrecision(5), s.concentration.toPrecision(5), s.corrected.toPrecision(5)]),
    },
  };
}

export type DilutionLinearityResult =
  | {
      ok: true; slope: number; intercept: number; rSquared: number;
      recoveries: number[]; meanRecoveryPct: number; allWithinBand: boolean;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeDilutionLinearity(input: {
  expected: number[]; observed: number[];
}): DilutionLinearityResult {
  const { expected, observed } = input;
  if (!Array.isArray(expected) || !Array.isArray(observed) || expected.length !== observed.length || expected.length < 3)
    return { ok: false, error: "At least 3 paired expected/observed concentrations are required." };
  for (let i = 0; i < expected.length; i++) {
    if (!Number.isFinite(expected[i]) || !(expected[i] > 0))
      return { ok: false, error: `Expected concentration ${i + 1} must be finite and > 0.` };
    if (!Number.isFinite(observed[i]) || observed[i] < 0)
      return { ok: false, error: `Observed concentration ${i + 1} must be finite and >= 0.` };
  }
  const n = expected.length;
  const mx = expected.reduce((s, v) => s + v, 0) / n;
  const my = observed.reduce((s, v) => s + v, 0) / n;
  let sxx = 0; let sxy = 0; let syy = 0;
  for (let i = 0; i < n; i++) {
    sxx += (expected[i] - mx) ** 2;
    sxy += (expected[i] - mx) * (observed[i] - my);
    syy += (observed[i] - my) ** 2;
  }
  if (!(sxx > 0) || !(syy > 0))
    return { ok: false, error: "Expected and observed series must both vary." };
  const slope = sxy / sxx;
  const intercept = my - slope * mx;
  if (![slope, intercept].every(Number.isFinite))
    return { ok: false, error: "Dilution-linearity regression overflowed the finite range." };
  const recoveries = observed.map((o, i) => (o / expected[i]) * 100);
  const meanRecoveryPct = recoveries.reduce((s, v) => s + v, 0) / n;
  return {
    ok: true, slope, intercept, rSquared: (sxy ** 2) / (sxx * syy),
    recoveries, meanRecoveryPct,
    allWithinBand: recoveries.every((r) => r >= 80 && r <= 120),
    tableData: {
      columns: ["Expected", "Observed", "Recovery %"],
      rows: expected.map((e, i) => [e.toPrecision(5), observed[i].toPrecision(5), recoveries[i].toFixed(1)]),
    },
  };
}
