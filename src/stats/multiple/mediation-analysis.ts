// Causal Mediation Analysis: Baron-Kenny, Sobel/Aroian/Goodman & Bootstrap CI (Roadmap S2-80).
import { centralTCdf, normalCdf } from "../distributions";
import type { TableData } from "../../store/types";

export interface MediationObs {
  x: number;
  m: number;
  y: number;
}

export type MediationType = "full" | "partial" | "inconsistent" | "none";

export interface MediationSuccess {
  ok: true;
  n: number;
  a: number;
  seA: number;
  pA: number;
  b: number;
  seB: number;
  pB: number;
  c: number;
  seC: number;
  pC: number;
  cPrime: number;
  seCPrime: number;
  pCPrime: number;
  indirect: number;
  seSobel: number;
  zSobel: number;
  pSobel: number;
  seAroian: number;
  zAroian: number;
  pAroian: number;
  seGoodman: number;
  zGoodman: number;
  pGoodman: number;
  bootValid: number;
  bootSe: number;
  bootCiLow: number;
  bootCiHigh: number;
  bootSignificant: boolean;
  proportionMediated: number | null;
  mediationType: MediationType;
  tableData: TableData;
}

export interface MediationError {
  ok: false;
  error: string;
}

export type MediationResult = MediationSuccess | MediationError;

function parseStrictFinite(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function quantileSorted(sorted: number[], q: number): number {
  if (sorted.length === 0) return NaN;
  if (sorted.length === 1) return sorted[0];
  const pos = q * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.min(sorted.length - 1, lo + 1);
  const frac = pos - lo;
  return sorted[lo] * (1 - frac) + sorted[hi] * frac;
}

function twoSidedT(stat: number, df: number): number {
  if (!Number.isFinite(stat)) return 0;
  return Math.min(1, Math.max(0, 2 * (1 - centralTCdf(Math.abs(stat), df))));
}

function twoSidedZ(z: number): number {
  if (!Number.isFinite(z)) return 0;
  return Math.min(1, Math.max(0, 2 * (1 - normalCdf(Math.abs(z)))));
}

function fitPaths(rows: MediationObs[], idxs?: number[]) {
  const n = idxs ? idxs.length : rows.length;
  let sumX = 0;
  let sumM = 0;
  let sumY = 0;
  for (let i = 0; i < n; i++) {
    const r = rows[idxs ? idxs[i] : i];
    sumX += r.x;
    sumM += r.m;
    sumY += r.y;
  }
  const mx = sumX / n;
  const mm = sumM / n;
  const my = sumY / n;

  let sxx = 0;
  let smm = 0;
  let syy = 0;
  let sxm = 0;
  let sxy = 0;
  let smy = 0;
  for (let i = 0; i < n; i++) {
    const r = rows[idxs ? idxs[i] : i];
    const dx = r.x - mx;
    const dm = r.m - mm;
    const dy = r.y - my;
    sxx += dx * dx;
    smm += dm * dm;
    syy += dy * dy;
    sxm += dx * dm;
    sxy += dx * dy;
    smy += dm * dy;
  }

  if (sxx === 0 || smm === 0) return null;
  const det = sxx * smm - sxm * sxm;
  if (det / (sxx * smm) <= 1e-10) return null;

  const a = sxm / sxx;
  const c = sxy / sxx;
  const cPrime = (smm * sxy - sxm * smy) / det;
  const b = (sxx * smy - sxm * sxy) / det;

  const ssResA = Math.max(0, smm - a * sxm);
  const ssResC = Math.max(0, syy - c * sxy);
  const ssResYM = Math.max(0, syy - cPrime * sxy - b * smy);

  const msResA = ssResA / (n - 2);
  const msResC = ssResC / (n - 2);
  const msResYM = ssResYM / (n - 3);

  const seA = Math.sqrt(Math.max(0, msResA / sxx));
  const seC = Math.sqrt(Math.max(0, msResC / sxx));
  const seCPrime = Math.sqrt(Math.max(0, (msResYM * smm) / det));
  const seB = Math.sqrt(Math.max(0, (msResYM * sxx) / det));

  return { a, seA, b, seB, c, seC, cPrime, seCPrime, indirect: a * b };
}

export function parseMediationRows(
  text: string,
): { ok: true; rows: MediationObs[]; varNames: [string, string, string] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 6) {
    return { ok: false, error: "Enter at least 6 observations (X, M, Y)." };
  }

  let start = 0;
  let varNames: [string, string, string] = ["X", "M", "Y"];
  const first = lines[0].split(/[,\t;\s]+/);
  if (first.every((t) => parseStrictFinite(t) === null)) {
    if (first.length !== 3) {
      return { ok: false, error: "Header must have 3 columns (X, M, Y)." };
    }
    varNames = [first[0] || "X", first[1] || "M", first[2] || "Y"];
    start = 1;
  }

  const dataLines = lines.slice(start);
  if (dataLines.length < 6) {
    return { ok: false, error: "Enter at least 6 numeric data rows (X, M, Y)." };
  }

  const rows: MediationObs[] = [];
  for (let i = 0; i < dataLines.length; i++) {
    const tokens = dataLines[i].split(/[,\t;\s]+/);
    if (tokens.length !== 3) {
      return { ok: false, error: `Row ${i + 1} expected 3 columns (X, M, Y), got ${tokens.length}.` };
    }
    const x = parseStrictFinite(tokens[0]);
    const m = parseStrictFinite(tokens[1]);
    const y = parseStrictFinite(tokens[2]);
    if (x === null || m === null || y === null) {
      return { ok: false, error: `Row ${i + 1} contains an invalid numeric value.` };
    }
    rows.push({ x, m, y });
  }
  return { ok: true, rows, varNames };
}

export function analyzeMediation(input: {
  rows: MediationObs[];
  varNames?: [string, string, string];
  nBoot?: number;
  seed?: number;
  alpha?: number;
}): MediationResult {
  const { rows, varNames = ["X", "M", "Y"], nBoot = 2000, seed = 42, alpha = 0.05 } = input;
  if (!Array.isArray(rows) || rows.length < 6) {
    return { ok: false, error: "Mediation analysis requires at least 6 observations." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { ok: false, error: "Alpha must be strictly between 0 and 1." };
  }
  if (!Number.isInteger(nBoot) || nBoot < 200 || nBoot > 10_000) {
    return { ok: false, error: "Bootstrap resamples must be an integer between 200 and 10,000." };
  }
  if (!Number.isInteger(seed)) {
    return { ok: false, error: "Seed must be an integer." };
  }
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!Number.isFinite(r.x) || !Number.isFinite(r.m) || !Number.isFinite(r.y)) {
      return { ok: false, error: `Row ${i + 1} contains non-finite values.` };
    }
  }

  const n = rows.length;
  const est = fitPaths(rows);
  if (est === null) {
    return { ok: false, error: "Predictors X and M are constant or collinear; cannot fit mediation model." };
  }

  const { a, seA, b, seB, c, seC, cPrime, seCPrime, indirect } = est;
  const pA = seA > 0 ? twoSidedT(a / seA, n - 2) : a !== 0 ? 0 : 1;
  const pC = seC > 0 ? twoSidedT(c / seC, n - 2) : c !== 0 ? 0 : 1;
  const pB = seB > 0 ? twoSidedT(b / seB, n - 3) : b !== 0 ? 0 : 1;
  const pCPrime = seCPrime > 0 ? twoSidedT(cPrime / seCPrime, n - 3) : cPrime !== 0 ? 0 : 1;

  const varSobel = b * b * seA * seA + a * a * seB * seB;
  const varAroian = varSobel + seA * seA * seB * seB;
  // Goodman's unbiased variance estimate can go negative when both path
  // t-ratios are small; clamping it to 0 would report z = Inf, p = 0 for
  // a plainly non-significant indirect effect.
  const varGoodmanRaw = varSobel - seA * seA * seB * seB;
  const varGoodman = Math.max(0, varGoodmanRaw);

  const seSobel = Math.sqrt(varSobel);
  const seAroian = Math.sqrt(varAroian);
  const seGoodman = Math.sqrt(varGoodman);

  const zSobel = seSobel > 0 ? indirect / seSobel : indirect !== 0 ? Math.sign(indirect) * Infinity : 0;
  const zAroian = seAroian > 0 ? indirect / seAroian : indirect !== 0 ? Math.sign(indirect) * Infinity : 0;
  const zGoodman =
    varGoodmanRaw > 0 && seGoodman > 0
      ? indirect / seGoodman
      : varGoodmanRaw === 0 && indirect !== 0 && seSobel === 0
        ? Math.sign(indirect) * Infinity
        : 0;

  const pSobel = twoSidedZ(zSobel);
  const pAroian = twoSidedZ(zAroian);
  const pGoodman = twoSidedZ(zGoodman);

  // Deterministic percentile bootstrap CI for indirect effect (a * b)
  const rng = mulberry32(seed);
  const bootVals: number[] = [];
  const idxs = new Array<number>(n);
  for (let rep = 0; rep < nBoot; rep++) {
    for (let i = 0; i < n; i++) idxs[i] = Math.floor(rng() * n);
    const fit = fitPaths(rows, idxs);
    if (fit !== null && Number.isFinite(fit.indirect)) bootVals.push(fit.indirect);
  }
  if (bootVals.length < 0.8 * nBoot) {
    return {
      ok: false,
      error: "Too many degenerate bootstrap resamples (collinear or constant X/M).",
    };
  }
  bootVals.sort((u, v) => u - v);
  const bootMean = bootVals.reduce((acc, v) => acc + v, 0) / bootVals.length;
  const bootVar =
    bootVals.reduce((acc, v) => acc + (v - bootMean) ** 2, 0) / Math.max(1, bootVals.length - 1);
  const bootSe = Math.sqrt(bootVar);
  const bootCiLow = quantileSorted(bootVals, alpha / 2);
  const bootCiHigh = quantileSorted(bootVals, 1 - alpha / 2);
  const bootSignificant = bootCiLow > 0 || bootCiHigh < 0;

  const proportionMediated = c !== 0 ? indirect / c : null;
  let mediationType: MediationType = "none";
  if (bootSignificant) {
    if (Math.sign(indirect) !== Math.sign(cPrime) && pCPrime < alpha) {
      mediationType = "inconsistent";
    } else if (pCPrime >= alpha) {
      mediationType = "full";
    } else {
      mediationType = "partial";
    }
  }

  const [nx, nm, ny] = varNames;
  const fmtP = (p: number) => (p < 1e-4 && p > 0 ? p.toExponential(2) : p.toFixed(4));
  const fmtZ = (z: number) => (Number.isFinite(z) ? z.toFixed(3) : "Inf");
  const tableData: TableData = {
    columns: ["Path / Effect", "Estimate", "SE", "Stat / CI", "p-value", "Significant"],
    rows: [
      [`a (${nx} → ${nm})`, a.toFixed(4), seA.toFixed(4), `t=${seA > 0 ? (a / seA).toFixed(3) : "Inf"}`, fmtP(pA), pA < alpha ? "Yes" : "No"],
      [`b (${nm} → ${ny} | ${nx})`, b.toFixed(4), seB.toFixed(4), `t=${seB > 0 ? (b / seB).toFixed(3) : "Inf"}`, fmtP(pB), pB < alpha ? "Yes" : "No"],
      [`c (Total: ${nx} → ${ny})`, c.toFixed(4), seC.toFixed(4), `t=${seC > 0 ? (c / seC).toFixed(3) : "Inf"}`, fmtP(pC), pC < alpha ? "Yes" : "No"],
      [`c' (Direct: ${nx} → ${ny} | ${nm})`, cPrime.toFixed(4), seCPrime.toFixed(4), `t=${seCPrime > 0 ? (cPrime / seCPrime).toFixed(3) : "Inf"}`, fmtP(pCPrime), pCPrime < alpha ? "Yes" : "No"],
      ["Indirect (a×b) — Sobel", indirect.toFixed(4), seSobel.toFixed(4), `z=${fmtZ(zSobel)}`, fmtP(pSobel), pSobel < alpha ? "Yes" : "No"],
      ["Indirect (a×b) — Aroian", indirect.toFixed(4), seAroian.toFixed(4), `z=${fmtZ(zAroian)}`, fmtP(pAroian), pAroian < alpha ? "Yes" : "No"],
      ["Indirect (a×b) — Goodman", indirect.toFixed(4), seGoodman.toFixed(4), `z=${fmtZ(zGoodman)}`, fmtP(pGoodman), pGoodman < alpha ? "Yes" : "No"],
      ["Indirect (a×b) — Bootstrap CI", indirect.toFixed(4), bootSe.toFixed(4), `[${bootCiLow.toFixed(4)}, ${bootCiHigh.toFixed(4)}]`, `B=${bootVals.length}`, bootSignificant ? "Yes" : "No"],
      ["Proportion Mediated (ab/c)", proportionMediated !== null ? `${(proportionMediated * 100).toFixed(1)}%` : "—", "—", mediationType, "—", "—"],
    ],
  };

  return {
    ok: true,
    n,
    a,
    seA,
    pA,
    b,
    seB,
    pB,
    c,
    seC,
    pC,
    cPrime,
    seCPrime,
    pCPrime,
    indirect,
    seSobel,
    zSobel,
    pSobel,
    seAroian,
    zAroian,
    pAroian,
    seGoodman,
    zGoodman,
    pGoodman,
    bootValid: bootVals.length,
    bootSe,
    bootCiLow,
    bootCiHigh,
    bootSignificant,
    proportionMediated,
    mediationType,
    tableData,
  };
}
