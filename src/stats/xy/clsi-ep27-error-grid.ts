// CLSI EP27 / Consensus glucose error grid & ISO 15197:2013 accuracy (Roadmap S2-306).
import type { TableData } from "../../store/types";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export interface Ep27Pair {
  ref: number;
  test: number;
}

export type ErrorGridZone = "A" | "B" | "C" | "D" | "E";

export function parseEp27PairsText(raw: string): Result<{ pairs: Ep27Pair[] }> {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 5) {
    return { ok: false, error: "Enter at least 5 paired glucose values (reference, test mg/dL)." };
  }
  const pairs: Ep27Pair[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[\t,;]+|\s+/).filter(Boolean);
    if (parts.length !== 2) {
      return { ok: false, error: `Row ${i + 1}: expected exactly 2 finite numbers (reference test).` };
    }
    const ref = Number(parts[0]);
    const test = Number(parts[1]);
    if (!Number.isFinite(ref) || !Number.isFinite(test) || ref <= 0 || test < 0) {
      return { ok: false, error: `Row ${i + 1}: require reference > 0 and test >= 0 mg/dL.` };
    }
    pairs.push({ ref, test });
  }
  return finiteOk({ ok: true, pairs });
}

function classifyZone(ref: number, test: number): ErrorGridZone {
  if (Math.abs(test - ref) <= 0.2 * ref || (ref < 70 && test < 70)) return "A";
  if ((ref <= 70 && test >= 180) || (ref >= 180 && test <= 70)) return "E";
  if ((ref < 70 && test >= 70 && test < 180) || (ref >= 240 && test >= 70 && test <= 180)) return "D";
  if ((ref >= 70 && ref <= 290 && test >= ref + 110) || (ref >= 130 && ref <= 180 && test < 1.4 * ref - 182)) {
    return "C";
  }
  return "B";
}

export interface ClsiEp27Result {
  n: number;
  counts: Record<ErrorGridZone, number>;
  pctA: number;
  pctAB: number;
  isoPassCount: number;
  isoPassPct: number;
  tableData: TableData;
}

export function computeClsiEp27ErrorGrid(input: {
  pairs: Ep27Pair[];
}): Result<ClsiEp27Result> {
  const pairs = input?.pairs;
  if (!Array.isArray(pairs) || pairs.length < 5) {
    return { ok: false, error: "Provide at least 5 paired glucose measurements (mg/dL)." };
  }
  const counts: Record<ErrorGridZone, number> = { A: 0, B: 0, C: 0, D: 0, E: 0 };
  let isoPassCount = 0;
  for (let i = 0; i < pairs.length; i++) {
    const p = pairs[i];
    if (!p || !Number.isFinite(p.ref) || !Number.isFinite(p.test) || p.ref <= 0 || p.test < 0) {
      return { ok: false, error: `Pair ${i + 1}: require reference > 0 and test >= 0 mg/dL.` };
    }
    counts[classifyZone(p.ref, p.test)]++;
    const tol = p.ref < 100 ? 15 : 0.15 * p.ref;
    if (Math.abs(p.test - p.ref) <= tol) isoPassCount++;
  }
  const n = pairs.length;
  const pctA = (counts.A / n) * 100;
  const pctAB = ((counts.A + counts.B) / n) * 100;
  const isoPassPct = (isoPassCount / n) * 100;

  const tableData: TableData = {
    columns: ["CLSI EP27 Error Grid Zone", "Count", "Percent"],
    rows: [
      ["Zone A (Clinically Accurate)", String(counts.A), `${pctA.toFixed(1)}%`],
      ["Zone B (Benign Deviation)", String(counts.B), `${((counts.B / n) * 100).toFixed(1)}%`],
      ["Zone C / D / E", `${counts.C} / ${counts.D} / ${counts.E}`, `${(((counts.C + counts.D + counts.E) / n) * 100).toFixed(1)}%`],
      ["ISO 15197 (±15 mg/dL or ±15%)", `${isoPassCount} / ${n}`, `${isoPassPct.toFixed(1)}%`],
    ],
  };

  return finiteOk({ ok: true, n, counts, pctA, pctAB, isoPassCount, isoPassPct, tableData });
}
