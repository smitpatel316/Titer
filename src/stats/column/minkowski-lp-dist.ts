// Overflow-safe Minkowski L_p distance alongside L_1, L_2, and L_inf limits (Roadmap S2-507).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parseMinkowskiPairsText(raw: string): Result<{ x: number[]; y: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 1) return { ok: false, error: "Enter at least 1 coordinate pair: x y (one dimension per line)." };
  if (lines.length > 5000) return { ok: false, error: "At most 5000 dimensions supported." };
  const x: number[] = [];
  const y: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    const cols = lines[i].split(/[\s,;]+/).filter(Boolean);
    if (cols.length !== 2) return { ok: false, error: `Row ${i + 1} must have 2 numbers: x y.` };
    const a = strictNum(cols[0]);
    const b = strictNum(cols[1]);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return { ok: false, error: `Row ${i + 1} contains a non-finite value.` };
    x.push(a);
    y.push(b);
  }
  return { ok: true, x, y };
}

export interface MinkowskiLpInput {
  x: number[];
  y: number[];
  p: number;
}

export interface MinkowskiLpResult {
  dimensions: number;
  p: number;
  minkowskiDist: number | null;
  manhattanL1: number | null;
  euclideanL2: number | null;
  chebyshevLinf: number | null;
  ratioToL2: number | null;
  tableData: TableData;
}

export function computeMinkowskiLp(input: MinkowskiLpInput): Result<MinkowskiLpResult> {
  const { x, y, p } = input;
  if (!Array.isArray(x) || !Array.isArray(y) || x.length < 1 || x.length !== y.length || x.length > 5000) {
    return { ok: false, error: "x and y must be equal-length numeric vectors of length 1 to 5000." };
  }
  if (!Number.isFinite(p) || p < 1 || p > 100) {
    return { ok: false, error: "Order p must be finite and in [1, 100] (metric norm requires p >= 1)." };
  }
  const d = x.length;
  // Sweep210: halved differences so opposite-extreme coordinates do not
  // overflow x - y; norms rescale by 2 at the end.
  const diffs = new Float64Array(d);
  let maxDiff = 0;
  for (let i = 0; i < d; i++) {
    if (!Number.isFinite(x[i]) || !Number.isFinite(y[i])) return { ok: false, error: "All vector coordinates must be finite." };
    const diff = Math.abs(x[i] / 2 - y[i] / 2);
    diffs[i] = diff;
    if (diff > maxDiff) maxDiff = diff;
  }
  if (maxDiff === 0) {
    return finiteOk({
      ok: true,
      dimensions: d,
      p,
      minkowskiDist: 0,
      manhattanL1: 0,
      euclideanL2: 0,
      chebyshevLinf: 0,
      ratioToL2: null,
      tableData: {
        columns: ["Minkowski L_p Metric", "Value", "Notes"],
        rows: [
          ["Dimensions (d) / Order (p)", `${String(d)} / ${p.toFixed(3)}`, "Identical vectors"],
          ["Minkowski L_p", "0.0000", "Zero distance"],
          ["L_1 / L_2 / L_inf", "0 / 0 / 0", "All norms agree at 0"],
        ],
      },
    });
  }

  // Scale every difference by maxDiff to eliminate overflow/underflow for all p in [1, 100]
  let sumP = 0;
  let sum1 = 0;
  let sum2 = 0;
  for (let i = 0; i < d; i++) {
    const u = diffs[i] / maxDiff;
    sum1 += u;
    sum2 += u * u;
    sumP += Math.pow(u, p);
  }
  // Companion norms that exceed the finite range are null, not fatal:
  // x=[0,0], y=[1.7e308,1.7e308], p=100 has finite L_p while L_1/L_2
  // overflow. (diffs are halved, hence the final factor 2.)
  const orNull = (v: number) => (Number.isFinite(v) ? v : null);
  const minkowskiDist = orNull(maxDiff * Math.pow(sumP, 1 / p) * 2);
  const manhattanL1 = orNull(maxDiff * sum1 * 2);
  const euclideanL2 = orNull(maxDiff * Math.sqrt(sum2) * 2);
  const chebyshevLinf = orNull(maxDiff * 2);
  const ratioToL2 = Math.pow(sumP, 1 / p) / Math.sqrt(sum2);
  const fmt = (v: number | null) => (v === null ? "undefined (overflow)" : v.toFixed(6));

  return finiteOk({
    ok: true,
    dimensions: d,
    p,
    minkowskiDist,
    manhattanL1,
    euclideanL2,
    chebyshevLinf,
    ratioToL2,
    tableData: {
      columns: ["Minkowski L_p Metric", "Value", "Notes"],
      rows: [
        ["Dimensions (d) / Order (p)", `${String(d)} / ${p.toFixed(3)}`, "Generalized metric norm (p >= 1)"],
        [`Minkowski L_${p.toFixed(2)}`, fmt(minkowskiDist), "(sum |x_i - y_i|^p)^(1/p)"],
        ["Manhattan (L_1)", fmt(manhattanL1), "p = 1 upper limit"],
        ["Euclidean (L_2)", fmt(euclideanL2), "p = 2 standard geometry"],
        ["Chebyshev (L_inf)", fmt(chebyshevLinf), "p -> infinity lower limit"],
        ["Ratio L_p / L_2", ratioToL2.toFixed(4), "Monotonically decreasing in p"],
      ],
    },
  });
}
