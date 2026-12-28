// Ecological / Microbiome Alpha Diversity (Shannon, Simpson, Pielou, Chao1) (Roadmap S2-211).
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseTaxonCountsText(raw: string): Result<{ counts: number[]; names: string[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return { ok: false, error: "Provide at least 2 taxon counts." };
  const bad = /^(nan|inf(inity)?)$/i;
  const splitRow = (l: string) => l.split(/[,\t;]+/).map((s) => s.trim()).filter(Boolean);
  const first = splitRow(lines[0]);
  if (first.length === 2 && bad.test(first[0])) return { ok: false, error: "Invalid taxon name in first row." };
  if (first.some((t) => bad.test(t))) return { ok: false, error: "First row contains NaN/Infinity." };
  const hasHeader = first.length === 2 && !Number.isFinite(Number(first[1]));
  const dataLines = hasHeader ? lines.slice(1) : lines;
  const counts: number[] = [];
  const names: string[] = [];
  if (dataLines.length === 1 && splitRow(dataLines[0]).length > 2) {
    const toks = dataLines[0].split(/[,\t;\s]+/).filter(Boolean);
    for (let i = 0; i < toks.length; i++) {
      if (bad.test(toks[i])) return { ok: false, error: `Invalid count "${toks[i]}".` };
      const v = Number(toks[i]);
      if (!Number.isInteger(v) || v < 0) return { ok: false, error: `Count ${i + 1} must be a non-negative integer.` };
      counts.push(v);
      names.push(`Taxon ${i + 1}`);
    }
  } else {
    for (let i = 0; i < dataLines.length; i++) {
      const toks = splitRow(dataLines[i]);
      if (toks.length === 1) {
        if (bad.test(toks[0])) return { ok: false, error: `Invalid count on row ${i + 1}.` };
        const v = Number(toks[0]);
        if (!Number.isInteger(v) || v < 0) return { ok: false, error: `Row ${i + 1} count must be a non-negative integer.` };
        counts.push(v);
        names.push(`Taxon ${i + 1}`);
      } else if (toks.length === 2) {
        if (bad.test(toks[0]) || bad.test(toks[1])) return { ok: false, error: `Row ${i + 1} contains NaN/Infinity.` };
        const v = Number(toks[1]);
        if (!toks[0] || !Number.isInteger(v) || v < 0) return { ok: false, error: `Row ${i + 1} needs valid name and integer count >= 0.` };
        names.push(toks[0]);
        counts.push(v);
      } else {
        return { ok: false, error: `Row ${i + 1} needs 1 (count) or 2 (taxon, count) columns.` };
      }
    }
  }
  if (counts.length < 2) return { ok: false, error: "Provide at least 2 taxa." };
  return { ok: true, counts, names };
}

export interface AlphaDiversityResult {
  richnessS: number;
  totalN: number;
  shannonH: number;
  effectiveSpecies: number;
  pielouJ: number;
  simpsonOneMinusD: number;
  inverseSimpson: number;
  chao1: number;
  tableData: TableData;
}

export function computeShannonSimpsonDiversity(input: { counts: number[] }): Result<AlphaDiversityResult> {
  const counts = input?.counts;
  if (!Array.isArray(counts) || counts.length < 2) return { ok: false, error: "Provide at least 2 taxon counts." };
  if (counts.some((v) => !Number.isFinite(v) || !Number.isInteger(v) || v < 0)) {
    return { ok: false, error: "All taxon counts must be non-negative integers." };
  }
  const pos = counts.filter((v) => v > 0);
  const totalN = pos.reduce((s, v) => s + v, 0);
  const richnessS = pos.length;
  if (richnessS < 1 || totalN < 1) return { ok: false, error: "At least one taxon must have count > 0." };

  let shannonH = 0;
  let simpsonD = 0;
  let f1 = 0;
  let f2 = 0;
  for (const c of pos) {
    const p = c / totalN;
    shannonH -= p * Math.log(p);
    simpsonD += p * p;
    if (c === 1) f1++;
    if (c === 2) f2++;
  }
  const effectiveSpecies = Math.exp(shannonH);
  const pielouJ = richnessS > 1 ? shannonH / Math.log(richnessS) : 0; // undefined at S=1 (0/0), not perfect evenness
  const simpsonOneMinusD = 1 - simpsonD;
  const inverseSimpson = simpsonD > 0 ? 1 / simpsonD : 1;
  const chao1 = f2 > 0 ? richnessS + (f1 * f1) / (2 * f2) : richnessS + (f1 * (f1 - 1)) / 2;

  const tableData: TableData = {
    columns: ["Index", "Value"],
    rows: [
      ["Observed richness (S) / N", `${richnessS} / ${totalN}`],
      ["Shannon H' (nats)", shannonH.toFixed(4)],
      ["Effective species exp(H')", effectiveSpecies.toFixed(2)],
      ["Pielou evenness J'", pielouJ.toFixed(4)],
      ["Simpson (1 − D) / Inv. (1/D)", `${simpsonOneMinusD.toFixed(4)} / ${inverseSimpson.toFixed(2)}`],
      ["Chao1 richness estimator", chao1.toFixed(2)],
    ],
  };

  return { ok: true, richnessS, totalN, shannonH, effectiveSpecies, pielouJ, simpsonOneMinusD, inverseSimpson, chao1, tableData };
}