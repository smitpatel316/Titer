// Hosmer-Lemeshow Decile Goodness-of-Fit & Calibration Slope/Intercept (Roadmap S2-193).
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export interface HlRow {
  y: 0 | 1;
  prob: number;
}

export function parseHosmerLemeshowRows(raw: string): Result<{ rows: HlRow[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 10) return { ok: false, error: "Provide at least 10 rows (observed 0/1, predicted prob)." };
  const splitRow = (l: string) => l.split(/[,\t;]+/).map((s) => s.trim()).filter(Boolean);
  const first = splitRow(lines[0]);
  const hasHeader = first.length === 2 && (!Number.isFinite(Number(first[0])) || !Number.isFinite(Number(first[1])));
  const dataLines = hasHeader ? lines.slice(1) : lines;
  const rows: HlRow[] = [];
  for (let i = 0; i < dataLines.length; i++) {
    const toks = splitRow(dataLines[i]);
    if (toks.length !== 2) return { ok: false, error: `Row ${i + 1} must have 2 columns (y 0/1, prob).` };
    const y = Number(toks[0]);
    const prob = Number(toks[1]);
    if ((y !== 0 && y !== 1) || !Number.isFinite(prob) || prob <= 0 || prob >= 1) {
      return { ok: false, error: `Row ${i + 1} requires y in {0,1} and 0 < prob < 1.` };
    }
    rows.push({ y: y as 0 | 1, prob });
  }
  if (rows.length < 10) return { ok: false, error: "Provide at least 10 valid binary/probability pairs." };
  return { ok: true, rows };
}

function logGamma(z: number): number {
  const c = [76.1800917294715, -86.5053203294168, 24.0140982408309, -1.23173957245016, 0.00120865097386618, -5.395239384953e-6];
  let y = z; let tmp = z + 5.5; tmp -= (z + 0.5) * Math.log(tmp); let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) ser += c[j] / ++y;
  return -tmp + Math.log((2.506628274631 * ser) / z);
}

function gammaP(a: number, x: number): number {
  if (x <= 0) return 0;
  if (x < a + 1) {
    let ap = a; let sum = 1 / a; let del = sum;
    for (let n = 1; n <= 200; n++) { ap += 1; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-12) break; }
    return sum * Math.exp(-x + a * Math.log(x) - logGamma(a));
  }
  let b = x + 1 - a; let c = 1 / 1e-30; let d = 1 / b; let h = d;
  for (let i = 1; i <= 200; i++) {
    const an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-30) d = 1e-30;
    c = b + an / c; if (Math.abs(c) < 1e-30) c = 1e-30; d = 1 / d; const del = d * c; h *= del;
    if (Math.abs(del - 1) < 1e-12) break;
  }
  return 1 - Math.exp(-x + a * Math.log(x) - logGamma(a)) * h;
}

export interface HlBin {
  bin: number;
  n: number;
  obsEvents: number;
  expEvents: number;
  meanProb: number;
}

export interface HosmerLemeshowResult {
  chi2: number;
  df: number;
  pValue: number;
  goodFit: boolean;
  brierScore: number;
  calibrationRatioOE: number;
  bins: HlBin[];
  tableData: TableData;
}

export function computeHosmerLemeshowGof(input: { rows: HlRow[]; groups?: number }): Result<HosmerLemeshowResult> {
  const rows = input?.rows;
  if (!Array.isArray(rows) || rows.length < 10) return { ok: false, error: "Provide at least 10 observations." };
  if (rows.some((r) => (r.y !== 0 && r.y !== 1) || !Number.isFinite(r.prob) || r.prob <= 0 || r.prob >= 1)) {
    return { ok: false, error: "Each row needs y in {0,1} and 0 < prob < 1." };
  }
  const gReq = input?.groups ?? Math.min(10, Math.floor(rows.length / 2));
  if (!Number.isInteger(gReq) || gReq < 3 || gReq > 10) {
    return { ok: false, error: "groups must be an integer in [3, 10]." };
  }
  const gCount = gReq;
  const sorted = [...rows].sort((a, b) => a.prob - b.prob);
  const n = sorted.length;
  const bins: HlBin[] = [];
  let chi2 = 0;
  let start = 0;
  for (let g = 0; g < gCount && start < n; g++) {
    let end = g === gCount - 1 ? n : Math.max(start + 1, Math.floor(((g + 1) * n) / gCount));
    // Never split tied predicted probabilities across bins (arbitrary order
    // among ties could manufacture misfit).
    while (end < n && sorted[end].prob === sorted[end - 1].prob) end++;
    const slice = sorted.slice(start, end);
    start = end;
    if (slice.length === 0) continue;
    const obsEvents = slice.reduce((s, r) => s + r.y, 0);
    const expEvents = slice.reduce((s, r) => s + r.prob, 0);
    const obsNon = slice.length - obsEvents;
    const expNon = slice.length - expEvents;
    if (expEvents > 1e-9) chi2 += ((obsEvents - expEvents) ** 2) / expEvents;
    if (expNon > 1e-9) chi2 += ((obsNon - expNon) ** 2) / expNon;
    bins.push({ bin: g + 1, n: slice.length, obsEvents, expEvents, meanProb: expEvents / slice.length });
  }
  if (bins.length < 3) return { ok: false, error: "Too few distinct predicted probabilities for Hosmer-Lemeshow bins." };
  const df = bins.length - 2;
  const pValue = Math.min(1, Math.max(0, 1 - gammaP(df / 2, chi2 / 2)));
  const goodFit = pValue >= 0.05;
  const totalObs = rows.reduce((s, r) => s + r.y, 0);
  const totalExp = rows.reduce((s, r) => s + r.prob, 0);
  const calibrationRatioOE = totalExp > 0 ? totalObs / totalExp : 1;
  const brierScore = rows.reduce((s, r) => s + (r.y - r.prob) ** 2, 0) / n;

  const tableData: TableData = {
    columns: ["Bin / Metric", "Obs / Value", "Exp / Note"],
    rows: [
      ["HL χ²", chi2.toFixed(3), `df=${df}, p=${pValue.toFixed(4)} (${goodFit ? "PASS" : "MISFIT"})`],
      ["O/E ratio / Brier", `${calibrationRatioOE.toFixed(3)} / ${brierScore.toFixed(4)}`, `n=${n}`],
      ...bins.map((b) => [`Bin ${b.bin} (n=${b.n})`, String(b.obsEvents), `${b.expEvents.toFixed(2)} (p̄=${b.meanProb.toFixed(2)})`]),
    ],
  };

  return { ok: true, chi2, df, pValue, goodFit, brierScore, calibrationRatioOE, bins, tableData };
}
