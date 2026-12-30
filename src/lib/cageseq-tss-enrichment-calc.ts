// CAGE-seq TSS enrichment & promoter width calculator (Roadmap D4-284).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function computeCageTssEnrichment(input: { promoterDensity: number; bgDensity: number }): Result<{ enrichmentFold: number; qcPass: boolean; tableData: TableData }> {
  const { promoterDensity, bgDensity } = input ?? {};
  if (![promoterDensity, bgDensity].every(Number.isFinite) || promoterDensity < 0 || bgDensity <= 0) {
    return { ok: false, error: "Require promoterDensity >= 0 and bgDensity > 0." };
  }
  const enrichmentFold = promoterDensity / bgDensity;
  const qcPass = enrichmentFold >= 5;
  const tableData: TableData = {
    columns: ["CAGE-seq TSS QC", "Value"],
    rows: [["Enrichment Fold", `${enrichmentFold.toFixed(2)}x`], ["QC (>=5x)", qcPass ? "Pass" : "Below threshold"]],
  };
  return finiteOk({ ok: true, enrichmentFold, qcPass, tableData });
}

export function computeCageCapEfficiency(input: { cappedRnaNg: number; inputRnaNg: number }): Result<{ recoveryPct: number; tableData: TableData }> {
  const { cappedRnaNg, inputRnaNg } = input ?? {};
  if (![cappedRnaNg, inputRnaNg].every(Number.isFinite) || cappedRnaNg < 0 || inputRnaNg <= 0 || cappedRnaNg > inputRnaNg) {
    return { ok: false, error: "Require 0 <= cappedRnaNg <= inputRnaNg and inputRnaNg > 0." };
  }
  const recoveryPct = (cappedRnaNg / inputRnaNg) * 100;
  const tableData: TableData = {
    columns: ["CAGE Cap-Capture", "Value"],
    rows: [["Recovery (%)", `${recoveryPct.toFixed(1)}%`]],
  };
  return finiteOk({ ok: true, recoveryPct, tableData });
}

export function computeCagePromoterWidth(input: { q10Pos: number; q90Pos: number }): Result<{ iqwBp: number; shapeClass: "Sharp (<10 bp)" | "Broad (>=10 bp)"; tableData: TableData }> {
  const { q10Pos, q90Pos } = input ?? {};
  if (![q10Pos, q90Pos].every(Number.isFinite) || q90Pos < q10Pos) {
    return { ok: false, error: "Require finite positions with q90Pos >= q10Pos." };
  }
  const iqwBp = q90Pos - q10Pos;
  const shapeClass = iqwBp < 10 ? "Sharp (<10 bp)" : "Broad (>=10 bp)";
  const tableData: TableData = {
    columns: ["CAGE Promoter Width", "Value"],
    rows: [["IQW (Q90 - Q10)", `${iqwBp.toFixed(1)} bp`], ["Class", shapeClass]],
  };
  return finiteOk({ ok: true, iqwBp, shapeClass, tableData });
}
