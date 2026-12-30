// DamID-seq lamina-associated domain calculator (Roadmap D4-286).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeDamidEnrichment(input: { damPoi: number; damOnly: number }): Result<{ log2Ratio: number; foldRatio: number; tableData: TableData }> {
  const { damPoi, damOnly } = input ?? {};
  if (![damPoi, damOnly].every(Number.isFinite) || damPoi <= 0 || damOnly <= 0) return { ok: false, error: "Signals must be finite and > 0." };
  const foldRatio = damPoi / damOnly;
  const log2Ratio = Math.log2(foldRatio);
  const tableData: TableData = { columns: ["DamID Enrichment", "Value"], rows: [["log2(Dam-POI / Dam)", log2Ratio.toFixed(3)], ["Fold Ratio", `${foldRatio.toFixed(2)}x`]] };
  return finiteOk({ ok: true, log2Ratio, foldRatio, tableData });
}

export function computeDamidGatcDensity(input: { gatcSites: number; genomeMb: number }): Result<{ sitesPerMb: number; meanSpacingBp: number; tableData: TableData }> {
  const { gatcSites, genomeMb } = input ?? {};
  if (![gatcSites, genomeMb].every(Number.isFinite) || !Number.isInteger(gatcSites) || gatcSites <= 0 || genomeMb <= 0) return { ok: false, error: "GATC count must be a positive integer and genome size > 0." };
  const sitesPerMb = gatcSites / genomeMb;
  const meanSpacingBp = (genomeMb * 1e6) / gatcSites;
  const tableData: TableData = { columns: ["GATC Fragment Resolution", "Value"], rows: [["Density", `${sitesPerMb.toFixed(1)} sites/Mb`], ["Mean Spacing", `${meanSpacingBp.toFixed(0)} bp`]] };
  return finiteOk({ ok: true, sitesPerMb, meanSpacingBp, tableData });
}

export function computeDamidDpniDigest(input: { nReactions: number }): Result<{ dpniUl: number; bufferUl: number; totalUl: number; tableData: TableData }> {
  const n = input?.nReactions;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1) return { ok: false, error: "Reactions must be a positive integer." };
  const overage = 1.1;
  const dpniUl = n * 0.5 * overage;
  const bufferUl = n * 2.0 * overage;
  const totalUl = n * 20.0 * overage;
  const tableData: TableData = { columns: ["DpnI Digest Mix (1.1x)", "Volume"], rows: [["DpnI (20 U/µL)", `${dpniUl.toFixed(1)} µL`], ["10x CutSmart Buffer", `${bufferUl.toFixed(1)} µL`], ["Total Rxn Volume", `${totalUl.toFixed(1)} µL`]] };
  return finiteOk({ ok: true, dpniUl, bufferUl, totalUl, tableData });
}
