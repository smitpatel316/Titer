// Rao's quadratic entropy Q = sum_{i,j} d_{ij} p_i p_j (Roadmap S2-413).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseRaoText(raw: string): Result<{ abundances: number[]; distances?: number[][] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return { ok: false, error: "Enter abundances on line 1 (and optional SxS distance matrix lines)." };
  const abundances = lines[0].split(/[\s,;]+/).filter(Boolean).map(Number);
  if (abundances.length < 2 || abundances.some((v) => !Number.isFinite(v) || v < 0) || abundances.every((v) => v === 0)) {
    return { ok: false, error: "Line 1 needs >=2 non-negative finite abundances (at least one > 0)." };
  }
  if (lines.length === 1) return { ok: true, abundances };
  if (lines.length !== abundances.length + 1) {
    return { ok: false, error: "Optional distance matrix must have exactly S rows after line 1." };
  }
  const distances = lines.slice(1).map((l) => l.split(/[\s,;]+/).filter(Boolean).map(Number));
  if (distances.some((r) => r.length !== abundances.length || r.some((v) => !Number.isFinite(v) || v < 0))) {
    return { ok: false, error: "Each distance row must have S non-negative finite entries." };
  }
  return { ok: true, abundances, distances };
}

export function computeRaoQ(input: { abundances: number[]; distances?: number[][] }): Result<{
  raoQ: number; giniSimpson: number; nSpecies: number; tableData: TableData;
}> {
  const ab = input?.abundances;
  if (!Array.isArray(ab) || ab.length < 2 || ab.length > 200) {
    return { ok: false, error: "Provide 2 to 200 non-negative finite abundances." };
  }
  if (ab.some((v) => !Number.isFinite(v) || v < 0)) return { ok: false, error: "All abundances must be finite and >= 0." };
  let maxAbs = 0;
  for (const v of ab) if (v > maxAbs) maxAbs = v;
  if (maxAbs <= 0) return { ok: false, error: "At least one abundance must be > 0." };
  const scaled = ab.map((v) => v / maxAbs);
  const sum = scaled.reduce((s, v) => s + v, 0);
  const p = scaled.map((v) => v / sum);
  const s = p.length;
  const dist = input?.distances;
  if (dist !== undefined) {
    if (!Array.isArray(dist) || dist.length !== s || dist.some((r) => !Array.isArray(r) || r.length !== s || r.some((v) => !Number.isFinite(v) || v < 0))) {
      return { ok: false, error: "Distance matrix must be SxS non-negative finite values." };
    }
    for (let i = 0; i < s; i++) {
      // Sweep197: d_ii is 0 by definition; a nonzero diagonal silently
      // inflated Q (self-distance counted as diversity).
      if (dist[i][i] > 1e-12) {
        return { ok: false, error: "Distance matrix diagonal must be 0 (d_ii = 0)." };
      }
      for (let j = i + 1; j < s; j++) {
        if (Math.abs(dist[i][j] - dist[j][i]) > 1e-6 * Math.max(1, Math.abs(dist[i][j]), Math.abs(dist[j][i]))) {
          return { ok: false, error: "Distance matrix must be symmetric." };
        }
      }
    }
  }
  let raoQ = 0;
  let giniSimpson = 0;
  for (let i = 0; i < s; i++) {
    giniSimpson += p[i] * (1 - p[i]);
    for (let j = 0; j < s; j++) {
      const dij = dist ? dist[i][j] : (i === j ? 0 : 1);
      raoQ += dij * p[i] * p[j];
    }
  }
  return finiteOk({
    ok: true, raoQ, giniSimpson, nSpecies: s,
    tableData: {
      columns: ["Rao Quadratic Entropy", "Value", "Notes"],
      rows: [
        ["Rao Q", raoQ.toFixed(4), dist ? "Custom symmetric distance matrix" : "Unit off-diagonal (equals Gini-Simpson)"],
        ["Gini-Simpson (1-D)", giniSimpson.toFixed(4), "sum p_i (1 - p_i)"],
        ["Species (S)", String(s), "Scale-normalized abundances"],
      ],
    },
  });
}
