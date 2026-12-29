// Jonckheere-Terpstra test for ordered alternatives across groups
// (Roadmap S2-247). Normal approximation, tie-corrected variance.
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
  // Hollander-Wolfe tie-corrected variance (as in ordered-trend-suite);
  // the no-tie form overstates variance whenever values tie.
  const tieCounts = new Map<number, number>();
  for (const v of groups.flat()) tieCounts.set(v, (tieCounts.get(v) ?? 0) + 1);
  const ts = [...tieCounts.values()];
  const termA = n * (n - 1) * (2 * n + 5)
    - groups.reduce((s, g) => s + g.length * (g.length - 1) * (2 * g.length + 5), 0)
    - ts.reduce((s, t) => s + t * (t - 1) * (2 * t + 5), 0);
  const sumN3 = groups.reduce((s, g) => s + g.length * (g.length - 1) * (g.length - 2), 0);
  const sumT3 = ts.reduce((s, t) => s + t * (t - 1) * (t - 2), 0);
  const termB = n >= 3 ? (sumN3 * sumT3) / (36 * n * (n - 1) * (n - 2)) : 0;
  const termC = (groups.reduce((s, g) => s + g.length * (g.length - 1), 0)
    * ts.reduce((s, t) => s + t * (t - 1), 0)) / (8 * n * (n - 1));
  const variance = Math.max(0, termA / 72 + termB + termC);
  // Continuity correction: without it [1] vs [2] read p=0.159 for an
  // exact one-sided p of 0.5, and 2/2/2 separated groups p=0.0086
  // for an exact 1/90 = 0.0111. All-tied data has variance 0, z=0.
  const diff = j - expected;
  const z = variance > 0
    ? Math.sign(diff) * Math.max(0, Math.abs(diff) - 0.5) / Math.sqrt(variance) : 0;
  const pIncreasing = 1 - normalCdf(z);
  if (![j, z, pIncreasing].every(Number.isFinite))
    return { ok: false, error: "Result is not finite; check magnitudes." };
  return { ok: true, groups: groups.length, n, j, expected, z, pIncreasing, tableData: {
    columns: ["Jonckheere-Terpstra trend", "Value"],
    rows: [["Groups / N", `${groups.length} / ${n}`], ["J", j.toPrecision(5)],
      ["Expected under H0", expected.toPrecision(5)],
      ["z, one-sided p (increasing)", `${z.toPrecision(4)}, p=${pIncreasing.toPrecision(3)}`],
      ["Note", "Groups in hypothesized order; normal approximation with continuity correction, tie-corrected variance"]],
  } };
}
