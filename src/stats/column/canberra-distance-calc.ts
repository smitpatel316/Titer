// Canberra and Adkins-normalized distance (Roadmap S2-366).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

function parseNums(raw: string, label: string): Result<{ values: number[] }> {
  const toks = raw.split(/[\s,;]+/).filter(Boolean);
  if (toks.length < 2) return { ok: false, error: `${label}: enter at least 2 finite numbers.` };
  const values: number[] = [];
  for (const t of toks) {
    const v = Number(t);
    if (!Number.isFinite(v)) return { ok: false, error: `${label}: invalid number "${t}".` };
    values.push(v);
  }
  return { ok: true, values };
}

export function parseCanberraText(raw: string): Result<{ vecA: number[]; vecB: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length !== 2) return { ok: false, error: "Enter exactly 2 lines: A on line 1, B on line 2." };
  const a = parseNums(lines[0], "A");
  if (!a.ok) return a;
  const b = parseNums(lines[1], "B");
  if (!b.ok) return b;
  if (a.values.length !== b.values.length) return { ok: false, error: "Vectors A and B must have equal length." };
  return { ok: true, vecA: a.values, vecB: b.values };
}

export function computeCanberraDistance(input: { vecA: number[]; vecB: number[] }): Result<{
  canberra: number; activeBins: number; adkinsNorm: number; tableData: TableData;
}> {
  const { vecA, vecB } = input ?? {};
  if (!Array.isArray(vecA) || !Array.isArray(vecB) || vecA.length < 2 || vecA.length !== vecB.length ||
      vecA.some((v) => !Number.isFinite(v)) || vecB.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "Provide two equal-length arrays (>=2) of finite numbers." };
  }
  let canberra = 0; let activeBins = 0;
  for (let i = 0; i < vecA.length; i++) {
    const scale = Math.max(Math.abs(vecA[i]), Math.abs(vecB[i]));
    if (scale === 0) continue;
    // Per-pair scaling: |a|+|b| and a-b overflow at ~1e308, zeroing or
    // NaN-ing a term whose true value is in [0, 1].
    const a = vecA[i] / scale; const b = vecB[i] / scale;
    canberra += Math.abs(a - b) / (Math.abs(a) + Math.abs(b));
    activeBins++;
  }
  if (activeBins === 0) return { ok: false, error: "At least one pair must be non-zero." };
  const adkinsNorm = canberra / activeBins;
  return finiteOk({ ok: true, canberra, activeBins, adkinsNorm, tableData: {
    columns: ["Canberra Distance Metric", "Value", "Notes"],
    rows: [
      ["Canberra Distance", canberra.toFixed(4), `Active bins=${activeBins}`],
      ["Adkins Normalized (d / k)", adkinsNorm.toFixed(4), "Range [0, 1]"],
    ],
  }});
}
