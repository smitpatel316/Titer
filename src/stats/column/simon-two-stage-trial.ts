// Simon's Optimal & Minimax Phase II Two-Stage Oncology Trial Designs (Roadmap S2-153).
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

function logFactorialTable(maxN: number): number[] {
  const tbl = new Array<number>(maxN + 1).fill(0);
  for (let i = 2; i <= maxN; i++) tbl[i] = tbl[i - 1] + Math.log(i);
  return tbl;
}

function binomPmf(n: number, p: number, logFact: number[]): number[] {
  const logP = Math.log(p);
  const logQ = Math.log(1 - p);
  const pmf = new Array<number>(n + 1);
  for (let k = 0; k <= n; k++) {
    const logC = logFact[n] - logFact[k] - logFact[n - k];
    pmf[k] = Math.exp(logC + k * logP + (n - k) * logQ);
  }
  return pmf;
}

export interface SimonDesign {
  label: "Optimal" | "Minimax";
  r1: number;
  n1: number;
  r: number;
  n: number;
  n2: number;
  pet0: number;
  en0: number;
  alphaActual: number;
  powerActual: number;
}

export type SimonTwoStageResult =
  | {
      ok: true;
      p0: number;
      p1: number;
      alpha: number;
      beta: number;
      optimal: SimonDesign;
      minimax: SimonDesign;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeSimonTwoStage(input: {
  p0: number;
  p1: number;
  alpha?: number;
  beta?: number;
  maxN?: number;
}): SimonTwoStageResult {
  const { p0, p1, alpha = 0.05, beta = 0.2, maxN = 60 } = input;
  if (![p0, p1, alpha, beta, maxN].every(Number.isFinite)) {
    return { ok: false, error: "All Simon two-stage inputs must be finite numbers." };
  }
  if (p0 <= 0 || p0 >= 1 || p1 <= 0 || p1 >= 1 || p0 >= p1) {
    return { ok: false, error: "Response rates must satisfy 0 < p0 < p1 < 1." };
  }
  if (alpha <= 0 || alpha >= 0.5 || beta <= 0 || beta >= 0.5) {
    return { ok: false, error: "alpha and beta must lie in (0, 0.5)." };
  }
  if (!Number.isInteger(maxN) || maxN < 10 || maxN > 120) {
    return { ok: false, error: "maxN must be an integer in [10, 120]." };
  }

  const logFact = logFactorialTable(maxN);
  const pmf0Cache = new Array<number[]>(maxN + 1);
  const pmf1Cache = new Array<number[]>(maxN + 1);
  const cdf0Cache = new Array<number[]>(maxN + 1);
  const cdf1Cache = new Array<number[]>(maxN + 1);

  const getDist = (n: number) => {
    if (!pmf0Cache[n]) {
      const p0v = binomPmf(n, p0, logFact);
      const p1v = binomPmf(n, p1, logFact);
      const c0 = new Array<number>(n + 1);
      const c1 = new Array<number>(n + 1);
      let s0 = 0;
      let s1 = 0;
      for (let k = 0; k <= n; k++) {
        s0 += p0v[k];
        s1 += p1v[k];
        c0[k] = s0;
        c1[k] = s1;
      }
      pmf0Cache[n] = p0v;
      pmf1Cache[n] = p1v;
      cdf0Cache[n] = c0;
      cdf1Cache[n] = c1;
    }
  };

  let optimal: SimonDesign | null = null;
  let minimax: SimonDesign | null = null;

  const targetPower = 1 - beta;

  for (let n = 2; n <= maxN; n++) {
    // Quick single-stage lower bound check: if even with n1=n we can't achieve both errors, skip?
    // Not exact shortcut needed because N<=120 runs in a few ms with cached PMFs.
    let foundMinimaxAtN = false;
    for (let n1 = 1; n1 < n; n1++) {
      const n2 = n - n1;
      getDist(n1);
      getDist(n2);
      const p1_0 = pmf0Cache[n1];
      const p1_1 = pmf1Cache[n1];
      const c1_0 = cdf0Cache[n1];
      const c2_0 = cdf0Cache[n2];
      const c2_1 = cdf1Cache[n2];

      for (let r1 = 0; r1 < n1; r1++) {
        const pet0 = c1_0[r1];
        const en0 = n1 + (1 - pet0) * n2;
        if (optimal && en0 > optimal.en0 + 1e-9 && minimax && n > minimax.n) {
          continue;
        }
        // For each total threshold r (fail if X1+X2 <= r, promise if X1>r1 and X1+X2 > r)
        for (let r = r1; r < n; r++) {
          let rej0 = 0;
          let rej1 = 0;
          for (let x1 = r1 + 1; x1 <= n1; x1++) {
            const need = r - x1;
            const tail0 = need < 0 ? 1 : need >= n2 ? 0 : 1 - c2_0[need];
            const tail1 = need < 0 ? 1 : need >= n2 ? 0 : 1 - c2_1[need];
            rej0 += p1_0[x1] * tail0;
            rej1 += p1_1[x1] * tail1;
          }
          if (rej0 <= alpha && rej1 >= targetPower) {
            const cand: SimonDesign = {
              label: "Optimal",
              r1,
              n1,
              r,
              n,
              n2,
              pet0,
              en0,
              alphaActual: rej0,
              powerActual: rej1,
            };
            if (
              !optimal ||
              cand.en0 < optimal.en0 - 1e-9 ||
              (Math.abs(cand.en0 - optimal.en0) <= 1e-9 && cand.n < optimal.n)
            ) {
              optimal = { ...cand, label: "Optimal" };
            }
            if (
              !minimax ||
              cand.n < minimax.n ||
              (cand.n === minimax.n && cand.en0 < minimax.en0 - 1e-9)
            ) {
              minimax = { ...cand, label: "Minimax" };
              foundMinimaxAtN = true;
            }
            break; // larger r only lowers both rej0 and power
          }
          if (rej1 < targetPower) break;
        }
      }
    }
    // Note: keep scanning past minimax N so Optimal can still be found at larger N.
    void foundMinimaxAtN;
  }

  if (!optimal || !minimax) {
    return {
      ok: false,
      error: `No feasible Simon two-stage design found within maxN = ${maxN}. Increase maxN or widen p1 - p0.`,
    };
  }

  return {
    ok: true,
    p0,
    p1,
    alpha,
    beta,
    optimal,
    minimax,
    tableData: {
      columns: ["Design", "r1/n1", "r/N", "PET(p₀)", "EN(p₀)", "Type I α", "Power"],
      rows: [optimal, minimax].map((d) => [
        d.label,
        `${d.r1}/${d.n1}`,
        `${d.r}/${d.n}`,
        d.pet0.toFixed(3),
        d.en0.toFixed(2),
        d.alphaActual.toFixed(4),
        d.powerActual.toFixed(4),
      ]),
    },
  };
}
