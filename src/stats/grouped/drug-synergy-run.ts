// Drug-combination synergy as a first-class analysis (Batch 7 wiring of
// the pure engine in drug-synergy.ts + the heatmap in
// views/graphs/synergy-heatmap.ts): a Grouped table whose row titles are
// drug A doses (first row 0) and whose group titles are drug B doses
// (first group 0); each cell holds replicate responses, averaged.
// Bliss, HSA, Loewe and ZIP mean/max/min delta scores with the usual
// >10 synergistic / <-10 antagonistic classification.
import type { AnalysisOutcome, Column, DrugSynergyParams, StatRow } from "../types";
import { computeDrugSynergy, type SynergyInput } from "./drug-synergy";

/** Parse the grouped dose matrix, or an error naming the bad title. */
export function synergyInputFromColumns(
  columns: Column[],
  rowTitles: (string | null)[],
  params: DrugSynergyParams = {},
): SynergyInput | { error: string } {
  const groups = new Map<string, Column[]>();
  for (const c of columns) {
    const set = c.set ?? c.name;
    const list = groups.get(set) ?? [];
    list.push(c);
    groups.set(set, list);
  }
  const dosesB: number[] = [];
  for (const set of groups.keys()) {
    // Number("") === 0: a blank group title must not silently become
    // the 0-dose control (sweep 176 A12).
    if (!set.trim()) {
      return {
        error: `Drug synergy needs numeric drug B doses as group titles — a group title is blank. Title each group with its drug B dose (first group 0).`,
      };
    }
    const dose = Number(set.trim());
    if (!Number.isFinite(dose)) {
      return {
        error: `Drug synergy needs numeric drug B doses as group titles — "${set}" is not a number. Title each group with its drug B dose (first group 0).`,
      };
    }
    dosesB.push(dose);
  }
  if (dosesB.length < 2) {
    return { error: "Drug synergy needs at least two drug B dose groups (0 and one or more doses)." };
  }
  const rowCount = Math.max(...columns.map((c) => c.byRow.length), rowTitles.length);
  const dosesA: number[] = [];
  const matrix: number[][] = [];
  for (let r = 0; r < rowCount; r++) {
    const title = rowTitles[r]?.trim();
    const cells: number[] = [];
    let any = false;
    for (const set of groups.keys()) {
      const vals = (groups.get(set) ?? [])
        .map((c) => c.byRow[r])
        .filter((v): v is number => v != null && Number.isFinite(v));
      if (vals.length) any = true;
      cells.push(vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : Number.NaN);
    }
    if (!any && !title) continue;
    const dose = Number(title);
    if (!title || !Number.isFinite(dose)) {
      return {
        error: `Drug synergy needs numeric drug A doses as row titles — row ${r + 1} is titled "${title ?? ""}". Title each row with its drug A dose (first row 0).`,
      };
    }
    if (cells.some((v) => !Number.isFinite(v))) {
      return { error: `Drug synergy matrix has a blank cell at drug A dose ${dose} — every dose pair needs a response.` };
    }
    dosesA.push(dose);
    matrix.push(cells);
  }
  if (dosesA.length < 2) {
    return { error: "Drug synergy needs at least two drug A dose rows (0 and one or more doses)." };
  }
  if (dosesA[0] !== 0 || dosesB[0] !== 0) {
    return {
      error: "Drug synergy needs the single-agent edges first: first row title 0 (drug A absent) and first group title 0 (drug B absent).",
    };
  }
  return { dosesA, dosesB, matrix, responseType: params.responseType ?? "inhibition" };
}

const row = (label: string, value: number | null): StatRow => ({ label, value });

export async function runDrugSynergyAnalysis(
  columns: Column[],
  params: DrugSynergyParams = {},
  rowTitles: (string | null)[] = [],
): Promise<AnalysisOutcome> {
  const input = synergyInputFromColumns(columns, rowTitles, params);
  if ("error" in input) return input;
  const r = computeDrugSynergy(input);
  if ("error" in r) return r;
  const stats: StatRow[] = [];
  const labels = { bliss: "Bliss", hsa: "HSA", loewe: "Loewe", zip: "ZIP" } as const;
  for (const model of ["bliss", "hsa", "loewe", "zip"] as const) {
    const s = r[model];
    stats.push(
      row(`${labels[model]} mean synergy score`, s.meanScore),
      row(`${labels[model]} max synergy score`, s.maxScore),
      row(`${labels[model]} min synergy score`, s.minScore),
    );
  }
  const notes = [
    ...(["bliss", "hsa", "loewe", "zip"] as const).map(
      (m) => `${labels[m]}: ${r[m].classification}${r[m].unidentifiable ? " (unidentifiable on this dose grid)" : ""}.`,
    ),
    "Scores are mean delta over the combination matrix: >10 synergistic, -10 to 10 additive, <-10 antagonistic. Plot the Synergy heatmap graph for the dose-pair map.",
    ...r.notes,
  ];
  return {
    testType: "drug-synergy",
    subtitle: "Drug combination synergy (Bliss / HSA / Loewe / ZIP)",
    stats,
    notes: notes.join(" "),
    groups: columns.map((c) => {
      const v = c.values;
      const n = v.length;
      const mean = n ? v.reduce((a, b) => a + b, 0) / n : null;
      const sd = n > 1 && mean != null ? Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)) : null;
      return { name: c.name, mean, sd, sem: sd != null ? sd / Math.sqrt(n) : null, median: null, n, sum: v.reduce((a, b) => a + b, 0) };
    }),
  };
}
