// Gene-set enrichment score (Subramanian et al.): weighted (p=1)
// running-sum statistic over a ranked list, signed enrichment
// score, peak position and leading-edge size (Roadmap S2-235).
// No permutation p-value is claimed; ES is reported as computed.
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export interface RankedGene { score: number; inSet: boolean }

export function parseRankedSetText(raw: string): Result<{ genes: RankedGene[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const genes: RankedGene[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,;\t\s]+/).filter(Boolean);
    if (parts.length !== 2) return { ok: false, error: `Row ${i + 1} must be: ranking score, in gene set (1/0).` };
    if (/^[+-]?(nan|inf(inity)?)$/i.test(parts[0]) || !Number.isFinite(Number(parts[0]))) {
      if (i === 0 && /^[a-z]/i.test(parts[0]) && !/^[+-]?(nan|inf(inity)?)$/i.test(parts[0])) continue;
      return { ok: false, error: `Row ${i + 1} contains an invalid score.` };
    }
    if (parts[1] !== "0" && parts[1] !== "1") {
      return { ok: false, error: `Row ${i + 1}: gene-set flag must be 1 or 0.` };
    }
    genes.push({ score: Number(parts[0]), inSet: parts[1] === "1" });
  }
  if (genes.length < 10) return { ok: false, error: "Provide at least 10 ranked genes." };
  return { ok: true, genes };
}

export interface GseaResult {
  n: number;
  setSize: number;
  enrichmentScore: number;
  peakPosition: number;
  leadingEdge: number;
  tableData: TableData;
}

export function computeGseaEnrichment(input: { genes: RankedGene[] }): Result<GseaResult> {
  const genes = input?.genes;
  if (!Array.isArray(genes) || genes.length < 10) return { ok: false, error: "Provide at least 10 ranked genes." };
  if (genes.length > 50000) return { ok: false, error: "At most 50000 genes are supported." };
  if (genes.some((g) => !Number.isFinite(g?.score) || typeof g?.inSet !== "boolean")) {
    return { ok: false, error: "Scores must be finite and inSet boolean." };
  }
  const ranked = [...genes].sort((a, b) => b.score - a.score);
  const hits = ranked.filter((g) => g.inSet);
  if (hits.length === 0 || hits.length === ranked.length) {
    return { ok: false, error: "Gene set must be a proper subset of the ranked list." };
  }
  // Scale hit weights by the largest |score| so the weight sum
  // cannot overflow to Infinity (which zeroed every hit step and
  // returned a wrong finite ES, sweep188).
  const hitScale = hits.reduce((a, g) => Math.max(a, Math.abs(g.score)), 0);
  if (!(hitScale > 0)) return { ok: false, error: "Gene-set scores must not all be zero." };
  const hitWeight = hits.reduce((a, g) => a + Math.abs(g.score) / hitScale, 0);
  const missStep = 1 / (ranked.length - hits.length);
  let running = 0;
  let maxDev = -Infinity;
  let minDev = Infinity;
  let peak = 0;
  let trough = 0;
  ranked.forEach((g, i) => {
    running += g.inSet ? Math.abs(g.score) / hitScale / hitWeight : -missStep;
    if (running > maxDev) { maxDev = running; peak = i; }
    if (running < minDev) { minDev = running; trough = i; }
  });
  const positive = Math.abs(maxDev) >= Math.abs(minDev);
  const enrichmentScore = positive ? maxDev : minDev;
  const peakPosition = (positive ? peak : trough) + 1;
  const leadingEdge = positive
    ? ranked.slice(0, peak + 1).filter((g) => g.inSet).length
    : ranked.slice(trough).filter((g) => g.inSet).length;
  if (!Number.isFinite(enrichmentScore)) return { ok: false, error: "Result is not finite; check input magnitudes." };
  const tableData: TableData = {
    columns: ["GSEA enrichment score", "Value"],
    rows: [
      ["Ranked genes / set size", `${ranked.length} / ${hits.length}`],
      ["Enrichment score (weighted p=1)", enrichmentScore.toFixed(3)],
      ["Peak position", String(peakPosition)],
      ["Leading-edge genes", String(leadingEdge)],
      ["Note", "ES only; significance needs phenotype/gene-set permutation"],
    ],
  };
  return { ok: true, n: ranked.length, setSize: hits.length, enrichmentScore, peakPosition, leadingEdge, tableData };
}
