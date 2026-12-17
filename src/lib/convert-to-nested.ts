// Convert-to-Nested subgroup-count rules (sweep 135), split out of
// the dialog so the cap is pinned as behaviour, not source text.
//
// Sweep 134 capped the label allocation at `rows`, which stops a
// typed 999999999 — but when the count tiles, every label renders a
// Field+Input, so a 100k-row table with 100000 subgroups (reached
// through tiling intermediates 1000, 10000 while typing) landed on
// 100k label inputs: a multi-second freeze, the same failure class
// the allocation cap was added for. Nobody names hundreds of
// subgroups by hand, so the count itself is capped: past the cap the
// sheet names the problem instead of rendering the fields, and the
// label allocation never exceeds it either.

/** The most subgroups per group the sheet will name/render. */
export const MAX_NESTED_SUBGROUPS = 256;

/** Why `subgroups` cannot split `rows` rows, or null when it tiles
 *  within the cap. Label-content problems (empty/duplicate/colon)
 *  stay with the dialog, which owns the labels. */
export function nestedSubgroupCountProblem(rows: number, subgroups: number | null): string | null {
  if (subgroups === null) return "Choose how many subgroups each group splits into.";
  if (subgroups < 1) return "Needs at least 1 subgroup per group.";
  if (subgroups > MAX_NESTED_SUBGROUPS)
    return `${subgroups} subgroups is more than this sheet can name — at most ${MAX_NESTED_SUBGROUPS} subgroups per group. Pick a smaller count that divides ${rows}.`;
  const replicates = rows / subgroups;
  if (!Number.isInteger(replicates) || replicates < 1)
    return `${rows} rows don't split into ${subgroups} equal subgroups — pick a subgroup count that divides ${rows}.`;
  return null;
}

/** How many label entries to allocate for a typed count: never more
 *  than the cap, and never more than `rows` (more subgroups than rows
 *  can never tile, so labels past `rows` are dead weight). */
export function nestedLabelAllocation(rows: number, subgroups: number): number {
  return Math.min(Math.floor(subgroups), Math.max(rows, 1), MAX_NESTED_SUBGROUPS);
}
