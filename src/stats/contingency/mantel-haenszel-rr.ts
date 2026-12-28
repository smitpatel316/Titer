// Stratified Mantel-Haenszel Pooled Risk Ratio & Risk Difference (Roadmap S2-196).
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export interface Stratum2x2 {
  name?: string;
  a: number;
  b: number;
  c: number;
  d: number;
}

export function parseMantelStrataText(raw: string): Result<{ strata: Stratum2x2[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return { ok: false, error: "Provide at least 2 strata (a, b, c, d per line)." };
  const splitRow = (l: string) => l.split(/[,\t;]+/).map((s) => s.trim()).filter(Boolean);
  const first = splitRow(lines[0]);
  const firstCountStart = first.length === 5 ? 1 : 0;
  const hasHeader = first.length >= 4 && first.slice(firstCountStart, firstCountStart + 4).some((t) => !Number.isFinite(Number(t)));
  const dataLines = hasHeader ? lines.slice(1) : lines;
  const strata: Stratum2x2[] = [];
  for (let i = 0; i < dataLines.length; i++) {
    const toks = splitRow(dataLines[i]);
    if (toks.length !== 4 && toks.length !== 5) {
      return { ok: false, error: `Stratum ${i + 1} needs 4 counts (a,b,c,d) or (name,a,b,c,d).` };
    }
    const offset = toks.length === 5 ? 1 : 0;
    const name = toks.length === 5 ? toks[0] : `Stratum ${i + 1}`;
    if (/^(nan|inf(inity)?)$/i.test(name)) return { ok: false, error: `Invalid stratum label "${name}".` };
    const [a, b, c, d] = toks.slice(offset).map(Number);
    if ([a, b, c, d].some((v) => !Number.isFinite(v) || v < 0)) {
      return { ok: false, error: `Stratum ${i + 1} counts must be finite and >= 0.` };
    }
    strata.push({ name, a, b, c, d });
  }
  if (strata.length < 2) return { ok: false, error: "Provide at least 2 valid 2x2 strata." };
  return { ok: true, strata };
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

export interface MantelHaenszelRrResult {
  kStrata: number;
  rrMh: number;
  rrCiLo: number;
  rrCiHi: number;
  rdMh: number;
  rdCiLo: number;
  rdCiHi: number;
  qHeterogeneity: number;
  qPValue: number;
  i2Pct: number;
  tableData: TableData;
}

const Z_95 = 1.95996398454005;

export function computeMantelHaenszelRr(input: { strata: Stratum2x2[] }): Result<MantelHaenszelRrResult> {
  const strata = input?.strata;
  if (!Array.isArray(strata) || strata.length < 2) return { ok: false, error: "Provide at least 2 strata." };
  let rrNum = 0;
  let rrDen = 0;
  let grVarNum = 0;
  let rdNum = 0;
  let rdW = 0;
  let rdVarSum = 0;

  for (const s of strata) {
    const { a, b, c, d } = s;
    if ([a, b, c, d].some((v) => !Number.isInteger(v) || v < 0)) return { ok: false, error: "All cell counts must be non-negative integers." };
    const n1 = a + b;
    const n0 = c + d;
    const n = n1 + n0;
    if (n1 <= 0 || n0 <= 0) return { ok: false, error: "Each stratum needs positive exposed and unexposed totals." };
    const m1 = a + c;
    rrNum += (a * n0) / n;
    rrDen += (c * n1) / n;
    grVarNum += (m1 * n1 * n0 - a * c * n) / (n * n);
    const w = (n1 * n0) / n;
    rdNum += w * (a / n1 - c / n0);
    rdW += w;
    // Sato variance component for RD_MH
    const p1 = a / n1;
    const p0 = c / n0;
    rdVarSum += ((n0 * n0 * n1 * p1 * (1 - p1)) + (n1 * n1 * n0 * p0 * (1 - p0))) / (n * n);
  }
  if (rrDen <= 0 || rrNum <= 0) return { ok: false, error: "Pooled Mantel-Haenszel RR is undefined (zero events in one arm)." };
  const rrMh = rrNum / rrDen;
  const varLogRr = Math.max(1e-12, grVarNum / (rrNum * rrDen));
  const seLogRr = Math.sqrt(varLogRr);
  const rrCiLo = Math.exp(Math.log(rrMh) - Z_95 * seLogRr);
  const rrCiHi = Math.exp(Math.log(rrMh) + Z_95 * seLogRr);

  const rdMh = rdNum / rdW;
  const seRd = Math.sqrt(Math.max(1e-12, rdVarSum / (rdW * rdW)));
  const rdCiLo = rdMh - Z_95 * seRd;
  const rdCiHi = rdMh + Z_95 * seRd;

  // Inverse-variance log(RR) heterogeneity Q, centred on the IV pooled
  // estimate (not the MH estimate), 0.5 correction only for zero-cell strata.
  const ivTerms = strata.map((s) => {
    const corr = s.a === 0 || s.b === 0 || s.c === 0 || s.d === 0 ? 0.5 : 0;
    const a = s.a + corr; const b = s.b + corr; const c = s.c + corr; const d = s.d + corr;
    const n1 = a + b; const n0 = c + d;
    return { lrr: Math.log((a / n1) / (c / n0)), v: 1 / a - 1 / n1 + 1 / c - 1 / n0 };
  }).filter((t) => t.v > 0);
  const ivPooled = ivTerms.reduce((s, t) => s + t.lrr / t.v, 0) / ivTerms.reduce((s, t) => s + 1 / t.v, 0);
  let qHeterogeneity = 0;
  for (const t of ivTerms) qHeterogeneity += ((t.lrr - ivPooled) ** 2) / t.v;
  const df = strata.length - 1;
  const qPValue = Math.min(1, Math.max(0, 1 - gammaP(df / 2, qHeterogeneity / 2)));
  const i2Pct = qHeterogeneity > df ? ((qHeterogeneity - df) / qHeterogeneity) * 100 : 0;

  const tableData: TableData = {
    columns: ["Metric", "Estimate", "95% CI / Detail"],
    rows: [
      ["Pooled MH Risk Ratio", rrMh.toFixed(3), `[${rrCiLo.toFixed(3)}, ${rrCiHi.toFixed(3)}]`],
      ["Pooled MH Risk Diff", rdMh.toFixed(4), `[${rdCiLo.toFixed(4)}, ${rdCiHi.toFixed(4)}]`],
      ["Heterogeneity Q", qHeterogeneity.toFixed(3), `df=${df}, p=${qPValue.toFixed(4)}, I²=${i2Pct.toFixed(1)}%`],
    ],
  };

  return { ok: true, kStrata: strata.length, rrMh, rrCiLo, rrCiHi, rdMh, rdCiLo, rdCiHi, qHeterogeneity, qPValue, i2Pct, tableData };
}
