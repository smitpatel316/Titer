// Two-Sample Cramer-von Mises & Kuiper Distribution Tests (Roadmap S2-210).
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseTwoSampleListsText(raw: string): Result<{ a: number[]; b: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return { ok: false, error: "Provide 2 lines (one sample per line)." };
  const bad = /^(nan|inf(inity)?)$/i;
  const parseLine = (line: string, name: string): Result<{ vals: number[] }> => {
    const clean = line.includes(":") ? line.split(":").slice(1).join(":") : line;
    const toks = clean.split(/[,\t;\s]+/).filter(Boolean);
    if (toks.length < 3) return { ok: false, error: `${name} needs at least 3 numeric values.` };
    if (toks.some((t) => bad.test(t))) return { ok: false, error: `${name} contains NaN/Infinity.` };
    const vals = toks.map(Number);
    if (vals.some((v) => !Number.isFinite(v))) return { ok: false, error: `${name} has non-numeric values.` };
    return { ok: true, vals };
  };
  const pa = parseLine(lines[0], "Sample A");
  if (!pa.ok) return pa;
  const pb = parseLine(lines[1], "Sample B");
  if (!pb.ok) return pb;
  return { ok: true, a: pa.vals, b: pb.vals };
}

function cvmAsympP(t: number): number {
  if (t <= 0) return 1;
  // Asymptotic law: omega^2 = sum_j Z_j^2/(pi*j)^2. Survival function by
  // Imhof inversion of that eigen-expansion (the previous exp() curve gave
  // p=0.16 at the true 95th percentile t=0.461, where p=0.05).
  const lam: number[] = [];
  for (let j = 1; j <= 60; j++) lam.push(1 / (Math.PI * j) ** 2);
  const mean = lam.reduce((a, b) => a + b, 0);
  const integrand = (u: number): number => {
    if (u === 0) return mean - t;
    let theta = 0;
    let logRho = 0;
    for (const l of lam) {
      theta += 0.5 * Math.atan(2 * l * u);
      logRho += 0.25 * Math.log(1 + 4 * l * l * u * u);
    }
    return Math.sin(theta - t * u) / (u * Math.exp(logRho));
  };
  // Simpson on u = exp(s), s in [-8, 6]
  const nSeg = 800;
  const a = -8;
  const b = 6;
  const h = (b - a) / nSeg;
  let sum = 0;
  for (let i = 0; i <= nSeg; i++) {
    const u = Math.exp(a + i * h);
    const w = i === 0 || i === nSeg ? 1 : i % 2 === 1 ? 4 : 2;
    sum += w * integrand(u) * u;
  }
  return Math.min(1, Math.max(0, 0.5 + (sum * h) / (3 * Math.PI)));
}

function kuiperAsympP(v: number, ne: number): number {
  const lam = v * (Math.sqrt(ne) + 0.155 + 0.24 / Math.sqrt(ne));
  if (lam < 0.4) return 1;
  let sum = 0;
  for (let k = 1; k <= 50; k++) {
    const kl = k * lam;
    const term = 2 * (4 * kl * kl - 1) * Math.exp(-2 * kl * kl);
    sum += term;
    if (Math.abs(term) < 1e-12) break;
  }
  return Math.min(1, Math.max(0, sum));
}

export interface CvmKuiperResult {
  n: number;
  m: number;
  cvmT: number;
  cvmP: number;
  kuiperV: number;
  kuiperDPlus: number;
  kuiperDMinus: number;
  kuiperP: number;
  tableData: TableData;
}

export function computeCramerVonMisesKs(input: { a: number[]; b: number[] }): Result<CvmKuiperResult> {
  const { a, b } = input ?? {};
  if (!Array.isArray(a) || !Array.isArray(b) || a.length < 3 || b.length < 3) {
    return { ok: false, error: "Provide two samples each with length >= 3." };
  }
  if (a.some((v) => !Number.isFinite(v)) || b.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "All sample values must be finite." };
  }
  const n = a.length;
  const m = b.length;
  const sa = [...a].sort((x, y) => x - y);
  const sb = [...b].sort((x, y) => x - y);
  const pooled = [...sa, ...sb].sort((x, y) => x - y);

  let i = 0; let j = 0;
  let cvmSum = 0;
  let dPlus = 0; let dMinus = 0;
  for (let idx = 0; idx < pooled.length; idx++) {
    const z = pooled[idx];
    while (i < n && sa[i] <= z) i++;
    while (j < m && sb[j] <= z) j++;
    const fn = i / n;
    const gm = j / m;
    const diff = fn - gm;
    cvmSum += diff * diff;
    if (diff > dPlus) dPlus = diff;
    if (-diff > dMinus) dMinus = -diff;
  }
  const cvmT = ((n * m) / Math.pow(n + m, 2)) * cvmSum;
  const cvmP = cvmAsympP(cvmT);
  const kuiperV = dPlus + dMinus;
  const ne = (n * m) / (n + m);
  const kuiperP = kuiperAsympP(kuiperV, ne);

  const tableData: TableData = {
    columns: ["Test", "Statistic", "Asymptotic p"],
    rows: [
      ["Cramér–von Mises T (ω²)", cvmT.toFixed(4), cvmP.toFixed(4)],
      ["Kuiper V (D⁺ + D⁻)", kuiperV.toFixed(4), kuiperP.toFixed(4)],
      ["D⁺ / D⁻ components", `${dPlus.toFixed(4)} / ${dMinus.toFixed(4)}`, `n=${n}, m=${m}`],
    ],
  };

  return { ok: true, n, m, cvmT, cvmP, kuiperV, kuiperDPlus: dPlus, kuiperDMinus: dMinus, kuiperP, tableData };
}