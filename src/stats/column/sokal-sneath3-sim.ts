// Sokal-Sneath-3 match/mismatch odds ratio (a+d)/(b+c) and log2 match odds (Roadmap S2-448).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseSokalSneath3Text(raw: string): Result<{ a: number; b: number; c: number; d: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 non-negative integers: a b c d (2x2 match table)." };
  const [a, b, c, d] = tokens.map(Number);
  if (![a, b, c, d].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "a, b, c, d must be non-negative integers." };
  return { ok: true, a, b, c, d };
}

export function computeSokalSneath3(input: { a: number; b: number; c: number; d: number }): Result<{
  ss3Ratio: number; log2MatchRatio: number | null; tableData: TableData;
}> {
  const { a, b, c, d } = input ?? {};
  if (![a, b, c, d].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers a, b, c, d." };
  }
  const scale = Math.max(a, b, c, d);
  if (scale <= 0) return { ok: false, error: "Require b + c > 0 (finite match/mismatch ratio)." };
  const [A, B, C, D] = [a / scale, b / scale, c / scale, d / scale];
  const mismatches = b + c;
  if (B + C <= 0) return { ok: false, error: "Require b + c > 0 (finite match/mismatch ratio)." };
  const matches = a + d;
  const ss3Ratio = (A + D) / (B + C);
  const log2MatchRatio = A + D > 0 ? Math.log2(ss3Ratio) : null;
  return finiteOk({
    ok: true, ss3Ratio, log2MatchRatio,
    tableData: {
      columns: ["Sokal-Sneath-3 Metric", "Value", "Notes"],
      rows: [
        ["Match/mismatch ratio (SS3)", ss3Ratio.toFixed(4), "(a + d) / (b + c)"],
        ["log2 match odds", log2MatchRatio === null ? "undefined (no matches)" : log2MatchRatio.toFixed(4), "log2((a+d)/(b+c))"],
        ["2x2 Counts (a,b,c,d)", `${a}, ${b}, ${c}, ${d}`, Number.isFinite(matches) && Number.isFinite(mismatches) ? `Matches=${matches}, Mismatches=${mismatches}` : "Match/mismatch sums exceed finite range (scaled counts used)"],
      ],
    },
  });
}
