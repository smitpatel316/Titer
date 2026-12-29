// Jonckheere-Terpstra test for ordered alternatives across groups
// (Roadmap S2-247). Normal approximation, no-tie variance.
import type { TableData } from "../../store/types";
import { normalCdf } from "../distributions";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseGroupsText(raw: string): Result<{ groups: number[][] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const groups: number[][] = [];
  for (let i = 0; i < lines.length; i++) {
    if (i === 0 && /^groups?$/i.test(lines[i])) continue;
    const parts = lines[i].split(/[,;\t ]+/).filter(Boolean);
    if (!parts.length || parts.some((p) => !Number.isFinite(Number(p)) || /^[+-]?(nan|inf)/i.test(p)))
      return { ok: false, error: `Group row ${i + 1} must be finite numbers.` };
    groups.push(parts.map(Number));
  }
  if (groups.length < 2) return { ok: false, error: "Provide at least 2 groups, one per line." };
  return { ok: true, groups };
}
export interface JtResult { groups: number; n: number; j: number; expected: number; z: number; pIncreasing: number; tableData: TableData }
export function computeJonckheereTerpstraTrend(input: { groups: number[][] }): Result<JtResult> {
  const groups = input?.groups;
  if (!Array.isArray(groups) || groups.length < 2 || groups.some((g) => !Array.isArray(g) || !g.length))
    return { ok: false, error: "Provide at least 2 non-empty groups." };
  const n = groups.reduce((a, g) => a + g.length, 0);
  if (n > 2000) return { ok: false, error: "At most 2000 observations are supported." };
  if (groups.flat().some((v) => !Number.isFinite(v)))
    return { ok: false, error: "All values must be finite." };
  let j = 0;
  for (let a = 0; a < groups.length; a++) for (let b = a + 1; b < groups.length; b++)
    for (const x of groups[a]) for (const y of groups[b]) j += x < y ? 1 : x === y ? 0.5 : 0;
  const expected = (n * n - groups.reduce((s, g) => s + g.length ** 2, 0)) / 4;
  const variance = (n * n * (2 * n + 3)
    - groups.reduce((s, g) => s + g.length ** 2 * (2 * g.length + 3), 0)) / 72;
  if (!(variance > 0)) return { ok: false, error: "Group sizes give no variance." };
  const z = (j - expected) / Math.sqrt(variance);
  const pIncreasing = 1 - normalCdf(z);
  if (![j, z, pIncreasing].every(Number.isFinite))
    return { ok: false, error: "Result is not finite; check magnitudes." };
  return { ok: true, groups: groups.length, n, j, expected, z, pIncreasing, tableData: {
    columns: ["Jonckheere-Terpstra trend", "Value"],
    rows: [["Groups / N", `${groups.length} / ${n}`], ["J", j.toPrecision(5)],
      ["Expected under H0", expected.toPrecision(5)],
      ["z, one-sided p (increasing)", `${z.toPrecision(4)}, p=${pIncreasing.toPrecision(3)}`],
      ["Note", "Groups in hypothesized order; normal approximation, variance unadjusted for ties"]],
  } };
}
