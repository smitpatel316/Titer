// Mood's Median Test & Fligner-Killeen Scale Homogeneity Test (Roadmap S2-192).
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export interface MoodGroup {
  name: string;
  values: number[];
}

export function parseMoodGroupsText(raw: string): Result<{ groups: MoodGroup[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return { ok: false, error: "Provide at least 2 groups (Name: v1, v2, ...)." };
  const groups: MoodGroup[] = [];
  for (let i = 0; i < lines.length; i++) {
    const idx = lines[i].indexOf(":");
    if (idx < 0) return { ok: false, error: `Line ${i + 1} must use "Name: v1, v2, ..." format.` };
    const name = lines[i].slice(0, idx).trim();
    if (!name || /^(nan|inf(inity)?)$/i.test(name)) return { ok: false, error: `Line ${i + 1} has invalid group name.` };
    const toks = lines[i].slice(idx + 1).split(/[,\t;\s]+/).map((s) => s.trim()).filter(Boolean);
    if (toks.length < 2) return { ok: false, error: `Group "${name}" requires >= 2 values.` };
    const values: number[] = [];
    for (const tok of toks) {
      const n = Number(tok);
      if (!Number.isFinite(n)) return { ok: false, error: `Group "${name}" contains invalid value "${tok}".` };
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

function median(vals: number[]): number {
  const s = [...vals].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export interface MoodFlignerResult {
  grandMedian: number;
  moodChi2: number;
  df: number;
  moodP: number;
  flignerChi2: number;
  flignerP: number;
  tableData: TableData;
}

export function computeMoodMedianFligner(input: { groups: MoodGroup[] }): Result<MoodFlignerResult> {
  const groups = input?.groups;
  if (!Array.isArray(groups) || groups.length < 2) return { ok: false, error: "Provide at least 2 groups." };
  for (const g of groups) {
    if (!g.values || g.values.length < 2 || g.values.some((v) => !Number.isFinite(v))) {
      return { ok: false, error: `Group "${g.name}" requires >= 2 finite numbers.` };
    }
  }
  const all = groups.flatMap((g) => g.values);
  const n = all.length;
  const k = groups.length;
  const grandMedian = median(all);
  const df = k - 1;

  // Mood's median chi-square test (strictly above vs <= grand median)
  const counts = groups.map((g) => {
    const above = g.values.filter((v) => v > grandMedian).length;
    return { name: g.name, above, notAbove: g.values.length - above, n: g.values.length };
  });
  const totAbove = counts.reduce((s, c) => s + c.above, 0);
  const totNot = n - totAbove;
  if (totAbove === 0 || totNot === 0) {
    return { ok: false, error: "All values are tied at the grand median; Mood test undefined." };
  }
  let moodChi2 = 0;
  if (totAbove > 0 && totNot > 0) {
    for (const c of counts) {
      const eA = (c.n * totAbove) / n;
      const eN = (c.n * totNot) / n;
      moodChi2 += ((c.above - eA) ** 2) / eA + ((c.notAbove - eN) ** 2) / eN;
    }
  }
  const moodP = Math.min(1, Math.max(0, 1 - gammaP(df / 2, moodChi2 / 2)));

  // Fligner-Killeen rank-normal-score scale test
  const absDevs: Array<{ gIdx: number; dev: number }> = [];
  groups.forEach((g, gIdx) => {
    const gm = median(g.values);
    for (const v of g.values) absDevs.push({ gIdx, dev: Math.abs(v - gm) });
  });
  absDevs.sort((a, b) => a.dev - b.dev);
  const scores = Array<number>(n).fill(0);
  for (let i = 0; i < n; ) {
    let j = i;
    while (j < n && absDevs[j].dev === absDevs[i].dev) j++;
    const avgRank = (i + 1 + j) / 2;
    const sc = normalQuantile(0.5 + avgRank / (2 * (n + 1)));
    for (let t = i; t < j; t++) scores[t] = sc;
    i = j;
  }
  const meanScore = scores.reduce((a, b) => a + b, 0) / n;
  const vScore = scores.reduce((s, x) => s + (x - meanScore) ** 2, 0) / (n - 1);
  let flignerChi2 = 0;
  if (vScore > 1e-12) {
    groups.forEach((g, gIdx) => {
      const gScores = absDevs.map((d, idx) => (d.gIdx === gIdx ? scores[idx] : null)).filter((x): x is number => x !== null);
      const gm = gScores.reduce((a, b) => a + b, 0) / gScores.length;
      flignerChi2 += g.values.length * (gm - meanScore) ** 2;
    });
    flignerChi2 /= vScore;
  }
  const flignerP = Math.min(1, Math.max(0, 1 - gammaP(df / 2, flignerChi2 / 2)));

  const tableData: TableData = {
    columns: ["Test / Group", "Statistic / Above", "p-value / Not Above"],
    rows: [
      ["Mood's Median χ²", moodChi2.toFixed(3), `df=${df}, p=${moodP.toFixed(4)} (med=${grandMedian.toFixed(2)})`],
      ["Fligner-Killeen χ²", flignerChi2.toFixed(3), `df=${df}, p=${flignerP.toFixed(4)}`],
      ...counts.map((c) => [c.name, `${c.above} above`, `${c.notAbove} <= med`]),
    ],
  };

  return { ok: true, grandMedian, moodChi2, df, moodP, flignerChi2, flignerP, tableData };
}
