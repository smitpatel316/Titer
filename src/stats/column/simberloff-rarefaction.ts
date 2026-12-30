// Simberloff rarefaction E(S_m) and analytical hypergeometric SE (Heck et al. 1975) (Roadmap S2-412).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

function lgamma(x: number): number {
  const c = [
    676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012,
    9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgamma(1 - x);
  const t = x - 1;
  let a = 0.99999999999980993;
  for (let i = 0; i < c.length; i++) a += c[i] / (t + i + 1);
  const w = t + 7.5;
  return 0.5 * Math.log(2 * Math.PI) + (t + 0.5) * Math.log(w) - w + Math.log(a);
}

function logChoose(n: number, k: number): number {
  if (k < 0 || k > n) return -Infinity;
  return lgamma(n + 1) - lgamma(k + 1) - lgamma(n - k + 1);
}

export function parseSimberloffText(raw: string): Result<{ counts: number[]; m: number }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length !== 2) return { ok: false, error: "Enter 2 lines: species counts, then subsample size m." };
  const counts = lines[0].split(/[\s,;]+/).filter(Boolean).map(Number);
  const mTokens = lines[1].split(/[\s,;]+/).filter(Boolean);
  if (mTokens.length !== 1) return { ok: false, error: "Second line must be a single integer subsample size m." };
  const m = Number(mTokens[0]);
  if (counts.length < 2 || counts.some((v) => !Number.isInteger(v) || v < 1)) {
    return { ok: false, error: "Counts must contain at least 2 positive integers." };
  }
  if (!Number.isInteger(m) || m < 1) return { ok: false, error: "Subsample size m must be a positive integer." };
  return { ok: true, counts, m };
}

export function computeSimberloffRarefaction(input: { counts: number[]; m: number }): Result<{
  expectedRichness: number; seRichness: number; totalN: number; m: number; nSpecies: number; tableData: TableData;
}> {
  const counts = input?.counts; const m = input?.m;
  if (!Array.isArray(counts) || counts.length < 2 || counts.length > 200) {
    return { ok: false, error: "Provide 2 to 200 positive integer species counts." };
  }
  if (counts.some((v) => !Number.isFinite(v) || !Number.isInteger(v) || v < 1)) {
    return { ok: false, error: "All species counts must be positive integers." };
  }
  const totalN = counts.reduce((s, v) => s + v, 0);
  if (!Number.isFinite(totalN) || !Number.isInteger(m) || m < 1 || m > totalN) {
    return { ok: false, error: "Require integer subsample size m in [1, total N]." };
  }
  const logDenom = logChoose(totalN, m);
  const s = counts.length;
  const p = new Array<number>(s);
  let expectedRichness = 0;
  let variance = 0;
  for (let i = 0; i < s; i++) {
    const pi = totalN - counts[i] >= m ? Math.exp(logChoose(totalN - counts[i], m) - logDenom) : 0;
    p[i] = pi;
    expectedRichness += 1 - pi;
    variance += pi * (1 - pi);
  }
  for (let i = 0; i < s; i++) {
    for (let j = i + 1; j < s; j++) {
      const rem = totalN - counts[i] - counts[j];
      const pij = rem >= m ? Math.exp(logChoose(rem, m) - logDenom) : 0;
      variance += 2 * (pij - p[i] * p[j]);
    }
  }
  const seRichness = Math.sqrt(Math.max(0, variance));
  return finiteOk({
    ok: true, expectedRichness, seRichness, totalN, m, nSpecies: s,
    tableData: {
      columns: ["Rarefaction Metric", "Value", "Notes"],
      rows: [
        ["E(S_m)", expectedRichness.toFixed(4), "Expected richness at subsample m"],
        ["SE(S_m)", seRichness.toFixed(4), "Heck et al. (1975) hypergeometric SE"],
        ["Subsample (m / N)", `${m} / ${totalN}`, `${s} observed species`],
      ],
    },
  });
}
