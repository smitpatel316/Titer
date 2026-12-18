// Grouped-ANOVA factor naming (seq 948): the level names a grouped table
// already carries — its column groups, its row titles, its row-group bands —
// read structurally, so the narration can name an effect by the table it came
// from instead of a bare "Factor A". Pure and read-only: it reads a table's
// own structure (the same reading the runners use) and never invents a name.
//
// A factor is NAMED only when it has at least two levels, every level is
// non-blank, and no two levels are equal. Otherwise it keeps the caller's
// fallback phrase — duplicate level names never silently collide, and an
// unnamed factor stays unnamed (the narration's long-standing generic
// words, so an unnamed table reads exactly as it always did).
import type { Dataset } from "./dataset";
import { andList } from "./format";
import type { RowGroup } from "../store/types";

/** Levels listed in a factor phrase beyond this many are counted, not named. */
export const FACTOR_LIST_CAP = 4;

const quoted = (name: string) => `“${name}”`;

/** The level names with blanks kept blank (so naming can refuse them). */
const trimmed = (levels: readonly (string | null | undefined)[]): string[] =>
  levels.map((l) => l?.trim() ?? "");

/** Whether a factor's levels may be named in prose (see the header rules). */
export function isNamedLevels(levels: readonly (string | null | undefined)[]): boolean {
  const names = trimmed(levels);
  return names.length >= 2 && names.every((n) => n.length > 0) && new Set(names).size === names.length;
}

/**
 * The phrase that names a factor in a sentence: its structural name plus its
 * levels in parentheses when named (`the column groups (“Control” and
 * “Drug”)`), `unnamed` (default: the structural name) otherwise. More than
 * FACTOR_LIST_CAP levels are shown capped with a count (`and 2 more`).
 */
export function factorPhrase(
  generic: string,
  levels: readonly (string | null | undefined)[],
  unnamed: string = generic,
): string {
  if (!isNamedLevels(levels)) return unnamed;
  const names = trimmed(levels);
  const shown = names.slice(0, FACTOR_LIST_CAP).map(quoted);
  if (names.length > FACTOR_LIST_CAP) shown.push(`${names.length - FACTOR_LIST_CAP} more`);
  return `${generic} (${andList(shown)})`;
}

/** `the interaction between X and Y` (two factors), `among X, Y and Z` (three). */
export function interactionPhrase(parts: string[]): string {
  return parts.length === 2 ? `the interaction between ${andList(parts)}` : `the interaction among ${andList(parts)}`;
}

/**
 * The column groups an analysis chose, in table order: `chosen` (the params'
 * sets) restricted to the table's sets holding numbers, or every such set
 * when nothing was chosen (or nothing chosen survives).
 */
export function chosenSetNames(table: Dataset, chosen?: string[]): string[] {
  const numeric = table.sets.filter((s) => s.columns.some((c) => c.values.length > 0)).map((s) => s.name);
  if (!chosen?.length) return numeric;
  const picked = numeric.filter((n) => chosen.includes(n));
  return picked.length ? picked : numeric;
}

/** A grouped table's factor levels, read the way the runners read them. */
export interface GroupedFactorLevels {
  /** Factor A: the chosen column-group names. */
  groups: string[];
  /** Factor B: the row titles (raw; blanks stay blank so naming can refuse). */
  rows: (string | null)[];
  /** Factor C: the row-group band names (three-way only). */
  rowGroups?: string[];
}

/** Two-way levels: chosen groups, and the titles of rows holding numbers in them. */
export function twoWayFactorLevels(table: Dataset, chosen?: string[]): GroupedFactorLevels {
  const groups = chosenSetNames(table, chosen);
  const cols = table.sets.filter((s) => groups.includes(s.name)).flatMap((s) => s.columns);
  const rows = table.titles.flatMap((t, r) => (cols.some((c) => c.byRow[r] != null) ? [t] : []));
  return { groups, rows };
}

/**
 * Three-way levels: chosen groups; factor B's titles are the first band's
 * rows (the positions the runner labels B by); factor C is the bands.
 * Without row groups, B and C stay empty and keep their structural phrases.
 */
export function threeWayFactorLevels(
  table: Dataset,
  chosen: string[] | undefined,
  rowGroups?: RowGroup[],
): GroupedFactorLevels {
  const groups = chosenSetNames(table, chosen);
  const bands = rowGroups?.length ? rowGroups : undefined;
  return {
    groups,
    rows: bands ? table.titles.slice(0, bands[0]!.count) : [],
    rowGroups: bands?.map((b) => b.name),
  };
}

/**
 * One three-way term ("A", "B:C", …) as a sentence phrase from the levels.
 * An unnamed factor keeps its letter ("factor B") by default — the ANOVA
 * table's own term labels; `unnamed: "structural"` keeps the structural
 * words instead (the Copy-Methods sentences, which carry no base wording).
 */
export function threeWayTermPhrase(
  term: string,
  levels: GroupedFactorLevels,
  unnamed: "letters" | "structural" = "letters",
): string {
  const levelsOf = (f: string): readonly (string | null | undefined)[] =>
    f === "A" ? levels.groups : f === "B" ? levels.rows : f === "C" ? (levels.rowGroups ?? []) : [f];
  const phraseOf = (f: string): string =>
    f === "A"
      ? factorPhrase("the column groups", levels.groups, unnamed === "letters" ? "factor A" : "the column groups")
      : f === "B"
        ? factorPhrase("the rows", levels.rows, unnamed === "letters" ? "factor B" : "the rows")
        : f === "C"
          ? factorPhrase("the row groups", levels.rowGroups ?? [], unnamed === "letters" ? "factor C" : "the row groups")
          : f;
  const parts = term.split(":");
  if (parts.length === 1) return phraseOf(parts[0]!);
  // Every component unnamed (letters mode): the table's own compound term
  // name (`the A×B interaction`), as the narration has always written it.
  if (unnamed === "letters" && parts.every((f) => !isNamedLevels(levelsOf(f))))
    return `the ${parts.join("×")} interaction`;
  return interactionPhrase(parts.map(phraseOf));
}
