// "Frequency distribution" (Prism's Column-table frequency distribution) —
// each data column binned independently, reporting per bin the count, relative
// frequency and cumulative frequency, with a histogram graph. Pure TypeScript,
// no R: the counting is trivial arithmetic, and the auto breaks are R's pretty()
// breaks and the counts are R's hist() counts, reimplemented here and checked
// against R (see tests/reference.ts) — so the graph, which draws from the same
// function, can never disagree with the analysis.
//
// Bin-edge rule (pinned, tested, stated in `notes`): bins are right-closed
// (lower, upper], except the first bin, which is closed on both sides so the
// minimum is always counted. A value sitting exactly on an edge goes into the
// bin below it (except the minimum, which stays in the first bin). Empty bins
// are shown with count 0, never dropped.
//
// Binning modes: "auto" uses Sturges' count with R's pretty() breaks;
// "width" steps by the chosen width from `startAt` (default: the data minimum)
// until the maximum is covered; "count" splits the pretty-rounded range into
// the requested number of equal bins, so the edges stay readable.
import { maxOf, minOf } from "../../lib/summary";
import type {
  AnalysisOutcome,
  Column,
  FrequencyBinRow,
  FrequencyBins,
  FrequencyDistributionParams,
  StatRow,
} from "../types";
import { dataGroups, describe } from "./base";
import { binEdges as libBinEdges } from "../../lib/histogram";

/** Sturges' rule: the number of bins R's `nclass.Sturges` asks for. */
export function sturgesCount(n: number): number {
  // n <= 1 (or NaN/Infinity) asked for -Infinity/NaN/Infinity bins;
  // one bin is the floor. Math.max(NaN, 1) is NaN, so the guard must
  // be a negated comparison, not a clamp (sweep 133).
  if (!(n > 1) || !Number.isFinite(n)) return 1;
  return Math.ceil(Math.log2(n)) + 1;
}

/**
 * R's `pretty()` break points for [lo, hi] asking for about `n` intervals
 * (what `hist()` uses: `pretty(range(x), n = nclass.Sturges(x), min.n = 1)`).
 * The step is the smallest 1/2/5 × 10^k with the target cell size at most
 * 1.4× the step — pinned against R over a battery of ranges (see
 * tests/reference.ts), including the exact 1.4 boundary (a target of exactly
 * 1.4 takes the smaller step; 1.401 takes the larger). `pretty()` may return
 * fewer intervals than asked for (e.g. 4 for Sturges' 5 on 2.1–9.3): that is
 * R's behaviour, not a bug.
 */
export function prettyBreaks(lo: number, hi: number, n: number): number[] {
  // Degenerate ranges (empty span, reversed, or non-finite ends) made the
  // step NaN/0 below and returned no breaks at all — violating the
  // "never fewer than two breaks" invariant stated at the end of this
  // function, and handing callers an empty edge list. Return a unit
  // span around the finite end instead; ordinary ranges never reach here.
  // The degenerate span must scale with the magnitude: ±1 around
  // 1e308 cleans back to [1e308, 1e308], two identical breaks and a
  // zero-width bin (sweep 133). 1e-12 relative is far above the
  // 15-digit clean() resolution and far below any real range.
  const around = (c: number): [number, number] => {
    const d = Math.max(1, Math.abs(c) * 1e-12);
    // Cap at ±MAX_VALUE: c + d overflows to Infinity at c = MAX_VALUE
    // (sweep 134 gate) and c − d underflows to −Infinity at
    // c = −MAX_VALUE (sweep 135), and a break must stay finite.
    return [clean(Math.max(c - d, -Number.MAX_VALUE)), clean(Math.min(c + d, Number.MAX_VALUE))];
  };
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi < lo) {
    const c = Number.isFinite(lo) ? lo : Number.isFinite(hi) ? hi : 0;
    const pair = around(c);
    // Sweep 134: at c = MAX_VALUE the upper half of around() rounds
    // back to c itself, so [c, pair[1]] was two identical breaks;
    // the full pair (whose lower half is distinct) is the span there.
    return hi === lo && Number.isFinite(lo) ? pair : pair[1] > c ? [clean(c), pair[1]] : pair;
  }
  if (hi === lo) return around(lo);
  // A span that overflows ([-1e308, 1e308] is 2e308 = Infinity) made
  // the target/step Infinity, the start/end NaN, and the break list
  // empty — the counter then built new Array(-1) and threw a
  // RangeError (sweep 133). Scale by a power of two (exact in
  // doubles) into a range whose span is finite, take the breaks
  // there, and scale back, clamping the odd break that would land
  // past the largest double.
  if (!Number.isFinite(hi - lo)) {
    const scale = 2 ** Math.floor(Math.log2(Math.max(Math.abs(lo), Math.abs(hi))));
    return prettyBreaks(lo / scale, hi / scale, n).map((v) => {
      const u = v * scale;
      return clean(Number.isFinite(u) ? u : Math.sign(u) * Number.MAX_VALUE);
    });
  }
  const target = (hi - lo) / Math.max(n, 1);
  const base = 10 ** Math.floor(Math.log10(target));
  const step = [1, 2, 5, 10].map((m) => m * base).find((s) => target <= 1.4 * s) ?? 10 * base;
  // R treats a ratio a hair's breadth from a whole number as that number
  // (0.3 / 0.1 is 2.9999999999999996 in doubles, yet pretty() starts at 0.3):
  // snap a ratio to the nearest whole number when it is within a few ULPs
  // of one. The tolerance must stay at float-error scale (~1e-15 relative):
  // a 1e-12-relative tolerance exceeds 0.5 once |ratio| > 5e11, so it would
  // snap EVERY ratio at large magnitudes — e.g. prettyBreaks(1e9,
  // 1e9+0.0005, 2) snapped the top ratio 5000000000002.5 to 5000000000003
  // and could round a break past the data. Double division error is ~1e-16
  // relative, so 4 ULPs catches the dust and nothing else.
  const ratio = (v: number) => {
    const r = v / step;
    const nearest = Math.round(r);
    return Math.abs(r - nearest) <= 4 * Number.EPSILON * Math.max(1, Math.abs(r)) ? nearest : r;
  };
  const start = Math.floor(ratio(lo)) * step;
  let end = Math.ceil(ratio(hi)) * step;
  // A range far tinier than the step can still snap both ends onto one
  // break; never return fewer than two breaks (one bin).
  if (end <= start) end = start + step;
  const intervals = Math.round((end - start) / step);
  return Array.from({ length: intervals + 1 }, (_, i) => clean(start + i * step));
}

/** Smallest 1/2/5 × 10^k that is at least `width` (Prism-style readable width). */
export function niceWidthUp(width: number): number {
  if (!(width > 0) || !Number.isFinite(width)) return 1;
  const base = 10 ** Math.floor(Math.log10(width));
  const m = width / base;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * base;
}

/** `value` floored to a multiple of `width`. */
export function floorToWidth(value: number, width: number): number {
  return clean(Math.floor(value / width) * width);
}

/** A number without float dust (6.800000000000001 → 6.8), for edges and labels.
 * 15 significant digits: doubles carry ~15.95, so dust (16th digit) is
 * stripped while genuine differences survive — toPrecision(12) collapsed
 * real 0.0001-scale steps at 1e9 (14 digits needed) back onto 1e9, making
 * prettyBreaks() return identical breaks and the bins zero-width. */
const clean = (v: number): number => {
  const c = Number(v.toPrecision(15));
  // Near ±MAX_VALUE the 15-digit rounding rounds UP past the largest
  // double (1.79769313486232e308) and Number() reads it as Infinity —
  // prettyBreaks' clamp then handed back infinite edges (2.6.5 drain).
  return Number.isFinite(c) ? c : v;
};

const fmt = (v: number): string => String(clean(v));

/** The bin edges for `values` under `params` (cleaned, covering the full range). */
function binEdges(values: number[], p: FrequencyDistributionParams): {
  edges: number[];
  binWidth: number;
  requestedBins?: number;
} {
  const min = minOf(values);
  const max = maxOf(values);
  // m14 (v1.5.0): plan 06 caps the bin count at 100. Clamp here — inside
  // binEdges, shared by the runner and the histogram graph — so neither can
  // ever draw more than 100 bins from a hand-built request. The wizard
  // blocks > 100 at entry and the file loader clamps saved values the same
  // way; the runner states the clamp in its notes.
  if (p.binMode === "count" && p.binCount! > 100) p = { ...p, binCount: 100 };
  if (min === max) {
    // A constant column has no range: R's pretty() expands it (hist(42) ->
    // [40, 50], hist(rep(5, 5)) -> [0, 5]) instead of binning a zero-width
    // interval. The lib's pretty() is a faithful port of R_pretty, so the
    // auto mode takes its breaks verbatim; width/count modes bin the
    // expanded range the same way they bin any range.
    const expanded = libBinEdges(values);
    if (p.binMode === "width") {
      const width = p.binWidth!;
      const start = Math.min(p.startAt ?? min, min);
      const count = Math.max(1, Math.ceil((max - start) / width));
      if (count > 10000) {
        throw new Error("Bin width is too small for this range (more than 10,000 bins).");
      }
      const edges = Array.from({ length: count + 1 }, (_, i) => clean(start + i * width));
      edges[count] = Math.max(edges[count], clean(max));
      return { edges, binWidth: width };
    }
    if (p.binMode === "count") {
      const count = p.binCount!;
      const start = Math.min(p.startAt ?? expanded[0], min);
      const end = expanded.at(-1)!;
      const width = (end - start) / count;
      const edges = Array.from({ length: count + 1 }, (_, i) => clean(start + i * width));
      edges[count] = end;
      return { edges, binWidth: width };
    }
    const k = sturgesCount(values.length);
    return { edges: expanded, binWidth: 0, requestedBins: k };
  }
  if (p.binMode === "width") {
    const width = p.binWidth!;
    const start = Math.min(p.startAt ?? min, min);
    // Count the bins first, then build the edges by index multiplication
    // (start + i * width). Repeated addition — clean(prev + width) in a
    // `while (last < max)` loop — never terminates when the width is below
    // the rounding resolution at the start's magnitude: clean(1e9 + 0.0002)
    // rounds back to 1e9, so the loop pushes 1e9 forever (OOM/hang). Index
    // multiplication advances by construction, and the count is bounded.
    const count = Math.ceil((max - start) / width);
    if (count > 10000) {
      throw new Error("Bin width is too small for this range (more than 10,000 bins).");
    }
    const edges = Array.from({ length: count + 1 }, (_, i) => clean(start + i * width));
    // Float error in start + count * width can leave the last edge a hair
    // below max; pin it to the maximum so the last bin covers the range.
    edges[count] = Math.max(edges[count], clean(max));
    return { edges, binWidth: width };
  }
  if (p.binMode === "count") {
    // Split the pretty range into `count` equal bins: pretty() rounds the
    // data range out to readable bounds (2.1–9.3 becomes 2–10), so the edges
    // stay readable instead of ending on the raw maximum (9.3). This is the
    // plan's case B: 5 bins over 2–10, width 1.6, edges 2, 3.6, …, 10.
    const count = p.binCount!;
    const pretty = prettyBreaks(min, max, count);
    const start = Math.min(p.startAt ?? pretty[0], min);
    const end = pretty.at(-1)!;
    const width = (end - start) / count;
    // A span past the largest double ([-1e308, 1e308]) overflows the
    // width to Infinity and every edge to NaN (sweep 133); the
    // convex combination start·(1−t) + end·t stays finite there.
    // Ordinary spans keep the index-multiplication edges bit-exact.
    const edges = Array.from({ length: count + 1 }, (_, i) =>
      clean(Number.isFinite(width) ? start + i * width : start * (1 - i / count) + end * (i / count)),
    );
    edges[count] = end;
    // Sweep 134: at count 1 over an extreme span the fallback width
    // itself overflows (MAX - -MAX); cap it like computeFrequencyBins
    // caps its reported width, never Infinity.
    return {
      edges,
      binWidth: Number.isFinite(width) ? width : Math.min(end / count - start / count, Number.MAX_VALUE),
    };
  }
  const k = sturgesCount(values.length);
  return { edges: prettyBreaks(min, max, k), binWidth: 0, requestedBins: k };
}

/** One column's bins, counted right-closed with the first bin closed, as
 *  R's hist() counts them. Shared by the runner and the histogram graph, so
 *  the two can never disagree. */
export function computeFrequencyBins(
  values: number[],
  params: FrequencyDistributionParams | undefined,
): { bins: FrequencyBinRow[]; binWidth: number; requestedBins?: number; edges: number[] } {
  const p = { binMode: "auto", ...params } as FrequencyDistributionParams;
  // No finite values (empty column, or a generated column of NaN/Infinity):
  // there is nothing to bin. Previously min/max over [] made the edge
  // count negative and `new Array(negative)` threw a RangeError, and a
  // NaN value was silently lost from the counts while still inflating
  // the denominator. The runner refuses empty columns earlier; this
  // keeps the shared graph-facing function total.
  const finite = values.filter((v) => Number.isFinite(v));
  if (finite.length === 0) return { bins: [], binWidth: 0, edges: [] };
  values = finite;
  const n = values.length;
  const { edges, binWidth, requestedBins } = binEdges(values, p);
  const width = edges.length > 1 ? edges[1] - edges[0] : 0;
  const counts = new Array<number>(edges.length - 1).fill(0);
  for (const v of values) {
    // Equal-width edges: the index is arithmetic. Bins are right-closed
    // (lower, upper], the first bin closed on both sides so the minimum is
    // counted: a value exactly on an edge goes into the bin below it
    // (except the minimum, which stays in the first bin). Math.floor alone
    // puts an on-edge value in the bin above it — (0.2 - 0.1) / 0.1 is 1,
    // so 0.2 lands in the "(0.2, 0.3]" bin. Nudge the index until the value
    // lies inside (edges[i], edges[i+1]] (first bin closed), so the binning
    // agrees with the actual edges.
    let i = width > 0 ? Math.min(Math.floor((v - edges[0]) / width), counts.length - 1) : 0;
    // At extreme spans both the width and v − edges[0] can overflow,
    // and Infinity/Infinity is NaN — the nudges below would keep it
    // NaN and the count would land on counts[NaN] (lost). Fall back
    // to the defining search: the first bin whose upper edge holds v.
    if (!Number.isFinite(i)) {
      i = counts.length - 1;
      for (let j = 0; j < counts.length; j++) {
        if (v <= edges[j + 1]) {
          i = j;
          break;
        }
      }
    }
    while (i > 0 && v <= edges[i]) i--;
    while (i < counts.length - 1 && v > edges[i + 1]) i++;
    counts[Math.max(i, 0)]++;
  }
  let cumulative = 0;
  const bins: FrequencyBinRow[] = counts.map((count, i) => {
    cumulative += count;
    const lower = edges[i];
    const upper = edges[i + 1];
    return {
      bin: i === 0 ? `[${fmt(lower)}, ${fmt(upper)}]` : `(${fmt(lower)}, ${fmt(upper)}]`,
      lower,
      upper,
      count,
      relativeFrequency: count / n,
      cumulativeCount: cumulative,
      cumulativeFrequency: cumulative / n,
    };
  });
  return {
    bins,
    // The first step itself can overflow at extreme spans; the
    // reported width caps at the largest double rather than Infinity.
    binWidth: binWidth || (edges.length > 1 ? Math.min(edges[1] - edges[0], Number.MAX_VALUE) : 0),
    requestedBins,
    edges,
  };
}

/** How many of a column's cells hold text instead of a number (blank cells don't count). */
const skippedCells = (column: Column): number =>
  column.cells.filter((c, r) => c != null && c.trim() !== "" && column.byRow[r] == null).length;

export async function runFrequencyDistribution(
  columns: Column[],
  params: FrequencyDistributionParams | undefined,
): Promise<AnalysisOutcome> {
  const p = { binMode: "auto", ...params } as FrequencyDistributionParams;
  if (p.binMode === "width" && (p.binWidth == null || !Number.isFinite(p.binWidth) || p.binWidth <= 0)) {
    return { error: "Bin width must be greater than 0." };
  }
  if (p.binMode === "count" && (p.binCount == null || !Number.isInteger(p.binCount) || p.binCount < 2)) {
    return { error: "Number of bins must be a whole number of at least 2." };
  }
  // m20 (v1.5.0): a non-finite startAt crashed with "Invalid array length" —
  // refuse it with a clean error. (Checked first: the m14 clamp below would
  // otherwise let a hand-built request sail through.)
  if (p.startAt != null && !Number.isFinite(p.startAt)) {
    return { error: "The first bin's starting value must be a finite number." };
  }
  // m20 (v1.5.0): an absurd bin count is refused rather than attempted.
  if (p.binMode === "count" && p.binCount! > 10000) {
    return { error: "Number of bins must be at most 10,000." };
  }
  // m14 (v1.5.0): plan 06 caps the bin count at 100 — clamp, don't error:
  // the wizard blocks > 100 at entry and the file loader clamps saved
  // values the same way, so only a hand-built request reaches here, and it
  // still gets a valid histogram. The clamp is stated in the notes below.
  const requestedBins = p.binMode === "count" ? p.binCount! : undefined;
  if (requestedBins !== undefined && requestedBins > 100) p.binCount = 100;
  const groups = dataGroups(columns);
  if (groups.length < 1) {
    return { error: "This needs at least 1 column containing numeric data." };
  }
  const perColumn: { column: Column; values: number[]; bins: FrequencyBins; binWidth: number; requestedBins?: number; edges: number[]; skipped: number }[] = [];
  for (const column of groups) {
    // Non-finite values (generated columns) are not data: exclude them
    // from the count, the range checks and the stats, not just the bins.
    const finiteValues = column.values.filter((v) => Number.isFinite(v));
    if (finiteValues.length < 2) {
      return { error: "Frequency distribution needs at least 2 values." };
    }
    if (
      p.binMode === "width" &&
      (maxOf(finiteValues) - Math.min(p.startAt ?? Infinity, minOf(finiteValues))) / p.binWidth! > 10000
    ) {
      return { error: "Bin width is too small for this range (more than 10,000 bins)." };
    }
    const { bins, binWidth, requestedBins, edges } = computeFrequencyBins(finiteValues, p);
    perColumn.push({ column, values: finiteValues, bins: { column: column.name, bins }, binWidth, requestedBins, edges, skipped: skippedCells(column) });
  }

  const stats: StatRow[] = perColumn.flatMap(({ column, values, bins, binWidth }) => {
    return [
      { label: `${column.name} — N`, value: values.length },
      { label: `${column.name} — Number of bins`, value: bins.bins.length },
      { label: `${column.name} — Bin width`, value: binWidth },
      { label: `${column.name} — Minimum`, value: minOf(values) },
      { label: `${column.name} — Maximum`, value: maxOf(values) },
    ];
  });

  const notes = [
    "Bins are (lower, upper]; the first bin includes the minimum, so no value is dropped.",
    ...(requestedBins !== undefined && requestedBins > 100
      ? [`Requested ${requestedBins} bins; clamped to the plan maximum of 100.`]
      : []),
    ...perColumn.map(({ column, values, bins, binWidth, requestedBins, edges, skipped }) => {
      const min = minOf(values);
      const max = maxOf(values);
      const parts: string[] = [];
      if (min === max) {
        parts.push(`“${column.name}”: all values are ${fmt(min)}, so there is a single bin.`);
      } else if (p.binMode === "auto") {
        parts.push(
          `“${column.name}”: automatic binning (Sturges' rule asks for ${requestedBins} bins; R's pretty() breaks give ${bins.bins.length}: ${edges.map(fmt).join(", ")}).`,
        );
      } else if (p.binMode === "width") {
        const start = edges[0];
        parts.push(
          `“${column.name}”: bin width ${fmt(p.binWidth!)}, first bin starts at ${fmt(start)}${bins.bins.length === 1 ? " — the width covers the whole range, so there is a single bin" : ""}.`,
        );
      } else {
        parts.push(
          `“${column.name}”: ${p.binCount} bins of width ${fmt(binWidth)}, first bin starts at ${fmt(edges[0])}.`,
        );
      }
      const empty = bins.bins.filter((b) => b.count === 0).length;
      if (empty) parts.push(`${empty} empty bin${empty === 1 ? "" : "s"} shown.`);
      if (skipped) parts.push(`${skipped} non-numeric cell${skipped === 1 ? "" : "s"} ignored.`);
      return parts.join(" ");
    }),
  ].join(" ");

  return {
    testType: "frequency-distribution",
    subtitle: "Frequency distribution",
    stats,
    groups: (await describe(groups)).groups,
    notes,
    frequencyBins: perColumn.map((c) => c.bins),
  };
}
