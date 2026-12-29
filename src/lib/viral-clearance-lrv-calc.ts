// Viral-clearance validation: log reduction value (LRV) of a step,
// the maximum post-step titer meeting a target LRV, and spiking
// dilution of a virus stock into process intermediate (Roadmap D4-169).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const NOT_FINITE = "Result is not finite; check input magnitudes.";

export interface LrvResult { lrv: number; tableData: TableData }
export function computeStepLrv(input: { postLog10: number; preLog10?: number }): Result<LrvResult> {
  const post = input?.postLog10;
  const pre = input?.preLog10 ?? 8;
  if (![post, pre].every(Number.isFinite)) return { ok: false, error: "Titers must be finite log10 values." };
  const lrv = pre - post;
  if (!Number.isFinite(lrv)) return { ok: false, error: NOT_FINITE };
  return { ok: true, lrv, tableData: {
    columns: ["Viral clearance step LRV", "Value"],
    rows: [["Log reduction value", `${lrv.toFixed(2)} log10`],
           ...(lrv < 0 ? [["Warning", "Post-step titer exceeds pre-step titer (negative LRV)"]] : []),
           ["Assumptions", `Pre-step ${pre} log10 total virus; post-step ${post} log10 (use assay LOD when undetected, LRV is then a lower bound)`]],
  } };
}

export interface MaxPostResult { maxPostLog10: number; tableData: TableData }
export function computeMaxPostTiter(input: { preLog10: number; targetLrv?: number }): Result<MaxPostResult> {
  const pre = input?.preLog10;
  const target = input?.targetLrv ?? 6;
  if (!Number.isFinite(pre)) return { ok: false, error: "Pre-step titer must be a finite log10 value." };
  if (!Number.isFinite(target) || target <= 0) return { ok: false, error: "Target LRV must be positive." };
  const maxPostLog10 = pre - target;
  if (!Number.isFinite(maxPostLog10)) return { ok: false, error: NOT_FINITE };
  return { ok: true, maxPostLog10, tableData: {
    columns: ["Viral clearance maximum post-step titer", "Value"],
    rows: [["Maximum post-step titer", `${maxPostLog10.toFixed(2)} log10 total virus`],
           ["Assumptions", `Pre-step ${pre} log10; target LRV ${target}`]],
  } };
}

export interface SpikeResult { finalLog10PerMl: number; spikePct: number; tableData: TableData }
export function computeSpikeDilution(input: {
  spikeVolumeMl: number; stockLog10PerMl?: number; intermediateVolumeMl?: number;
}): Result<SpikeResult> {
  const spike = input?.spikeVolumeMl;
  const stock = input?.stockLog10PerMl ?? 8;
  const intermediate = input?.intermediateVolumeMl ?? 1000;
  if (![spike, intermediate].every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "Spike and intermediate volumes must be positive." };
  }
  if (!Number.isFinite(stock)) return { ok: false, error: "Stock titer must be a finite log10 value." };
  const total = spike + intermediate;
  const finalLog10PerMl = stock + Math.log10(spike / total);
  const spikePct = (spike / total) * 100;
  if (![finalLog10PerMl, spikePct].every(Number.isFinite)) return { ok: false, error: NOT_FINITE };
  return { ok: true, finalLog10PerMl, spikePct, tableData: {
    columns: ["Viral clearance spike dilution", "Value"],
    rows: [["Spiked intermediate titer", `${finalLog10PerMl.toFixed(2)} log10/mL (${spikePct.toFixed(2)}% v/v spike)`],
           ...(spikePct > 10 ? [["Warning", "Spike above 10% v/v can distort the intermediate; guidelines typically cap at 10%"]] : []),
           ["Assumptions", `Stock ${stock} log10/mL; ${spike} mL into ${intermediate} mL intermediate`]],
  } };
}
