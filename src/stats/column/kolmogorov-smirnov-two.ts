// Two-sample Kolmogorov-Smirnov EDF test (Roadmap S2-329).
import type { TableData } from "../../store/types";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseKsTwoSampleText(raw: string): Result<{ groupX: number[]; groupY: number[] }> {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length !== 2) {
    return { ok: false, error: "Enter exactly 2 lines: Sample X on line 1, Sample Y on line 2." };
  }
  if (lines.length > 2) {
    return { ok: false, error: `Provide exactly 2 lines (Sample X, Sample Y); got ${lines.length} — extra lines would be silently dropped.` };
  }
  const parseLine = (line: string, label: string): Result<{ vals: number[] }> => {
    const tokens = line.split(/[\s,;]+/).filter(Boolean);
    if (tokens.length < 4) {
      return { ok: false, error: `${label}: enter at least 4 finite numbers.` };
    }
    const vals: number[] = [];
    for (let i = 0; i < tokens.length; i++) {
      const n = Number(tokens[i]);
      if (!Number.isFinite(n)) {
        return { ok: false, error: `${label}: invalid number "${tokens[i]}" at position ${i + 1}.` };
      }
      vals.push(n);
    }
    return finiteOk({ ok: true, vals });
  };
  const px = parseLine(lines[0], "Sample X");
  if (!px.ok) return px;
  const py = parseLine(lines[1], "Sample Y");
  if (!py.ok) return py;
  return finiteOk({ ok: true, groupX: px.vals, groupY: py.vals });
}

function kolmogorovSurvival(lambda: number): number {
  if (lambda <= 0.1) return 1;
  let sum = 0;
  for (let j = 1; j <= 100; j++) {
    const term = Math.exp(-2 * j * j * lambda * lambda);
    sum += (j % 2 === 1 ? 1 : -1) * term;
    if (term < 1e-12) break;
  }
  return Math.max(0, Math.min(1, 2 * sum));
}

export interface KsTwoResult {
  m: number;
  n: number;
  dStat: number;
  nEff: number;
  lambda: number;
  pValue: number;
  tableData: TableData;
}

export function computeKolmogorovSmirnovTwo(input: {
  groupX: number[];
  groupY: number[];
}): Result<KsTwoResult> {
  const { groupX, groupY } = input ?? {};
  if (!Array.isArray(groupX) || !Array.isArray(groupY) || groupX.length < 4 || groupY.length < 4) {
    return { ok: false, error: "Provide at least 4 finite observations in each sample." };
  }
  if (groupX.some((v) => !Number.isFinite(v)) || groupY.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "All observations must be finite numbers." };
  }
  const sx = [...groupX].sort((a, b) => a - b);
  const sy = [...groupY].sort((a, b) => a - b);
  const m = sx.length;
  const n = sy.length;

  let i = 0;
  let j = 0;
  let dStat = 0;
  while (i < m || j < n) {
    const val = i < m && (j >= n || sx[i] <= sy[j]) ? sx[i] : sy[j];
    while (i < m && sx[i] === val) i++;
    while (j < n && sy[j] === val) j++;
    const diff = Math.abs(i / m - j / n);
    if (diff > dStat) dStat = diff;
  }
  const nEff = (m * n) / (m + n);
  const sq = Math.sqrt(nEff);
  const lambda = (sq + 0.12 + 0.11 / sq) * dStat;
  // Exact p by lattice-path DP when there are no ties and both samples
  // are small: the asymptotic series is anti-conservative at the
  // minimum size (m = n = 4, complete separation: asymptotic p ~ 0.011
  // vs exact 2/C(8,4) = 0.029). With ties or large samples the
  // Stephens asymptotic form is used and labelled as such.
  const pooledVals = [...sx, ...sy].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const hasTies = pooledVals.some((v, idx) => idx > 0 && v === pooledVals[idx - 1]);
  let pValue: number;
  let pMethod: string;
  if (!hasTies && m <= 25 && n <= 25) {
    // dp[i][j] = probability of reaching (i, j) with every visited
    // |i/m - j/n| < dStat; p = 1 - dp[m][n] = P(D >= dStat).
    const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
    if (dStat > 0) {
      dp[0][0] = 1;
      for (let a = 0; a <= m; a++) {
        for (let b = 0; b <= n; b++) {
          const cur = dp[a][b];
          if (cur === 0) continue;
          const remaining = m - a + (n - b);
          if (remaining === 0) continue;
          if (a < m && Math.abs((a + 1) / m - b / n) < dStat - 1e-12) {
            dp[a + 1][b] += cur * ((m - a) / remaining);
          }
          if (b < n && Math.abs(a / m - (b + 1) / n) < dStat - 1e-12) {
            dp[a][b + 1] += cur * ((n - b) / remaining);
          }
        }
      }
    }
    pValue = dStat === 0 ? 1 : Math.min(1, Math.max(0, 1 - dp[m][n]));
    pMethod = "exact (lattice-path DP, no ties)";
  } else {
    pValue = kolmogorovSurvival(lambda);
    pMethod = hasTies ? "asymptotic (ties present)" : "asymptotic (Stephens)";
  }

  const tableData: TableData = {
    columns: ["Two-Sample KS Metric", "Value", "Note"],
    rows: [
      ["Sample Sizes (m / n)", `${m} / ${n}`, `n_eff = ${nEff.toFixed(2)}`],
      ["KS Statistic D", dStat.toFixed(4), "sup |F_m(x) - G_n(x)|"],
      ["Stephens λ", lambda.toFixed(4), "(√n_eff + 0.12 + 0.11/√n_eff)·D"],
      ["p-value", pValue < 1e-6 ? "< 0.000001" : pValue.toFixed(6), `${pMethod}; ${pValue < 0.05 ? "Reject equal CDF (α=0.05)" : "Retain equal CDF"}`],
    ],
  };

  return finiteOk({ ok: true, m, n, dStat, nEff, lambda, pValue, tableData });
}
