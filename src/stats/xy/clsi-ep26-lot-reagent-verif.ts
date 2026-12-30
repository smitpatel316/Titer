// CLSI EP26-A reagent lot-to-lot verification (Roadmap S2-302).
import type { TableData } from "../../store/types";
import { normalQuantile } from "../distributions";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export interface Ep26Pair {
  oldLot: number;
  newLot: number;
}

export function parseEp26PairsText(raw: string): Result<{ pairs: Ep26Pair[] }> {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 5) {
    return { ok: false, error: "Enter at least 5 paired patient samples (oldLot, newLot)." };
  }
  const pairs: Ep26Pair[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[\t,;]+|\s+/).filter(Boolean);
    if (parts.length !== 2) {
      return { ok: false, error: `Row ${i + 1}: expected exactly 2 finite numbers (oldLot newLot).` };
    }
    const oldLot = Number(parts[0]);
    const newLot = Number(parts[1]);
    if (!Number.isFinite(oldLot) || !Number.isFinite(newLot)) {
      return { ok: false, error: `Row ${i + 1}: values must be finite numbers.` };
    }
    pairs.push({ oldLot, newLot });
  }
  return finiteOk({ ok: true, pairs });
}

export interface ClsiEp26Result {
  n: number;
  meanDiff: number;
  sdDiff: number;
  rejectionLimit: number;
  criticalDiff: number;
  pass: boolean;
  tableData: TableData;
}

export function computeClsiEp26LotReagentVerif(input: {
  pairs: Ep26Pair[];
  criticalDiff: number;
  repeatabilitySd?: number;
  beta?: number;
}): Result<ClsiEp26Result> {
  const pairs = input?.pairs;
  const criticalDiff = input?.criticalDiff;
  const repeatabilitySd = input?.repeatabilitySd;
  const beta = input?.beta ?? 0.1;

  if (!Array.isArray(pairs) || pairs.length < 5) {
    return { ok: false, error: "Provide at least 5 paired lot comparison samples." };
  }
  if (!Number.isFinite(criticalDiff) || criticalDiff <= 0) {
    return { ok: false, error: "Critical difference (CD) must be finite and > 0." };
  }
  if (repeatabilitySd === undefined || !Number.isFinite(repeatabilitySd) || repeatabilitySd < 0) {
    return { ok: false, error: "Repeatability SD (sr) is required and must be finite and >= 0; without it no EP26 rejection limit can be formed." };
  }
  if (!Number.isFinite(beta) || beta <= 0 || beta >= 0.5) {
    return { ok: false, error: "Type II risk β must lie in (0, 0.5)." };
  }
  const diffs: number[] = [];
  for (let i = 0; i < pairs.length; i++) {
    const p = pairs[i];
    if (!p || !Number.isFinite(p.oldLot) || !Number.isFinite(p.newLot)) {
      return { ok: false, error: `Pair ${i + 1}: values must be finite.` };
    }
    const d = p.newLot - p.oldLot;
    if (!Number.isFinite(d)) {
      return { ok: false, error: `Pair ${i + 1}: lot difference is too extreme to represent (overflow).` };
    }
    diffs.push(d);
  }
  const n = diffs.length;
  const meanDiff = diffs.reduce((s, v) => s + v / n, 0);
  const devScale = Math.max(...diffs.map((v) => Math.abs(v - meanDiff)));
  const sdDiff = devScale === 0
    ? 0
    : devScale * Math.sqrt(diffs.reduce((s, v) => s + ((v - meanDiff) / devScale) ** 2, 0) / (n - 1));
  const zBeta = normalQuantile(1 - beta);
  const rejectionLimit = criticalDiff - zBeta * Math.sqrt(2 / n) * repeatabilitySd;
  if (!Number.isFinite(meanDiff) || !Number.isFinite(sdDiff) || !Number.isFinite(rejectionLimit)) {
    return { ok: false, error: "Values are too extreme to represent the EP26 statistics (overflow)." };
  }
  if (rejectionLimit <= 0) {
    return { ok: false, error: "Rejection limit is not positive: this design (n, sr, CD) cannot verify the lot change; increase n or revisit CD/sr." };
  }
  const pass = Math.abs(meanDiff) <= rejectionLimit;

  const tableData: TableData = {
    columns: ["CLSI EP26 Lot Verification", "Value", "Verdict"],
    rows: [
      ["Pairs (n) / Repeatability sr", `${n} / ${repeatabilitySd.toFixed(3)}`, `β = ${beta}`],
      ["Mean Diff (New − Old)", meanDiff.toFixed(4), `SD = ${sdDiff.toFixed(4)}`],
      ["Critical Diff (CD) / Rejection Limit", `${criticalDiff.toFixed(4)} / ±${rejectionLimit.toFixed(4)}`, pass ? "PASS" : "FAIL"],
    ],
  };

  return finiteOk({ ok: true, n, meanDiff, sdDiff, rejectionLimit, criticalDiff, pass, tableData });
}
