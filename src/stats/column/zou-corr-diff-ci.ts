// Zou (2007) asymptotic hybrid confidence interval for independent & overlapping dependent correlation differences (Roadmap S2-495).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

const Z_BY_CONF: Record<string, number> = {
  "0.90": 1.6448536269514722,
  "0.95": 1.959963984540054,
  "0.99": 2.5758293035489004,
};

export function parseZouNum(raw: string): number | null {
  const t = raw.trim();
  if (!t || /^[+-]?0[xXbBoO]/.test(t)) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

export interface ZouCorrDiffCiInput {
  design: "independent" | "dependent-overlapping";
  r1: number;
  r2: number;
  n1: number;
  n2?: number;
  r23?: number;
  confidenceLevel: "0.90" | "0.95" | "0.99";
}

export interface ZouCorrDiffCiResult {
  design: "independent" | "dependent-overlapping";
  diff: number;
  l1: number;
  u1: number;
  l2: number;
  u2: number;
  asympCorr: number;
  ciLow: number;
  ciHigh: number;
  excludesZero: boolean;
  tableData: TableData;
}

export function computeZouCorrDiffCi(input: ZouCorrDiffCiInput): Result<ZouCorrDiffCiResult> {
  const { design, r1, r2, n1, n2, r23, confidenceLevel } = input;
  if (design !== "independent" && design !== "dependent-overlapping") {
    return { ok: false, error: "design must be 'independent' or 'dependent-overlapping'." };
  }
  if (!Number.isFinite(r1) || r1 <= -1 || r1 >= 1) return { ok: false, error: "r1 must be strictly in (-1, 1)." };
  if (!Number.isFinite(r2) || r2 <= -1 || r2 >= 1) return { ok: false, error: "r2 must be strictly in (-1, 1)." };
  if (!Number.isInteger(n1) || n1 < 4) return { ok: false, error: "n1 must be an integer >= 4." };
  const zCrit = Z_BY_CONF[confidenceLevel];
  if (zCrit === undefined) return { ok: false, error: "confidenceLevel must be '0.90', '0.95', or '0.99'." };

  let sampleN2 = n1;
  let asympCorr = 0;
  if (design === "independent") {
    if (n2 === undefined || !Number.isInteger(n2) || n2 < 4) {
      return { ok: false, error: "n2 must be an integer >= 4 for independent correlations." };
    }
    sampleN2 = n2;
  } else {
    if (r23 === undefined || !Number.isFinite(r23) || r23 <= -1 || r23 >= 1) {
      return { ok: false, error: "r23 (inter-predictor correlation) must be strictly in (-1, 1) for dependent overlapping design." };
    }
    const det = 1 + 2 * r1 * r2 * r23 - r1 * r1 - r2 * r2 - r23 * r23;
    if (det <= 0) {
      return { ok: false, error: "Inconsistent 3x3 correlation triplet (matrix determinant <= 0)." };
    }
    const num = (r23 - 0.5 * r1 * r2) * (1 - r1 * r1 - r2 * r2 - r23 * r23) + r23 * r23 * r23;
    const den = (1 - r1 * r1) * (1 - r2 * r2);
    asympCorr = Math.max(-1, Math.min(1, num / den));
  }

  const z1 = Math.atanh(r1);
  const z2 = Math.atanh(r2);
  const se1 = 1 / Math.sqrt(n1 - 3);
  const se2 = 1 / Math.sqrt(sampleN2 - 3);
  const l1 = Math.tanh(z1 - zCrit * se1);
  const u1 = Math.tanh(z1 + zCrit * se1);
  const l2 = Math.tanh(z2 - zCrit * se2);
  const u2 = Math.tanh(z2 + zCrit * se2);

  const dL1 = r1 - l1;
  const dU2 = u2 - r2;
  const dU1 = u1 - r1;
  const dL2 = r2 - l2;

  const radLow = Math.max(0, dL1 * dL1 + dU2 * dU2 - 2 * asympCorr * dL1 * dU2);
  const radHigh = Math.max(0, dU1 * dU1 + dL2 * dL2 - 2 * asympCorr * dU1 * dL2);
  const diff = r1 - r2;
  const ciLow = diff - Math.sqrt(radLow);
  const ciHigh = diff + Math.sqrt(radHigh);
  const excludesZero = ciLow > 0 || ciHigh < 0;

  return finiteOk({
    ok: true,
    design, diff, l1, u1, l2, u2, asympCorr, ciLow, ciHigh, excludesZero,
    tableData: {
      columns: ["Zou (2007) Correlation-Diff CI Metric", "Value", "Notes"],
      rows: [
        ["Design", design, design === "independent" ? `n_1 = ${String(n1)}, n_2 = ${String(sampleN2)}` : `n = ${String(n1)}, r_23 = ${(r23 ?? 0).toFixed(4)}`],
        ["Difference (r_1 - r_2)", diff.toFixed(4), excludesZero ? "CI excludes 0" : "CI includes 0"],
        ["Individual CI for r_1", `[${l1.toFixed(4)}, ${u1.toFixed(4)}]`, "Back-transformed Fisher-z"],
        ["Individual CI for r_2", `[${l2.toFixed(4)}, ${u2.toFixed(4)}]`, "Back-transformed Fisher-z"],
        ["Asymptotic corr(r_1, r_2)", asympCorr.toFixed(4), design === "independent" ? "0 (independent samples)" : "Steiger/Zou covariance formula"],
        [`Zou ${Math.round(Number(confidenceLevel) * 100)}% CI for (r_1 - r_2)`, `[${ciLow.toFixed(4)}, ${ciHigh.toFixed(4)}]`, "Asymmetric hybrid MOVER CI"],
      ],
    },
  });
}
