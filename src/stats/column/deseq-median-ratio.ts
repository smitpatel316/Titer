// DESeq median-of-ratios size factors for RNA-seq counts: per-gene
// geometric mean across samples (genes with any zero excluded, as
// in DESeq), per-sample median ratio, normalized library totals
// (Roadmap S2-236).
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseCountMatrixText(raw: string): Result<{ counts: number[][] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const counts: number[][] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,;\t\s]+/).filter(Boolean);
    if (parts.some((t) => /^[+-]?(nan|inf(inity)?)$/i.test(t) || !Number.isFinite(Number(t)))) {
      if (i === 0 && parts.every((t) => /^[a-z]/i.test(t) && !/^[+-]?(nan|inf(inity)?)$/i.test(t))) continue;
      return { ok: false, error: `Row ${i + 1} contains an invalid count.` };
    }
    counts.push(parts.map(Number));
  }
  if (counts.length < 3) return { ok: false, error: "Provide at least 3 gene rows." };
  return { ok: true, counts };
}

function median(sorted: number[]): number {
  const m = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[m] : sorted[m - 1] / 2 + sorted[m] / 2;
}

export interface DeseqResult {
  genes: number;
  samples: number;
  usableGenes: number;
  sizeFactors: number[];
  normalizedTotals: number[];
  tableData: TableData;
}

export function computeDeseqSizeFactors(input: { counts: number[][] }): Result<DeseqResult> {
  const counts = input?.counts;
  if (!Array.isArray(counts) || counts.length < 3) return { ok: false, error: "Provide at least 3 gene rows." };
  if (counts.length > 50000) return { ok: false, error: "At most 50000 genes are supported." };
  const samples = counts[0]?.length ?? 0;
  if (samples < 2) return { ok: false, error: "Provide at least 2 sample columns." };
  if (samples > 10000) return { ok: false, error: "At most 10000 sample columns are supported." };
  if (counts.some((row) => !Array.isArray(row) || row.length !== samples
    || row.some((v) => !Number.isFinite(v) || v < 0))) {
    return { ok: false, error: "Counts must be a rectangular matrix of non-negative numbers." };
  }
  const usable = counts.filter((row) => row.every((v) => v > 0));
  if (usable.length < 3) return { ok: false, error: "Need at least 3 genes with no zero counts." };
  const geoMeans = usable.map((row) =>
    Math.exp(row.reduce((a, v) => a + Math.log(v), 0) / samples));
  const sizeFactors: number[] = [];
  for (let s = 0; s < samples; s++) {
    const ratios = usable.map((row, g) => row[s] / geoMeans[g]).sort((a, b) => a - b);
    sizeFactors.push(median(ratios));
  }
  if (sizeFactors.some((v) => !(v > 0) || !Number.isFinite(v))) {
    return { ok: false, error: "Size factor is not positive; check counts." };
  }
  const normalizedTotals = sizeFactors.map((sf, s) =>
    counts.reduce((a, row) => a + row[s] / sf, 0));
  if (normalizedTotals.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "Normalized totals are not finite; check count magnitudes." };
  }
  const tableData: TableData = {
    columns: ["DESeq median-of-ratios size factors", "Value"],
    rows: [
      ["Genes / samples", `${counts.length} / ${samples} (${usable.length} usable, no zeros)`],
      ["Size factors", sizeFactors.map((v) => v.toPrecision(4)).join(", ")],
      ["Normalized library totals", normalizedTotals.map((v) => v.toPrecision(4)).join(", ")],
    ],
  };
  return { ok: true, genes: counts.length, samples, usableGenes: usable.length, sizeFactors, normalizedTotals, tableData };
}
