// Discrete Kullback–Leibler & symmetric Jeffreys divergence (Roadmap S2-351).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

function parsePos(raw: string, label: string): Result<{ values: number[] }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length < 2) return { ok: false, error: `${label}: enter at least 2 strictly positive finite weights.` };
  const values: number[] = [];
  for (const tok of tokens) {
    const v = Number(tok);
    if (!Number.isFinite(v) || v <= 0) return { ok: false, error: `${label}: weight "${tok}" must be finite and > 0.` };
    values.push(v);
  }
  return { ok: true, values };
}

export function parseKlDiscreteText(raw: string): Result<{ distP: number[]; distQ: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length !== 2) return { ok: false, error: "Enter exactly 2 lines: Distribution P on line 1, Q on line 2." };
  const p = parsePos(lines[0], "P"); if (!p.ok) return p;
  const q = parsePos(lines[1], "Q"); if (!q.ok) return q;
  if (p.values.length !== q.values.length) return { ok: false, error: "P and Q must have equal bin count." };
  return { ok: true, distP: p.values, distQ: q.values };
}

export function computeKullbackLeiblerDiscrete(input: { distP: number[]; distQ: number[] }): Result<{
  klPQBits: number; klPQNats: number; klQPBits: number; jeffreysBits: number; tableData: TableData;
}> {
  const { distP, distQ } = input ?? {};
  if (!Array.isArray(distP) || !Array.isArray(distQ) || distP.length < 2 || distP.length !== distQ.length || distP.some((v) => !Number.isFinite(v) || v <= 0) || distQ.some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Provide two equal-length arrays (>=2) of strictly positive finite weights." };
  }
  const mp = distP.reduce((m, v) => Math.max(m, v), 0);
  const mq = distQ.reduce((m, v) => Math.max(m, v), 0);
  const sumP = distP.reduce((s, v) => s + v / mp, 0);
  const sumQ = distQ.reduce((s, v) => s + v / mq, 0);
  let klPQBits = 0, klQPBits = 0;
  for (let i = 0; i < distP.length; i++) {
    const p = distP[i] / mp / sumP;
    const q = distQ[i] / mq / sumQ;
    klPQBits += p * Math.log2(p / q);
    klQPBits += q * Math.log2(q / p);
  }
  klPQBits = Math.max(0, klPQBits);
  klQPBits = Math.max(0, klQPBits);
  const klPQNats = klPQBits * Math.LN2;
  const jeffreysBits = klPQBits + klQPBits;
  const tableData: TableData = {
    columns: ["KL Divergence Metric", "Value", "Notes"],
    rows: [
      ["D_KL(P || Q) bits / nats", `${klPQBits.toFixed(4)} / ${klPQNats.toFixed(4)}`, `Bins=${distP.length}`],
      ["D_KL(Q || P) bits", klQPBits.toFixed(4), "Reverse divergence"],
      ["Jeffreys Sym. (bits)", jeffreysBits.toFixed(4), "KL(P||Q) + KL(Q||P)"],
    ],
  };
  return finiteOk({ ok: true, klPQBits, klPQNats, klQPBits, jeffreysBits, tableData });
}
