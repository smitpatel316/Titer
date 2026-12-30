// m6Am-seq FTO demethylation mix, cap-proximal ratio & delta QC (Roadmap D4-338).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeM6amFtoMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; ftoUl: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || !Number.isFinite(ov) || ov < 1) {
    return { ok: false, error: "Require integer nSamples >= 1 and overage >= 1." };
  }
  const f = n * ov;
  const ftoUl = f * 2;
  const totalUl = f * 50;
  return finiteOk({ ok: true, totalUl, ftoUl, tableData: { columns: ["m6Am FTO Mix", "Volume (µL)"], rows: [["FTO Enzyme", ftoUl.toFixed(1)], ["10× FTO Buffer", (f * 5).toFixed(1)], ["Cofactors + RNA + Water", (f * 43).toFixed(1)], ["Total Mix", totalUl.toFixed(1)]] } });
}

export function computeM6amCapRatio(input: { ftoSignal?: number; mockSignal?: number }): Result<{ ratio: number; tableData: TableData }> {
  const fto = input?.ftoSignal ?? 20;
  const mock = input?.mockSignal ?? 80;
  if (![fto, mock].every(Number.isFinite) || fto < 0 || mock <= 0) {
    return { ok: false, error: "Require ftoSignal >= 0 and mockSignal > 0." };
  }
  const ratio = fto / mock;
  if (!Number.isFinite(ratio) || (ratio === 0 && fto > 0)) return { ok: false, error: "FTO/Mock ratio is outside the representable range; check signal magnitudes." };
  return finiteOk({ ok: true, ratio, tableData: { columns: ["m6Am Cap Ratio", "Value"], rows: [["FTO / Mock", ratio.toFixed(3)]] } });
}

export function computeM6amDeltaQc(input: { mockPct?: number; ftoPct?: number }): Result<{ dropPct: number; status: string; tableData: TableData }> {
  const mk = input?.mockPct ?? 40;
  const ft = input?.ftoPct ?? 12;
  if (![mk, ft].every(Number.isFinite) || mk < 0 || mk > 100 || ft < 0 || ft > 100) {
    return { ok: false, error: "Percentages must be finite in [0, 100]." };
  }
  const dropPct = mk - ft;
  const status = dropPct >= 15 ? "PASS (>=15% FTO drop)" : "LOW (<15% drop)";
  return finiteOk({ ok: true, dropPct, status, tableData: { columns: ["m6Am FTO Delta QC", "Value"], rows: [["Mock - FTO", `${dropPct.toFixed(1)}%`], ["Status", status]] } });
}
