// Morisita-Horn community / repertoire overlap index (Roadmap S2-362).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

function parseNonNeg(raw: string, label: string): Result<{ values: number[] }> {
  const toks = raw.split(/[\s,;]+/).filter(Boolean);
  if (toks.length < 2) return { ok: false, error: `${label}: enter at least 2 non-negative finite weights.` };
  const values: number[] = [];
  for (const t of toks) {
    const v = Number(t);
    if (!Number.isFinite(v) || v < 0) return { ok: false, error: `${label}: invalid count "${t}".` };
    values.push(v);
  }
  if (values.reduce((s, v) => s + v, 0) <= 0) return { ok: false, error: `${label}: total count must be > 0.` };
  return { ok: true, values };
}

export function parseMorisitaHornText(raw: string): Result<{ sampleA: number[]; sampleB: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length !== 2) return { ok: false, error: "Enter exactly 2 lines: Sample A on line 1, Sample B on line 2." };
  const a = parseNonNeg(lines[0], "Sample A");
  if (!a.ok) return a;
  const b = parseNonNeg(lines[1], "Sample B");
  if (!b.ok) return b;
  if (a.values.length !== b.values.length) return { ok: false, error: "Sample A and Sample B must have equal length." };
  return { ok: true, sampleA: a.values, sampleB: b.values };
}

export function computeMorisitaHornOverlap(input: { sampleA: number[]; sampleB: number[] }): Result<{
  overlap: number; dissimilarity: number; tier: string; tableData: TableData;
}> {
  const { sampleA, sampleB } = input ?? {};
  if (!Array.isArray(sampleA) || !Array.isArray(sampleB) || sampleA.length < 2 || sampleA.length !== sampleB.length ||
      sampleA.some((v) => !Number.isFinite(v) || v < 0) || sampleB.some((v) => !Number.isFinite(v) || v < 0)) {
    return { ok: false, error: "Provide two equal-length arrays (>=2) of non-negative finite values." };
  }
  const ma = sampleA.reduce((m, v) => Math.max(m, v), 0);
  const mb = sampleB.reduce((m, v) => Math.max(m, v), 0);
  if (ma <= 0 || mb <= 0) return { ok: false, error: "Both sample totals must be > 0." };
  const nA = sampleA.reduce((s, v) => s + v / ma, 0);
  const nB = sampleB.reduce((s, v) => s + v / mb, 0);
  const fmtTotal = (scaled: number, max: number) => {
    const total = scaled * max;
    if (Number.isFinite(total) && total < 1e15) return String(Number(total.toPrecision(6)));
    const e = Math.floor(Math.log10(scaled) + Math.log10(max));
    return `${Math.pow(10, Math.log10(scaled) + Math.log10(max) - e).toFixed(3)}e+${e}`;
  };
  let sumPQ = 0, sumP2 = 0, sumQ2 = 0;
  for (let i = 0; i < sampleA.length; i++) {
    const p = sampleA[i] / ma / nA;
    const q = sampleB[i] / mb / nB;
    sumPQ += p * q; sumP2 += p * p; sumQ2 += q * q;
  }
  const denom = sumP2 + sumQ2;
  const overlap = denom > 0 ? Math.min(1, Math.max(0, (2 * sumPQ) / denom)) : 0;
  const dissimilarity = Math.max(0, 1 - overlap);
  const tier = overlap >= 0.75 ? "High (>=0.75)" : overlap >= 0.40 ? "Moderate (0.40-0.75)" : "Low (<0.40)";
  return finiteOk({ ok: true, overlap, dissimilarity, tier, tableData: {
    columns: ["Morisita-Horn Metric", "Value", "Notes"],
    rows: [
      ["Overlap C_MH", overlap.toFixed(4), tier],
      ["Dissimilarity (1 - C_MH)", dissimilarity.toFixed(4), `Features=${sampleA.length}`],
      ["Sample Totals (A / B)", `${fmtTotal(nA, ma)} / ${fmtTotal(nB, mb)}`, "Scale-invariant"],
    ],
  }});
}
