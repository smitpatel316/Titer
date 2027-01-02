// Swaminathan, Hambleton & Algina (1974) mastery-classification consistency P_o and k_m (Roadmap S2-482).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parseSwaminathanText(raw: string): Result<{ mm: number; mn: number; nm: number; nn: number }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length !== 4) return { ok: false, error: "Enter 4 non-negative integers: mm mn nm nn (test-retest mastery table)." };
  const [mm, mn, nm, nn] = tokens.map(strictNum);
  if (![mm, mn, nm, nn].every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: "mm, mn, nm, nn must be non-negative integers." };
  return { ok: true, mm, mn, nm, nn };
}

export function computeSwaminathanK(input: { mm: number; mn: number; nm: number; nn: number }): Result<{
  pConsistency: number; pChance: number; kappaMastery: number; tableData: TableData;
}> {
  const { mm, mn, nm, nn } = input ?? {};
  if (![mm, mn, nm, nn].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Require non-negative integers mm, mn, nm, nn." };
  }
  const s = Math.max(mm, mn, nm, nn);
  if (s <= 0) return { ok: false, error: "Total examinees N = mm+mn+nm+nn must be > 0." };
  const a = mm / s; const b = mn / s; const c = nm / s; const d = nn / s;
  const n = a + b + c + d;
  const pConsistency = (a + d) / n;
  const pChance = ((a + b) / n) * ((a + c) / n) + ((c + d) / n) * ((b + d) / n);
  const denom = 1 - pChance;
  if (denom <= 0) return { ok: false, error: "Degenerate marginals: chance consistency P_c = 1; k_m is undefined." };
  const kappaMastery = Math.max(-1, Math.min(1, (pConsistency - pChance) / denom));
  return finiteOk({
    ok: true, pConsistency, pChance, kappaMastery,
    tableData: {
      columns: ["Swaminathan-Hambleton Metric", "Value", "Notes"],
      rows: [
        ["Decision consistency (P_o)", pConsistency.toFixed(4), "(mm + nn) / N across parallel administrations"],
        ["Chance consistency (P_c)", pChance.toFixed(4), "Marginal mastery product baseline"],
        ["Mastery kappa (k_m)", kappaMastery.toFixed(4), "(P_o - P_c) / (1 - P_c)"],
        ["Counts (mm,mn,nm,nn)", `${String(mm)}, ${String(mn)}, ${String(nm)}, ${String(nn)}`, "Test-retest mastery classification"],
      ],
    },
  });
}
