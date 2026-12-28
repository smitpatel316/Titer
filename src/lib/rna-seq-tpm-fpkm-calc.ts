// RNA-seq TPM/FPKM/CPM Normalization, DESeq2 Size Factors & Depth Targeting (Roadmap D4-99).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export interface GeneCountRow {
  gene: string;
  counts: number;
  lengthBp: number;
}

export function parseGeneCountsText(text: string): { ok: true; genes: GeneCountRow[] } | { ok: false; error: string } {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return { ok: false, error: "Enter at least 1 gene row (gene, counts, lengthBp)." };
  const genes: GeneCountRow[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,\t;]+/).map((p) => p.trim());
    // Sweep 185: header only when both numeric columns are labels;
    // "GENE1, bad, 1000" is corrupt data, not a header.
    if (i === 0 && parts.length >= 3 && parseStrictFinite(parts[1]) === null && parseStrictFinite(parts[2]) === null && /[a-zA-Z]/.test(parts[1])) continue;
    if (parts.length < 3) return { ok: false, error: `Row ${i + 1}: expected "gene, counts, lengthBp".` };
    if (/^(nan|inf(inity)?)$/i.test(parts[0])) return { ok: false, error: `Row ${i + 1}: invalid gene name "${parts[0]}".` };
    const counts = parseStrictFinite(parts[1]);
    const lengthBp = parseStrictFinite(parts[2]);
    if (counts === null || lengthBp === null) return { ok: false, error: `Row ${i + 1}: counts and lengthBp must be finite.` };
    genes.push({ gene: parts[0], counts, lengthBp });
  }
  if (genes.length === 0) return { ok: false, error: "No gene rows parsed." };
  return { ok: true, genes };
}

export interface TwoSampleGeneRow {
  gene: string;
  countA: number;
  countB: number;
}

export function parseTwoSampleCountsText(text: string): { ok: true; pairs: TwoSampleGeneRow[] } | { ok: false; error: string } {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return { ok: false, error: "Enter at least 1 gene pair (gene, countA, countB)." };
  const pairs: TwoSampleGeneRow[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,\t;]+/).map((p) => p.trim());
    // Sweep 185: header only when both numeric columns are labels;
    // "GENE1, bad, 1000" is corrupt data, not a header.
    if (i === 0 && parts.length >= 3 && parseStrictFinite(parts[1]) === null && parseStrictFinite(parts[2]) === null && /[a-zA-Z]/.test(parts[1])) continue;
    if (parts.length < 3) return { ok: false, error: `Row ${i + 1}: expected "gene, countA, countB".` };
    if (/^(nan|inf(inity)?)$/i.test(parts[0])) return { ok: false, error: `Row ${i + 1}: invalid gene name "${parts[0]}".` };
    const countA = parseStrictFinite(parts[1]);
    const countB = parseStrictFinite(parts[2]);
    if (countA === null || countB === null) return { ok: false, error: `Row ${i + 1}: counts must be finite.` };
    pairs.push({ gene: parts[0], countA, countB });
  }
  if (pairs.length === 0) return { ok: false, error: "No gene pairs parsed." };
  return { ok: true, pairs };
}

function median(vals: number[]): number {
  const s = [...vals].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 === 1 ? s[m] : 0.5 * (s[m - 1] + s[m]);
}

export type TpmResult =
  | {
      ok: true;
      totalCounts: number;
      rows: { gene: string; rpk: number; tpm: number; fpkm: number; cpm: number }[];
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeTpmFpkmCpm(input: { genes: GeneCountRow[] }): TpmResult {
  const { genes } = input;
  if (!Array.isArray(genes) || genes.length === 0) return { ok: false, error: "At least 1 gene is required." };
  let totalCounts = 0;
  let totalRpk = 0;
  const rpkList: number[] = [];
  for (let i = 0; i < genes.length; i++) {
    const g = genes[i];
    if (!g || !Number.isFinite(g.counts) || g.counts < 0 || !Number.isFinite(g.lengthBp) || g.lengthBp <= 0) {
      return { ok: false, error: `Gene ${i + 1}: counts >= 0 and lengthBp > 0 required.` };
    }
    const rpk = g.counts / (g.lengthBp / 1000);
    rpkList.push(rpk);
    totalCounts += g.counts;
    totalRpk += rpk;
  }
  if (!(totalCounts > 0) || !(totalRpk > 0)) return { ok: false, error: "Total counts must be > 0." };

  const rows = genes.map((g, i) => ({
    gene: g.gene || `G${i + 1}`,
    rpk: rpkList[i],
    tpm: (rpkList[i] / totalRpk) * 1e6,
    fpkm: (rpkList[i] / totalCounts) * 1e6,
    cpm: (g.counts / totalCounts) * 1e6,
  }));

  return {
    ok: true,
    totalCounts,
    rows,
    tableData: {
      columns: ["Gene", "RPK", "TPM", "FPKM", "CPM"],
      rows: rows.map((r) => [r.gene, r.rpk.toFixed(1), r.tpm.toFixed(1), r.fpkm.toFixed(1), r.cpm.toFixed(1)]),
    },
  };
}

export type SizeFactorResult =
  | { ok: true; sizeFactorA: number; sizeFactorB: number; genesUsed: number; tableData: TableData }
  | { ok: false; error: string };

export function computeMedianRatioSizeFactors(input: { pairs: TwoSampleGeneRow[] }): SizeFactorResult {
  const { pairs } = input;
  if (!Array.isArray(pairs) || pairs.length === 0) return { ok: false, error: "At least 1 gene pair is required." };
  const ratiosA: number[] = [];
  const ratiosB: number[] = [];
  for (let i = 0; i < pairs.length; i++) {
    const p = pairs[i];
    if (!p || !Number.isFinite(p.countA) || p.countA < 0 || !Number.isFinite(p.countB) || p.countB < 0) {
      return { ok: false, error: `Row ${i + 1}: counts must be finite and >= 0.` };
    }
    if (p.countA > 0 && p.countB > 0) {
      const geo = Math.sqrt(p.countA * p.countB);
      ratiosA.push(p.countA / geo);
      ratiosB.push(p.countB / geo);
    }
  }
  if (ratiosA.length === 0) return { ok: false, error: "At least 1 gene must have positive counts in both samples." };
  const sizeFactorA = median(ratiosA);
  const sizeFactorB = median(ratiosB);

  return {
    ok: true,
    sizeFactorA,
    sizeFactorB,
    genesUsed: ratiosA.length,
    tableData: {
      columns: ["Sample", "Size Factor", "Genes Used"],
      rows: [
        ["Sample A", sizeFactorA.toFixed(4), String(ratiosA.length)],
        ["Sample B", sizeFactorB.toFixed(4), String(ratiosB.length)],
      ],
    },
  };
}

export type DepthTargetResult =
  | { ok: true; mappedReads: number; expectedTargetReads: number; poissonCvPct: number; tableData: TableData }
  | { ok: false; error: string };

export function computeRnaSeqDepthTarget(input: {
  readsMillion: number;
  mappedPct: number;
  targetGeneTpm: number;
}): DepthTargetResult {
  const { readsMillion, mappedPct, targetGeneTpm } = input;
  if (![readsMillion, mappedPct, targetGeneTpm].every(Number.isFinite)) {
    return { ok: false, error: "All sequencing depth inputs must be finite." };
  }
  if (readsMillion <= 0 || mappedPct <= 0 || mappedPct > 100 || targetGeneTpm <= 0 || targetGeneTpm > 1e6) {
    return { ok: false, error: "Reads > 0, mapped% in (0, 100], and TPM in (0, 1e6] required." };
  }
  const mappedReads = readsMillion * 1e6 * (mappedPct / 100);
  const expectedTargetReads = mappedReads * (targetGeneTpm / 1e6);
  const poissonCvPct = (100 / Math.sqrt(Math.max(1e-9, expectedTargetReads)));

  return {
    ok: true,
    mappedReads,
    expectedTargetReads,
    poissonCvPct,
    tableData: {
      columns: ["Metric", "Value", "Note"],
      rows: [
        ["Mapped Reads", Math.round(mappedReads).toLocaleString(), `${mappedPct}% of ${readsMillion}M`],
        ["Expected Gene Reads", expectedTargetReads.toFixed(1), `At TPM = ${targetGeneTpm}`],
        ["Poisson Shot-Noise CV", `${poissonCvPct.toFixed(1)}%`, "1 / √reads"],
      ],
    },
  };
}
