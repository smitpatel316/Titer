// Horn (1966) information-theoretic overlap index R_0 (Roadmap S2-415).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseHornText(raw: string): Result<{ groupA: number[]; groupB: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length !== 2) return { ok: false, error: "Enter exactly 2 lines (group A then group B values)." };
  const a = lines[0].split(/[\s,;]+/).filter(Boolean).map(Number);
  const b = lines[1].split(/[\s,;]+/).filter(Boolean).map(Number);
  if (a.length < 2 || a.length !== b.length) return { ok: false, error: "Both lines must have equal length >= 2." };
  if ([...a, ...b].some((v) => !Number.isFinite(v) || v < 0)) return { ok: false, error: "All values must be finite and >= 0." };
  if (a.every((v) => v === 0) || b.every((v) => v === 0)) return { ok: false, error: "Both vectors must be non-zero." };
  return { ok: true, groupA: a, groupB: b };
}

function shannon(probs: number[]): number {
  let h = 0;
  for (const p of probs) if (p > 0) h -= p * Math.log(p);
  return h;
}

export function computeHornOverlap(input: { groupA: number[]; groupB: number[] }): Result<{
  hornR0: number; jsDivergence: number; nDims: number; tableData: TableData;
}> {
  const a = input?.groupA; const b = input?.groupB;
  if (!Array.isArray(a) || !Array.isArray(b) || a.length < 2 || a.length !== b.length) {
    return { ok: false, error: "Provide two equal-length vectors (length >= 2)." };
  }
  if ([...a, ...b].some((v) => !Number.isFinite(v) || v < 0)) return { ok: false, error: "All values must be finite and >= 0." };
  let maxA = 0; let maxB = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] > maxA) maxA = a[i];
    if (b[i] > maxB) maxB = b[i];
  }
  if (maxA <= 0 || maxB <= 0) return { ok: false, error: "Both vectors must be non-zero." };
  const sa = a.map((v) => v / maxA); const sb = b.map((v) => v / maxB);
  const sumA = sa.reduce((s, v) => s + v, 0); const sumB = sb.reduce((s, v) => s + v, 0);
  const p = sa.map((v) => v / sumA); const q = sb.map((v) => v / sumB);
  const m = p.map((v, i) => 0.5 * (v + q[i]));
  const jsDivergence = Math.max(0, shannon(m) - 0.5 * (shannon(p) + shannon(q)));
  const hornR0 = Math.max(0, Math.min(1, 1 - jsDivergence / Math.LN2));
  return finiteOk({
    ok: true, hornR0, jsDivergence, nDims: a.length,
    tableData: {
      columns: ["Horn Overlap Metric", "Value", "Notes"],
      rows: [
        ["Horn R_0", hornR0.toFixed(4), "1 - JSD / ln(2) in [0, 1]"],
        ["JS Divergence (nats)", jsDivergence.toFixed(4), "Equal-weight profile divergence"],
        ["Dimensions", String(a.length), "Scale-normalized proportions"],
      ],
    },
  });
}
