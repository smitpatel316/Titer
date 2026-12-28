// Bivariate Copula Dependence Suite (Kendall's τ, Gaussian / Clayton / Gumbel) (Roadmap S2-136).
import { normalQuantile } from "../distributions";
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parsePairText(
  text: string,
): { ok: true; xs: number[]; ys: number[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,\s;\t]+/).filter((s) => s.length > 0);
    if (parts.length !== 2) {
      return { ok: false, error: `Line ${i + 1} must have exactly 2 numeric values (x, y).` };
    }
    const x = parseStrictFinite(parts[0]);
    const y = parseStrictFinite(parts[1]);
    if (x === null || y === null) {
      if (i === 0 && /[a-zA-Z]/.test(lines[i])) continue;
      return { ok: false, error: `Line ${i + 1} contains non-finite or invalid numbers.` };
    }
    xs.push(x);
    ys.push(y);
  }
  if (xs.length === 0) {
    return { ok: false, error: "No valid (x, y) rows found." };
  }
  return { ok: true, xs, ys };
}

function rankWithTies(arr: number[]): number[] {
  const indexed = arr.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const ranks = new Array<number>(arr.length);
  let i = 0;
  while (i < indexed.length) {
    let j = i;
    while (j + 1 < indexed.length && indexed[j + 1].v === indexed[i].v) j++;
    const avg = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) ranks[indexed[k].i] = avg;
    i = j + 1;
  }
  return ranks;
}

function kendallTauB(xs: number[], ys: number[]): number {
  const n = xs.length;
  let conc = 0;
  let disc = 0;
  let tieX = 0;
  let tieY = 0;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const dx = xs[i] - xs[j];
      const dy = ys[i] - ys[j];
      if (dx === 0 && dy === 0) {
        tieX++;
        tieY++;
      } else if (dx === 0) {
        tieX++;
      } else if (dy === 0) {
        tieY++;
      } else if (dx * dy > 0) {
        conc++;
      } else {
        disc++;
      }
    }
  }
  const n0 = (n * (n - 1)) / 2;
  const denom = Math.sqrt((n0 - tieX) * (n0 - tieY));
  return denom > 0 ? (conc - disc) / denom : 0;
}

export type CopulaFit = {
  family: "Gaussian" | "Clayton" | "Gumbel";
  param: number;
  logLik: number;
  aic: number;
  lambdaLower: number;
  lambdaUpper: number;
};

export type BivariateCopulaResult =
  | {
      ok: true;
      n: number;
      kendallTau: number;
      gaussian: CopulaFit;
      clayton: CopulaFit | null;
      gumbel: CopulaFit | null;
      bestFamily: "Gaussian" | "Clayton" | "Gumbel";
      tableData: TableData;
    }
  | { ok: false; error: string };

export function fitBivariateCopulas(xs: number[], ys: number[]): BivariateCopulaResult {
  const n = xs.length;
  if (n !== ys.length || n < 8) {
    return { ok: false, error: "At least 8 paired (x, y) observations are required." };
  }
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(xs[i]) || !Number.isFinite(ys[i])) {
      return { ok: false, error: "All x and y values must be finite numbers." };
    }
  }
  const mx = xs.reduce((s, v) => s + v, 0) / n;
  const my = ys.reduce((s, v) => s + v, 0) / n;
  const vx = xs.reduce((s, v) => s + (v - mx) * (v - mx), 0);
  const vy = ys.reduce((s, v) => s + (v - my) * (v - my), 0);
  if (!(vx > 1e-12) || !(vy > 1e-12)) {
    return { ok: false, error: "Both x and y must have positive variance." };
  }

  const tau = kendallTauB(xs, ys);
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  const rx = rankWithTies(xs);
  const ry = rankWithTies(ys);
  const us = rx.map((r) => clamp(r / (n + 1), 1e-4, 1 - 1e-4));
  const vs = ry.map((r) => clamp(r / (n + 1), 1e-4, 1 - 1e-4));

  // Gaussian copula
  const rho = clamp(Math.sin((Math.PI * tau) / 2), -0.995, 0.995);
  const oneMRho2 = 1 - rho * rho;
  let llGauss = 0;
  for (let i = 0; i < n; i++) {
    const zx = normalQuantile(us[i]);
    const zy = normalQuantile(vs[i]);
    llGauss += -0.5 * Math.log(oneMRho2) - (rho * rho * (zx * zx + zy * zy) - 2 * rho * zx * zy) / (2 * oneMRho2);
  }
  const gaussian: CopulaFit = {
    family: "Gaussian",
    param: rho,
    logLik: llGauss,
    aic: 2 - 2 * llGauss,
    lambdaLower: 0,
    lambdaUpper: 0,
  };

  let clayton: CopulaFit | null = null;
  let gumbel: CopulaFit | null = null;
  const candidates: CopulaFit[] = [gaussian];

  if (tau > 0.02) {
    // Clayton copula (lower tail dependence)
    const thetaC = Math.min((2 * tau) / Math.max(1 - tau, 0.02), 50);
    let llC = 0;
    for (let i = 0; i < n; i++) {
      const u = us[i];
      const v = vs[i];
      const s = Math.max(u ** -thetaC + v ** -thetaC - 1, 1e-12);
      llC += Math.log(1 + thetaC) + (-1 - thetaC) * (Math.log(u) + Math.log(v)) + (-2 - 1 / thetaC) * Math.log(s);
    }
    if (Number.isFinite(llC)) {
      clayton = {
        family: "Clayton",
        param: thetaC,
        logLik: llC,
        aic: 2 - 2 * llC,
        lambdaLower: 2 ** (-1 / thetaC),
        lambdaUpper: 0,
      };
      candidates.push(clayton);
    }

    // Gumbel copula (upper tail dependence)
    const thetaG = Math.min(1 / Math.max(1 - tau, 0.02), 50);
    let llG = 0;
    for (let i = 0; i < n; i++) {
      const u = us[i];
      const v = vs[i];
      const tx = -Math.log(u);
      const ty = -Math.log(v);
      const A = Math.max(tx ** thetaG + ty ** thetaG, 1e-30);
      const aPow = A ** (1 / thetaG);
      llG +=
        -aPow +
        tx +
        ty +
        (thetaG - 1) * (Math.log(tx) + Math.log(ty)) +
        (1 / thetaG - 2) * Math.log(A) +
        Math.log(aPow + thetaG - 1);
    }
    if (Number.isFinite(llG)) {
      gumbel = {
        family: "Gumbel",
        param: thetaG,
        logLik: llG,
        aic: 2 - 2 * llG,
        lambdaLower: 0,
        lambdaUpper: 2 - 2 ** (1 / thetaG),
      };
      candidates.push(gumbel);
    }
  }

  candidates.sort((a, b) => a.aic - b.aic);
  const bestFamily = candidates[0].family;

  const rows: string[][] = candidates.map((c) => [
    c.family,
    c.param.toFixed(3),
    c.logLik.toFixed(2),
    c.aic.toFixed(2),
    `${c.lambdaLower.toFixed(2)} / ${c.lambdaUpper.toFixed(2)}`,
  ]);

  return {
    ok: true,
    n,
    kendallTau: tau,
    gaussian,
    clayton,
    gumbel,
    bestFamily,
    tableData: {
      columns: ["Copula", "Param", "Log-Lik", "AIC", "Tail λL / λU"],
      rows,
    },
  };
}
