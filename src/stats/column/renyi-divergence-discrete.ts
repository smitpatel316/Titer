// Renyi divergence D_alpha(P||Q) for discrete distributions (Roadmap S2-361).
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

export function parseRenyiDivText(raw: string): Result<{ distP: number[]; distQ: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length !== 2) return { ok: false, error: "Enter exactly 2 lines: P on line 1, Q on line 2." };
  const p = parsePos(lines[0], "P");
  if (!p.ok) return p;
  const q = parsePos(lines[1], "Q");
  if (!q.ok) return q;
  if (p.values.length !== q.values.length) return { ok: false, error: "P and Q must have equal length." };
  return { ok: true, distP: p.values, distQ: q.values };
}

export function computeRenyiDivergenceDiscrete(input: { distP: number[]; distQ: number[]; alpha?: number }): Result<{
  dAlphaNats: number; bhattacharyyaDiv: number; maxDivergence: number; tableData: TableData;
}> {
  const { distP, distQ } = input ?? {};
  const alpha = input?.alpha ?? 2;
  if (!Array.isArray(distP) || !Array.isArray(distQ) || distP.length < 2 || distP.length !== distQ.length ||
      distP.some((v) => !Number.isFinite(v) || v <= 0) || distQ.some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Provide two equal-length arrays (>=2) of strictly positive finite weights." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0) return { ok: false, error: "Order alpha must be finite and > 0." };
  const mp = distP.reduce((m, v) => Math.max(m, v), 0);
  const mq = distQ.reduce((m, v) => Math.max(m, v), 0);
  const sp = distP.reduce((s, v) => s + v / mp, 0);
  const sq = distQ.reduce((s, v) => s + v / mq, 0);
  let bc = 0;
  let maxRatio = 0;
  let dAlphaNats = 0;
  for (let i = 0; i < distP.length; i++) {
    const p = distP[i] / mp / sp; const q = distQ[i] / mq / sq;
    bc += Math.sqrt(p * q);
    if (p / q > maxRatio) maxRatio = p / q;
  }
  if (Math.abs(alpha - 1) < 1e-6) {
    for (let i = 0; i < distP.length; i++) {
      const p = distP[i] / mp / sp; const q = distQ[i] / mq / sq;
      dAlphaNats += p * Math.log(p / q);
    }
  } else {
    let s = 0;
    for (let i = 0; i < distP.length; i++) {
      const p = distP[i] / mp / sp; const q = distQ[i] / mq / sq;
      s += Math.pow(p, alpha) * Math.pow(q, 1 - alpha);
    }
    dAlphaNats = Math.log(s) / (alpha - 1);
  }
  dAlphaNats = Math.max(0, dAlphaNats);
  const bhattacharyyaDiv = Math.max(0, -Math.log(Math.min(1, bc)));
  const maxDivergence = Math.max(0, Math.log(maxRatio));
  return finiteOk({ ok: true, dAlphaNats, bhattacharyyaDiv, maxDivergence, tableData: {
    columns: ["Renyi Divergence Metric", "Value", "Notes"],
    rows: [
      [`D_${alpha}(P‖Q) (nats)`, dAlphaNats.toFixed(4), `Bins=${distP.length}`],
      ["Bhattacharyya Distance", bhattacharyyaDiv.toFixed(4), "−ln(BC) = ½ D_0.5"],
      ["Max Divergence D_∞", maxDivergence.toFixed(4), "ln(max p/q)"],
    ],
  }});
}
