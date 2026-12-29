// CFSE/CellTrace proliferation indices from generation counts:
// division index, proliferation index, % divided and expansion index
// via precursor frequencies count / 2^generation (Roadmap S2-258).
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export interface GenerationRow { generation: number; count: number }
export function parseGenerationText(raw: string): Result<{ generations: GenerationRow[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const generations: GenerationRow[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (i === 0 && /^generation\s*[,;\t ]\s*count$/i.test(lines[i])) continue;
    const parts = lines[i].split(/[,;\t ]+/).filter(Boolean);
    if (parts.length !== 2 || parts.some((p) => !Number.isFinite(Number(p)) || /^[+-]?(nan|inf)/i.test(p)))
      return { ok: false, error: `Row ${i + 1} must be generation, count.` };
    generations.push({ generation: Number(parts[0]), count: Number(parts[1]) });
  }
  if (!generations.length) return { ok: false, error: "Provide at least one generation row." };
  return { ok: true, generations };
}
export interface CfseResult {
  divisionIndex: number; proliferationIndex: number | null;
  pctDivided: number; expansionIndex: number; tableData: TableData;
}
export function computeCfseDivisionIndex(input: { generations: GenerationRow[] }): Result<CfseResult> {
  const generations = input?.generations;
  if (!Array.isArray(generations) || !generations.length)
    return { ok: false, error: "Provide at least one generation row." };
  if (generations.length > 100) return { ok: false, error: "At most 100 generation rows are supported." };
  if (generations.some((g) => !Number.isInteger(g?.generation) || g.generation < 0 || g.generation > 30
      || !Number.isFinite(g?.count) || g.count < 0))
    return { ok: false, error: "Generation must be an integer 0-30 and count non-negative." };
  const scale = generations.reduce((a, g) => Math.max(a, g.count), 0);
  if (!(scale > 0)) return { ok: false, error: "At least one count must be positive." };
  const precursors = generations.map((g) => (g.count / scale) / 2 ** g.generation);
  const totalPrecursors = precursors.reduce((a, b) => a + b, 0);
  const totalCells = generations.reduce((a, g) => a + g.count / scale, 0);
  const weighted = generations.reduce((a, g, i) => a + g.generation * precursors[i], 0);
  const divisionIndex = weighted / totalPrecursors;
  const dividedPrecursors = generations.reduce(
    (a, g, i) => a + (g.generation > 0 ? precursors[i] : 0), 0);
  const proliferationIndex = dividedPrecursors > 0 ? weighted / dividedPrecursors : null;
  const undivided = generations.reduce(
    (a, g, i) => a + (g.generation === 0 ? precursors[i] : 0), 0);
  const pctDivided = 100 * (1 - undivided / totalPrecursors);
  const expansionIndex = totalCells / totalPrecursors;
  if (![divisionIndex, pctDivided, expansionIndex].every(Number.isFinite)
      || (proliferationIndex !== null && !Number.isFinite(proliferationIndex)))
    return { ok: false, error: "Result is not finite; check magnitudes." };
  return { ok: true, divisionIndex, proliferationIndex, pctDivided, expansionIndex, tableData: {
    columns: ["CFSE division index", "Value"],
    rows: [["Division index", divisionIndex.toPrecision(5)],
      ["Proliferation index", proliferationIndex === null ? "n/a (no divided precursors)" : proliferationIndex.toPrecision(5)],
      ["% divided (precursors)", pctDivided.toPrecision(4)],
      ["Expansion index", expansionIndex.toPrecision(4)],
      ["Assumptions", "Precursor frequency = count / 2^generation; generation 0 = undivided peak"]],
  } };
}
