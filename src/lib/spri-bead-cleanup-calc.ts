// SPRI bead cleanup sizing: bead ratio volumes, PEG/NaCl final
// concentrations and ethanol wash planning (Roadmap D4-152).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface SpriRatioResult {
  beadVolUl: number;
  totalVolUl: number;
  tableData: TableData;
}

export function computeSpriBeadRatio(input: { sampleVolUl: number; ratio: number }): Result<SpriRatioResult> {
  const { sampleVolUl, ratio } = input ?? ({} as never);
  if ([sampleVolUl, ratio].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Sample volume and bead ratio must be positive." };
  }
  if (ratio > 3) return { ok: false, error: "Bead ratio above 3x is outside the usual SPRI working range." };
  const beadVolUl = sampleVolUl * ratio;
  const totalVolUl = sampleVolUl + beadVolUl;
  // Empirical SPRI size-cutoff guide (lower ratio keeps larger fragments).
  const cutoffBp = Math.round(150 + 550 * Math.exp(-1.6 * ratio));
  const tableData: TableData = {
    columns: ["SPRI bead cleanup", "Value"],
    rows: [
      ["Bead volume", `${beadVolUl.toFixed(1)} uL`],
      ["Total binding volume", `${totalVolUl.toFixed(1)} uL`],
      ["Approximate size cutoff retained", `>= ~${cutoffBp} bp (guide only)`],
    ],
  };
  if (![beadVolUl, totalVolUl].every(Number.isFinite)) return { ok: false, error: "Result is not finite; check input magnitudes." }; // sweep186 lane D
  return { ok: true, beadVolUl, totalVolUl, tableData };
}

export interface SpriBufferResult {
  pegFinalPct: number;
  naclFinalM: number;
  tableData: TableData;
}

export function computeSpriPegNaclFinal(input: {
  ratio: number;
  pegStockPct?: number;
  naclStockM?: number;
}): Result<SpriBufferResult> {
  const ratio = input?.ratio;
  const pegStockPct = input?.pegStockPct ?? 20;
  const naclStockM = input?.naclStockM ?? 2.5;
  if ([ratio, pegStockPct, naclStockM].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Ratio and stock concentrations must be positive." };
  }
  if (ratio > 3) return { ok: false, error: "Bead ratio above 3x is outside the usual SPRI working range." };
  if (pegStockPct > 100) return { ok: false, error: "PEG stock % cannot exceed 100%." };
  const beadFraction = ratio / (1 + ratio);
  const pegFinalPct = pegStockPct * beadFraction;
  const naclFinalM = naclStockM * beadFraction;
  const tableData: TableData = {
    columns: ["SPRI binding buffer (final)", "Value"],
    rows: [
      ["PEG-8000 final", `${pegFinalPct.toFixed(2)}% w/v`],
      ["NaCl final", `${naclFinalM.toFixed(3)} M`],
      ["Bead fraction of binding mix", beadFraction.toFixed(3)],
    ],
  };
  if (![pegFinalPct, naclFinalM].every(Number.isFinite)) return { ok: false, error: "Result is not finite; check input magnitudes." }; // sweep186 lane D
  return { ok: true, pegFinalPct, naclFinalM, tableData };
}

export interface EthanolWashResult {
  ethanolVolUl: number;
  waterVolUl: number;
  tableData: TableData;
}

export function computeSpriEthanolWash(input: {
  washVolUl: number;
  ethanolPct?: number;
  washes?: number;
}): Result<EthanolWashResult> {
  const washVolUl = input?.washVolUl;
  const ethanolPct = input?.ethanolPct ?? 80;
  const washes = input?.washes ?? 2;
  if (!Number.isFinite(washVolUl) || washVolUl <= 0 || !Number.isFinite(ethanolPct) || ethanolPct <= 0 || ethanolPct > 100
      || !Number.isInteger(washes) || washes < 1) {
    return { ok: false, error: "Wash volume must be positive, ethanol % in (0, 100], washes a positive integer." };
  }
  const total = washVolUl * washes;
  const ethanolVolUl = (total * ethanolPct) / 100;
  const waterVolUl = total - ethanolVolUl;
  const tableData: TableData = {
    columns: ["SPRI ethanol wash prep", "Value"],
    rows: [
      [`${ethanolPct}% ethanol, ${washes} x ${washVolUl} uL`, `${total.toFixed(0)} uL total`],
      ["Absolute ethanol", `${ethanolVolUl.toFixed(1)} uL`],
      ["Nuclease-free water", `${waterVolUl.toFixed(1)} uL`],
    ],
  };
  if (![ethanolVolUl, waterVolUl].every(Number.isFinite)) return { ok: false, error: "Result is not finite; check input magnitudes." }; // sweep186 lane D
  return { ok: true, ethanolVolUl, waterVolUl, tableData };
}
