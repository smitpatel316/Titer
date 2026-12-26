// Pure Cell Viability %, Cytotoxicity & SSMD / Z'-Factor Assay QC (Roadmap D4-17).
import type { TableData } from "../store/types";

export interface ViabilitySampleInput {
  name: string;
  readings: readonly number[];
}

export interface ViabilitySampleResult {
  name: string;
  n: number;
  meanSignal: number;
  sdSignal: number;
  viabilityPct: number;
  viabilitySdPct: number;
  cytotoxicityPct: number;
  cvPct: number | null;
}

export type SsmdGrade = "Excellent" | "Good" | "Moderate" | "Poor";

export interface ViabilityAssayResult {
  blankMean: number;
  blankSd: number;
  vehicleMean: number;
  vehicleSd: number;
  signalToBackground: number | null;
  signalToNoise: number | null;
  zPrime: number;
  ssmd: number;
  ssmdGrade: SsmdGrade;
  samples: ViabilitySampleResult[];
  warnings: string[];
  table: TableData;
}

function meanAndSd(values: readonly number[]): { mean: number; sd: number } {
  const n = values.length;
  const mean = values.reduce((a, b) => a + b, 0) / n;
  if (n < 2) return { mean, sd: 0 };
  const ss = values.reduce((acc, v) => acc + (v - mean) ** 2, 0);
  return { mean, sd: Math.sqrt(ss / (n - 1)) };
}

export function analyzeViabilityAssay(input: {
  blankControls: readonly number[];
  vehicleControls: readonly number[];
  samples: readonly ViabilitySampleInput[];
}): ViabilityAssayResult | { error: string } {
  if (input.blankControls.length < 2) {
    return { error: "Provide at least 2 blank control readings." };
  }
  if (input.vehicleControls.length < 2) {
    return { error: "Provide at least 2 vehicle (100% viable) control readings." };
  }
  if (
    input.blankControls.some((v) => !Number.isFinite(v)) ||
    input.vehicleControls.some((v) => !Number.isFinite(v))
  ) {
    return { error: "Control readings must be finite numbers." };
  }
  if (input.samples.length === 0) {
    return { error: "Provide at least 1 sample group." };
  }

  const blank = meanAndSd(input.blankControls);
  const veh = meanAndSd(input.vehicleControls);
  const dynamicRange = veh.mean - blank.mean;
  if (dynamicRange <= 0) {
    return {
      error: `Vehicle mean (${veh.mean.toFixed(2)}) must exceed blank mean (${blank.mean.toFixed(2)}).`,
    };
  }

  const signalToBackground = blank.mean > 0 ? veh.mean / blank.mean : null;
  const signalToNoise = blank.sd > 0 ? dynamicRange / blank.sd : null;
  const zPrime = 1 - (3 * (veh.sd + blank.sd)) / dynamicRange;
  const pooledSd = Math.hypot(veh.sd, blank.sd);
  const ssmd = pooledSd > 0 ? dynamicRange / pooledSd : Number.POSITIVE_INFINITY;
  const ssmdGrade: SsmdGrade =
    ssmd >= 5 ? "Excellent" : ssmd >= 3 ? "Good" : ssmd >= 2 ? "Moderate" : "Poor";

  const warnings: string[] = [];
  if (zPrime < 0.5) {
    warnings.push(`Z'-factor (${zPrime.toFixed(2)}) is below 0.5 screening quality threshold.`);
  }
  if (ssmd < 3) {
    warnings.push(`SSMD (${ssmd.toFixed(2)}) indicates ${ssmdGrade.toLowerCase()} assay separation.`);
  }

  const samples: ViabilitySampleResult[] = [];
  for (const s of input.samples) {
    if (s.readings.length === 0 || s.readings.some((v) => !Number.isFinite(v))) {
      return { error: `Sample "${s.name}" requires at least 1 finite reading.` };
    }
    const st = meanAndSd(s.readings);
    const viabilityPct = ((st.mean - blank.mean) / dynamicRange) * 100;
    const viabilitySdPct = (st.sd / dynamicRange) * 100;
    const cytotoxicityPct = 100 - viabilityPct;
    const cvPct = st.mean > 0 ? (st.sd / st.mean) * 100 : null;
    if (cvPct !== null && cvPct > 20) {
      warnings.push(`Sample "${s.name}" has high replicate variability (%CV = ${cvPct.toFixed(1)}%).`);
    }
    samples.push({
      name: s.name,
      n: s.readings.length,
      meanSignal: st.mean,
      sdSignal: st.sd,
      viabilityPct,
      viabilitySdPct,
      cytotoxicityPct,
      cvPct,
    });
  }

  const table: TableData = {
    columns: ["Sample", "n", "Mean Signal", "Viability (%)", "SD (%)", "Cytotoxicity (%)", "%CV"],
    rows: samples.map((s) => [
      s.name,
      String(s.n),
      s.meanSignal.toFixed(2),
      s.viabilityPct.toFixed(1),
      s.viabilitySdPct.toFixed(1),
      s.cytotoxicityPct.toFixed(1),
      s.cvPct !== null ? s.cvPct.toFixed(1) : "",
    ]),
  };

  return {
    blankMean: blank.mean,
    blankSd: blank.sd,
    vehicleMean: veh.mean,
    vehicleSd: veh.sd,
    signalToBackground,
    signalToNoise,
    zPrime,
    ssmd,
    ssmdGrade,
    samples,
    warnings,
    table,
  };
}
