// Durbin BIBD Rank Test & Conover Pairwise Contrasts (Roadmap S2-207).
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export interface DurbinObs { block: string; treatment: string; value: number; }

export function parseDurbinBibdText(raw: string): Result<{ observations: DurbinObs[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 6) return { ok: false, error: "Provide at least 6 rows (block, treatment, value)." };
  const splitRow = (l: string) => l.split(/[,\t;]+/).map((s) => s.trim()).filter(Boolean);
  const first = splitRow(lines[0]);
  if (first.length !== 3) return { ok: false, error: "Each row must have 3 columns: block, treatment, value." };
  const badToken = /^(nan|inf(inity)?)$/i;
  if (badToken.test(first[0]) || badToken.test(first[1]) || badToken.test(first[2])) {
    return { ok: false, error: "Header or first row contains NaN/Infinity." };
  }
  const hasHeader = !Number.isFinite(Number(first[2]));
  const dataLines = hasHeader ? lines.slice(1) : lines;
  const observations: DurbinObs[] = [];
  for (let i = 0; i < dataLines.length; i++) {
    const toks = splitRow(dataLines[i]);
    if (toks.length !== 3) return { ok: false, error: `Row ${i + 1} needs 3 columns: block, treatment, value.` };
    const [block, treatment, valStr] = toks;
    if (badToken.test(block) || badToken.test(treatment) || badToken.test(valStr)) {
      return { ok: false, error: `Row ${i + 1} contains NaN/Infinity.` };
    }
    const value = Number(valStr);
    if (!block || !treatment || !Number.isFinite(value)) return { ok: false, error: `Invalid observation on row ${i + 1}.` };
    observations.push({ block, treatment, value });
  }
  return { ok: true, observations };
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

function betaCf(x: number, a: number, b: number): number {
  let c = 1; let d = 1 - ((a + b) * x) / (a + 1);
  if (Math.abs(d) < 1e-30) d = 1e-30;
  d = 1 / d; let h = d;
  for (let m = 1; m <= 200; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((a + m2 - 1) * (a + m2));
    d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30;
    c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d; h *= d * c;
    aa = (-(a + m) * (a + b + m) * x) / ((a + m2) * (a + m2 + 1));
    d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30;
    c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d; const del = d * c; h *= del;
    if (Math.abs(del - 1) < 1e-12) break;
  }
  return h;
}

function betai(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? (bt * betaCf(x, a, b)) / a : 1 - (bt * betaCf(1 - x, b, a)) / b;
}

function rankBlock(vals: number[]): number[] {
  const idx = vals.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const ranks = new Array<number>(vals.length);
  let i = 0;
  while (i < idx.length) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1].v === idx[i].v) j++;
    const avg = (i + j) / 2 + 1;
    for (let m = i; m <= j; m++) ranks[idx[m].i] = avg;
    i = j + 1;
  }
  return ranks;
}

export interface DurbinBibdResult {
  t: number;
  b: number;
  k: number;
  r: number;
  lambda: number;
  t1ChiSq: number;
  pChiSq: number;
  t2F: number;
  pF: number;
  sigPairs: number;
  tableData: TableData;
}

export function computeDurbinBibdRank(input: { observations: DurbinObs[] }): Result<DurbinBibdResult> {
  const obs = input?.observations;
  if (!Array.isArray(obs) || obs.length < 6) return { ok: false, error: "Provide at least 6 observations." };
  const byBlock = new Map<string, DurbinObs[]>();
  const byTrtCount = new Map<string, number>();
  const seenPairs = new Set<string>();
  for (const o of obs) {
    if (!o.block || !o.treatment || !Number.isFinite(o.value)) return { ok: false, error: "Invalid observation entry." };
    const key = `${o.block}\0${o.treatment}`;
    if (seenPairs.has(key)) return { ok: false, error: `Duplicate (block, treatment) pair: (${o.block}, ${o.treatment}).` };
    seenPairs.add(key);
    if (!byBlock.has(o.block)) byBlock.set(o.block, []);
    byBlock.get(o.block)!.push(o);
    byTrtCount.set(o.treatment, (byTrtCount.get(o.treatment) ?? 0) + 1);
  }
  const b = byBlock.size;
  const treatments = [...byTrtCount.keys()].sort();
  const t = treatments.length;
  if (t < 3 || b < 2) return { ok: false, error: "BIBD requires t >= 3 treatments and b >= 2 blocks." };
  const kSet = new Set([...byBlock.values()].map((arr) => arr.length));
  const rSet = new Set(byTrtCount.values());
  if (kSet.size !== 1 || rSet.size !== 1) return { ok: false, error: "Design must be balanced: equal block size k and equal reps r per treatment." };
  const k = [...kSet][0];
  const r = [...rSet][0];
  if (k < 2 || k >= t || r < 2) return { ok: false, error: "Require 2 <= k < t and r >= 2 for a BIBD." };
  const lamRaw = (r * (k - 1)) / (t - 1);
  const lambda = Math.round(lamRaw);
  if (lambda < 1 || Math.abs(lamRaw - lambda) > 1e-9) {
    return { ok: false, error: `BIBD λ = r(k-1)/(t-1) = ${lamRaw.toFixed(3)} must be a positive integer.` };
  }
  // Equal k/r and integer lambda are necessary, not sufficient: every pair of
  // treatments must co-occur in exactly lambda blocks.
  const pairCount = new Map<string, number>();
  for (const arr of byBlock.values()) {
    const trs = arr.map((o) => o.treatment).sort();
    for (let i = 0; i < trs.length; i++) {
      for (let j = i + 1; j < trs.length; j++) {
        const key = `${trs[i]}\0${trs[j]}`;
        pairCount.set(key, (pairCount.get(key) ?? 0) + 1);
      }
    }
  }
  for (let i = 0; i < treatments.length; i++) {
    for (let j = i + 1; j < treatments.length; j++) {
      if ((pairCount.get(`${treatments[i]}\0${treatments[j]}`) ?? 0) !== lambda) {
        return { ok: false, error: `Not a BIBD: pair (${treatments[i]}, ${treatments[j]}) does not co-occur in exactly λ=${lambda} blocks.` };
      }
    }
  }

  const rSum = new Map<string, number>();
  for (const tr of treatments) rSum.set(tr, 0);
  let sumR2 = 0;
  for (const arr of byBlock.values()) {
    const ranks = rankBlock(arr.map((o) => o.value));
    for (let i = 0; i < arr.length; i++) {
      rSum.set(arr[i].treatment, rSum.get(arr[i].treatment)! + ranks[i]);
      sumR2 += ranks[i] * ranks[i];
    }
  }
  const meanR = (r * (k + 1)) / 2;
  let a2 = 0;
  for (const tr of treatments) {
    const d = rSum.get(tr)! - meanR;
    a2 += d * d;
  }
  const c2 = (b * k * (k + 1) * (k + 1)) / 4;
  const denom = sumR2 - c2;
  if (denom <= 1e-12) return { ok: false, error: "Zero within-block rank variance (all ties)." };
  const t1ChiSq = ((t - 1) * a2) / denom;
  const df1 = t - 1;
  const df2 = b * k - b - t + 1;
  const pChiSq = Math.min(1, Math.max(0, 1 - gammaP(df1 / 2, t1ChiSq / 2)));
  const t2Denom = b * (k - 1) - t1ChiSq;
  // Conover T2 = (T1/(t-1)) / ((b(k-1)-T1)/(bk-b-t+1)) ~ F(t-1, bk-b-t+1).
  // (Previously (b-1)*T1/(bk-b-T1), which is not an F statistic on those df.)
  const t2F = t2Denom > 1e-12 && df2 >= 1 ? (t1ChiSq / df1) / (t2Denom / df2) : 0;
  const pF = df2 >= 1 && t2F > 0 ? Math.min(1, Math.max(0, betai(df2 / (df2 + df1 * t2F), df2 / 2, df1 / 2))) : 1;

  // Conover pairwise critical difference:
  // t_{0.975,df2} * sqrt(2r(A-C)/df2 * (1 - T1/(b(k-1)))), t by bisection on betai.
  let tLo = 0;
  let tHi = 40;
  for (let i = 0; i < 60; i++) {
    const mid = (tLo + tHi) / 2;
    const twoSided = df2 >= 1 ? betai(df2 / (df2 + mid * mid), df2 / 2, 0.5) : 0;
    if (twoSided > 0.05) tLo = mid;
    else tHi = mid;
  }
  const tCrit = (tLo + tHi) / 2;
  const conoverLsd = df2 >= 1
    ? tCrit * Math.sqrt(Math.max(0, (2 * r * denom / df2) * (1 - t1ChiSq / (b * (k - 1)))))
    : Infinity;
  let sigPairs = 0;
  const pairRows: string[][] = [];
  for (let i = 0; i < treatments.length; i++) {
    for (let j = i + 1; j < treatments.length; j++) {
      const diff = Math.abs(rSum.get(treatments[i])! - rSum.get(treatments[j])!);
      const sig = diff > conoverLsd && pF < 0.05;
      if (sig) sigPairs++;
      pairRows.push([`${treatments[i]} vs ${treatments[j]}`, diff.toFixed(2), sig ? "p < 0.05*" : "ns"]);
    }
  }

  const tableData: TableData = {
    columns: ["Test / Contrast", "Statistic", "p-value / Flag"],
    rows: [
      [`BIBD (t=${t}, b=${b}, k=${k}, r=${r}, λ=${lambda})`, `T₁=${t1ChiSq.toFixed(3)}`, `χ² p=${pChiSq.toFixed(4)}`],
      [`Conover F (${df1}, ${df2})`, `T₂=${t2F.toFixed(3)}`, `F p=${pF.toFixed(4)}`],
      ...pairRows.slice(0, 6),
    ],
  };

  return { ok: true, t, b, k, r, lambda, t1ChiSq, pChiSq, t2F, pF, sigPairs, tableData };
}