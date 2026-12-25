// Shared reading for Nested-table tests. A column "A:S1:R1" belongs to group
// "A", subgroup "S1" (see `nestedGroupsOf`); the replicates are its sibling
// columns. Nested t-test and nested one-way ANOVA fit a REML mixed-effects
// model on the raw replicate observations with a random intercept per
// subcolumn (`y ~ group + (1 | subcolumn)`), matching GraphPad Prism 11.2.
// When estimated between-subcolumn variance is positive on a balanced table,
// this coincides exactly with testing the subcolumn means; when
// within-subcolumn variance dominates (singular fit), REML clamps
// σ²_subcolumn = 0 and pools variance instead of discarding it.
import type { Column } from "../types";
import { nestedGroupsOf } from "../../lib/dataset";
import { mean } from "../../lib/summary";

/** One raw observation for a nested REML mixed-effects fit. */
export interface NestedObs {
  y: number;
  /** 1-based group index in table order. */
  group: number;
  /** 1-based populated subcolumn index across the table. */
  subcolumn: number;
}

/** One group's subcolumn means: one value per subgroup holding numbers. */
export interface NestedMeans {
  name: string;
  means: number[];
  /** Subgroups the group has, holding numbers or not. */
  subgroups: number;
  /** Subgroups with no numbers at all, named "group:subgroup". */
  dropped: string[];
}

/** Every group's subcolumn means, in table order. PINNED (v1.5.0 m16):
 *  a subgroup's mean is POOLED — the mean over every value present in its
 *  replicate columns, blanks ignored. A blank cell contributes nothing; it
 *  never discards a present value from a sibling replicate (the
 *  complete-rows-only reading — mean over rows where every replicate
 *  column holds a value — would drop a whole subgroup when one replicate
 *  of one row is blank, and differs from pooled with unbalanced
 *  missingness). Pooled is the Prism subcolumn mean: the mean of all
 *  values in the subcolumn, blanks ignored; it is also the only reading
 *  under which plan 14's "unbalanced subgroups … v1 handles naturally"
 *  holds. A subgroup with zero numbers is dropped, not an error — its
 *  name is returned so the runner can say so in its notes. Excluded cells
 *  never reach here: `readTable` drops them before the means are computed. */
/** A subgroup mean that survives extreme magnitudes: the plain sum overflows
 *  to Infinity when same-sign values near 1e308 are added (the mean then
 *  serializes into R as the literal `Infinity` and the run dies there), so
 *  only a non-finite plain mean falls back to a power-of-two-scaled mean —
 *  dividing by a power of two is exact, and ordinary magnitudes keep the
 *  plain mean's rounding bit for bit. */
const subgroupMean = (values: number[]): number => {
  const plain = mean(values);
  if (Number.isFinite(plain)) return plain;
  const m = values.reduce((a, v) => Math.max(a, Math.abs(v)), 0);
  if (!(m > 0) || !Number.isFinite(m)) return plain;
  const scale = 2 ** Math.max(-1023, Math.min(1023, Math.floor(Math.log2(m))));
  return mean(values.map((v) => v / scale)) * scale;
};

export function nestedMeans(columns: Column[]): { groups: NestedMeans[]; dropped: string[] } {
  const groups = nestedGroupsOf(columns).map((g) => {
    const means: number[] = [];
    const dropped: string[] = [];
    for (const s of g.subgroups) {
      const values = s.columns.flatMap((c) => c.values);
      if (!values.length) dropped.push(`${g.name}:${s.name}`);
      else means.push(subgroupMean(values));
    }
    return { name: g.name, means, subgroups: g.subgroups.length, dropped };
  });
  return { groups, dropped: groups.flatMap((g) => g.dropped) };
}

/** Raw observations plus group/subcolumn summaries for nested REML fits.
 *  Empty subcolumns are dropped and reported in `dropped`; excluded cells
 *  are already stripped by `readTable`. */
export function nestedObservations(columns: Column[]): {
  obs: NestedObs[];
  groups: NestedMeans[];
  dropped: string[];
  subCount: number;
  allSingle: boolean;
  equalSubSizes: boolean;
  subSize: number;
} {
  const obs: NestedObs[] = [];
  let subCount = 0;
  let allSingle = true;
  let subSize = -1;
  let equalSubSizes = true;
  const groups = nestedGroupsOf(columns).map((g, gi) => {
    const means: number[] = [];
    const dropped: string[] = [];
    for (const s of g.subgroups) {
      const values = s.columns.flatMap((c) => c.values);
      if (!values.length) {
        dropped.push(`${g.name}:${s.name}`);
      } else {
        subCount++;
        if (values.length > 1) allSingle = false;
        if (subSize < 0) subSize = values.length;
        else if (values.length !== subSize) equalSubSizes = false;
        means.push(subgroupMean(values));
        for (const y of values) {
          obs.push({ y, group: gi + 1, subcolumn: subCount });
        }
      }
    }
    return { name: g.name, means, subgroups: g.subgroups.length, dropped };
  });
  return {
    obs,
    groups,
    dropped: groups.flatMap((g) => g.dropped),
    subCount,
    allSingle,
    equalSubSizes: equalSubSizes && subSize > 0,
    subSize: subSize > 0 ? subSize : 0,
  };
}

/** The sentence every nested test's notes open with: which model ran, which
 *  groups, and how many subcolumns each group contributed — so an unbalanced
 *  table shows its imbalance. */
export function meansStatement(groups: NestedMeans[]): string {
  const counts = groups
    .map((g) => `“${g.name}” (${g.means.length} subcolumn${g.means.length === 1 ? "" : "s"})`)
    .join(", ");
  return (
    `Ran on subcolumn means — one value per animal/subject, not the individual replicate values — ` + `for ${counts}.`
  );
}

/** Opening sentence for nested REML mixed-effects notes. */
export function remlStatement(groups: NestedMeans[], singular: boolean, allSingle: boolean): string {
  const counts = groups
    .map((g) => `“${g.name}” (${g.means.length} subcolumn${g.means.length === 1 ? "" : "s"})`)
    .join(", ");
  if (allSingle) {
    return (
      `Each subcolumn had a single value (no within-subcolumn replication), so ran on those values ` +
      `for ${counts}.`
    );
  }
  const pooled = singular
    ? " Between-subcolumn variance was estimated at zero (singular fit), so variance was pooled across observations while keeping denominator df based on subcolumn count."
    : "";
  return (
    `Nested mixed-effects model fitted by REML with a random intercept per subcolumn ` +
    `for ${counts}.${pooled}`
  );
}

/** The dropped subgroups, as a sentence ("Subgroup B:S2 had no values and was
 *  left out"), or "" when none were dropped. */
export function droppedStatement(dropped: string[]): string {
  if (!dropped.length) return "";
  const names = dropped.map((d) => `“${d}”`).join(", ");
  return dropped.length === 1
    ? ` Subgroup ${names} had no values and was left out.`
    : ` Subgroups ${names} had no values and were left out.`;
}
