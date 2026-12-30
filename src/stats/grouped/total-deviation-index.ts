// Total deviation index and coverage probability for method agreement
// (Lin et al.): TDI_p is the p-th quantile of |differences|; CP(delta)
// is P(|difference| <= delta) with a Wilson CI (Roadmap S2-227).
import type { TableData } from "../../store/types";
import { normalQuantile } from "../distributions";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parsePairedDeltaText(raw: string): Result<{ x: number[]; y: number[]; delta?: number }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const x: number[] = [];
  const y: number[] = [];
  let delta: number | undefined;
  let headerSeen = false;
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,;\t\s]+/).filter(Boolean);
    if (i === 0 && /^delta$/i.test(parts[0] ?? "")) {
      if (parts.length !== 2 || !Number.isFinite(Number(parts[1])) || /^[+-]?(nan|inf)/i.test(parts[1])) {
        return { ok: false, error: "Delta row must be: delta, <non-negative number>." };
      }
      delta = Number(parts[1]);
      continue;
    }
    if (parts.length !== 2) return { ok: false, error: `Row ${i + 1} must be: method A, method B.` };
    if (parts.some((t) => /^[+-]?(nan|inf(inity)?)$/i.test(t) || !Number.isFinite(Number(t)))) {
      // Only an explicit a,b header may be skipped (before or after the
      // delta row); a corrupt first data row must fail loudly.
      if (!headerSeen && x.length === 0 && /^a$/i.test(parts[0]) && /^b$/i.test(parts[1])) {
        headerSeen = true;
        continue;
      }
      return { ok: false, error: `Row ${i + 1} contains an invalid value.` };
    }
    x.push(Number(parts[0]));
    y.push(Number(parts[1]));
  }
  if (x.length < 5) return { ok: false, error: "Provide at least 5 paired rows." };
  return { ok: true, x, y, delta };
}

function nearestRank(sorted: number[], p: number): number {
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
  return sorted[idx];
}

export interface TdiResult {
  n: number;
  bias: number;
  sdDiff: number;
  tdi90: number;
  tdi95: number;
  delta: number;
  coverage: number;
  coverageLo: number;
  coverageHi: number;
  tableData: TableData;
}

export function computeTotalDeviationIndex(input: { x: number[]; y: number[]; delta?: number }): Result<TdiResult> {
  const { x, y } = input ?? ({} as never);
  if (!Array.isArray(x) || !Array.isArray(y) || x.length !== y.length || x.length < 5) {
    return { ok: false, error: "Provide equal-length paired arrays with at least 5 pairs." };
  }
  if (x.length > 50000) return { ok: false, error: "At most 50000 pairs are supported." };
  if ([...x, ...y].some((v) => !Number.isFinite(v))) return { ok: false, error: "All values must be finite." };
  const diffs = y.map((yi, i) => yi - x[i]);
  if (diffs.some((v) => !Number.isFinite(v))) return { ok: false, error: "Differences overflow; check input magnitudes." };
  const n = diffs.length;
  // Power-of-two-scaled differences so the mean/sum of squares cannot
  // overflow when every difference is ~1e308 (bias is representable).
  const dMax = Math.max(...diffs.map((d) => Math.abs(d)));
  const dScale = dMax > 0 ? Math.pow(2, Math.floor(Math.log2(dMax))) : 1;
  const ds = diffs.map((d) => d / dScale);
  const biasScaled = ds.reduce((a, b) => a + b, 0) / n;
  const bias = biasScaled * dScale;
  const sdDiff = dScale * Math.sqrt(ds.reduce((a, d) => a + (d - biasScaled) ** 2, 0) / (n - 1));
  const absSorted = diffs.map((d) => Math.abs(d)).sort((a, b) => a - b);
  const tdi90 = nearestRank(absSorted, 0.9);
  const tdi95 = nearestRank(absSorted, 0.95);
  const delta = input?.delta ?? tdi90;
  // Delta 0 is meaningful (exact agreement); it is also the default when
  // TDI90 is 0, which must not error on identical/near-identical methods.
  if (!Number.isFinite(delta) || delta < 0) return { ok: false, error: "Delta must be non-negative." };
  const within = diffs.filter((d) => Math.abs(d) <= delta).length;
  const coverage = within / n;
  const z = normalQuantile(0.975);
  const denom = 1 + (z * z) / n;
  const centre = (coverage + (z * z) / (2 * n)) / denom;
  const half = (z * Math.sqrt((coverage * (1 - coverage)) / n + (z * z) / (4 * n * n))) / denom;
  const coverageLo = Math.max(0, centre - half);
  const coverageHi = Math.min(1, centre + half);
  if (![bias, sdDiff, tdi90, tdi95, coverage, coverageLo, coverageHi].every(Number.isFinite)) {
    return { ok: false, error: "Result is not finite; check input magnitudes." };
  }
  const tableData: TableData = {
    columns: ["Total deviation index", "Value"],
    rows: [
      ["Pairs", String(n)],
      ["Mean bias (B-A)", bias.toPrecision(5)],
      ["SD of differences", sdDiff.toPrecision(5)],
      ["TDI 90% / 95%", `${tdi90.toPrecision(5)} / ${tdi95.toPrecision(5)}`],
      [`Coverage P(|diff| <= ${delta})`, `${coverage.toPrecision(4)} (95% Wilson CI ${coverageLo.toPrecision(4)} to ${coverageHi.toPrecision(4)})`],
    ],
  };
  return { ok: true, n, bias, sdDiff, tdi90, tdi95, delta, coverage, coverageLo, coverageHi, tableData };
}
