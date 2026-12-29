// Huber and Tukey biweight M-estimates of location with MAD scale
// (Roadmap S2-224).
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseValueListText(raw: string): Result<{ values: number[] }> {
  const toks = raw.split(/[,;\t\s]+/).filter(Boolean);
  if (toks.length < 5) return { ok: false, error: "Provide at least 5 values." };
  const values: number[] = [];
  for (const t of toks) {
    if (/^[+-]?(nan|inf(inity)?)$/i.test(t) || !Number.isFinite(Number(t))) {
      return { ok: false, error: `Invalid value "${t}".` };
    }
    values.push(Number(t));
  }
  return { ok: true, values };
}

function median(sorted: number[]): number {
  const m = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[m] : sorted[m - 1] / 2 + sorted[m] / 2;
}

export interface RobustLocationResult {
  n: number;
  mean: number;
  median: number;
  mad: number;
  huber: number;
  biweight: number;
  tableData: TableData;
}

export function computeRobustLocation(input: { values: number[] }): Result<RobustLocationResult> {
  const values = input?.values;
  if (!Array.isArray(values) || values.length < 5) return { ok: false, error: "Provide at least 5 values." };
  if (values.length > 50000) return { ok: false, error: "At most 50000 values are supported." };
  if (values.some((v) => !Number.isFinite(v))) return { ok: false, error: "All values must be finite." };
  const n = values.length;
  // Work in units of max|value| so differences/sums cannot overflow.
  const scale = Math.max(...values.map((v) => Math.abs(v)));
  if (scale === 0) {
    const tableData: TableData = { columns: ["Robust location", "Value"],
      rows: [["N", String(n)], ["Mean", "0"], ["Median", "0"], ["MAD (scaled)", "0"], ["Huber M-estimate (c=1.345)", "0"], ["Biweight M-estimate (c=4.685)", "0"]] };
    return { ok: true, n, mean: 0, median: 0, mad: 0, huber: 0, biweight: 0, tableData };
  }
  const z = values.map((v) => v / scale);
  const sorted = [...z].sort((a, b) => a - b);
  const med = median(sorted);
  const madZ = 1.4826 * median(z.map((v) => Math.abs(v - med)).sort((a, b) => a - b));
  if (!(madZ > 0)) {
    return { ok: false, error: "MAD is zero (over half the values are tied at the median); M-estimates are undefined." };
  }
  const meanZ = z.reduce((a, b) => a + b, 0) / n;
  const mEstimate = (psi: (u: number) => number, c: number): number => {
    let mu = med;
    for (let iter = 0; iter < 100; iter++) {
      let num = 0;
      let den = 0;
      for (const v of z) {
        const u = (v - mu) / (c * madZ);
        const w = Math.abs(u) < 1e-12 ? 1 : psi(u) / u;
        num += w * v;
        den += w;
      }
      if (!(den > 0)) return mu;
      const next = num / den;
      if (Math.abs(next - mu) < 1e-12) { mu = next; break; }
      mu = next;
    }
    return mu;
  };
  const huberZ = mEstimate((u) => Math.max(-1, Math.min(1, u)), 1.345);
  const biweightZ = mEstimate((u) => (Math.abs(u) >= 1 ? 0 : u * (1 - u * u) ** 2), 4.685);
  const mean = meanZ * scale;
  const medOut = med * scale;
  const mad = madZ * scale;
  const huber = huberZ * scale;
  const biweight = biweightZ * scale;
  if (![mean, medOut, mad, huber, biweight].every(Number.isFinite)) {
    return { ok: false, error: "Result is not finite; check input magnitudes." };
  }
  const tableData: TableData = {
    columns: ["Robust location", "Value"],
    rows: [
      ["N", String(n)],
      ["Mean", mean.toPrecision(6)],
      ["Median", medOut.toPrecision(6)],
      ["MAD (scaled)", mad.toPrecision(6)],
      ["Huber M-estimate (c=1.345)", huber.toPrecision(6)],
      ["Biweight M-estimate (c=4.685)", biweight.toPrecision(6)],
    ],
  };
  return { ok: true, n, mean, median: medOut, mad, huber, biweight, tableData };
}
