// Additive interaction: RERI, attributable proportion and synergy index
// from a 2x2 exposure layout, delta-method CI (Roadmap S2-226).
import type { TableData } from "../../store/types";
import { normalQuantile } from "../distributions";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export interface ReriGroup { cases: number; total: number }
export type ReriGroups = Record<"00" | "10" | "01" | "11", ReriGroup>;

export function parseReriText(raw: string): Result<{ groups: ReriGroups }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length !== 4) return { ok: false, error: "Provide 4 rows: '00, cases, total' for 00, 10, 01, 11." };
  const groups = {} as ReriGroups;
  for (const line of lines) {
    const parts = line.split(/[,;\t\s]+/).filter(Boolean);
    if (parts.length !== 3 || !["00", "10", "01", "11"].includes(parts[0])) {
      return { ok: false, error: `Row "${line}" must be: 00|10|01|11, cases, total.` };
    }
    const label = parts[0] as keyof ReriGroups;
    if (groups[label]) return { ok: false, error: `Duplicate group ${label}.` };
    if (!/^\d+$/.test(parts[1]) || !/^\d+$/.test(parts[2])) {
      return { ok: false, error: `Group ${label} counts must be non-negative integers.` };
    }
    groups[label] = { cases: Number(parts[1]), total: Number(parts[2]) };
  }
  return { ok: true, groups };
}

export interface ReriResult {
  rr10: number; rr01: number; rr11: number;
  reri: number; reriLo: number; reriHi: number;
  attributableProportion: number;
  synergyIndex: number | null;
  tableData: TableData;
}

export function computeReri(input: { groups: ReriGroups }): Result<ReriResult> {
  const groups = input?.groups;
  const labels = ["00", "10", "01", "11"] as const;
  if (!groups || labels.some((l) => !groups[l]
      || !Number.isInteger(groups[l].cases) || !Number.isInteger(groups[l].total)
      || groups[l].cases <= 0 || groups[l].total < groups[l].cases)) {
    return { ok: false, error: "Each group needs integer cases > 0 and total >= cases (zero cells make RR undefined)." };
  }
  const risk = (l: keyof ReriGroups) => groups[l].cases / groups[l].total;
  const rr10 = risk("10") / risk("00");
  const rr01 = risk("01") / risk("00");
  const rr11 = risk("11") / risk("00");
  const reri = rr11 - rr10 - rr01 + 1;
  const attributableProportion = reri / rr11;
  const synergyDenom = (rr10 - 1) + (rr01 - 1);
  const synergyIndex = synergyDenom > 0 ? (rr11 - 1) / synergyDenom : null;
  // Delta method on log RRs; shared reference group induces covariance
  // Var(log risk00) between every pair.
  const varLogRisk = (l: keyof ReriGroups) => 1 / groups[l].cases - 1 / groups[l].total;
  const v00 = varLogRisk("00");
  const vars = [varLogRisk("10") + v00, varLogRisk("01") + v00, varLogRisk("11") + v00];
  const grad = [-rr10, -rr01, rr11];
  let varReri = 0;
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      varReri += grad[i] * grad[j] * (i === j ? vars[i] : v00);
    }
  }
  const se = Math.sqrt(Math.max(0, varReri));
  const z = normalQuantile(0.975);
  const reriLo = reri - z * se;
  const reriHi = reri + z * se;
  if (![rr10, rr01, rr11, reri, reriLo, reriHi, attributableProportion].every(Number.isFinite)
      || (synergyIndex !== null && !Number.isFinite(synergyIndex))) {
    return { ok: false, error: "Result is not finite; check input magnitudes." };
  }
  const tableData: TableData = {
    columns: ["Additive interaction (RERI)", "Value"],
    rows: [
      ["RR10 / RR01 / RR11", `${rr10.toFixed(3)} / ${rr01.toFixed(3)} / ${rr11.toFixed(3)}`],
      ["RERI", `${reri.toFixed(3)} (95% CI ${reriLo.toFixed(3)} to ${reriHi.toFixed(3)})`],
      ["Attributable proportion", attributableProportion.toFixed(3)],
      ["Synergy index", synergyIndex === null ? "undefined (RR10+RR01 <= 2)" : synergyIndex.toFixed(3)],
    ],
  };
  return { ok: true, rr10, rr01, rr11, reri, reriLo, reriHi, attributableProportion, synergyIndex, tableData };
}
