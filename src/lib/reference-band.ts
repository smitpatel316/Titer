// A reference line's band (seq 947): where its half-width comes from.
// The line may span a typed ± amount, or a spread of one group of the
// graph's table — its sample SD, its SEM, or its 95% CI (t × SEM; the t
// quantile is the codebase's own central-t, the same distribution the
// descriptive-statistics results use). Pure: the graph builders pass the
// table's data sets in, so the on-screen view, the figure export and the
// checks all resolve a band to the same half-width.
//
// Unresolvable is `undefined`, never a made-up number: a missing field, a
// group the table no longer holds, fewer than two numbers (a spread of one
// value is not a spread), a non-positive typed amount, or a non-finite
// result. The drawing then shows the line alone.
import { centralTQuantile } from "../stats/distributions";
import {
  hasXColumn,
  REF_BAND_KINDS,
  type RefBand,
  type RefBandKind,
  type RefLine,
  type TableType,
} from "../store/types";
import type { DataSet } from "./dataset";
import { sd, sem } from "./summary";
import type { SummaryFormat } from "./summary-format";

/** Every observation a data set holds. A grouped table's group pools
 *  all its replicate columns together; a summary-format group
 *  (Mean/SD/N sub-columns) observes only its plotted means — pooling
 *  the SD and N metadata in would invent a spread from one row. A
 *  collapsed summary column (its `spread` beside it) already holds
 *  means alone. A summary group with no Mean sub-column at all (the
 *  Mean renamed away, a hand-edited file) holds no observations to
 *  spread — its SD/N/error sub-columns are metadata, never a sample
 *  (sweep 139: the fallback pooled them into a phantom spread). */
const valuesOf = (set: DataSet, summary?: SummaryFormat): number[] => {
  if (summary && summary !== "replicates") {
    const means = set.columns.filter((c) => c.name.endsWith(":Mean"));
    if (means.length) return means.flatMap((c) => c.values);
    const collapsed = set.columns.filter((c) => c.spread);
    if (collapsed.length) return collapsed.flatMap((c) => c.values);
    return [];
  }
  return set.columns.flatMap((c) => c.values);
};

/** The data sets a band may be taken from, in table order. An XY or
 *  Survival table's first set is its X column (the dose, the time) —
 *  not a group of the value axis, so its spread must never band a
 *  reference line (sweep 139: the picker offered it, and defaulted to
 *  it, putting ± SD of the doses around a Y line). Every other table's
 *  sets stand as they are. The picker and both draw paths read the
 *  band through this, so a stored band naming the X column resolves
 *  to nothing instead of drawing the wrong spread. */
export function refBandSets(sets: readonly DataSet[], tableType?: TableType): readonly DataSet[] {
  return tableType && hasXColumn(tableType) ? sets.slice(1) : sets;
}

/** The half-width a band spans around its line's value, in value-axis
 *  units; undefined when the band cannot be resolved (see the header). */
export function refBandHalfWidth(
  band: RefBand | undefined,
  sets: readonly DataSet[],
  summary?: SummaryFormat,
): number | undefined {
  if (!band) return undefined;
  if (band.kind === "plusminus") {
    return band.amount !== undefined && Number.isFinite(band.amount) && band.amount > 0 ? band.amount : undefined;
  }
  if (!band.group) return undefined;
  const set = sets.find((s) => s.name === band.group);
  if (!set) return undefined;
  const values = valuesOf(set, summary);
  if (values.length < 2) return undefined;
  const half =
    band.kind === "sd"
      ? sd(values)
      : band.kind === "sem"
        ? sem(values)
        : band.kind === "ci95"
          ? centralTQuantile(0.975, values.length - 1) * sem(values)
          : undefined;
  return half !== undefined && Number.isFinite(half) && half > 0 ? half : undefined;
}

/** A line's band half-width over its graph's data sets; undefined for an
 *  unbanded line and for every unresolvable band. */
export function refLineBandHalfWidth(
  line: RefLine,
  sets: readonly DataSet[],
  summary?: SummaryFormat,
): number | undefined {
  return refBandHalfWidth(line.band, sets, summary);
}

/** The group names a band can be taken from, in table order: the named
 *  data sets holding at least two numbers (a spread needs two; an
 *  unnamed set's "" is no name a band can carry — the file reader
 *  drops an empty group, so offering it would make a band that
 *  vanishes on save). The Format panel offers these; a saved group
 *  that has since shrunk below two still resolves to nothing at draw
 *  time, as above. */
export function bandGroupNames(sets: readonly DataSet[], summary?: SummaryFormat): string[] {
  return sets.filter((s) => s.name && valuesOf(s, summary).length >= 2).map((s) => s.name);
}

/** The band a kind change leaves (sweep 139): everything the old band
 *  carried rides along — its fill and opacity, its typed amount and
 *  its group — so toggling ± typed → ± SD → ± typed restores the
 *  amount instead of resetting it to 1, and a group that has since
 *  shrunk or been renamed away is kept (the picker shows it as the
 *  stale name it is) instead of silently reassigning the band to the
 *  first eligible group. Only a band with no group yet takes the
 *  first eligible one; with none eligible its group stays unset and
 *  the kind is not offered in the first place (`refBandKindOptions`). */
export function nextRefBand(band: RefBand | undefined, kind: RefBandKind, bandGroups: readonly string[]): RefBand {
  const next: RefBand = {
    ...band,
    kind,
    amount:
      band?.amount !== undefined && Number.isFinite(band.amount) && band.amount > 0
        ? band.amount
        : kind === "plusminus"
          ? 1
          : undefined,
    group: band?.group || (kind !== "plusminus" ? bandGroups[0] : undefined),
  };
  if (next.amount === undefined) delete next.amount;
  if (next.group === undefined) delete next.group;
  return next;
}

/** The band kinds the Format panel offers for a line: no band and the
 *  typed ± always; the group spreads only when a group can actually
 *  be taken (an eligible group exists, or the band already names one,
 *  stale or not) — offering ± SD with no group to take it from made
 *  a group-less band that drew nothing and vanished on save/reload
 *  (sweep 139). A group-less group band already stored keeps its own
 *  kind offered, so the select shows the truth and can switch away. */
export function refBandKindOptions(band: RefBand | undefined, bandGroups: readonly string[]): ("none" | RefBandKind)[] {
  if (bandGroups.length || band?.group) return ["none", ...REF_BAND_KINDS];
  return ["none", ...REF_BAND_KINDS.filter((kind) => kind === "plusminus" || kind === band?.kind)];
}
