// Amari alpha-divergence for discrete probability distributions (Roadmap S2-359).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

function parsePos(raw: string, label: string): Result<{ values: number[] }> {
  const toks = raw.split(/[\s,;]+/).filter(Boolean);
  if (toks.length < 2) return { ok: false, error: `${label}: enter at least 2 positive finite weights.` };
  const values: number[] = [];
  for (const t of toks) {
    const v = Number(t);
    if (!Number.isFinite(v) || v <= 0) return { ok: false, error: `${label}: invalid weight "${t}".` };
    values.push(v);
  }
  return { ok: true, values };
}

export function parseAlphaDivText(raw: string): Result<{ distP: number[]; distQ: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length !== 2) return { ok: false, error: "Enter exactly 2 lines: P on line 1, Q on line 2." };
  const p = parsePos(lines[0], "P");
  if (!p.ok) return p;
  const q = parsePos(lines[1], "Q");
  if (!q.ok) return q;
  if (p.values.length !== q.values.length) return { ok: false, error: "P and Q must have equal length." };
  return { ok: true, distP: p.values, distQ: q.values };
}

export function computeAlphaDivergenceDiscrete(input: { distP: number[]; distQ: number[]; alpha?: number }): Result<{
  dAlphaNats: number; bhattacharyya: number; limitingCase: string; tableData: TableData;
}> {
  const { distP, distQ } = input ?? {};
  const alpha = input?.alpha ?? 0.5;
  if (!Array.isArray(distP) || !Array.isArray(distQ) || distP.length < 2 || distP.length !== distQ.length ||
      distP.some((v) => !Number.isFinite(v) || v <= 0) || distQ.some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Provide two equal-length arrays (>=2) of strictly positive finite weights." };
  }
  if (!Number.isFinite(alpha)) return { ok: false, error: "Order alpha must be finite." };
  // Scale by max first: raw sums overflow at ~1e308 weights even though
  // the normalized distribution is perfectly well defined.
  const mp = distP.reduce((m, v) => Math.max(m, v), 0);
  const mq = distQ.reduce((m, v) => Math.max(m, v), 0);
  const sp = distP.reduce((s, v) => s + v / mp, 0);
  const sq = distQ.reduce((s, v) => s + v / mq, 0);
  let bhattacharyya = 0;
  let dAlphaNats = 0;
  let limitingCase = "Amari α-divergence";
  for (let i = 0; i < distP.length; i++) {
    const p = distP[i] / mp / sp;
    const q = distQ[i] / mq / sq;
    bhattacharyya += Math.sqrt(p * q);
  }
  if (Math.abs(alpha - 1) < 1e-6) {
    limitingCase = "KL(P‖Q)";
    for (let i = 0; i < distP.length; i++) {
      const p = distP[i] / mp / sp; const q = distQ[i] / mq / sq;
      dAlphaNats += p * Math.log(p / q);
    }
  } else if (Math.abs(alpha) < 1e-6) {
    limitingCase = "Reverse KL(Q‖P)";
    for (let i = 0; i < distP.length; i++) {
      const p = distP[i] / mp / sp; const q = distQ[i] / mq / sq;
      dAlphaNats += q * Math.log(q / p);
    }
  } else {
    let s = 0;
    for (let i = 0; i < distP.length; i++) {
      const p = distP[i] / mp / sp; const q = distQ[i] / mq / sq;
      s += Math.pow(p, alpha) * Math.pow(q, 1 - alpha);
    }
    dAlphaNats = (s - 1) / (alpha * (alpha - 1));
    if (Math.abs(alpha - 0.5) < 1e-6) limitingCase = "4× Hellinger²";
    else if (Math.abs(alpha - 2) < 1e-6) limitingCase = "½× Pearson χ²";
  }
  dAlphaNats = Math.max(0, dAlphaNats);
  bhattacharyya = Math.min(1, Math.max(0, bhattacharyya));
  return finiteOk({ ok: true, dAlphaNats, bhattacharyya, limitingCase, tableData: {
    columns: ["Alpha-Divergence Metric", "Value", "Notes"],
    rows: [
      [`D_${alpha}(P‖Q)`, dAlphaNats.toFixed(4), limitingCase],
      ["Bhattacharyya Coeff", bhattacharyya.toFixed(4), `Bins=${distP.length}`],
      ["Alpha Order", alpha.toFixed(2), "0=revKL, 0.5=4H², 1=KL, 2=χ²/2"],
    ],
  }});
}
