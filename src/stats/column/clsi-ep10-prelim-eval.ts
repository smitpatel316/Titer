// CLSI EP10-A3 preliminary quantitative evaluation (Roadmap S2-304).
// Standard 10-position run order: M-H-L-M-M-L-L-H-H-M
import type { TableData } from "../../store/types";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

// Positions (0-based): M=0, H=1, L=2, M=3, M=4, L=5, L=6, H=7, H=8, M=9
const EP10_LEVELS: readonly ("L" | "M" | "H")[] = ["M", "H", "L", "M", "M", "L", "L", "H", "H", "M"];

export function parseEp10RunsText(raw: string): Result<{ runs: number[][] }> {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 1) {
    return { ok: false, error: "Enter at least 1 run row of 10 numbers (M-H-L-M-M-L-L-H-H-M)." };
  }
  const runs: number[][] = [];
  for (let r = 0; r < lines.length; r++) {
    const parts = lines[r].split(/[\t,;]+|\s+/).filter(Boolean);
    if (parts.length !== 10) {
      return { ok: false, error: `Run ${r + 1}: expected exactly 10 finite values (M-H-L-M-M-L-L-H-H-M).` };
    }
    const vals: number[] = [];
    for (let c = 0; c < 10; c++) {
      const n = Number(parts[c]);
      if (!Number.isFinite(n)) {
        return { ok: false, error: `Run ${r + 1}, pos ${c + 1}: invalid number "${parts[c]}".` };
      }
      vals.push(n);
    }
    runs.push(vals);
  }
  return finiteOk({ ok: true, runs });
}

export interface ClsiEp10Result {
  nRuns: number;
  biasLow: number;
  biasMid: number;
  biasHigh: number;
  carryoverLow: number;
  driftSlopePerPos: number;
  repeatabilitySd: number;
  tableData: TableData;
}

export function computeClsiEp10PrelimEval(input: {
  runs: number[][];
  lowTarget: number;
  midTarget: number;
  highTarget: number;
}): Result<ClsiEp10Result> {
  const { runs, lowTarget, midTarget, highTarget } = input ?? {};
  if (!Array.isArray(runs) || runs.length < 1) {
    return { ok: false, error: "Provide at least 1 run of 10 EP10 measurements." };
  }
  if (![lowTarget, midTarget, highTarget].every(Number.isFinite) || !(lowTarget < midTarget && midTarget < highTarget)) {
    return { ok: false, error: "Targets must be finite with low < mid < high." };
  }
  const targetOf = { L: lowTarget, M: midTarget, H: highTarget } as const;
  const diffs: Record<"L" | "M" | "H", number[]> = { L: [], M: [], H: [] };
  const lAfterH: number[] = [];
  const lAfterL: number[] = [];
  const posX: number[] = [];
  const posErr: number[] = [];

  for (let r = 0; r < runs.length; r++) {
    const row = runs[r];
    if (!Array.isArray(row) || row.length !== 10 || row.some((v) => !Number.isFinite(v))) {
      return { ok: false, error: `Run ${r + 1} must contain exactly 10 finite numbers.` };
    }
    for (let i = 0; i < 10; i++) {
      const lvl = EP10_LEVELS[i];
      const err = row[i] - targetOf[lvl];
      if (!Number.isFinite(err)) {
        return { ok: false, error: `Run ${r + 1}, pos ${i + 1}: error vs target is too extreme to represent (overflow).` };
      }
      diffs[lvl].push(err);
      posX.push(i + 1);
      posErr.push(err);
    }
    // Classic EP10 carryover on Low: pos 2 follows H (pos 1); pos 6 follows L (pos 5)
    lAfterH.push(row[2]);
    lAfterL.push(row[6]);
  }

  const mean = (arr: number[]) => arr.reduce((s, v) => s + v / arr.length, 0);
  const biasLow = mean(diffs.L);
  const biasMid = mean(diffs.M);
  const biasHigh = mean(diffs.H);
  const carryoverLow = mean(lAfterH) - mean(lAfterL);

  // Linear drift slope of error vs position 1..10, with errors demeaned
  // within level so level-specific bias is not mistaken for drift.
  const levelMeanErr = { L: biasLow, M: biasMid, H: biasHigh } as const;
  const demeanedErr = posErr.map((e, i) => e - levelMeanErr[EP10_LEVELS[i % 10]]);
  const xBar = mean(posX);
  const eBar = mean(demeanedErr);
  let sxx = 0;
  let sxe = 0;
  for (let i = 0; i < posX.length; i++) {
    const dx = posX[i] - xBar;
    sxx += dx * dx;
    sxe += dx * (demeanedErr[i] - eBar);
  }
  const driftSlopePerPos = sxx > 0 ? sxe / sxx : 0;

  // Pooled within-level repeatability SD
  let ssWithin = 0;
  let dfWithin = 0;
  for (const lvl of ["L", "M", "H"] as const) {
    const m = mean(diffs[lvl]);
    for (const v of diffs[lvl]) ssWithin += (v - m) * (v - m);
    dfWithin += diffs[lvl].length - 1;
  }
  const repeatabilitySd = dfWithin > 0 ? Math.sqrt(ssWithin / dfWithin) : 0;
  if (![biasLow, biasMid, biasHigh, carryoverLow, driftSlopePerPos, repeatabilitySd].every(Number.isFinite)) {
    return { ok: false, error: "Values are too extreme to represent the EP10 statistics (overflow)." };
  }

  const tableData: TableData = {
    columns: ["CLSI EP10 Prelim Metric", "Value", "Note"],
    rows: [
      ["Runs (days × 10)", `${runs.length} (${runs.length * 10} obs)`, "M-H-L-M-M-L-L-H-H-M"],
      ["Bias (L / M / H)", `${biasLow.toFixed(3)} / ${biasMid.toFixed(3)} / ${biasHigh.toFixed(3)}`, "Observed − Target"],
      ["Carryover (L after H − L after L)", carryoverLow.toFixed(3), "Pos 3 vs Pos 7"],
      ["Linear Drift Slope / Repeatability SD", `${driftSlopePerPos.toFixed(4)} / ${repeatabilitySd.toFixed(3)}`, "per position / pooled sr"],
    ],
  };

  return finiteOk({ ok: true, nRuns: runs.length, biasLow, biasMid, biasHigh, carryoverLow, driftSlopePerPos, repeatabilitySd, tableData });
}
