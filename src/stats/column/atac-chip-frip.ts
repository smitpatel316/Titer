// ATAC/ChIP-seq fraction of reads in peaks (FRiP) per sample,
// mean FRiP, and usable (in-peak) fragments; ENCODE-style quality
// bands (FRiP > 0.2 good for ChIP, > 0.3 typical ATAC)
// (Roadmap S2-244).
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export interface FripSample { readsInPeaks: number; totalReads: number }

export function parseFripText(raw: string): Result<{ samples: FripSample[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const samples: FripSample[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,;\t\s]+/).filter(Boolean);
    if (parts.length !== 2) return { ok: false, error: `Row ${i + 1} must be: reads in peaks, total reads.` };
    if (parts.some((t) => /^[+-]?(nan|inf(inity)?)$/i.test(t) || !Number.isFinite(Number(t)))) {
      if (i === 0 && parts.every((t) => /^[a-z]/i.test(t) && !/^(nan|inf(inity)?)$/i.test(t))) continue;
      return { ok: false, error: `Row ${i + 1} contains an invalid value.` };
    }
    samples.push({ readsInPeaks: Number(parts[0]), totalReads: Number(parts[1]) });
  }
  if (samples.length < 1) return { ok: false, error: "Provide at least 1 sample." };
  return { ok: true, samples };
}

export interface FripResult {
  samples: number;
  meanFrip: number;
  minFrip: number;
  totalUsable: number;
  tableData: TableData;
}

export function computeFrip(input: { samples: FripSample[] }): Result<FripResult> {
  const samples = input?.samples;
  if (!Array.isArray(samples) || samples.length < 1) return { ok: false, error: "Provide at least 1 sample." };
  if (samples.length > 50000) return { ok: false, error: "At most 50000 samples are supported." };
  if (samples.some((s) => ![s?.readsInPeaks, s?.totalReads].every((v) => Number.isInteger(v) && v >= 0)
    || s.totalReads <= 0 || s.readsInPeaks > s.totalReads)) {
    return { ok: false, error: "Reads in peaks cannot exceed total reads; totals must be positive." };
  }
  const frips = samples.map((s) => s.readsInPeaks / s.totalReads);
  const meanFrip = frips.reduce((a, b) => a + b, 0) / samples.length;
  const minFrip = Math.min(...frips);
  const totalUsable = samples.reduce((a, s) => a + s.readsInPeaks, 0);
  if (![meanFrip, minFrip, totalUsable].every(Number.isFinite)) {
    return { ok: false, error: "Result is not finite; check input magnitudes." };
  }
  const tableData: TableData = {
    columns: ["ATAC/ChIP fraction of reads in peaks", "Value"],
    rows: [
      ["Samples", String(samples.length)],
      ["Mean FRiP", `${meanFrip.toPrecision(4)} (min ${minFrip.toPrecision(4)})`],
      ["Usable in-peak reads", totalUsable.toLocaleString("en-US")],
      ["Note", "ENCODE ChIP FRiP > 0.2 is good; ATAC typically > 0.3"],
    ],
  };
  return { ok: true, samples: samples.length, meanFrip, minFrip, totalUsable, tableData };
}
