// Cliff's delta and the Vargha-Delaney A (probability of
// superiority) for two independent groups, with a Hanley-McNeil
// AUC-style CI for A mapped back to delta (Roadmap S2-232).
import type { TableData } from "../../store/types";
import { normalQuantile } from "../distributions";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseTwoGroupText(raw: string): Result<{ a: number[]; b: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length !== 2) return { ok: false, error: "Provide exactly two rows: group A values, then group B values." };
  const groups: number[][] = [];
  for (let i = 0; i < 2; i++) {
    const tokens = lines[i].split(/[,;\t\s]+/).filter(Boolean)
      .filter((t, j) => !(j === 0 && /^[a-z]$/i.test(t)));
    if (tokens.length < 2) return { ok: false, error: `Group ${i === 0 ? "A" : "B"} needs at least 2 values.` };
    if (tokens.some((t) => /^[+-]?(nan|inf(inity)?)$/i.test(t) || !Number.isFinite(Number(t)))) {
      return { ok: false, error: `Group ${i === 0 ? "A" : "B"} contains an invalid value.` };
    }
    groups.push(tokens.map(Number));
  }
  return { ok: true, a: groups[0], b: groups[1] };
}

export interface CliffResult {
  na: number;
  nb: number;
  delta: number;
  aStat: number;
  ciLo: number;
  ciHi: number;
  magnitude: string;
  tableData: TableData;
}

export function computeCliffDelta(input: { a: number[]; b: number[] }): Result<CliffResult> {
  const { a, b } = input ?? ({} as never);
  if (!Array.isArray(a) || !Array.isArray(b) || a.length < 2 || b.length < 2) {
    return { ok: false, error: "Provide two groups with at least 2 values each." };
  }
  if (a.length * b.length > 25_000_000) return { ok: false, error: "Group sizes are too large (pairwise cap)." };
  if ([...a, ...b].some((v) => !Number.isFinite(v))) return { ok: false, error: "All values must be finite." };
  let greater = 0;
  let less = 0;
  let ties = 0;
  for (const x of a) for (const y of b) {
    if (x > y) greater++;
    else if (x < y) less++;
    else ties++;
  }
  const pairs = a.length * b.length;
  const delta = (greater - less) / pairs;
  const aStat = (greater + 0.5 * ties) / pairs;
  const q1 = aStat / (2 - aStat);
  const q2 = (2 * aStat * aStat) / (1 + aStat);
  const varA = (aStat * (1 - aStat) + (a.length - 1) * (q1 - aStat ** 2) + (b.length - 1) * (q2 - aStat ** 2)) / pairs;
  const seA = Math.sqrt(Math.max(0, varA));
  const z = normalQuantile(0.975);
  const ciLo = Math.max(-1, 2 * Math.max(0, aStat - z * seA) - 1);
  const ciHi = Math.min(1, 2 * Math.min(1, aStat + z * seA) - 1);
  const ad = Math.abs(delta);
  const magnitude = ad < 0.147 ? "negligible" : ad < 0.33 ? "small" : ad < 0.474 ? "medium" : "large";
  const tableData: TableData = {
    columns: ["Cliff's delta / Vargha-Delaney A", "Value"],
    rows: [
      ["Group sizes", `${a.length} vs ${b.length}`],
      ["Cliff's delta", `${delta.toFixed(3)} (95% CI ${ciLo.toFixed(3)} to ${ciHi.toFixed(3)}, ${magnitude})`],
      ["Vargha-Delaney A = P(A>B)+0.5P(tie)", aStat.toFixed(3)],
      ["Pairs A>B / A<B / tied", `${greater} / ${less} / ${ties}`],
    ],
  };
  return { ok: true, na: a.length, nb: b.length, delta, aStat, ciLo, ciHi, magnitude, tableData };
}
