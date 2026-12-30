// Symmetric Jeffreys divergence / PSI drift index (Roadmap S2-358).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
function parsePos(raw: string, label: string): Result<{ values: number[] }> {
  const toks = raw.split(/[\s,;]+/).filter(Boolean);
  if (toks.length < 2) return { ok: false, error: `${label}: enter at least 2 positive finite weights.` };
  const values: number[] = [];
  for (const t of toks) { const v = Number(t); if (!Number.isFinite(v) || v <= 0) return { ok: false, error: `${label}: invalid weight "${t}".` }; values.push(v); }
  return { ok: true, values };
}
export function parseJeffreysText(raw: string): Result<{ distP: number[]; distQ: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length !== 2) return { ok: false, error: "Enter exactly 2 lines: P on line 1, Q on line 2." };
  const p = parsePos(lines[0], "P"); if (!p.ok) return p;
  const q = parsePos(lines[1], "Q"); if (!q.ok) return q;
  if (p.values.length !== q.values.length) return { ok: false, error: "P and Q must have equal length." };
  return { ok: true, distP: p.values, distQ: q.values };
}
export function computeJeffreysDivergence(input: { distP: number[]; distQ: number[] }): Result<{
  psiNats: number; psiBits: number; driftTier: string; topBinIndex: number; tableData: TableData;
}> {
  const { distP, distQ } = input ?? {};
  if (!Array.isArray(distP) || !Array.isArray(distQ) || distP.length < 2 || distP.length !== distQ.length || distP.some((v) => !Number.isFinite(v) || v <= 0) || distQ.some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Provide two equal-length arrays (>=2) of strictly positive finite weights." };
  }
  const mp = distP.reduce((m, v) => Math.max(m, v), 0), mq = distQ.reduce((m, v) => Math.max(m, v), 0);
  const sp = distP.reduce((s, v) => s + v / mp, 0), sq = distQ.reduce((s, v) => s + v / mq, 0);
  let psiNats = 0, topVal = -1, topBinIndex = 1;
  for (let i = 0; i < distP.length; i++) {
    const p = distP[i] / mp / sp, q = distQ[i] / mq / sq;
    const c = (p - q) * Math.log(p / q);
    psiNats += c;
    if (c > topVal) { topVal = c; topBinIndex = i + 1; }
  }
  psiNats = Math.max(0, psiNats);
  const psiBits = psiNats / Math.LN2;
  const driftTier = psiNats < 0.10 ? "Stable (<0.10)" : psiNats < 0.25 ? "Moderate Shift (0.10-0.25)" : "Major Shift (>=0.25)";
  return finiteOk({ ok: true, psiNats, psiBits, driftTier, topBinIndex, tableData: {
    columns: ["Jeffreys / PSI Metric", "Value", "Notes"],
    rows: [
      ["PSI / J (nats / bits)", `${psiNats.toFixed(4)} / ${psiBits.toFixed(4)}`, `Bins=${distP.length}`],
      ["Drift Tier", driftTier, "Standard PSI thresholds"],
      ["Top Contributing Bin", `Bin ${topBinIndex}`, `Δ=${topVal.toFixed(4)}`],
    ],
  }});
}
