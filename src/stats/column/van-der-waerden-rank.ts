// Van der Waerden Normal-Scores k-Sample ANOVA & Holm Pairwise Contrasts (Roadmap S2-201).
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export interface VdwGroup { name: string; values: number[]; }

export function parseVdwGroupsText(raw: string): Result<{ groups: VdwGroup[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 3) return { ok: false, error: "Provide at least 3 groups (Name: v1, v2, ...)." };
  const groups: VdwGroup[] = [];
  for (let i = 0; i < lines.length; i++) {
    const idx = lines[i].indexOf(":");
    if (idx < 0) return { ok: false, error: `Line ${i + 1} must use "Name: v1, v2, ..." format.` };
    const name = lines[i].slice(0, idx).trim();
    if (!name || /^(nan|inf(inity)?)$/i.test(name)) return { ok: false, error: `Invalid group name on line ${i + 1}.` };
    const toks = lines[i].slice(idx + 1).split(/[,\t;\s]+/).map((s) => s.trim()).filter(Boolean);
    if (toks.length < 2) return { ok: false, error: `Group "${name}" needs at least 2 observations.` };
    const values: number[] = [];
    for (const tok of toks) {
      const n = Number(tok);
      if (!Number.isFinite(n)) return { ok: false, error: `Group "${name}" has invalid token "${tok}".` };
      values.push(n);
    }
    groups.push({ name, values });
  }
  return { ok: true, groups };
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

function normalCdf(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const poly = t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  const pdf = Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
  return z >= 0 ? 1 - pdf * poly : pdf * poly;
}

function normalQuantile(p: number): number {
  const a = [-39.6968302866538, 220.946098424521, -275.928510446969, 138.357751867269, -30.6647980661472, 2.50662827745924];
  const b = [-54.4760987982241, 161.585836858041, -155.698979859887, 66.8013118877197, -13.2806815528857];
  const q = p < 0.5 ? p : 1 - p;
  if (q < 0.02425) {
    const c = [-0.00778489400243029, -0.322396458041136, -2.40075827716184, -2.54973253934373, 4.37466414146497, 2.93816398269878];
    const d = [0.00778469570904146, 0.32246712907004, 2.445134137143, 3.75440866190742];
    const r = Math.sqrt(-2 * Math.log(q));
    const v = (((((c[0] * r + c[1]) * r + c[2]) * r + c[3]) * r + c[4]) * r + c[5]) / ((((d[0] * r + d[1]) * r + d[2]) * r + d[3]) * r + 1);
    return p < 0.5 ? v : -v;
  }
  const r = p - 0.5; const s = r * r;
  return (((((a[0] * s + a[1]) * s + a[2]) * s + a[3]) * s + a[4]) * s + a[5]) * r / (((((b[0] * s + b[1]) * s + b[2]) * s + b[3]) * s + b[4]) * s + 1);
}

export interface VdwPair { a: string; b: string; diff: number; z: number; pHolm: number; }
export interface VanDerWaerdenResult {
  t1Stat: number;
  df: number;
  pValue: number;
  epsilon2: number;
  pairs: VdwPair[];
  tableData: TableData;
}

export function computeVanDerWaerdenRank(input: { groups: VdwGroup[] }): Result<VanDerWaerdenResult> {
  const groups = input?.groups;
  if (!Array.isArray(groups) || groups.length < 3) return { ok: false, error: "Provide at least 3 groups." };
  for (const g of groups) {
    if (!g.values || g.values.length < 2 || g.values.some((v) => !Number.isFinite(v))) {
      return { ok: false, error: `Group "${g.name}" requires >= 2 finite values.` };
    }
  }
  const all = groups.flatMap((g, gIdx) => g.values.map((v) => ({ v, gIdx }))).sort((a, b) => a.v - b.v);
  const N = all.length;
  const k = groups.length;
  const scores = Array<number>(N).fill(0);
  for (let i = 0; i < N; ) {
    let j = i;
    while (j < N && all[j].v === all[i].v) j++;
    const avgRank = (i + 1 + j) / 2;
    const sc = normalQuantile(avgRank / (N + 1));
    for (let t = i; t < j; t++) scores[t] = sc;
    i = j;
  }
  const s2 = scores.reduce((acc, a) => acc + a * a, 0) / (N - 1);
  if (s2 <= 1e-12) return { ok: false, error: "Normal scores have zero variance." };
  const meanScores = groups.map((g, gIdx) => {
    const vals = all.map((d, idx) => (d.gIdx === gIdx ? scores[idx] : null)).filter((x): x is number => x !== null);
    return vals.reduce((a, b) => a + b, 0) / g.values.length;
  });
  const t1Stat = groups.reduce((acc, g, i) => acc + g.values.length * meanScores[i] * meanScores[i], 0) / s2;
  const df = k - 1;
  const pValue = Math.min(1, Math.max(0, 1 - gammaP(df / 2, t1Stat / 2)));
  const epsilon2 = Math.max(0, Math.min(1, t1Stat / (N - 1)));

  const pairs: VdwPair[] = [];
  for (let i = 0; i < k; i++) {
    for (let j = i + 1; j < k; j++) {
      const diff = meanScores[i] - meanScores[j];
      const se = Math.sqrt(s2 * (1 / groups[i].values.length + 1 / groups[j].values.length));
      const z = se > 0 ? diff / se : 0;
      const pRaw = Math.min(1, Math.max(0, 2 * (1 - normalCdf(Math.abs(z)))));
      pairs.push({ a: groups[i].name, b: groups[j].name, diff, z, pHolm: pRaw });
    }
  }
  const order = pairs.map((_, idx) => idx).sort((i, j) => pairs[i].pHolm - pairs[j].pHolm);
  let runMax = 0;
  order.forEach((idx, rank) => {
    const adj = Math.min(1, pairs[idx].pHolm * (order.length - rank));
    runMax = Math.max(runMax, adj);
    pairs[idx].pHolm = runMax;
  });

  const tableData: TableData = {
    columns: ["Test / Pair", "Statistic", "p-value / ε²"],
    rows: [
      ["Van der Waerden T₁", t1Stat.toFixed(3), `df=${df}, p=${pValue.toFixed(4)}, ε²=${epsilon2.toFixed(3)}`],
      ...pairs.map((p) => [`${p.a} − ${p.b}`, `Δ=${p.diff.toFixed(3)} (Z=${p.z.toFixed(2)})`, `p_Holm=${p.pHolm.toFixed(4)}`]),
    ],
  };

  return { ok: true, t1Stat, df, pValue, epsilon2, pairs, tableData };
}
