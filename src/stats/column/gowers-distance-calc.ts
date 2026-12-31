// Gower range-normalized dissimilarity across quantitative features (Roadmap S2-422).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseGowerText(raw: string): Result<{ groupA: number[]; groupB: number[]; ranges: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length !== 3) return { ok: false, error: "Enter 3 lines: vector A, vector B, and feature ranges." };
  const a = lines[0].split(/[\s,;]+/).filter(Boolean).map(Number);
  const b = lines[1].split(/[\s,;]+/).filter(Boolean).map(Number);
  const r = lines[2].split(/[\s,;]+/).filter(Boolean).map(Number);
  if (a.length < 1 || a.length !== b.length || a.length !== r.length) {
    return { ok: false, error: "All 3 lines must have equal length >= 1." };
  }
  return { ok: true, groupA: a, groupB: b, ranges: r };
}

export function computeGowerDist(input: { groupA: number[]; groupB: number[]; ranges: number[] }): Result<{
  gowerDist: number; gowerSim: number; nFeatures: number; tableData: TableData;
}> {
  const a = input?.groupA; const b = input?.groupB; const r = input?.ranges;
  if (!Array.isArray(a) || !Array.isArray(b) || !Array.isArray(r) || a.length < 1 || a.length !== b.length || a.length !== r.length) {
    return { ok: false, error: "Provide equal-length arrays groupA, groupB, and ranges." };
  }
  if ([...a, ...b, ...r].some((v) => !Number.isFinite(v))) return { ok: false, error: "All values must be finite." };
  if (r.some((v) => v <= 0)) return { ok: false, error: "All feature ranges must be > 0." };
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const diff = Math.abs(a[i] - b[i]);
    // Sweep197: a[i]-b[i] can overflow to Infinity (e.g. 1e308 vs
    // -1e308 with range 1e308); Infinity > Infinity*(1+eps) is false,
    // so the range check was bypassed and dist clamped to 1.
    if (!Number.isFinite(diff) || diff > r[i] * (1 + 1e-12)) return { ok: false, error: "Feature range must be >= |a_i - b_i|." };
    sum += Math.min(1, diff / r[i]);
  }
  const gowerDist = sum / a.length;
  const gowerSim = 1 - gowerDist;
  return finiteOk({
    ok: true, gowerDist, gowerSim, nFeatures: a.length,
    tableData: {
      columns: ["Gower Metric", "Value", "Notes"],
      rows: [
        ["Gower dissimilarity", gowerDist.toFixed(4), "mean(|a_i - b_i| / r_i)"],
        ["Gower similarity", gowerSim.toFixed(4), "1 - Gower dissimilarity"],
        ["Features", String(a.length), "Range-normalized [0, 1]"],
      ],
    },
  });
}
