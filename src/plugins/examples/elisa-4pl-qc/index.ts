// Reference plugin: ELISA / Microplate assay QC (Zhang 1999 Z'-factor) (Roadmap C8-1).
// Pure TypeScript math + declarative plugin.json install/review/enable registration.
import { confirmEnable, installPlugin, parsePluginPackage, requestEnable, type PluginRecord } from "../../loader";
import pluginJson from "./plugin.json";

export const ELISA_QC_PLUGIN_ID = "example.elisa-4pl-qc";
export const ELISA_QC_ANALYSIS_ID = "plugin:example.elisa-4pl-qc:elisa-4pl-qc";
const FIXTURE_APP_VERSION = "3.0.0";

export interface ElisaPlateQcInput {
  positiveControls: readonly number[];
  negativeControls: readonly number[];
  sampleReplicates?: readonly (readonly number[])[];
  /** Optional explicit SD override mode ("population" or "sample", default "sample"). */
  ddof?: 0 | 1;
}

export interface ElisaPlateQcResult {
  meanPos: number;
  sdPos: number;
  cvPosPct: number | null;
  meanNeg: number;
  sdNeg: number;
  cvNegPct: number | null;
  zPrime: number;
  signalToBackground: number | null;
  signalToNoise: number | null;
  maxSampleCvPct: number | null;
  verdict: "excellent" | "marginal" | "fail";
}

function meanAndSd(values: readonly number[], label: string, ddof: 0 | 1): { mean: number; sd: number } | { error: string } {
  if (values.length < 2) return { error: `${label} requires at least 2 replicates.` };
  for (const v of values) {
    if (!Number.isFinite(v)) return { error: `${label} contains a non-finite value.` };
  }
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const ss = values.reduce((a, v) => a + (v - mean) * (v - mean), 0);
  const denom = values.length - ddof;
  if (denom <= 0) return { error: `${label} has insufficient degrees of freedom.` };
  return { mean, sd: Math.sqrt(ss / denom) };
}

/** Compute Zhang (1999) Z'-factor, S/B, S/N, %CV, and assay QC verdict. */
export function computeElisaPlateQc(input: ElisaPlateQcInput): ElisaPlateQcResult | { error: string } {
  const ddof = input.ddof ?? 1;
  const pos = meanAndSd(input.positiveControls, "positiveControls", ddof);
  if ("error" in pos) return pos;
  const neg = meanAndSd(input.negativeControls, "negativeControls", ddof);
  if ("error" in neg) return neg;

  const separation = Math.abs(pos.mean - neg.mean);
  if (separation <= 1e-12) {
    return { error: "Positive and negative controls have zero mean separation." };
  }

  const zPrime = 1 - (3 * (pos.sd + neg.sd)) / separation;
  const cvPosPct = Math.abs(pos.mean) > 1e-12 ? (pos.sd / Math.abs(pos.mean)) * 100 : null;
  const cvNegPct = Math.abs(neg.mean) > 1e-12 ? (neg.sd / Math.abs(neg.mean)) * 100 : null;
  const signalToBackground = Math.abs(neg.mean) > 1e-12 ? pos.mean / neg.mean : null;
  const signalToNoise = neg.sd > 1e-12 ? (pos.mean - neg.mean) / neg.sd : null;

  let maxSampleCvPct: number | null = null;
  if (input.sampleReplicates?.length) {
    for (let i = 0; i < input.sampleReplicates.length; i++) {
      const s = meanAndSd(input.sampleReplicates[i]!, `sampleReplicates[${i}]`, ddof);
      if ("error" in s) return s;
      if (Math.abs(s.mean) > 1e-12) {
        const cv = (s.sd / Math.abs(s.mean)) * 100;
        if (maxSampleCvPct === null || cv > maxSampleCvPct) maxSampleCvPct = cv;
      }
    }
  }

  const verdict: ElisaPlateQcResult["verdict"] =
    zPrime >= 0.5 ? "excellent" : zPrime >= 0 ? "marginal" : "fail";

  return {
    meanPos: pos.mean,
    sdPos: pos.sd,
    cvPosPct,
    meanNeg: neg.mean,
    sdNeg: neg.sd,
    cvNegPct,
    zPrime,
    signalToBackground,
    signalToNoise,
    maxSampleCvPct,
    verdict,
  };
}

/** Register the ELISA Plate QC reference plugin through the full install/review/enable lifecycle. */
export function registerElisaQcPlugin(): { record: PluginRecord; analysisId: string } | { errors: string[] } {
  const parsed = parsePluginPackage(new Map([["plugin.json", JSON.stringify(pluginJson)]]));
  if ("errors" in parsed) return { errors: parsed.errors };
  const installed = installPlugin(parsed.package, [], { kind: "folder", name: "elisa-4pl-qc" });
  if ("errors" in installed) return { errors: installed.errors };
  const reviewed = requestEnable(installed.record);
  const enabled = confirmEnable(reviewed, ["read-table"], FIXTURE_APP_VERSION);
  if (enabled.status !== "enabled") {
    return { errors: [enabled.incompatibility ?? `ELISA QC plugin failed to enable (status: ${enabled.status}).`] };
  }
  return { record: enabled, analysisId: ELISA_QC_ANALYSIS_ID };
}
