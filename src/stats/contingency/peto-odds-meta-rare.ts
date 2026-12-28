// Peto One-Step Fixed-Effects Rare-Event Meta-Analysis (Roadmap S2-203).
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export interface PetoStudy { name: string; a: number; n1: number; c: number; n0: number; }

export function parsePetoStudiesText(raw: string): Result<{ studies: PetoStudy[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return { ok: false, error: "Provide at least 2 studies ([name,] e1, n1, e0, n0)." };
  const splitRow = (l: string) => l.split(/[,\t;]+/).map((s) => s.trim()).filter(Boolean);
  const first = splitRow(lines[0]);
  const start = first.length === 5 ? 1 : 0;
  const hasHeader = first.length >= 4 && first.slice(start, start + 4).some((t) => !Number.isFinite(Number(t)));
  const dataLines = hasHeader ? lines.slice(1) : lines;
  const studies: PetoStudy[] = [];
  for (let i = 0; i < dataLines.length; i++) {
    const toks = splitRow(dataLines[i]);
    if (toks.length !== 4 && toks.length !== 5) return { ok: false, error: `Study ${i + 1} needs 4 or 5 columns.` };
    const off = toks.length === 5 ? 1 : 0;
    const name = toks.length === 5 ? toks[0] : `Study ${i + 1}`;
    if (/^(nan|inf(inity)?)$/i.test(name)) return { ok: false, error: `Invalid study name "${name}".` };
    const [a, n1, c, n0] = toks.slice(off).map(Number);
    if ([a, n1, c, n0].some((v) => !Number.isInteger(v) || v < 0) || n1 < 1 || n0 < 1 || a > n1 || c > n0) {
      return { ok: false, error: `Study ${i + 1} requires 0 <= e_i <= n_i and n_i >= 1.` };
    }
    studies.push({ name, a, n1, c, n0 });
  }
  if (studies.length < 2) return { ok: false, error: "Provide at least 2 valid studies." };
  return { ok: true, studies };
}

function normalCdf(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const poly = t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  const pdf = Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
  return z >= 0 ? 1 - pdf * poly : pdf * poly;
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

export interface PetoMetaResult {
  petoOr: number;
  ciLo: number;
  ciHi: number;
  zStat: number;
  pValue: number;
  qHeterogeneity: number;
  qPValue: number;
  i2Pct: number;
  studiesIncluded: number;
  tableData: TableData;
}

export function computePetoOddsMetaRare(input: { studies: PetoStudy[] }): Result<PetoMetaResult> {
  const studies = input?.studies;
  if (!Array.isArray(studies) || studies.length < 2) return { ok: false, error: "Provide at least 2 studies." };
  let sumOE = 0;
  let sumV = 0;
  const rows: Array<{ name: string; oe: number; v: number; or: number }> = [];
  for (const s of studies) {
    const { a, n1, c, n0 } = s;
    if ([a, n1, c, n0].some((v) => !Number.isFinite(v) || v < 0) || n1 < 1 || n0 < 1 || a > n1 || c > n0) {
      return { ok: false, error: `Invalid counts in study "${s.name}".` };
    }
    const N = n1 + n0;
    const d = a + c;
    if (d === 0 || d === N || N <= 1) continue;
    const e = (n1 * d) / N;
    const v = (n1 * n0 * d * (N - d)) / (N * N * (N - 1));
    const oe = a - e;
    sumOE += oe;
    sumV += v;
    rows.push({ name: s.name, oe, v, or: Math.exp(oe / v) });
  }
  if (rows.length < 1 || sumV <= 1e-12) return { ok: false, error: "No informative studies (all double-zero or zero variance)." };
  const logOr = sumOE / sumV;
  const se = 1 / Math.sqrt(sumV);
  const petoOr = Math.exp(logOr);
  const ciLo = Math.exp(logOr - 1.95996398454005 * se);
  const ciHi = Math.exp(logOr + 1.95996398454005 * se);
  const zStat = logOr / se;
  const pValue = Math.min(1, Math.max(0, 2 * (1 - normalCdf(Math.abs(zStat)))));
  const qHeterogeneity = Math.max(0, rows.reduce((s, r) => s + (r.oe * r.oe) / r.v, 0) - (sumOE * sumOE) / sumV);
  const df = Math.max(1, rows.length - 1);
  const qPValue = rows.length > 1 ? Math.min(1, Math.max(0, 1 - gammaP(df / 2, qHeterogeneity / 2))) : 1;
  const i2Pct = rows.length > 1 && qHeterogeneity > df ? ((qHeterogeneity - df) / qHeterogeneity) * 100 : 0;

  const tableData: TableData = {
    columns: ["Study / Pooled", "Peto OR", "95% CI / (O−E, V)"],
    rows: [
      ...rows.map((r) => [r.name, r.or.toFixed(3), `O−E=${r.oe.toFixed(2)}, V=${r.v.toFixed(2)}`]),
      ["Pooled Peto OR", petoOr.toFixed(3), `[${ciLo.toFixed(3)}, ${ciHi.toFixed(3)}], p=${pValue.toFixed(4)}`],
      ["Heterogeneity Q", qHeterogeneity.toFixed(2), `I²=${i2Pct.toFixed(1)}%, p=${qPValue.toFixed(4)}`],
    ],
  };

  return { ok: true, petoOr, ciLo, ciHi, zStat, pValue, qHeterogeneity, qPValue, i2Pct, studiesIncluded: rows.length, tableData };
}
