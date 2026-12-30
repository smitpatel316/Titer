// CLSI EP31 comparative method verification & drift tolerance (Roadmap S2-326).
import type { TableData } from "../../store/types";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseEp31PairsText(raw: string): Result<{ ref: number[]; test: number[] }> {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 5) {
    return { ok: false, error: "Enter at least 5 paired rows: reference test." };
  }
  const ref: number[] = [];
  const test: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[\t,;]+|\s+/).filter(Boolean);
    if (parts.length !== 2) {
      return { ok: false, error: `Row ${i + 1}: expected exactly 2 numbers (ref test).` };
    }
    const a = Number(parts[0]);
    const b = Number(parts[1]);
    if (!Number.isFinite(a) || !Number.isFinite(b)) {
      return { ok: false, error: `Row ${i + 1}: invalid finite number.` };
    }
    ref.push(a);
    test.push(b);
  }
  return finiteOk({ ok: true, ref, test });
}

export interface ClsiEp31Result {
  n: number;
  meanDiff: number;
  sdDiff: number;
  loaLo: number;
  loaHi: number;
  withinTolCount: number;
  pctWithinTol: number;
  tableData: TableData;
}

export function computeClsiEp31Verification(input: {
  ref: number[];
  test: number[];
  tolerance?: number;
}): Result<ClsiEp31Result> {
  const { ref, test } = input ?? {};
  const tolerance = input?.tolerance ?? 5;
  if (
    !Array.isArray(ref) || !Array.isArray(test) ||
    ref.length < 5 || ref.length !== test.length ||
    !Number.isFinite(tolerance) || tolerance <= 0
  ) {
    return { ok: false, error: "Provide >= 5 finite paired values and tolerance > 0." };
  }
  if (ref.some((v) => !Number.isFinite(v)) || test.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "All values must be finite numbers." };
  }
  const n = ref.length;
  const diffs = ref.map((r, i) => test[i] - r);
  const meanDiff = diffs.reduce((s, v) => s + v, 0) / n;
  const sdDiff = Math.sqrt(diffs.reduce((s, v) => s + (v - meanDiff) * (v - meanDiff), 0) / (n - 1));
  const loaLo = meanDiff - 1.96 * sdDiff;
  const loaHi = meanDiff + 1.96 * sdDiff;
  const withinTolCount = diffs.filter((d) => Math.abs(d) <= tolerance).length;
  const pctWithinTol = (withinTolCount / n) * 100;

  const tableData: TableData = {
    columns: ["CLSI EP31 Verification Metric", "Value", "Criterion"],
    rows: [
      ["Pairs (n)", String(n), `Tolerance ±${tolerance.toFixed(2)}`],
      ["Mean Bias (Test - Ref)", meanDiff.toPrecision(4), `SD diff = ${sdDiff.toPrecision(4)}`],
      ["95% Limits of Agreement", `[${loaLo.toPrecision(4)}, ${loaHi.toPrecision(4)}]`, "Mean ± 1.96·SD"],
      ["Within Tolerance", `${withinTolCount}/${n} (${pctWithinTol.toFixed(1)}%)`, pctWithinTol >= 95 ? ">=95% within tolerance" : "<95% within tolerance"],
    ],
  };

  return finiteOk({ ok: true, n, meanDiff, sdDiff, loaLo, loaHi, withinTolCount, pctWithinTol, tableData });
}
