// Meng, Rosenthal & Rubin (1992) overlapping dependent correlations Z-test & CI (Roadmap S2-494).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


const Z_BY_CONF: Record<string, number> = {
  "0.90": 1.6448536269514722,
  "0.95": 1.959963984540054,
  "0.99": 2.5758293035489004,
};

function erfcApprox(x: number): number {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const r = t * Math.exp(
    -z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))),
  );
  return x >= 0 ? r : 2 - r;
}

export function parseMengDepCorrText(raw: string): Result<{ rYx1: number; rYx2: number; rX1x2: number; n: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 numbers: r_yx1 r_yx2 r_x1x2 n (e.g. 0.68 0.48 0.55 100)." };
  const [rYx1, rYx2, rX1x2, n] = tokens.map(strictNum);
  if (![rYx1, rYx2, rX1x2, n].every(Number.isFinite)) return { ok: false, error: "All 4 inputs must be finite numbers." };
  return { ok: true, rYx1, rYx2, rX1x2, n };
}

export interface MengDepCorrInput {
  rYx1: number;
  rYx2: number;
  rX1x2: number;
  n: number;
  confidenceLevel: "0.90" | "0.95" | "0.99";
}

export interface MengDepCorrResult {
  rYx1: number;
  rYx2: number;
  rX1x2: number;
  n: number;
  corrMatrixDet: number;
  deltaZ: number;
  fFactor: number;
  hFactor: number;
  seDeltaZ: number;
  zStat: number;
  pValueTwoSided: number;
  ciLowDeltaZ: number;
  ciHighDeltaZ: number;
  tableData: TableData;
}

export function computeMengDepCorr(input: MengDepCorrInput): Result<MengDepCorrResult> {
  const { rYx1, rYx2, rX1x2, n, confidenceLevel } = input;
  if (!Number.isFinite(rYx1) || rYx1 <= -1 || rYx1 >= 1) return { ok: false, error: "rYx1 must be strictly in (-1, 1)." };
  if (!Number.isFinite(rYx2) || rYx2 <= -1 || rYx2 >= 1) return { ok: false, error: "rYx2 must be strictly in (-1, 1)." };
  if (!Number.isFinite(rX1x2) || rX1x2 <= -1 || rX1x2 >= 1) return { ok: false, error: "rX1x2 must be strictly in (-1, 1)." };
  if (!Number.isInteger(n) || n < 4) return { ok: false, error: "Sample size n must be an integer >= 4." };
  const zCrit = Z_BY_CONF[confidenceLevel];
  if (zCrit === undefined) return { ok: false, error: "confidenceLevel must be '0.90', '0.95', or '0.99'." };

  const corrMatrixDet = 1 + 2 * rYx1 * rYx2 * rX1x2 - rYx1 * rYx1 - rYx2 * rYx2 - rX1x2 * rX1x2;
  if (corrMatrixDet <= 0) {
    return { ok: false, error: "Inconsistent 3x3 correlation triplet (matrix determinant <= 0)." };
  }

  const z1 = Math.atanh(rYx1);
  const z2 = Math.atanh(rYx2);
  const deltaZ = z1 - z2;
  const r2Bar = (rYx1 * rYx1 + rYx2 * rYx2) / 2;
  const fRaw = (1 - rX1x2) / (2 * (1 - r2Bar));
  const fFactor = Math.min(1, fRaw);
  const hFactor = (1 - fFactor * r2Bar) / (1 - r2Bar);
  const seDeltaZ = Math.sqrt((2 * (1 - rX1x2) * hFactor) / (n - 3));
  const zStat = deltaZ / seDeltaZ;
  const pValueTwoSided = Math.min(1, Math.max(0, erfcApprox(Math.abs(zStat) / Math.SQRT2)));
  const ciLowDeltaZ = deltaZ - zCrit * seDeltaZ;
  const ciHighDeltaZ = deltaZ + zCrit * seDeltaZ;

  return finiteOk({
    ok: true,
    rYx1, rYx2, rX1x2, n, corrMatrixDet, deltaZ, fFactor, hFactor, seDeltaZ, zStat, pValueTwoSided, ciLowDeltaZ, ciHighDeltaZ,
    tableData: {
      columns: ["Meng-Rosenthal-Rubin Dependent-r Metric", "Value", "Notes"],
      rows: [
        ["r(Y,X1) / r(Y,X2) / r(X1,X2)", `${rYx1.toFixed(4)} / ${rYx2.toFixed(4)} / ${rX1x2.toFixed(4)}`, `n = ${String(n)}, det = ${corrMatrixDet.toFixed(4)}`],
        ["Fisher delta z (z_1 - z_2)", deltaZ.toFixed(4), "atanh(r_yx1) - atanh(r_yx2)"],
        ["Meng f / h factors", `${fFactor.toFixed(4)} / ${hFactor.toFixed(4)}`, "f = min(1, (1 - r_12)/(2*(1 - r^2_bar)))"],
        ["SE(delta z)", seDeltaZ.toFixed(4), "sqrt(2*(1 - r_12)*h / (n - 3))"],
        ["Meng Z / two-sided p-value", `${zStat.toFixed(4)} / ${pValueTwoSided.toExponential(3)}`, "Overlapping correlated correlations test"],
        [`${Math.round(Number(confidenceLevel) * 100)}% CI for delta z`, `[${ciLowDeltaZ.toFixed(4)}, ${ciHighDeltaZ.toFixed(4)}]`, "delta z +/- z * SE(delta z)"],
      ],
    },
  });
}
