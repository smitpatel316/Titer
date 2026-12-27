// Pure Bench Biophysics & Spectroscopy Suite (Roadmap D4-15).
// Centrifuge RCF <-> RPM (+ k-factor scaling), NanoDrop A260 nucleic acid purity, and Beer-Lambert A280.
import type { TableData } from "../store/types";

export interface RotorPreset {
  id: string;
  label: string;
  radiusCm: number;
}

export const ROTOR_PRESETS: readonly RotorPreset[] = [
  { id: "micro", label: "Microcentrifuge (8.5 cm)", radiusCm: 8.5 },
  { id: "plate", label: "Plate Rotor (12.0 cm)", radiusCm: 12.0 },
  { id: "swing", label: "Swinging Bucket (16.5 cm)", radiusCm: 16.5 },
  { id: "ultra", label: "Ultracentrifuge (6.5 cm)", radiusCm: 6.5 },
];

const RCF_CONSTANT = 1.118e-5;

export interface CentrifugeResult {
  radiusCm: number;
  rpm: number;
  rcf: number;
  scaledTimeMin: number | null;
  summary: string;
}

export function convertCentrifuge(input: {
  radiusCm: number;
  rpm?: number;
  rcf?: number;
  kFactorFrom?: number;
  kFactorTo?: number;
  timeMin?: number;
}): CentrifugeResult | { error: string } {
  if (!(input.radiusCm > 0) || !Number.isFinite(input.radiusCm)) {
    return { error: "Rotor radius (cm) must be greater than 0." };
  }
  // C5: rpm+rcf together is ambiguous; partial k-factor triple is an error,
  // not silently ignored.
  if (input.rpm !== undefined && input.rcf !== undefined) {
    return { error: "Provide only one of rpm or rcf, not both." };
  }
  const kParts = [input.kFactorFrom, input.kFactorTo, input.timeMin].filter(
    (v) => v !== undefined,
  ).length;
  if (kParts > 0 && kParts < 3) {
    return { error: "k-factor scaling requires kFactorFrom, kFactorTo, and timeMin together." };
  }
  let rpm: number;
  let rcf: number;
  if (input.rpm !== undefined) {
    if (!(input.rpm >= 0) || !Number.isFinite(input.rpm)) {
      return { error: "RPM must be a non-negative finite number." };
    }
    rpm = input.rpm;
    rcf = RCF_CONSTANT * input.radiusCm * rpm * rpm;
  } else if (input.rcf !== undefined) {
    if (!(input.rcf >= 0) || !Number.isFinite(input.rcf)) {
      return { error: "RCF (×g) must be a non-negative finite number." };
    }
    rcf = input.rcf;
    rpm = Math.sqrt(rcf / (RCF_CONSTANT * input.radiusCm));
  } else {
    return { error: "Provide either rpm or rcf." };
  }

  let scaledTimeMin: number | null = null;
  if (
    input.kFactorFrom !== undefined &&
    input.kFactorTo !== undefined &&
    input.timeMin !== undefined
  ) {
    if (
      !(input.kFactorFrom > 0) ||
      !(input.kFactorTo > 0) ||
      !(input.timeMin > 0) ||
      !Number.isFinite(input.kFactorFrom) ||
      !Number.isFinite(input.kFactorTo) ||
      !Number.isFinite(input.timeMin)
    ) {
      return { error: "k-factors and run time must all be positive and finite." };
    }
    scaledTimeMin = input.timeMin * (input.kFactorTo / input.kFactorFrom);
  }
  // C6: finite inputs can still overflow (e.g. rpm=1e200).
  if (!Number.isFinite(rpm) || !Number.isFinite(rcf) || (scaledTimeMin !== null && !Number.isFinite(scaledTimeMin))) {
    return { error: "Centrifuge result is out of range (overflow); check input magnitudes." };
  }

  return {
    radiusCm: input.radiusCm,
    rpm,
    rcf,
    scaledTimeMin,
    summary: `${Math.round(rpm)} RPM = ${Math.round(rcf)} ×g at r = ${input.radiusCm.toFixed(1)} cm.`,
  };
}

export type UvNucleicAcidKind = "dsdna" | "ssdna" | "rna";

const UV_FACTOR: Record<UvNucleicAcidKind, number> = {
  dsdna: 50,
  ssdna: 33,
  rna: 40,
};

export interface NucleicAcidUvResult {
  kind: UvNucleicAcidKind;
  concNgUl: number;
  totalYieldUg: number | null;
  ratio260_280: number | null;
  ratio260_230: number | null;
  purityGrade: "pure" | "warning";
  warnings: string[];
  table: TableData;
}

export function analyzeNucleicAcidUv(input: {
  kind: UvNucleicAcidKind;
  a260: number;
  a280?: number;
  a230?: number;
  dilutionFactor?: number;
  elutionVolUl?: number;
}): NucleicAcidUvResult | { error: string } {
  if (!(input.a260 >= 0) || !Number.isFinite(input.a260)) {
    return { error: "A260 absorbance must be a non-negative finite number." };
  }
  const dilution = input.dilutionFactor ?? 1;
  // C7: same convention as cloning: dilution is a fold factor >= 1 (10 = 1:10).
  if (!(dilution >= 1) || !Number.isFinite(dilution)) {
    return { error: "Dilution factor (×) must be at least 1 (10 means a 1:10 dilution)." };
  }
  if (input.elutionVolUl !== undefined && (!(input.elutionVolUl > 0) || !Number.isFinite(input.elutionVolUl))) {
    return { error: "Elution volume (µL) must be greater than 0." };
  }
  if (input.a280 !== undefined && (!(input.a280 >= 0) || !Number.isFinite(input.a280))) {
    return { error: "A280 absorbance must be non-negative." };
  }
  if (input.a230 !== undefined && (!(input.a230 >= 0) || !Number.isFinite(input.a230))) {
    return { error: "A230 absorbance must be non-negative." };
  }

  const concNgUl = input.a260 * UV_FACTOR[input.kind] * dilution;
  const totalYieldUg =
    input.elutionVolUl !== undefined ? (concNgUl * input.elutionVolUl) / 1000 : null;
  const ratio260_280 = input.a280 !== undefined && input.a280 > 0 ? input.a260 / input.a280 : null;
  const ratio260_230 = input.a230 !== undefined && input.a230 > 0 ? input.a260 / input.a230 : null;

  // C6: overflow guard before grading (a260=1e308 must not grade "pure").
  if (
    !Number.isFinite(concNgUl) ||
    (totalYieldUg !== null && !Number.isFinite(totalYieldUg)) ||
    (ratio260_280 !== null && !Number.isFinite(ratio260_280)) ||
    (ratio260_230 !== null && !Number.isFinite(ratio260_230))
  ) {
    return { error: "NanoDrop result is out of range (overflow); check input magnitudes." };
  }
  const warnings: string[] = [];
  const min280 = input.kind === "rna" ? 1.9 : 1.7;
  const max280 = input.kind === "rna" ? 2.3 : 2.1;
  // C2: missing/zero ratios are unknown purity, never "pure"; implausibly
  // high ratios (blank error / free nucleotides) also warn.
  if (ratio260_280 === null) {
    warnings.push("A260/A280 not measured (A280 missing or zero): purity unknown.");
  } else if (ratio260_280 < min280) {
    warnings.push(
      `Low A260/A280 (${ratio260_280.toFixed(2)} < ${min280}): possible protein or phenol contamination.`,
    );
  } else if (ratio260_280 > max280) {
    warnings.push(
      `High A260/A280 (${ratio260_280.toFixed(2)} > ${max280}): possible blank error, free nucleotides, or RNA carryover.`,
    );
  }
  if (ratio260_230 === null) {
    warnings.push("A260/A230 not measured (A230 missing or zero): purity unknown.");
  } else if (ratio260_230 < 1.8) {
    warnings.push(
      `Low A260/A230 (${ratio260_230.toFixed(2)} < 1.8): possible guanidine/salt/phenol carryover.`,
    );
  } else if (ratio260_230 > 2.4) {
    warnings.push(
      `High A260/A230 (${ratio260_230.toFixed(2)} > 2.4): possible blank error or free nucleotides.`,
    );
  }

  const table: TableData = {
    columns: ["Metric", "Value"],
    rows: [
      ["Type", input.kind],
      ["Concentration (ng/µL)", concNgUl.toFixed(2)],
      ["Total Yield (µg)", totalYieldUg !== null ? totalYieldUg.toFixed(2) : ""],
      ["A260/A280", ratio260_280 !== null ? ratio260_280.toFixed(2) : ""],
      ["A260/A230", ratio260_230 !== null ? ratio260_230.toFixed(2) : ""],
    ],
  };

  return {
    kind: input.kind,
    concNgUl,
    totalYieldUg,
    ratio260_280,
    ratio260_230,
    purityGrade: warnings.length === 0 ? "pure" : "warning",
    warnings,
    table,
  };
}

export interface BeerLambertResult {
  molarConcM: number;
  concUm: number;
  concMgMl: number | null;
}

export function computeBeerLambert(input: {
  absorbance: number;
  extinctionCoeffM: number;
  pathlengthCm?: number;
  mwDa?: number;
  dilutionFactor?: number;
}): BeerLambertResult | { error: string } {
  const pathlengthCm = input.pathlengthCm ?? 1;
  const dilution = input.dilutionFactor ?? 1;
  if (!(input.absorbance >= 0) || !Number.isFinite(input.absorbance)) {
    return { error: "Absorbance must be a non-negative finite number." };
  }
  if (!(input.extinctionCoeffM > 0) || !Number.isFinite(input.extinctionCoeffM)) {
    return { error: "Molar extinction coefficient ε (M⁻¹cm⁻¹) must be greater than 0." };
  }
  if (!(pathlengthCm > 0) || !Number.isFinite(pathlengthCm)) {
    return { error: "Pathlength (cm) must be greater than 0." };
  }
  if (!(dilution >= 1) || !Number.isFinite(dilution)) {
    return { error: "Dilution factor (×) must be at least 1 (10 means a 1:10 dilution)." };
  }
  if (input.mwDa !== undefined && (!(input.mwDa > 0) || !Number.isFinite(input.mwDa))) {
    return { error: "Molecular weight (Da) must be greater than 0." };
  }

  const molarConcM = (input.absorbance / (input.extinctionCoeffM * pathlengthCm)) * dilution;
  const concUm = molarConcM * 1e6;
  const concMgMl = input.mwDa !== undefined ? molarConcM * input.mwDa : null;
  if (!Number.isFinite(molarConcM) || !Number.isFinite(concUm) || (concMgMl !== null && !Number.isFinite(concMgMl))) {
    return { error: "Beer-Lambert result is out of range (overflow); check input magnitudes." };
  }
  return { molarConcM, concUm, concMgMl };
}
