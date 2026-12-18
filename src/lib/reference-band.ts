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
import type { RefBand, RefLine } from "../store/types";
import type { DataSet } from "./dataset";
import { sd, sem } from "./summary";
import type { SummaryFormat } from "./summary-format";

/** Every observation a data set holds. A grouped table's group pools
 *  all its replicate columns together; a summary-format group
 *  (Mean/SD/N sub-columns) observes only its plotted means — pooling
 *  the SD and N metadata in would invent a spread from one row. A
 *  collapsed summary column (no ":Mean" sub-column) already holds
 *  means alone. */
const valuesOf = (set: DataSet, summary?: SummaryFormat): number[] => {
  if (summary && summary !== "replicates") {
    const means = set.columns.filter((c) => c.name.endsWith(":Mean"));
    if (means.length) return means.flatMap((c) => c.values);
  }
  return set.columns.flatMap((c) => c.values);
};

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

/** The group names a band can be taken from, in table order: the data
 *  sets holding at least two numbers (a spread needs two). The Format
 *  panel offers these; a saved group that has since shrunk below two
 *  still resolves to nothing at draw time, as above. */
export function bandGroupNames(sets: readonly DataSet[], summary?: SummaryFormat): string[] {
  return sets.filter((s) => valuesOf(s, summary).length >= 2).map((s) => s.name);
}
