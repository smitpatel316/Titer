// Distance correlation / covariance (Szekely) for nonlinear dependence,
// with Pearson r for contrast (Roadmap S2-217).
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parsePairedDistanceText(raw: string): Result<{ x: number[]; y: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const x: number[] = [];
  const y: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    const toks = lines[i].split(/[,;\t\s]+/).filter(Boolean);
    if (toks.length === 2 && i === 0 && toks.every((t) => !Number.isFinite(Number(t)) && !/^(nan|inf(inity)?)$/i.test(t))) continue; // header (both cells non-numeric)
    if (toks.length !== 2) return { ok: false, error: `Row ${i + 1} needs 2 columns (x, y).` };
    if (toks.some((t) => /^(nan|inf(inity)?)$/i.test(t) || !Number.isFinite(Number(t)))) {
      return { ok: false, error: `Row ${i + 1} contains an invalid value.` };
    }
    x.push(Number(toks[0]));
    y.push(Number(toks[1]));
  }
  if (x.length < 5) return { ok: false, error: "Provide at least 5 paired (x, y) rows." };
  return { ok: true, x, y };
}

function doubleCentered(values: number[]): number[][] {
  const n = values.length;
  const dist = values.map((a) => values.map((b) => Math.abs(a - b)));
  const rowMean = dist.map((row) => row.reduce((s, v) => s + v, 0) / n);
  const grand = rowMean.reduce((s, v) => s + v, 0) / n;
  return dist.map((row, i) => row.map((v, j) => v - rowMean[i] - rowMean[j] + grand));
}

export interface DistanceCorrelationResult {
  n: number;
  distanceCovariance: number;
  distanceCorrelation: number;
  pearsonR: number;
  tableData: TableData;
}

export function computeDistanceCorrelation(input: { x: number[]; y: number[] }): Result<DistanceCorrelationResult> {
  const { x, y } = input ?? ({} as { x: number[]; y: number[] });
  if (!Array.isArray(x) || !Array.isArray(y) || x.length !== y.length || x.length < 5) {
    return { ok: false, error: "Provide at least 5 paired x and y values." };
  }
  if (x.length > 2000) return { ok: false, error: "Distance matrices are O(n^2); provide at most 2000 pairs." };
  if ([...x, ...y].some((v) => !Number.isFinite(v))) return { ok: false, error: "All values must be finite." };
  const n = x.length;
  // dCor/Pearson are scale-invariant: scale each variable by its max
  // abs so distance products cannot over/underflow (sweep 186).
  const scaleX = Math.max(...x.map((v) => Math.abs(v)));
  const scaleY = Math.max(...y.map((v) => Math.abs(v)));
  const xs = scaleX > 0 ? x.map((v) => v / scaleX) : x;
  const ys = scaleY > 0 ? y.map((v) => v / scaleY) : y;
  const a = doubleCentered(xs);
  const b = doubleCentered(ys);
  let dcov2 = 0;
  let dvarX = 0;
  let dvarY = 0;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      dcov2 += a[i][j] * b[i][j];
      dvarX += a[i][j] * a[i][j];
      dvarY += b[i][j] * b[i][j];
    }
  }
  dcov2 /= n * n;
  dvarX /= n * n;
  dvarY /= n * n;
  if (!(dvarX > 0) || !(dvarY > 0)) return { ok: false, error: "Distance variance is zero; one variable is constant." };
  const distanceCorrelation = Math.sqrt(Math.max(0, dcov2) / Math.sqrt(dvarX * dvarY));
  const distanceCovariance = Math.sqrt(Math.max(0, dcov2)) * Math.sqrt(scaleX) * Math.sqrt(scaleY);

  const mx = xs.reduce((s, v) => s + v, 0) / n;
  const my = ys.reduce((s, v) => s + v, 0) / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my);
    sxx += (xs[i] - mx) ** 2;
    syy += (ys[i] - my) ** 2;
  }
  const pearsonR = sxy / Math.sqrt(sxx * syy);

  const tableData: TableData = {
    columns: ["Distance correlation", "Value"],
    rows: [
      ["Pairs (n)", String(n)],
      ["Distance correlation (dCor)", distanceCorrelation.toFixed(4)],
      ["Distance covariance (dCov)", distanceCovariance.toFixed(4)],
      ["Pearson r (linear contrast)", pearsonR.toFixed(4)],
    ],
  };
  return { ok: true, n, distanceCovariance, distanceCorrelation, pearsonR, tableData };
}
