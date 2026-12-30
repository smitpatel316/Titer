// Tsallis relative entropy D_q(P||Q) for discrete distributions (Roadmap S2-363).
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

export function parseTsallisDivText(raw: string): Result<{ distP: number[]; distQ: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length !== 2) return { ok: false, error: "Enter exactly 2 lines: P on line 1, Q on line 2." };
  const p = parsePos(lines[0], "P");
  if (!p.ok) return p;
  const q = parsePos(lines[1], "Q");
  if (!q.ok) return q;
  if (p.values.length !== q.values.length) return { ok: false, error: "P and Q must have equal length." };
  return { ok: true, distP: p.values, distQ: q.values };
}

function calcDq(pArr: number[], qArr: number[], q: number): number {
  if (Math.abs(q - 1) < 1e-6) {
    let s = 0; for (let i = 0; i < pArr.length; i++) s += pArr[i] * Math.log(pArr[i] / qArr[i]); return Math.max(0, s);
  }
  let s = 0; for (let i = 0; i < pArr.length; i++) s += Math.pow(pArr[i], q) * Math.pow(qArr[i], 1 - q);
  return Math.max(0, (s - 1) / (q - 1));
}

export function computeTsallisDivergenceDiscrete(input: { distP: number[]; distQ: number[]; q?: number }): Result<{
  dqForward: number; dqReverse: number; asymmetry: number; tableData: TableData;
}> {
  const { distP, distQ } = input ?? {};
  const q = input?.q ?? 1.5;
  if (!Array.isArray(distP) || !Array.isArray(distQ) || distP.length < 2 || distP.length !== distQ.length ||
      distP.some((v) => !Number.isFinite(v) || v <= 0) || distQ.some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Provide two equal-length arrays (>=2) of strictly positive finite weights." };
  }
  if (!Number.isFinite(q) || q <= 0) return { ok: false, error: "Entropic index q must be finite and > 0." };
  // Scale by max first: raw sums overflow to Infinity at ~1e308 weights,
  // zeroing every normalized entry and fabricating Dq=0 (or 2 for q<1).
  const mp = distP.reduce((m, v) => Math.max(m, v), -Infinity); const mq = distQ.reduce((m, v) => Math.max(m, v), -Infinity);
  const sp = distP.reduce((s, v) => s + v / mp, 0);
  const sq = distQ.reduce((s, v) => s + v / mq, 0);
  const p = distP.map((v) => v / mp / sp);
  const qv = distQ.map((v) => v / mq / sq);
  const dqForward = calcDq(p, qv, q);
  const dqReverse = calcDq(qv, p, q);
  const asymmetry = Math.abs(dqForward - dqReverse);
  return finiteOk({ ok: true, dqForward, dqReverse, asymmetry, tableData: {
    columns: ["Tsallis Divergence Metric", "Value", "Notes"],
    rows: [
      [`D_${q}(P‖Q)`, dqForward.toFixed(4), Math.abs(q - 1) < 1e-6 ? "KL limit" : `Bins=${p.length}`],
      [`D_${q}(Q‖P)`, dqReverse.toFixed(4), "Reverse divergence"],
      ["Asymmetry |fwd - rev|", asymmetry.toFixed(4), "Zero when symmetric"],
    ],
  }});
}
