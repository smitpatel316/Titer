// Holsti (1969) inter-coder reliability CR = 2*M / (N1 + N2) for unequal coding totals (Roadmap S2-478).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parseHolstiText(raw: string): Result<{ matches: number; n1: number; n2: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 3) return { ok: false, error: "Enter 3 non-negative integers: matches n1 n2 (e.g. 40 45 55)." };
  const [matches, n1, n2] = tokens.map(strictNum);
  if (![matches, n1, n2].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "matches, n1, n2 must be non-negative integers." };
  return { ok: true, matches, n1, n2 };
}

export function computeHolstiAgree(input: { matches: number; n1: number; n2: number }): Result<{
  holstiCR: number; matches: number; tableData: TableData;
}> {
  const { matches, n1, n2 } = input ?? {};
  if (![matches, n1, n2].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers matches, n1, n2." };
  }
  if (n1 + n2 <= 0) return { ok: false, error: "Total decisions N1 + N2 must be > 0." };
  if (matches > Math.min(n1, n2)) return { ok: false, error: "Agreed decisions M cannot exceed min(N1, N2)." };
  const s = Math.max(matches, n1, n2);
  const holstiCR = Math.max(0, Math.min(1, (2 * (matches / s)) / ((n1 / s) + (n2 / s))));
  return finiteOk({
    ok: true, holstiCR, matches,
    tableData: {
      columns: ["Holsti Inter-Coder Metric", "Value", "Notes"],
      rows: [
        ["Holsti CR", holstiCR.toFixed(4), "2*M / (N1 + N2), range [0, 1]"],
        ["Agreed decisions (M)", String(matches), "Exact inter-coder matches"],
        ["Coder totals (N1, N2)", `${String(n1)}, ${String(n2)}`, "Supports unequal unit counts per coder"],
      ],
    },
  });
}
