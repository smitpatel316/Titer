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
      } else if ((dx > 0) === (dy > 0)) {
        // Sign comparison, not dx*dy: the product underflows to 0 (counted
        // discordant) for differences ~1e-200 and overflows at ~1e200.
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
  if (n > 5000) {
    // Kendall tau-b here is O(n^2) pairs; refuse rather than freeze the panel.
    return { ok: false, error: "At most 5000 paired observations are supported (Kendall tau is O(n^2))." };
  }
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(xs[i]) || !Number.isFinite(ys[i])) {
      return { ok: false, error: "All x and y values must be finite numbers." };
    }
  }
  // Rank-based: only exact constancy is degenerate. The old absolute
  // variance floor (1e-12) refused x/y on a 1e-7 scale, and raw squared
  // deviations overflow at |v| ~1e200.
  if (xs.every((v) => v === xs[0]) || ys.every((v) => v === ys[0])) {
    return { ok: false, error: "Both x and y must have positive variance." };
  }

  const tau = kendallTauB(xs, ys);
  if (Math.abs(tau) >= 1) {
    // Perfect monotone dependence puts every copula parameter on its
    // boundary (rho -> +/-1, theta -> Infinity); capped values would
    // fabricate log-likelihoods and a "best family".
    return { ok: false, error: "Perfect monotone dependence (|tau| = 1): copula parameters lie on the boundary." };
  }
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  const rx = rankWithTies(xs);
  const ry = rankWithTies(ys);
  // r/(n+1) is already in (0,1); the old 1e-4 clamp distorted extreme
  // ranks whenever n > 9999.
  const us = rx.map((r) => r / (n + 1));
  const vs = ry.map((r) => r / (n + 1));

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
    // Clayton copula (lower tail dependence). Log-space evaluation:
    // u^-theta overflows for large theta (tau near 1), which the old
    // theta cap of 50 silently masked by distorting the parameter.
    const thetaC = Math.min((2 * tau) / Math.max(1 - tau, 1e-6), 1000);
    let llC = 0;
    for (let i = 0; i < n; i++) {
      const u = us[i];
      const v = vs[i];
      const a = -thetaC * Math.log(u);
      const b = -thetaC * Math.log(v);
      const m = Math.max(a, b, 0);
      const logS = m + Math.log(Math.exp(a - m) + Math.exp(b - m) - Math.exp(-m));
      llC += Math.log(1 + thetaC) + (-1 - thetaC) * (Math.log(u) + Math.log(v)) + (-2 - 1 / thetaC) * logS;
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

    // Gumbel copula (upper tail dependence), log-space for large theta.
    const thetaG = Math.min(1 / Math.max(1 - tau, 1e-6), 1000);
    let llG = 0;
    for (let i = 0; i < n; i++) {
      const u = us[i];
      const v = vs[i];
      const tx = -Math.log(u);
      const ty = -Math.log(v);
      const a = thetaG * Math.log(tx);
      const b = thetaG * Math.log(ty);
      const m = Math.max(a, b);
      const logA = m + Math.log(Math.exp(a - m) + Math.exp(b - m));
      const aPow = Math.exp(logA / thetaG);
      llG +=
        -aPow +
        tx +
        ty +
        (thetaG - 1) * (Math.log(tx) + Math.log(ty)) +
        (1 / thetaG - 2) * logA +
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
