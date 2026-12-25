// Reference plugin: Livak qPCR 2^-ΔΔCt relative quantification (Roadmap C8-1).
// Pure TypeScript math + declarative plugin.json install/review/enable registration.
import { confirmEnable, installPlugin, parsePluginPackage, requestEnable, type PluginRecord } from "../../loader";
import pluginJson from "./plugin.json";

export const QPCR_PLUGIN_ID = "example.qpcr-ddct";
export const QPCR_ANALYSIS_ID = "plugin:example.qpcr-ddct:qpcr-ddct";
const FIXTURE_APP_VERSION = "3.0.0";

export interface QpcrDdctInput {
  targetCtrl: readonly number[];
  refCtrl: readonly number[];
  targetTreat: readonly number[];
  refTreat: readonly number[];
}

export interface QpcrDdctResult {
  meanTargetCtrl: number;
  meanRefCtrl: number;
  meanTargetTreat: number;
  meanRefTreat: number;
  deltaCtCtrl: number;
  deltaCtTreat: number;
  deltaDeltaCt: number;
  log2FoldChange: number;
  foldChange: number;
}

function meanOf(values: readonly number[], label: string): number | { error: string } {
  if (values.length === 0) return { error: `${label} must contain at least one Ct value.` };
  let sum = 0;
  for (const v of values) {
    if (!Number.isFinite(v) || v < 0) return { error: `${label} contains an invalid Ct value (${v}).` };
    sum += v;
  }
  return sum / values.length;
}

/** Compute exact Livak (2^-ΔΔCt) relative expression fold change. */
export function computeQpcrDdct(input: QpcrDdctInput): QpcrDdctResult | { error: string } {
  const mTC = meanOf(input.targetCtrl, "targetCtrl");
  if (typeof mTC !== "number") return mTC;
  const mRC = meanOf(input.refCtrl, "refCtrl");
  if (typeof mRC !== "number") return mRC;
  const mTT = meanOf(input.targetTreat, "targetTreat");
  if (typeof mTT !== "number") return mTT;
  const mRT = meanOf(input.refTreat, "refTreat");
  if (typeof mRT !== "number") return mRT;

  const deltaCtCtrl = mTC - mRC;
  const deltaCtTreat = mTT - mRT;
  const deltaDeltaCt = deltaCtTreat - deltaCtCtrl;
  const log2FoldChange = -deltaDeltaCt;
  const foldChange = Math.pow(2, log2FoldChange);

  return {
    meanTargetCtrl: mTC,
    meanRefCtrl: mRC,
    meanTargetTreat: mTT,
    meanRefTreat: mRT,
    deltaCtCtrl,
    deltaCtTreat,
    deltaDeltaCt,
    log2FoldChange,
    foldChange,
  };
}

/** Register the qPCR ΔΔCt reference plugin through the full install/review/enable lifecycle. */
export function registerQpcrDdctPlugin(): { record: PluginRecord; analysisId: string } | { errors: string[] } {
  const parsed = parsePluginPackage(new Map([["plugin.json", JSON.stringify(pluginJson)]]));
  if ("errors" in parsed) return { errors: parsed.errors };
  const installed = installPlugin(parsed.package, [], { kind: "folder", name: "qpcr-ddct" });
  if ("errors" in installed) return { errors: installed.errors };
  const reviewed = requestEnable(installed.record);
  const enabled = confirmEnable(reviewed, ["read-table"], FIXTURE_APP_VERSION);
  if (enabled.status !== "enabled") {
    return { errors: [enabled.incompatibility ?? `qPCR plugin failed to enable (status: ${enabled.status}).`] };
  }
  return { record: enabled, analysisId: QPCR_ANALYSIS_ID };
}
