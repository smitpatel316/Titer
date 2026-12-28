// Games-Howell Unequal-Variance All-Pairs Post-Hoc Test (Roadmap S2-186).
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export interface GamesHowellGroup {
  name: string;
  values: number[];
}

export function parseGamesHowellText(raw: string): Result<{ groups: GamesHowellGroup[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 3) {
    return { ok: false, error: "Provide at least 3 groups (group: v1, v2, ...)." };
  }
  const groups: GamesHowellGroup[] = [];
  for (let i = 0; i < lines.length; i++) {
    const idx = lines[i].indexOf(":");
    if (idx < 0) return { ok: false, error: `Line ${i + 1} must use "Group: v1, v2, ..." format.` };
    const name = lines[i].slice(0, idx).trim();
    if (!name || /^(nan|inf(inity)?)$/i.test(name)) {
      return { ok: false, error: `Line ${i + 1} has an invalid group name "${name}".` };
    }
    const toks = lines[i].slice(idx + 1).split(/[,\t;\s]+/).map((s) => s.trim()).filter(Boolean);
    if (toks.length < 2) return { ok: false, error: `Group "${name}" needs at least 2 observations.` };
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
  const c = [
    76.1800917294715, -86.5053203294168, 24.0140982408309,
    -1.23173957245016, 0.00120865097386618, -5.395239384953e-6,
  ];
  let y = z;
  let tmp = z + 5.5;
  tmp -= (z + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) ser += c[j] / ++y;
  return -tmp + Math.log((2.506628274631 * ser) / z);
}

function normalCdf(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const poly = t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  const pdf = Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
  return z >= 0 ? 1 - pdf * poly : pdf * poly;
}

// Studentized range CDF P(Q <= q | k groups, df) via composite midpoint quadrature
function ptukey(q: number, k: number, df: number): number {
  if (q <= 0) return 0;
  // Normal range CDF P(W <= w) for k i.i.d. N(0,1)
  const normalRangeCdf = (w: number): number => {
    const zSteps = 24;
    const zMin = -4.5;
    const zMax = 4.5;
    const dz = (zMax - zMin) / zSteps;
    let sum = 0;
    for (let i = 0; i < zSteps; i++) {
      const z = zMin + (i + 0.5) * dz;
      const pdf = Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
      const diff = Math.max(0, normalCdf(z + w) - normalCdf(z));
      sum += pdf * Math.pow(diff, k - 1);
    }
    return Math.min(1, Math.max(0, k * sum * dz));
  };
  if (df > 200) return normalRangeCdf(q);
  // Integrate over s = sqrt(chi2 / df) around 1
  const sHalf = Math.min(0.95, 4.5 / Math.sqrt(2 * df));
  const sMin = Math.max(1e-4, 1 - sHalf);
  const sMax = 1 + Math.min(2.5, 4.5 / Math.sqrt(2 * df));
  const sSteps = 20;
  const ds = (sMax - sMin) / sSteps;
  const logConst = (df / 2) * Math.log(df / 2) - logGamma(df / 2) + Math.LN2;
  let total = 0;
  for (let i = 0; i < sSteps; i++) {
    const s = sMin + (i + 0.5) * ds;
    const logPdf = logConst + (df - 1) * Math.log(s) - (df * s * s) / 2;
    total += Math.exp(logPdf) * normalRangeCdf(q * s);
  }
  return Math.min(1, Math.max(0, total * ds));
}

function qtukey(p: number, k: number, df: number): number {
  let lo = 0.01;
  let hi = 25;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (ptukey(mid, k, df) < p) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

export interface GamesHowellPair {
  groupA: string;
  groupB: string;
  meanDiff: number;
  se: number;
  df: number;
  qStat: number;
  pValue: number;
  ciLo: number;
  ciHi: number;
  significant: boolean;
}

export interface GamesHowellResult {
  kGroups: number;
  alpha: number;
  pairs: GamesHowellPair[];
  letters: Record<string, string>;
  tableData: TableData;
}

export function computeGamesHowellPosthoc(input: {
  groups: GamesHowellGroup[];
  alpha?: number;
}): Result<GamesHowellResult> {
  const groups = input?.groups;
  const alpha = input?.alpha ?? 0.05;
  if (!Array.isArray(groups) || groups.length < 3) {
    return { ok: false, error: "Provide at least 3 independent groups." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 0.5) {
    return { ok: false, error: "Alpha must be in (0, 0.5)." };
  }
  const stats = groups.map((g) => {
    const n = g.values.length;
    if (n < 2 || g.values.some((v) => !Number.isFinite(v))) return null;
    const mean = g.values.reduce((s, x) => s + x, 0) / n;
    const v = g.values.reduce((s, x) => s + (x - mean) * (x - mean), 0) / (n - 1);
    return { name: g.name, n, mean, var: v };
  });
  if (stats.some((s) => s === null)) {
    return { ok: false, error: "Every group must have >= 2 finite numeric observations." };
  }
  const valid = stats as Array<{ name: string; n: number; mean: number; var: number }>;
  if (new Set(valid.map((g) => g.name)).size !== valid.length) {
    return { ok: false, error: "Group names must be unique." };
  }
  const k = valid.length;
  const pairs: GamesHowellPair[] = [];

  for (let i = 0; i < k; i++) {
    for (let j = i + 1; j < k; j++) {
      const a = valid[i];
      const b = valid[j];
      const vi = a.var / a.n;
      const vj = b.var / b.n;
      const vSum = vi + vj;
      if (vSum <= 0) {
        return { ok: false, error: `Pair "${a.name}" vs "${b.name}" has zero combined variance.` };
      }
      const se = Math.sqrt(vSum);
      const dfNum = vSum * vSum;
      const dfDen = (vi * vi) / (a.n - 1) + (vj * vj) / (b.n - 1);
      const df = dfDen > 0 ? dfNum / dfDen : a.n + b.n - 2;
      const meanDiff = a.mean - b.mean;
      const qSe = Math.sqrt(vSum / 2);
      const qStat = Math.abs(meanDiff) / qSe;
      const pValue = Math.min(1, Math.max(0, 1 - ptukey(qStat, k, df)));
      const qCrit = qtukey(1 - alpha, k, df);
      const halfWidth = qCrit * qSe;
      pairs.push({
        groupA: a.name,
        groupB: b.name,
        meanDiff,
        se,
        df,
        qStat,
        pValue,
        ciLo: meanDiff - halfWidth,
        ciHi: meanDiff + halfWidth,
        significant: pValue < alpha,
      });
    }
  }

  // Simple compact letter display (descending mean order)
  const ordered = [...valid].sort((a, b) => b.mean - a.mean);
  const sigSet = new Set(
    pairs.filter((p) => p.significant).flatMap((p) => [`${p.groupA}|${p.groupB}`, `${p.groupB}|${p.groupA}`]),
  );
  // Compact letter display = maximal cliques of the non-significance graph
  // (Bron-Kerbosch). The previous greedy pass could leave two non-significant
  // groups sharing no letter (implying a significant difference).
  const names = ordered.map((g) => g.name);
  const adj = new Map<string, Set<string>>();
  for (const a of names) {
    adj.set(a, new Set(names.filter((b) => b !== a && !sigSet.has(`${a}|${b}`))));
  }
  const cliques: string[][] = [];
  const bk = (r: string[], p: string[], x: string[]): void => {
    if (p.length === 0 && x.length === 0) {
      cliques.push([...r]);
      return;
    }
    for (const v of [...p]) {
      bk([...r, v], p.filter((u) => adj.get(v)!.has(u)), x.filter((u) => adj.get(v)!.has(u)));
      p = p.filter((u) => u !== v);
      x = [...x, v];
    }
  };
  bk([], [...names], []);
  cliques.sort((a, b) => Math.min(...a.map((n) => names.indexOf(n))) - Math.min(...b.map((n) => names.indexOf(n))));
  const letters: Record<string, string> = {};
  const alphabet = "abcdefghijklmnopqrstuvwxyz";
  for (const g of valid) {
    letters[g.name] = cliques
      .map((c, idx) => (c.includes(g.name) ? alphabet[idx % alphabet.length] : ""))
      .join("");
  }

  const tableData: TableData = {
    columns: ["Comparison", "Diff (95% CI)", "df / q", "p-value", "Sig"],
    rows: pairs.map((p) => [
      `${p.groupA} − ${p.groupB}`,
      `${p.meanDiff.toFixed(3)} [${p.ciLo.toFixed(3)}, ${p.ciHi.toFixed(3)}]`,
      `${p.df.toFixed(1)} / ${p.qStat.toFixed(3)}`,
      p.pValue < 0.0001 ? "<0.0001" : p.pValue.toFixed(4),
      p.significant ? "Yes" : "No",
    ]),
  };

  return { ok: true, kGroups: k, alpha, pairs, letters, tableData };
}
