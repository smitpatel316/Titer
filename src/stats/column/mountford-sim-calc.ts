// Mountford (1962) similarity index solved numerically from exp(Ia)+exp(Ib)=1+exp(I(a+b-j)) (Roadmap S2-418).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseMountfordText(raw: string): Result<{ a: number; b: number; j: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 3) return { ok: false, error: "Enter 3 integers: a (site A), b (site B), j (shared)." };
  const [a, b, j] = tokens.map(Number);
  if (![a, b, j].every((v) => Number.isInteger(v))) return { ok: false, error: "a, b, j must be integers." };
  return { ok: true, a, b, j };
}

function logSumExp(x: number, y: number): number {
  const m = Math.max(x, y);
  return m + Math.log(Math.exp(x - m) + Math.exp(y - m));
}

function mountfordResidual(i: number, a: number, b: number, c: number): number {
  return logSumExp(i * a, i * b) - logSumExp(0, i * c);
}

export function computeMountfordSim(input: { a: number; b: number; j: number }): Result<{
  mountfordI: number; approxI: number; a: number; b: number; j: number; tableData: TableData;
}> {
  const a = input?.a; const b = input?.b; const j = input?.j;
  if (![a, b, j].every((v) => Number.isFinite(v) && Number.isInteger(v)) || a < 1 || b < 1 || a > 1_000_000 || b > 1_000_000 || j < 0 || j > Math.min(a, b)) {
    return { ok: false, error: "Require integers 1 <= a, b <= 1000000 and 0 <= j <= min(a, b)." };
  }
  // Sweep197: when j = min(a, b) one community is a subset of (or
  // identical to) the other; the root tends to ln(2) (vegan vegdist
  // convention: dissimilarity 0), it does not diverge. The equation
  // itself degenerates to the trivial I = 0 there, so return ln(2)
  // explicitly instead of failing to bracket.
  if (j > 0 && j === Math.min(a, b)) {
    const denomSub = 2 * a * b - (a + b) * j;
    const approxSub = denomSub > 0 ? (2 * j) / denomSub : Math.LN2;
    return finiteOk({
      ok: true, mountfordI: Math.LN2, approxI: approxSub, a, b, j,
      tableData: {
        columns: ["Mountford Similarity Metric", "Value", "Notes"],
        rows: [
          ["Mountford I (exact)", Math.LN2.toFixed(6), "Subset/identical communities: I = ln(2)"],
          ["Mountford I (approx)", approxSub.toFixed(6), "2j / (2ab - (a+b)j)"],
          ["Counts (a, b, j)", `${a}, ${b}, ${j}`, "Site A, Site B, Shared"],
        ],
      },
    });
  }
  const denom = 2 * a * b - (a + b) * j;
  const approxI = denom > 0 ? (2 * j) / denom : 0;
  let mountfordI = 0;
  if (j > 0) {
    const c = a + b - j;
    let lo = 1e-12;
    let hi = Math.max(1e-6, approxI > 0 ? approxI * 2 : 1);
    let guard = 0;
    while (mountfordResidual(hi, a, b, c) > 0 && guard < 120) {
      hi *= 2;
      guard++;
    }
    if (mountfordResidual(hi, a, b, c) > 0) {
      return { ok: false, error: "Failed to bracket Mountford root." };
    }
    for (let k = 0; k < 80; k++) {
      const mid = 0.5 * (lo + hi);
      if (mountfordResidual(mid, a, b, c) > 0) lo = mid;
      else hi = mid;
    }
    mountfordI = 0.5 * (lo + hi);
  }
  return finiteOk({
    ok: true, mountfordI, approxI, a, b, j,
    tableData: {
      columns: ["Mountford Similarity Metric", "Value", "Notes"],
      rows: [
        ["Mountford I (exact)", mountfordI.toFixed(6), "Root of exp(Ia)+exp(Ib)=1+exp(I(a+b-j))"],
        ["Mountford I (approx)", approxI.toFixed(6), "2j / (2ab - (a+b)j)"],
        ["Counts (a, b, j)", `${a}, ${b}, ${j}`, "Site A, Site B, Shared"],
      ],
    },
  });
}
