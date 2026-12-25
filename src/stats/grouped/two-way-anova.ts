// Two-way ANOVA — compares a Grouped table's column-groups (A, B, C…) and row
// position, plus their interaction. `design` picks:
// - "ordinary": independent-samples two-way ANOVA.
// - "repeated-measures": matched by row — each replicate column is treated as
//   one subject, measured at every row within its group (a mixed/split-plot
//   design): the strata of `aov(v~g*r+Error(id/r))`, computed from the subjects' means
//   (`R_TWO_WAY`'s `sp`). Incomplete replicate columns (missing a row) are dropped. Sphericity not
//   assumed (`sphericity` false), the row and interaction effects, within subjects, take
//   the Geisser-Greenhouse epsilon of the rows' covariance pooled over the groups, and each
//   comparison its own error (`correctedPosthoc`).
// - "nonparametric": Scheirer-Ray-Hare — rank-transform the response, run the
//   same ANOVA on the ranks (Type III, so an unbalanced design doesn't depend on the
//   factors' order), then each effect's sum of squares over the ranks' total mean
//   square is a chi-square H statistic — fully computable in base R.
// `posthoc` (parametric designs only) pairwise-compares either groups within
// each row, or rows within each group ("row means"), using the design's own
// pooled residual variance — the same statistic R's own TukeyHSD computes
// internally (q = sqrt(2)*|t|, t from the pooled-MSE two-sample t stat), just
// derived directly instead of relying on TukeyHSD's interaction-term row naming.
// Each row (or each group) is a family of comparisons, corrected on its own. On the ordinary
// design, Dunnett compares each member of a family with its control (a group, or a row: the
// distribution of the largest t, `dun`, its critical value found once per family), and
// Games-Howell every pair on the two cells' own variances (Welch's t and df, against the
// studentized range). Every comparison carries its 95% CI and the two cells it compares.
// Tukey, Bonferroni, Šídák, Holm–Šídák and Fisher's LSD are offered (plan 25);
// the Šídák family adjusts in R per family, on raw P values (`R_ADJUST`).
import {
  FDR_METHODS,
  PAIR_CORRECTIONS,
  fdrQError,
  type AnalysisOutcome,
  type Column,
  type ComparedCell,
  type ComparisonRow,
  type TwoWayAnovaParams,
} from "../types";
import {
  adjustFdrPValues,
  describe,
  effectSizeRow,
  identical,
  pairIndices,
  pRow,
  R_ADJUST,
  R_CRIT,
  R_EFFECT_CI,
  R_PTUKEY,
  rStr,
  rVec,
  type FdrMethod,
} from "../column/base";
import { pairKey } from "../../lib/columns";
import { evalNamedVector } from "../webr";
import { pooledGroups, R_POOL } from "../column/summaries";
import { R_MAXIMUM_T } from "../column/anova";
import {
  cellRows,
  completeSubjects,
  flattenGrouped,
  flattenRepeated,
  groupRows,
  R_CELL,
  rowName,
  type Cell,
} from "./base";

/** Short heading for a post-hoc method in a two-way comparisons label. */
const POSTHOC_LABEL_SHORT: Record<string, string> = {
  tukey: "Tukey's",
  bonferroni: "Bonferroni-corrected",
  sidak: "Šídák-corrected",
  "holm-sidak": "Holm–Šídák",
  lsd: "Fisher's LSD (uncorrected)",
  dunnett: "Dunnett's",
  "games-howell": "Games-Howell",
};

/** The FDR approach's heading: its method (Benjamini-Hochberg / two-stage
 *  Benjamini-Krieger-Yekutieli / Benjamini-Yekutieli) and its Q. */
const FDR_LABEL: Record<FdrMethod, string> = {
  bh: "Benjamini-Hochberg",
  bky: "Benjamini-Krieger-Yekutieli (two-stage)",
  by: "Benjamini-Yekutieli",
};
const fdrLabel = (method: FdrMethod, q: number) => `FDR approach (${FDR_LABEL[method]}, Q = ${q}%)`;
/** The comparisons label for a two-way post-hoc: the method's short heading,
 *  or the FDR approach's method + Q. */
const posthocLabel = (params: TwoWayAnovaParams) =>
  params.posthoc === "fdr"
    ? fdrLabel(params.fdrMethod ?? "bh", params.fdrQ ?? 5)
    : (POSTHOC_LABEL_SHORT[params.posthoc] ?? params.posthoc);

/** What the FDR approach reports in the notes: how many comparisons are
 *  discoveries at Q (adjusted P below Q). */
const fdrNote = (params: TwoWayAnovaParams, comparisons: ComparisonRow[] | undefined) => {
  if (params.posthoc !== "fdr" || !comparisons) return "";
  const q = (params.fdrQ ?? 5) / 100;
  const discoveries = comparisons.filter((c) => c.p != null && c.p < q).length;
  return (
    ` ${fdrLabel(params.fdrMethod ?? "bh", params.fdrQ ?? 5)}: ${discoveries} of ${comparisons.length} ` +
    `comparison${comparisons.length === 1 ? " is" : "s are"} discoveries (adjusted P < ${q}). ` +
    // No CI claim here: FDR comparisons carry no interval (runPosthoc and
    // the RM path both null low/high), same as the three-way note.
    "The P values are FDR-adjusted."
  );
};

/** The post-hoc methods a two-way ANOVA offers: Tukey, Bonferroni,
 *  Šídák, Holm–Šídák and Fisher's LSD, plus Dunnett and Games-Howell on the
 *  ordinary design, plus the FDR approach (raw P values, FDR-adjusted in
 *  TypeScript after R returns them). Anything else the params type allows is
 *  refused up front rather than silently run as Bonferroni. */
const TWO_WAY_POSTHOCS = [
  "none",
  "tukey",
  "bonferroni",
  "sidak",
  "holm-sidak",
  "lsd",
  "dunnett",
  "games-howell",
  "fdr",
] as const;
type Method = "tukey" | (typeof PAIR_CORRECTIONS)[number];
type OrdinaryMethod = Method | "dunnett" | "games-howell" | "fdr";
/** The method R's family machinery runs for an ordinary method: the FDR
 *  approach's raw P values are Fisher's LSD's (uncorrected, one family at a
 *  time), adjusted afterwards in TypeScript. */
const rMethodOf = (method: OrdinaryMethod): Method | "dunnett" | "games-howell" =>
  method === "fdr" ? "lsd" : method;
const corrects = (method: OrdinaryMethod) => (PAIR_CORRECTIONS as readonly string[]).includes(method);
/** R_ADJUST's `adj`/`pa` name the uncorrected method "fisher"; Titer calls it
 *  "lsd" — pass "fisher" to R, or `adj` falls through to its Holm–Šídák branch
 *  and an LSD comparison comes back Holm–Šídák-adjusted. */
const rMethod = (method: Method) => (method === "lsd" ? "fisher" : method);

/** R: a comparison's P from its t (`x`), `means` means in its family, at `df`: Tukey's, or the
 *  raw P that `byFamily` corrects with its family's; and (`ciP`) the corrected P its CI
 *  inverts, of the statistic `x` (none for Holm-Šídák: `pa` is NA). */
const pOf = (method: Method, x: string, means: number, df: string) =>
  method === "tukey" ? `ptk(abs(${x})*sqrt(2),${means},${df})` : `2*pt(-abs(${x}),${df})`;
const ciP = (method: Method, means: number, df: string, comparisons?: number) =>
  method === "tukey"
    ? pOf(method, "x", means, df)
    : `pa(x,${df},"${rMethod(method)}",${comparisons ?? (means * (means - 1)) / 2})`;

/** R: each comparison's `c(d, P, lo, hi)` (`parts`), its P corrected with those of its family
 *  (`family`: a row, or a group) unless Tukey's, as one vector named d_k, p_k, lo_k, hi_k. */
const byFamily = (parts: string[], family: number[], method: OrdinaryMethod) =>
  `setNames({R<-rbind(${parts.join(",")});` +
  (!corrects(method) ? "" : `R[,2]<-ave(R[,2],c(${family.join(",")}),FUN=function(p)adj(p,"${rMethod(method as Method)}"));`) +
  `as.vector(t(R))},c(${parts.map((_, k) => `"d_${k}","p_${k}","lo_${k}","hi_${k}"`).join(",")}))`;

/** The pairs of a family's `count` members compared: each with the control (`control`, an
 *  index; Dunnett), else every pair. */
const familyPairs = (count: number, control?: number): [number, number][] =>
  control === undefined
    ? pairIndices(count)
    : Array.from({ length: count }, (_, i): [number, number] => [i, control]).filter(([i]) => i !== control);

// Group/row/subject labels derive from user column names, so they must be escaped
// before interpolation — only their distinctness matters to the model, not their text.
const rFactor = (labels: string[]) => `factor(c(${labels.map(rStr).join(",")}))`;

// R for one Games–Howell pair (`a`, `b`: the two cells; `means`: the family
// size): the difference of means, its Welch t and df on the two cells' own
// variances, its studentized-range P and its 95% CI. Exported so the #120
// pin can read the pair's own variances and Welch df out of its R.
// BUG-REPORT #120: each cell is centered by its OWN origin (a[1], b[1]) —
// the #112 common origin (a[1] for both) is exact for the difference of
// means but not for the second cell's variance: when a sits near 1e13 and b
// near 0, b - a[1] rounds every b value to -1e13, collapsing var(b) to 0.
// The Welch df is the scale-invariant ratio form (sweep 129): va²/vb²
// overflow/underflow at extreme magnitudes and blanked the P as NaN.
// a0 and b0 live at each cell's own scatter scale, so var() sees the real
// scatter instead of rounding at the other cell's scale, and the difference
// is rebuilt as the origins' gap plus the centered means' difference.
export const gamesHowellPairR = (a: number[], b: number[], means: number) => {
  // The difference as (a[1]-b[1]) + centered means is exact while b survives
  // shifting by a[1]; where it would erase b (a[1] far from b's scale, e.g.
  // -1e90 beside [1,3]: d read 0, not -2), rebuild it as the difference of
  // each cell's own-origin mean instead. Variances are per-cell either way.
  const shiftExact = [...a, ...b].every((v) => v - a[0] + a[0] === v);
  const dExpr = shiftExact ? "(a[1]-b[1])+(mean(a0)-mean(b0))" : "(a[1]+mean(a0))-(b[1]+mean(b0))";
  return (
    `{a<-${rVec(a)};b<-${rVec(b)};a0<-a-a[1];b0<-b-b[1];d<-${dExpr};va<-var(a0)/length(a);vb<-var(b0)/length(b);s<-sqrt(va+vb);` +
    `r<-va/(va+vb);w<-1/(r^2/(length(a)-1)+(1-r)^2/(length(b)-1));t<-d/s;h<-crit(function(x)ptk(x*sqrt(2),${means},w))*s;` +
    `c(d,ptk(abs(t)*sqrt(2),${means},w),d-h,d+h)}`
  );
};

/** Each group's values, in the order the groups come. */
const byGroup = (values: number[], group: string[]) =>
  [...new Set(group)].map((name) => ({ name, values: values.filter((_, i) => group[i] === name) }));

/** A summary cell's mean, off its `c(mean, variance, n)` R (undefined for a cell of values). */
const cellMean = (cell: Cell): number | undefined => {
  const m = /^c\(([^,]+),/.exec(cell.r);
  return m ? Number(m[1]) : undefined;
};

/** One cell pooling several: its values pooled where there are some, else its
 *  mean, variance and n pooled by R's `pool` (`R_POOL`, re-expressed as a
 *  `c(mean, variance, n)` cell by `poolCell`); flat when the pool has no
 *  scatter — every member flat with one mean. */
const pooledCell = (members: (Cell | null)[]): Cell | null => {
  const present = members.filter((c): c is Cell => c != null);
  if (!present.length) return null;
  const values = present.every((c) => c.values) ? present.flatMap((c) => c.values!) : undefined;
  const flat = values
    ? values.length < 2 || identical(values)
    : present.every((c) => c.flat) && present.every((c) => cellMean(c) === cellMean(present[0]));
  return {
    r: `poolCell(list(${present.map((c) => c.r).join(",")}))`,
    n: present.reduce((s, c) => s + c.n, 0),
    flat,
    ...(values ? { values } : {}),
  };
};

/** R: `poolCell(C)`, the cells `C` pooled as one `c(mean, variance, n)` cell. */
const R_POOL_CELL = "poolCell<-function(C){p<-pool(C);c(p[2],p[3]^2,p[1])}";

async function runPosthoc(
  rows: Map<string, (Cell | null)[]>,
  method: OrdinaryMethod,
  target: "groups" | "rows" | "cells" | "group-means" | "row-means",
  mse: number | null,
  dfResid: number | null,
  titles: (string | null)[],
  control?: string,
  fdr?: { method: FdrMethod; q: number },
  singleFamily = false,
  compared?: string[],
): Promise<ComparisonRow[] | { error: string } | undefined> {
  if (mse == null || dfResid == null) return undefined;
  const names = [...rows.keys()];
  const rowCount = rows.get(names[0])?.length ?? 0;
  const rowLabels = Array.from({ length: rowCount }, (_, r) => rowName(titles, r));
  // The members a Dunnett control is picked from, by target: groups, rows, cells
  // ("Group (Row)"), marginal group means, or marginal row means.
  const cellList =
    target === "cells"
      ? names.flatMap((name) =>
          rowLabels.flatMap((label, r) =>
            rows.get(name)![r] != null ? [{ group: name, row: r, label: `${name} (${label})` }] : [],
          ),
        )
      : [];
  const controlMembers =
    target === "groups" || target === "group-means"
      ? names
      : target === "rows" || target === "row-means"
        ? rowLabels
        : cellList.map((c) => c.label);
  // Dunnett's control: a group, a row, a cell, or a marginal mean, by its name.
  const controlAt =
    method !== "dunnett" ? undefined : control === undefined ? -1 : controlMembers.indexOf(control);
  if (controlAt === -1)
    return {
      error: `The control ${target === "groups" || target === "group-means" ? "group" : target === "rows" || target === "row-means" ? "row" : "cell"}${control ? ` “${control}”` : ""} holds no data. Create this analysis again to choose another.`,
    };
  // A selected subset (`compared`, pair-correction methods only — refused
  // upstream otherwise): only the chosen member pairs are compared, in
  // whichever order they were named, corrected over the chosen ones alone
  // (the family sizes below recount the cells actually compared). Never
  // widen a selection to every pair.
  const chosen = compared?.length ? new Set(compared) : undefined;
  const selected = (a: string, b: string) =>
    !chosen || chosen.has(pairKey(a, b)) || chosen.has(pairKey(b, a));
  // Each comparison's two cells (a group at a row) and how many means its family compares
  // (the groups holding data at its row, or the rows holding data in its group).
  const cells: {
    label1: string;
    label2: string;
    at?: [ComparedCell, ComparedCell];
    a: Cell;
    b: Cell;
    means: number;
    family: number;
  }[] = [];
  if (target === "groups") {
    for (let r = 0; r < rowCount; r++) {
      const means = names.filter((name) => rows.get(name)![r]).length;
      for (const [i, j] of familyPairs(names.length, controlAt)) {
        if (!selected(names[i], names[j])) continue;
        const [a, b] = [rows.get(names[i])![r], rows.get(names[j])![r]];
        if (a && b)
          cells.push({
            label1: `${names[i]} (${rowName(titles, r)})`,
            label2: `${names[j]} (${rowName(titles, r)})`,
            at: [
              { group: names[i], row: r },
              { group: names[j], row: r },
            ],
            a,
            b,
            means,
            family: singleFamily ? 0 : r,
          });
      }
    }
  } else if (target === "rows") {
    for (const name of names) {
      const rowsForGroup = rows.get(name)!;
      const means = rowsForGroup.filter(Boolean).length;
      for (const [i, j] of familyPairs(rowCount, controlAt)) {
        if (!selected(rowLabels[i], rowLabels[j])) continue;
        const [a, b] = [rowsForGroup[i], rowsForGroup[j]];
        if (a && b)
          cells.push({
            label1: `${rowName(titles, i)} (${name})`,
            label2: `${rowName(titles, j)} (${name})`,
            at: [
              { group: name, row: i },
              { group: name, row: j },
            ],
            a,
            b,
            means,
            family: singleFamily ? 0 : names.indexOf(name),
          });
      }
    }
  } else if (target === "cells") {
    // Every cell mean against every other (one family), or each against the
    // control cell (Dunnett) — Prism's "compare cell means" scope.
    for (const [i, j] of familyPairs(cellList.length, controlAt)) {
      if (!selected(cellList[i].label, cellList[j].label)) continue;
      const [ci, cj] = [cellList[i], cellList[j]];
      const [a, b] = [rows.get(ci.group)![ci.row], rows.get(cj.group)![cj.row]];
      if (a && b)
        cells.push({
          label1: ci.label,
          label2: cj.label,
          at: [
            { group: ci.group, row: ci.row },
            { group: cj.group, row: cj.row },
          ],
          a,
          b,
          means: cellList.length,
          family: 0,
        });
    }
  } else if (target === "group-means") {
    // The marginal group means (main effect of the groups): each group's values
    // pooled over rows, one family. No single cell to draw a bracket on.
    const present = names.filter((name) => rows.get(name)!.some((v) => v != null));
    const controlPresent = method === "dunnett" ? present.indexOf(control ?? "") : undefined;
    if (controlPresent === -1)
      return { error: `The control group “${control}” holds no data. Create this analysis again to choose another.` };
    for (const [i, j] of familyPairs(present.length, controlPresent)) {
      if (!selected(present[i], present[j])) continue;
      const [a, b] = [present[i], present[j]].map((name) => pooledCell(rows.get(name)!));
      if (a && b) cells.push({ label1: present[i], label2: present[j], a, b, means: present.length, family: 0 });
    }
  } else {
    // The marginal row means (main effect of the rows): each row's values pooled
    // over groups, one family.
    const present = rowLabels.filter((_, r) => names.some((name) => rows.get(name)![r] != null));
    const presentRows = present.map((label) => rowLabels.indexOf(label));
    const controlPresent = method === "dunnett" ? present.indexOf(control ?? "") : undefined;
    if (controlPresent === -1)
      return { error: `The control row “${control}” holds no data. Create this analysis again to choose another.` };
    for (const [i, j] of familyPairs(present.length, controlPresent)) {
      if (!selected(present[i], present[j])) continue;
      const [ri, rj] = [presentRows[i], presentRows[j]];
      const atRow = (r: number) => pooledCell(names.map((name) => rows.get(name)![r]));
      const [a, b] = [atRow(ri), atRow(rj)];
      if (a && b)
        cells.push({ label1: present[i], label2: present[j], a, b, means: present.length, family: 0 });
    }
  }
  if (cells.length === 0) return undefined;
  if (method === "games-howell") {
    if (cells.some((c) => c.a.flat || c.b.flat))
      return {
        error:
          "Games-Howell compares each cell on its own scatter: every cell compared needs 2 values or more that vary (an SD above 0).",
      };
  }
  // In R: each pair's difference of means, its t (on the ANOVA's mean square, or for
  // Games-Howell the two cells' own variances), its P corrected within its family, and its
  // 95% CI: the difference ± the t at which its corrected P is 0.05.
  // BUG-REPORT #112: each pair is shifted by a common origin (a[1]) before
  // the means are subtracted — on values alike in their first 13 digits
  // (~1e13) the uncentered `mean(a) - mean(b)` loses the differences (the
  // main ANOVA centers the same way, cf. commit 989f7c0b). a - m0 and b - m0
  // are exact by Sterbenz (values within a factor of 2 of their origin),
  // and the shift cancels in every difference of means. That holds for the
  // pooled methods' `d` — but NOT for Games–Howell's own variances
  // (BUG-REPORT #120): when the cells live at different scales, b - a[1]
  // rounds b to a constant and var(b) collapses to 0, so the Games–Howell
  // pair is built by gamesHowellPairR with each cell centered by its own
  // origin instead.
  const df = String(dfResid);
  // A pair's difference on the ANOVA's mean square: from its cells' values
  // where there are some (centered by a common origin first, BUG-REPORT
  // #112), else from their mean, variance and n (`Cell.r` — a table of
  // summaries has no values to center).
  const pooled = (c: (typeof cells)[number]) => {
    if (!(c.a.values && c.b.values)) return `{a<-${c.a.r};b<-${c.b.r};d<-a[1]-b[1];s<-sqrt(${mse}*(1/a[3]+1/b[3]));t<-d/s;`;
    // The common-origin shift only while every value survives it (the
    // #112 exact case); where a[1] is far from b the shift erases b
    // (diff 0, not -2 — as in stableMeanDiff), so take the direct
    // difference of means instead.
    const a0 = c.a.values[0];
    const shiftExact = [...c.a.values, ...c.b.values].every((v) => v - a0 + a0 === v);
    return shiftExact
      ? `{a<-${rVec(c.a.values)};b<-${rVec(c.b.values)};m0<-a[1];a<-a-m0;b<-b-m0;d<-mean(a)-mean(b);s<-sqrt(${mse}*(1/length(a)+1/length(b)));t<-d/s;`
      : `{a<-${rVec(c.a.values)};b<-${rVec(c.b.values)};d<-mean(a)-mean(b);s<-sqrt(${mse}*(1/length(a)+1/length(b)));t<-d/s;`;
  };
  // Dunnett: each family's weights (√(n / (n + n of its control))) and critical value, once.
  const families = [...new Set(cells.map((c) => c.family))];
  const dunnett =
    method === "dunnett"
      ? `${R_MAXIMUM_T}\n` +
        families
          .map((f) => {
            const own = cells.filter((c) => c.family === f);
            return (
              `l${f}<-sqrt(c(${own.map((c) => c.a.n).join(",")})/(c(${own.map((c) => c.a.n).join(",")})+${own[0].b.n}));` +
              `cv${f}<-crit(function(x)dun(x,l${f},${df}),qt(1-0.025/c(1,${own.length}),${df}))`
            );
          })
          .join(";") +
        ";"
      : "";
  const familySizes = new Map<number, number>();
  for (const c of cells) familySizes.set(c.family, (familySizes.get(c.family) ?? 0) + 1);
  const parts = cells.map((c) =>
    method === "dunnett"
      ? `${pooled(c)}h<-cv${c.family}*s;c(d,dun(t,l${c.family},${df}),d-h,d+h)}`
      : method === "games-howell"
        ? c.a.values && c.b.values
          ? gamesHowellPairR(c.a.values, c.b.values, c.means)
          : `{a<-${c.a.r};b<-${c.b.r};d<-a[1]-b[1];va<-a[2]/a[3];vb<-b[2]/b[3];s<-sqrt(va+vb);` +
            `r<-va/(va+vb);w<-1/(r^2/(a[3]-1)+(1-r)^2/(b[3]-1));t<-d/s;h<-crit(function(x)ptk(x*sqrt(2),${c.means},w))*s;` +
            `c(d,ptk(abs(t)*sqrt(2),${c.means},w),d-h,d+h)}`
        : `${pooled(c)}h<-crit(function(x)${ciP(rMethodOf(method) as Method, c.means, df, familySizes.get(c.family))})*s;c(d,${pOf(rMethodOf(method) as Method, "t", c.means, df)},d-h,d+h)}`,
  );
  const v = await evalNamedVector(
    `${R_CELL};${R_POOL};${R_POOL_CELL};${R_PTUKEY};${R_CRIT};${R_ADJUST};${dunnett}c(${byFamily(
      parts,
      cells.map((c) => c.family),
      rMethodOf(method),
    )})`,
  );
  // No multiplicity-adjusted interval exists for the FDR approach (as for
  // Holm–Šídák, whose `pa` is NA) — the comparison carries no CI rather
  // than the unadjusted LSD interval its P values no longer match.
  const comparisons = cells.map((c, k) => ({
    group1: c.label1,
    group2: c.label2,
    ...(c.at ? { cells: c.at } : {}),
    diff: v[`d_${k}`] ?? null,
    low: method === "fdr" ? null : (v[`lo_${k}`] ?? null),
    high: method === "fdr" ? null : (v[`hi_${k}`] ?? null),
    p: v[`p_${k}`] ?? null,
  }));
  if (method !== "fdr" || !fdr) return comparisons;
  // The FDR approach: R returned Fisher's LSD's raw P values (one family at a
  // time); each family's are adjusted here, in TypeScript.
  for (const family of [...new Set(cells.map((c) => c.family))]) {
    const idx = cells.map((c, i) => (c.family === family ? i : -1)).filter((i) => i >= 0);
    const adjusted = adjustFdrPValues(
      idx.map((i) => comparisons[i].p),
      fdr.method,
      fdr.q,
    );
    idx.forEach((i, k) => {
      comparisons[i] = { ...comparisons[i], p: adjusted[k] };
    });
  }
  return comparisons;
}

/** R comparing the cells of a repeated-measures design without assuming sphericity (`Y`:
 *  a subject per row, a table row per column; `gs`: each subject's group), each comparison on
 *  its own error, never the whole experiment's: rows within a group, a paired t on that
 *  group's differences (n − 1 df); groups within a row, that row's pooled SD. */
function correctedPosthoc(
  method: Method | "fdr",
  target: "groups" | "rows",
  groupNames: string[],
  rowNames: string[],
  rowIndex: number[],
  singleFamily = false,
): {
  rCode: string;
  labels: [string, string][];
  cells: [ComparedCell, ComparedCell][];
  family: number[];
} {
  const labels: [string, string][] = [];
  const cells: [ComparedCell, ComparedCell][] = [];
  const parts: string[] = [];
  const family: number[] = [];
  // The FDR approach runs on Fisher's LSD's raw P values here, adjusted
  // afterwards in TypeScript (same as the ordinary design's runPosthoc).
  const rMethod: Method = method === "fdr" ? "lsd" : method;
  // With its t (`t`) and standard error (`s`): its difference, its P, and its 95% CI, the
  // difference ± the t at which its corrected P is 0.05.
  const rowPairCount = pairIndices(rowNames.length).length;
  const groupPairCount = pairIndices(groupNames.length).length;
  const totalComparisons =
    target === "rows"
      ? groupNames.length * rowPairCount
      : rowNames.length * groupPairCount;
  const ci = (diff: string, means: number, df: string, familyComparisons: number) =>
    `{dd<-${diff};h<-crit(function(x)${ciP(rMethod, means, df, singleFamily ? totalComparisons : familyComparisons)})*s;c(dd,${pOf(rMethod, "t", means, df)},dd-h,dd+h)}`;
  if (target === "rows") {
    for (const g of groupNames)
      for (const [i, j] of pairIndices(rowNames.length)) {
        labels.push([`${rowNames[i]} (${g})`, `${rowNames[j]} (${g})`]);
        cells.push([
          { group: g, row: rowIndex[i] },
          { group: g, row: rowIndex[j] },
        ]);
        parts.push(
          `{a<-Y[gs==${rStr(g)},${i + 1}];b<-Y[gs==${rStr(g)},${j + 1}];d<-a-b;n<-length(d);` +
            `s<-sd(d)/sqrt(n);t<-abs(mean(d))/s;${ci("mean(a)-mean(b)", rowNames.length, "n-1", rowPairCount)}}`,
        );
        family.push(singleFamily ? 0 : groupNames.indexOf(g));
      }
  } else {
    rowNames.forEach((row, r) => {
      for (const [i, j] of pairIndices(groupNames.length)) {
        const [a, b] = [groupNames[i], groupNames[j]];
        labels.push([`${a} (${row})`, `${b} (${row})`]);
        cells.push([
          { group: a, row: rowIndex[r] },
          { group: b, row: rowIndex[r] },
        ]);
        parts.push(
          `{e<-Y[,${r + 1}];m<-tapply(e,gs,mean);k<-tapply(e,gs,length);dfe<-length(e)-nlevels(gs);` +
            `mse<-sum((e-m[gs])^2)/dfe;s<-sqrt(mse*(1/k[[${rStr(a)}]]+1/k[[${rStr(b)}]]));` +
            `t<-abs(m[[${rStr(a)}]]-m[[${rStr(b)}]])/s;${ci(`m[[${rStr(a)}]]-m[[${rStr(b)}]]`, groupNames.length, "dfe", groupPairCount)}}`,
        );
        family.push(singleFamily ? 0 : r);
      }
    });
  }
  const rCode = byFamily(parts, family, rMethod);
  return { rCode, labels, cells, family };
}

/** The error when every value is the same, or when the model leaves no scatter to test
 *  the effects on (R's `flat`: a residual sum of squares of 0 next to the total's). */
const NOTHING_VARIES = "All the values are identical: there is no scatter to test the effects on.";
const NO_SCATTER =
  "The values follow their groups and rows exactly, with no scatter left around them: the effects can't be tested.";
const R_FLAT = (resid: string) => `${resid}<=1e-20*sum((v-mean(v))^2)`;

/** R: the sums of squares of a two-way design from its cells' counts and means, never a model
 *  matrix of one column per row (which made 500 rows take a minute); the same numbers as
 *  `aov` and `drop1` (tests/reference.ts checks them on unbalanced designs).
 *  `add2(n, mu)`: what the additive model leaves of the cell means, weighted by counts (NA
 *  when groups and rows don't overlap enough to tell their effects apart).
 *  `tw(v, g, r, inter)`: each effect's sum of squares, Type III (every cell filled: a main
 *  effect tests its unweighted means, the interaction what the additive model leaves),
 *  or, without the interaction, the additive model's (Type II = III); the residual's, its df.
 *  `tws(n, mu, e, N)`: the same table from summaries — the cells' counts `n`, means `mu`,
 *  the residual sum of squares `e` and the number of values `N`, no values to tabulate.
 *  `tw1(v, g, r)`: each effect's sum of squares, Type I sequential (Group first, then Row,
 *  then Interaction) — the Scheirer-Ray-Hare reference (rcompanion): the Group term is the
 *  one-way SS of the count-weighted group means, the Row term what the additive model adds
 *  after Group, the Interaction term `add2` as in `tw`. On unbalanced designs Type I and
 *  III differ (seq 314: Type III gave Group H 23.0225, Type I gives the reference 22.7207);
 *  the denominator `var(k)` is already the tie-corrected one, so no further correction.
 *  `sp(Y, gs)`: a split-plot (subjects in groups, each at every row) in the strata of
 *  `aov(v ~ g * r + Error(id / r))`: `e1` between subjects (groups, residual), `e2` within
 *  (rows, interaction, residual). */
export const R_TWO_WAY = `add2<-function(n,mu){G<-nrow(n);ng<-rowSums(n);nr<-colSums(n);mu[n==0]<-0;W<-n%*%diag(1/nr,length(nr))
S<-diag(ng,G)-W%*%t(n);b<-rowSums(n*mu)-W%*%colSums(n*mu);q<-qr(S[-1,-1,drop=FALSE])
if(q$rank<G-1)return(NA);a<-c(0,qr.coef(q,b[-1]));be<-colSums(n*(mu-a))/nr;sum(n*(mu-outer(a,be,"+"))^2)}
tws<-function(n,mu,e,N){G<-nrow(n);R<-ncol(n);one<-function(m,w){W<-1/w;sum(W*(m-sum(W*m)/sum(W))^2)}
c(g=one(rowMeans(mu),rowSums(1/n)/R^2),r=one(colMeans(mu),colSums(1/n)/G^2),i=add2(n,mu),e=e,dfe=N-G*R)}
tw<-function(v,g,r,inter){n<-unclass(table(g,r));mu<-tapply(v,list(g,r),mean)
if(inter)return(tws(n,mu,sum((v-mu[cbind(as.integer(g),as.integer(r))])^2),length(v)))
e<-add2(n,mu);c(g=sum((v-ave(v,r))^2)-e,r=sum((v-ave(v,g))^2)-e,e=e,dfe=length(v)-nrow(n)-ncol(n)+1)}
tw1<-function(v,g,r){n<-unclass(table(g,r));mu<-tapply(v,list(g,r),mean);mu[n==0]<-0;m<-mean(v)
gm<-rowSums(n*mu)/rowSums(n);sg<-sum(rowSums(n)*(gm-m)^2);sc<-sum(n*(mu-m)^2);si<-add2(n,mu)
c(g=sg,r=sc-si-sg,i=si)}
sp<-function(Y,gs){R<-ncol(Y);N<-nrow(Y);G<-nlevels(gs);k<-as.integer(gs);s<-rowMeans(Y);m<-mean(Y)
ng<-as.vector(table(gs));mg<-as.vector(tapply(s,gs,mean));mr<-colMeans(Y);mgr<-apply(Y,2,function(y)tapply(y,gs,mean))
st<-function(S,D){Q<-S/D;n<-length(S);f<-c(Q[-n]/Q[n],NA)
data.frame(Df=D,"Sum Sq"=S,"F value"=f,"Pr(>F)"=pf(f,D,D[n],lower.tail=FALSE),check.names=FALSE)}
list(e1=st(c(R*sum(ng*(mg-m)^2),R*sum((s-mg[k])^2)),c(G-1,N-G)),
e2=st(c(N*sum((mr-m)^2),sum(ng*(sweep(sweep(mgr,1,mg),2,mr)+m)^2),sum((Y-s-mgr[k,,drop=FALSE]+mg[k])^2)),
c(R-1,(G-1)*(R-1),(N-G)*(R-1))))}`;

async function runRepeatedMeasures(
  columns: Column[],
  params: TwoWayAnovaParams,
  titles: (string | null)[],
): Promise<AnalysisOutcome> {
  // Cell and marginal-mean comparisons need the ordinary design's pooled
  // residual: a repeated-measures comparison has no single error term for
  // them (each of its comparisons carries its own).
  if (params.posthoc !== "none" && params.posthocTarget !== "groups" && params.posthocTarget !== "rows") {
    return {
      error:
        `“${params.posthocTarget}” comparisons follow the ordinary two-way ANOVA, not the repeated-measures one — ` +
        "choose groups within each row, or rows within each group.",
    };
  }
  const { values, group, row, subject, dropped } = flattenRepeated(columns);
  if (new Set(group).size < 2 || new Set(row).size < 2 || values.length === 0) {
    return {
      error:
        "Repeated-measures two-way ANOVA needs at least 2 column groups and 2 rows, each with at least one " +
        "replicate column that has a value in every row.",
    };
  }
  // The groups' effect is tested on the subjects' scatter within groups: one group at least
  // needs two subjects.
  if (identical(values)) return { error: NOTHING_VARIES };
  const subjectsOf = (g: string) => new Set(subject.filter((_, i) => group[i] === g)).size;
  const groupNames = [...new Set(group)];
  if (groupNames.every((g) => subjectsOf(g) < 2)) {
    return {
      error:
        "Repeated-measures two-way ANOVA needs at least one group with 2 replicate columns holding a value in " +
        "every row: each group here has one.",
    };
  }
  const corrected = params.sphericity === false;
  // The kept rows, in order (each subject holds one value at each); their display names.
  const rowKeys = [...new Set(row)];
  const rowNames = rowKeys.map((key) => rowName(titles, Number(key.slice(1)) - 1));
  // One complete subject per group in every group leaves no residual degrees
  // of freedom (nrow(Y) == nlevels(gs)): the pooled covariance's denominator
  // is 0 and pf() gets a NULL df. Refuse up front instead of crashing in R.
  if (new Set(subject).size <= groupNames.length) {
    return {
      error:
        "Repeated-measures two-way ANOVA needs more complete subjects than column groups — " +
        "with only one complete subject in every group there is no residual variation to estimate " +
        "the Geisser-Greenhouse correction from.",
    };
  }
  // Centered first (cf. commit 2db68ed1 for the one-way ANOVA): the split-plot
  // sums of squares are differences of cell means, and on values alike in
  // their first 13 digits (~1e13) the uncentered means lose them (F 1.4e-3–
  // 2.5e-3 off the mpmath exact values). v-mean(v) is exact by Sterbenz
  // (values within a factor of 2 of their mean), and the mean's own rounding
  // is a common shift that cancels in every difference of means.
  // Extreme magnitudes only: sp's sums of squares overflow/underflow
  // there, so the centered values are divided by their max magnitude
  // (sc=1 at ordinary magnitudes); F, P, eta² and epsilon are invariant,
  // the mse and SS returned below are multiplied back by sc² (NA — blank,
  // never left scaled — when sc² itself overflows/underflows, with the
  // scaled `…SSSc` copies kept for the eta² ratios and the scaled mse),
  // and the Geisser-Greenhouse comparisons' differences are rescaled in
  // TypeScript via `vscale`.
  const setup = `${R_EFFECT_CI};${R_PTUKEY};${R_CRIT};${R_ADJUST};v<-${rVec(values)};v<-v-mean(v);sc<-max(abs(v));if(!(sc>1e100||(sc>0&&sc<1e-100)))sc<-1;sc2<-if(is.finite(sc^2)&&sc^2>0)sc^2 else NA;v<-v/sc;g<-${rFactor(group)};r<-${rFactor(row)};id<-${rFactor(subject)}`;
  // Y: a subject per row (values come subject by subject, rows in order); gs its group.
  // Geisser-Greenhouse: epsilon of the rows' covariance pooled over the groups, double-centered.
  // A zero denominator means the differences have no variance at all (sphericity holds
  // exactly) — epsilon is 1, never 0/0. A group with a single complete subject
  // contributes a zero matrix, not (length(i)-1)*cov(...): cov() of one row is all
  // NA, and 0 * NA is NA in R, which would poison S, C and the epsilon test.
  const q = rowKeys.length;
  const gg =
    `Y<-matrix(v,ncol=${q},byrow=TRUE);gs<-factor(g[seq(1,length(v),by=${q})]);` +
    `S<-Reduce("+",lapply(split(seq_len(nrow(Y)),gs),function(i)if(length(i)>1)(length(i)-1)*cov(Y[i,,drop=FALSE])else matrix(0,${q},${q})))/(nrow(Y)-nlevels(gs));` +
    `H<-diag(${q})-1/${q};C<-H%*%S%*%H;ggd<-(${q - 1})*sum(C*C);e<-if(ggd>0)min(1,sum(diag(C))^2/ggd)else 1`;
  // A within-subject effect's F with both df/P pairs: the headline ones
  // (Geisser-Greenhouse corrected when sphericity is not assumed, plain
  // otherwise) and the uncorrected pair alongside (suffix U), so the result
  // table reports the correction rather than replacing the plain values.
  const within = (k: string, f: string, df: string, resid: string, p: string) =>
    corrected
      ? `${k}S=${f},${k}Df=e*${df},${k}DfResid=e*${resid},${k}P=pf(${f},e*${df},e*${resid},lower.tail=FALSE),` +
        `${k}DfU=${df},${k}DfResidU=${resid},${k}PU=pf(${f},${df},${resid},lower.tail=FALSE)`
      : `${k}S=${f},${k}Df=${df},${k}DfResid=${resid},${k}P=${p},${k}DfU=${df},${k}DfResidU=${resid},${k}PU=${p}`;
  // Partial eta squared (seq 161) per effect: each effect's SS over itself
  // plus its own error stratum's SS — Group on the between-subjects error
  // (e1's residual), Row and Interaction on the within-subjects error (e2's
  // residual) — with its 95% CI from the F statistic's noncentrality
  // (`etaCI`, N = total observations); the Geisser-Greenhouse correction,
  // when on, uses the corrected degrees of freedom for Row/Interaction.
  const ecG = `ecG<-etaCI(if(gf)NA else e1$"F value"[1],e1$Df[1],e1$Df[2],length(v))`;
  const ecR = `ecR<-etaCI(e2$"F value"[1],${corrected ? "e*e2$Df[1]" : "e2$Df[1]"},${corrected ? "e*e2$Df[3]" : "e2$Df[3]"},length(v))`;
  const ecI = `ecI<-etaCI(e2$"F value"[2],${corrected ? "e*e2$Df[2]" : "e2$Df[2]"},${corrected ? "e*e2$Df[3]" : "e2$Df[3]"},length(v))`;
  const posthoc =
    corrected && params.posthoc !== "none"
      ? correctedPosthoc(
          params.posthoc as Method | "fdr",
          params.posthocTarget as "groups" | "rows",
          // Rows within a group are compared on its subjects' differences: two at least.
          params.posthocTarget === "rows" ? groupNames.filter((g) => subjectsOf(g) > 1) : groupNames,
          rowNames,
          rowKeys.map((key) => Number(key.slice(1)) - 1),
          params.posthocFamily === "single",
        )
      : undefined;
  const rCode =
    `${setup};${R_TWO_WAY};Y<-matrix(v,ncol=${q},byrow=TRUE);gs<-factor(g[seq(1,length(v),by=${q})]);` +
    `a<-sp(Y,gs);e1<-a$e1;e2<-a$e2;` +
    // No scatter within subjects: nothing is testable. Between subjects only (each group's
    // subjects alike on average): the groups' effect alone isn't.
    `if(${R_FLAT('e2$"Sum Sq"[3]')})c(flat=1) else{gf<-${R_FLAT('e1$"Sum Sq"[2]')};` +
    `${gg};${ecG};${ecR};${ecI};c(gflat=gf,gS=if(gf)NA else e1$"F value"[1],gDf=e1$Df[1],gP=if(gf)NA else e1$"Pr(>F)"[1],gDfResid=e1$Df[2],gMse=if(gf)NA else e1$"Sum Sq"[2]/e1$Df[2]*sc2,` +
    `${within("r", 'e2$"F value"[1]', "e2$Df[1]", "e2$Df[3]", 'e2$"Pr(>F)"[1]')},` +
    `${within("i", 'e2$"F value"[2]', "e2$Df[2]", "e2$Df[3]", 'e2$"Pr(>F)"[2]')},` +
    `gSS=e1$"Sum Sq"[1]*sc2,e1SS=e1$"Sum Sq"[2]*sc2,rSS=e2$"Sum Sq"[1]*sc2,iSS=e2$"Sum Sq"[2]*sc2,e2SS=e2$"Sum Sq"[3]*sc2,` +
    `gSSSc=e1$"Sum Sq"[1],e1SSSc=e1$"Sum Sq"[2],rSSSc=e2$"Sum Sq"[1],iSSSc=e2$"Sum Sq"[2],e2SSSc=e2$"Sum Sq"[3],` +
    `gLo=ecG[1],gHi=ecG[2],rLo=ecR[1],rHi=ecR[2],iLo=ecI[1],iHi=ecI[2],` +
    `rMse=e2$"Sum Sq"[3]/e2$Df[3]*sc2,eps=e,vscale=sc${posthoc ? "," + posthoc.rCode : ""})}`;

  const v = await evalNamedVector(rCode);
  if (v.flat != null) return { error: NO_SCATTER };
  // The full strata table: each effect's SS, MS (on its uncorrected df — the
  // Geisser-Greenhouse correction scales only the reference df, never the
  // mean squares), F, df and P, then the two error strata (Subjects = the
  // between-subjects error, the within-subjects residual) as SS/df/MS. With
  // sphericity not assumed, each within-subject effect also carries its
  // uncorrected DFn/DFd/P and its epsilon (one pooled-covariance epsilon in
  // this mixed design: Row and Interaction share it) alongside the corrected
  // headline values.
  const msOf = (ss: number | null | undefined, df: number | null | undefined) =>
    ss != null && df ? ss / df : null;
  const effect = (label: string, k: string, ssKey: string, dfUKey: string) => [
    { label: `${label} SS`, value: v[ssKey] ?? null },
    { label: `${label} MS`, value: msOf(v[ssKey], v[dfUKey]) },
    { label: `${label} F`, value: v[`${k}S`] ?? null },
    { label: `${label} DFn`, value: v[`${k}Df`] ?? null },
    { label: `${label} DFd`, value: v[`${k}DfResid`] ?? null },
    pRow(`${label} P value`, v[`${k}P`] ?? null),
    ...(corrected && k !== "g"
      ? [
          { label: `${label} DFn (uncorrected)`, value: v[`${k}DfU`] ?? null },
          { label: `${label} DFd (uncorrected)`, value: v[`${k}DfResidU`] ?? null },
          pRow(`${label} P value (uncorrected)`, v[`${k}PU`] ?? null),
          { label: `${label} Geisser-Greenhouse epsilon`, value: v.eps ?? null },
        ]
      : []),
  ];
  const stats = [
    ...effect("Group", "g", "gSS", "gDf"),
    ...effect("Row", "r", "rSS", "rDfU"),
    ...effect("Interaction", "i", "iSS", "iDfU"),
    { label: "Subjects SS", value: v.e1SS ?? null },
    { label: "Subjects DF", value: v.gDfResid ?? null },
    { label: "Subjects MS", value: msOf(v.e1SS, v.gDfResid) },
    { label: "Residual (within subjects) SS", value: v.e2SS ?? null },
    { label: "Residual (within subjects) DF", value: v.rDfResidU ?? null },
    { label: "Residual (within subjects) MS", value: msOf(v.e2SS, v.rDfResidU) },
    ...(corrected ? [{ label: "Geisser-Greenhouse epsilon", value: v.eps ?? null }] : []),
  ];
  const { groups } = await describe(
    [...new Set(group)].map((name) => ({ name, values: values.filter((_, i) => group[i] === name) })),
  );
  // Seq 970 (sphericity assumed): groups within a row compare different
  // subjects at one row, so their error variance is σ²_subject + σ²_within.
  // The subjects stratum's MS estimates σ²_within + R·σ²_subject (R rows)
  // and the within stratum's MS estimates σ²_within, so the pooled error
  // is (MS_subjects + (R−1)·MS_within)/R with Satterthwaite df — not the
  // subjects MS alone, which overstates the variance R-fold on the subject
  // component. Rows within a group compare the same subjects, the subject
  // component cancels, and the within stratum's MS/df is exact there.
  const dfE1 = v.gDfResid ?? null;
  const dfE2 = v.rDfResidU ?? null;
  const combined = (msS: number | null | undefined, msW: number | null | undefined) => {
    if (msS == null || msW == null || !dfE1 || !dfE2) return { mse: null, df: null };
    // Sweep 167: normalize before squaring — at extreme magnitudes the
    // raw ms² overflows (×1e140 values) or underflows (×1e-140) to
    // Inf/0 over Inf/0, and the Satterthwaite df came out NaN even
    // though it is scale-invariant. The df is computed from the
    // normalized mean squares; the mse itself is restored (and may
    // still be non-finite when the true mse is unrepresentable —
    // the scaled path below then takes over).
    const scale = Math.max(Math.abs(msS), Math.abs(msW));
    if (!(scale > 0) || !Number.isFinite(scale)) return { mse: null, df: null };
    const a = msS / scale;
    const b = msW / scale;
    const msN = (a + (q - 1) * b) / q;
    const df = msN ** 2 / ((a / q) ** 2 / dfE1 + (((q - 1) * b) / q) ** 2 / dfE2);
    return { mse: msN * scale, df: Number.isFinite(df) ? df : null };
  };
  const msSubjects = v.e1SS != null && dfE1 ? v.e1SS / dfE1 : null;
  const groupError = combined(msSubjects, v.rMse);
  const mse = params.posthocTarget === "groups" ? groupError.mse : v.rMse;
  const dfResid = params.posthocTarget === "groups" ? groupError.df : v.rDfResid;
  // The Geisser-Greenhouse comparisons ran on the scaled values: their
  // differences and intervals are multiplied back by vscale (1 normally).
  const vscale = v.vscale ?? 1;
  const rescaled = (x: number | null | undefined) => (x == null ? null : x * vscale);
  // Uncorrected post-hoc at extremes where the raw mse is unrepresentable:
  // the scaled stratum SS (returned on the scaled values) over its df is
  // the scaled mse; runPosthoc then runs on scaled cell values below.
  // Groups within a row take the same combined error on the scaled SS
  // (its Satterthwaite df is scale-invariant — but dfResid itself is
  // null when sc² is unrepresentable, so the scaled combined df below
  // stands in); a flat
  // subjects stratum (gflat) still leaves the within component, so the
  // comparisons run at every magnitude alike. (Rows target: rMse is null
  // only when sc² is unrepresentable — a flat within stratum returns
  // NO_SCATTER above.)
  const groupErrorScaled =
    vscale !== 1 && params.posthocTarget === "groups"
      ? combined(
          v.e1SSSc != null && dfE1 ? v.e1SSSc / dfE1 : null,
          v.e2SSSc != null && dfE2 ? v.e2SSSc / dfE2 : null,
        )
      : { mse: null, df: null };
  const mseScaledRaw =
    vscale !== 1
      ? params.posthocTarget === "groups"
        ? groupErrorScaled.mse
        : v.e2SSSc != null && dfResid ? v.e2SSSc / dfResid : null
      : null;
  // The restored stratum mse can likewise round to 0 rather than NA
  // (scaled SS positive, × sc² underflows) — take the scaled mse then
  // too, never a zero standard error. Sweep 167: a non-finite mse
  // (true mse past the double range) or a non-finite df triggers the
  // scaled path the same way — `mse == null` alone let Inf/NaN
  // through to runPosthoc.
  const mseScaled =
    (mse == null ||
      mse === 0 ||
      !Number.isFinite(mse) ||
      // A subnormal mse (sc² itself subnormal at ×1e-160 values)
      // keeps only a few bits — the scaled mse is exact there.
      (mse !== 0 && Math.abs(mse) < 2.2250738585072014e-308) ||
      (dfResid != null && !Number.isFinite(dfResid))) &&
    mseScaledRaw != null &&
    mseScaledRaw > 0 &&
    Number.isFinite(mseScaledRaw)
      ? mseScaledRaw
      : null;
  // On the scaled path the groups df is the scaled combined df
  // (scale-invariant); a non-finite raw df never reaches runPosthoc.
  const dfEffective =
    mseScaled != null && params.posthocTarget === "groups"
      ? (groupErrorScaled.df ?? (dfResid != null && Number.isFinite(dfResid) ? dfResid : null))
      : dfResid != null && Number.isFinite(dfResid)
        ? dfResid
        : (groupErrorScaled.df ?? null);
  const comparisons = posthoc
    ? posthoc.labels.map(([group1, group2], k): ComparisonRow => ({
        group1,
        group2,
        cells: posthoc.cells[k],
        diff: rescaled(v[`d_${k}`]),
        // No multiplicity-adjusted interval exists for the FDR approach —
        // the comparison carries no CI rather than the unadjusted LSD
        // interval its P values no longer match (same as runPosthoc).
        low: params.posthoc === "fdr" ? null : rescaled(v[`lo_${k}`]),
        high: params.posthoc === "fdr" ? null : rescaled(v[`hi_${k}`]),
        p: v[`p_${k}`] ?? null,
      }))
    : params.posthoc !== "none"
      ? ((await runPosthoc(
          // The subjects the ANOVA kept: comparisons are of the same means.
          // Dunnett / Games-Howell are refused for repeated measures before dispatch.
          // Centered on one shared origin, then scaled by vscale, when the
          // scaled mse above is the one in use (the fit centers by the
          // grand mean; dividing raw values first rounds differences).
          (mseScaled != null
            ? (() => {
                const subjectCells = cellRows(completeSubjects(columns).subjects) as Map<string, (Cell | null)[]>;
                const origin = [...subjectCells.values()].flat().find((c) => c?.values)?.values?.[0] ?? 0;
                return new Map(
                  [...subjectCells].map(([name, row]) => [
                    name,
                    row.map((c) => (c?.values ? { ...c, values: c.values.map((x) => (x - origin) / vscale) } : c)),
                  ]),
                );
              })()
            : (cellRows(completeSubjects(columns).subjects) as Map<string, (Cell | null)[]>)),
          params.posthoc as OrdinaryMethod,
          params.posthocTarget as "groups" | "rows",
          mseScaled ?? (mse != null && Number.isFinite(mse) ? mse : null),
          dfEffective,
          titles,
          params.control,
          params.posthoc === "fdr"
            ? { method: params.fdrMethod ?? "bh", q: params.fdrQ ?? 5 }
            : undefined,
          params.posthocFamily === "single",
        )) as ComparisonRow[] | undefined)
      : undefined;
  // The uncorrected scaled-mse comparisons: differences/intervals back ×vscale.
  if (!posthoc && mseScaled != null && comparisons) {
    for (let k = 0; k < comparisons.length; k++)
      comparisons[k] = {
        ...comparisons[k],
        diff: rescaled(comparisons[k].diff),
        low: rescaled(comparisons[k].low),
        high: rescaled(comparisons[k].high),
      };
  }
  // The FDR approach on the Geisser-Greenhouse path: the corrected comparisons
  // came back with Fisher's LSD's raw P values — adjust each family here.
  if (posthoc && params.posthoc === "fdr" && comparisons) {
    for (const family of [...new Set(posthoc.family)]) {
      const idx = posthoc.family.map((f, i) => (f === family ? i : -1)).filter((i) => i >= 0);
      const adjusted = adjustFdrPValues(
        idx.map((i) => comparisons[i].p),
        params.fdrMethod ?? "bh",
        params.fdrQ ?? 5,
      );
      idx.forEach((i, k) => {
        comparisons[i] = { ...comparisons[i], p: adjusted[k] };
      });
    }
  }
  // Each effect against its own error stratum (see the `etaCI` note above).
  // Ratios from the scaled SS (the raw SS are NA where sc² overflowed/
  // underflowed; at ordinary magnitudes the two are the same numbers).
  const gSS = v.gSSSc ?? v.gSS;
  const e1SS = v.e1SSSc ?? v.e1SS;
  const rSS = v.rSSSc ?? v.rSS;
  const iSS = v.iSSSc ?? v.iSS;
  const e2SS = v.e2SSSc ?? v.e2SS;
  const ssTotal = (gSS ?? 0) + (e1SS ?? 0) + (rSS ?? 0) + (iSS ?? 0) + (e2SS ?? 0);
  // Omega squared uses the raw (uncorrected) dfs of each stratum: e1's error
  // df is subjects − groups, e2's is (subjects − groups) × (rows − 1).
  const nSubjects = new Set(subject).size;
  const dfError1 = nSubjects - groupNames.length;
  const dfError2 = dfError1 * (q - 1);
  const effectSizes =
    params.effectSizes === false
      ? undefined
      : [
          effectSizeRow("Group", gSS, e1SS, ssTotal, v.gLo, v.gHi, {
            dfEffect: groupNames.length - 1,
            dfError: dfError1,
          }),
          effectSizeRow("Row", rSS, e2SS, ssTotal, v.rLo, v.rHi, { dfEffect: q - 1, dfError: dfError2 }),
          effectSizeRow("Interaction", iSS, e2SS, ssTotal, v.iLo, v.iHi, {
            dfEffect: (groupNames.length - 1) * (q - 1),
            dfError: dfError2,
          }),
        ];
  return {
    testType: "two-way-anova",
    subtitle: "Repeated-measures two-way ANOVA",
    stats,
    groups,
    effectSizes,
    notes:
      "Matched by row: each replicate column is treated as the same subject across every row within its group. " +
      (corrected
        ? "Sphericity not assumed: the Geisser-Greenhouse epsilon corrects the degrees of freedom of the row and " +
          "interaction effects (the uncorrected degrees of freedom and P values are reported alongside)" +
          (posthoc
            ? ", and each comparison has its own error (rows within a group: a paired t test; groups within a row: " +
              "that row's pooled SD)."
            : ".")
        : "Assumes sphericity (no Geisser-Greenhouse correction)." +
          (params.posthoc !== "none" && params.posthocTarget === "groups"
            ? " Groups within a row are compared on the combined subjects-and-within error " +
              "((MS subjects + (rows − 1)·MS within)/rows, Satterthwaite df)."
            : params.posthoc !== "none" && params.posthocTarget === "rows"
              ? " Rows within a group are compared on the within-subjects error."
              : "")) +
      (v.gflat === 1
        ? " Each group's subjects have the same mean over the rows: the groups' effect has no scatter to be tested on."
        : "") +
      (posthoc && params.posthocTarget === "rows"
        ? groupNames
            .filter((g) => subjectsOf(g) < 2)
            .map((g) => ` “${g}” has one subject: its rows can't be compared.`)
            .join("")
        : "") +
      (dropped > 0
        ? ` ${dropped} replicate column${dropped === 1 ? "" : "s"} excluded (missing a value in at least one row).`
        : "") + fdrNote(params, comparisons),
    comparisons,
    comparisonsLabel: comparisons?.length
      ? `${posthocLabel(params)} multiple comparisons ` +
        (params.posthocFamily === "single"
          ? params.posthocTarget === "groups"
            ? "(groups within each row, one family)"
            : "(rows within each group, one family)"
          : params.posthocTarget === "groups"
            ? "(groups within each row, each row a family)"
            : "(rows within each group, each group a family)")
      : undefined,
  };
}

export async function runTwoWayAnova(
  columns: Column[],
  params: TwoWayAnovaParams,
  titles: (string | null)[],
): Promise<AnalysisOutcome> {
  // A partial params object still runs with the missing fields defaulted
  // (BUG-REPORT #26): without this, `{ design: "ordinary" }` was refused
  // with a "“undefined” multiple comparisons" error, and a wholly missing
  // params object threw. Defaults match the wizard's finish.
  params = {
    design: "ordinary",
    posthoc: "none",
    posthocTarget: "groups",
    ...(params as Partial<TwoWayAnovaParams>),
  };
  if (!(TWO_WAY_POSTHOCS as readonly string[]).includes(params.posthoc)) {
    return {
      error:
        `“${params.posthoc}” multiple comparisons are not available for two-way ANOVA — ` +
        `choose Tukey, Bonferroni, Šídák, Holm–Šídák, Fisher's LSD, Dunnett, Games-Howell or the FDR approach.`,
    };
  }
  if (params.posthoc === "fdr") {
    if (params.fdrMethod !== undefined && !(FDR_METHODS as readonly string[]).includes(params.fdrMethod)) {
      return {
        error: `“${params.fdrMethod}” is not an FDR method — choose Benjamini-Hochberg, Benjamini-Krieger-Yekutieli or Benjamini-Yekutieli.`,
      };
    }
    const qError = params.fdrQ === undefined ? undefined : fdrQError(params.fdrQ);
    if (qError) return { error: qError };
  }
  // A selected subset of comparisons: only the pair-correction methods on
  // the ordinary design express one. Anything else is refused outright —
  // the runner must never silently widen a selection to every pair (the
  // corrections, and so the P values, would change).
  if (params.compared?.length) {
    if (!(PAIR_CORRECTIONS as readonly string[]).includes(params.posthoc))
      return {
        error:
          `Selected comparisons are not available with “${params.posthoc}” multiple comparisons for two-way ANOVA — ` +
          `choose Bonferroni, Šídák, Holm–Šídák, Fisher's LSD or the FDR approach, or compare every pair.`,
      };
    if (params.design !== "ordinary")
      return {
        error:
          "Selected comparisons are not available for the repeated-measures or non-parametric two-way ANOVA — " +
          "choose the ordinary design, or compare every pair.",
      };
  }
  const TARGET_LABELS: Record<TwoWayAnovaParams["posthocTarget"], string> = {
    groups: "groups within each row, each row a family",
    rows: "rows within each group, each group a family",
    cells: "every cell mean against every other cell mean, one family",
    "group-means": "group means averaged over rows (main effect of the groups), one family",
    "row-means": "row means averaged over groups (main effect of the rows), one family",
  };
  if (params.posthocFamily !== undefined && params.posthocFamily !== "split" && params.posthocFamily !== "single") {
    return {
      error: `“${params.posthocFamily}” is not a comparison family grouping — choose a family per row/group, or one family for every comparison.`,
    };
  }
  if (params.posthocFamily === "single") {
    if (params.posthoc === "none" || params.design === "nonparametric")
      return { error: "One comparison family needs parametric multiple comparisons — choose a post-hoc test, or split families." };
    if (params.posthocTarget !== "groups" && params.posthocTarget !== "rows")
      return {
        error:
          "Cell and marginal-mean comparisons are already one family — the single-family choice applies only to groups within each row or rows within each group.",
      };
    // Dunnett too (sweep 127): its weights and joint distribution assume
    // every comparison shares one control mean, but single-family
    // comparisons in different rows/groups share no control cell (and
    // each row/group has its own control n), so the merged family's
    // adjusted P values and CIs would use the wrong correlation.
    if (params.posthoc === "tukey" || params.posthoc === "games-howell" || params.posthoc === "dunnett")
      return {
        error:
          "Tukey's and Games-Howell use the studentized range for the means in one row/group, and Dunnett's comparisons in different rows/groups share no control mean, so a single family across rows/groups is not available for them — choose Bonferroni, Šídák, Holm–Šídák, Fisher's LSD or the FDR approach, or split families.",
      };
  }
  const targetLabel =
    params.posthocFamily === "single" && params.posthocTarget === "groups"
      ? "groups within each row, one family"
      : params.posthocFamily === "single" && params.posthocTarget === "rows"
        ? "rows within each group, one family"
        : TARGET_LABELS[params.posthocTarget];
  if (targetLabel === undefined) {
    return {
      error:
        `“${params.posthocTarget}” is not a two-way comparison scope — choose groups within each row, rows within ` +
        "each group, every cell mean, group means or row means.",
    };
  }
  // A table of summaries: each cell's mean, SD and N, no subjects nor ranks.
  const summaries = columns.some((c) => c.spread);
  if (summaries && (params.design === "repeated-measures" || params.design === "nonparametric"))
    return { error: "This test needs the values themselves: a table of summaries holds each cell's mean, SD and N." };
  // One value per cell (a group at a row): the interaction can't be told from scatter, so
  // only the ordinary ANOVA runs, without it (as Prism does).
  const replicated = summaries || [...groupRows(columns).values()].some((rows) => rows.some((cell) => cell.length > 1));
  if (params.posthocFamily === "single" && !replicated)
    return { error: "One comparison family needs replicates: with one value per cell there are no comparisons to correct." };
  if (!replicated && params.design !== "ordinary") {
    return { error: "With one value per cell (no replicates), only the ordinary two-way ANOVA can run." };
  }
  if (params.design === "repeated-measures") {
    if (params.posthoc === "dunnett" || params.posthoc === "games-howell")
      return { error: `Dunnett's / Games-Howell follows the ordinary two-way ANOVA, not the repeated-measures one.` };
    return runRepeatedMeasures(columns, params, titles);
  }

  const cells = cellRows(columns, titles);
  if (typeof cells === "string") return { error: cells };
  const { values, group, row } = flattenGrouped(columns);
  // The groups and rows holding data.
  const groupNames = [...cells.keys()].filter((g) => cells.get(g)!.some(Boolean));
  const rowIndex = [...(cells.values().next().value ?? []).keys()].filter((r) =>
    groupNames.some((g) => cells.get(g)![r]),
  );
  if (groupNames.length < 2 || rowIndex.length < 2) {
    return { error: "Two-way ANOVA needs at least 2 column groups and 2 rows of numeric data." };
  }
  // With the interaction, each group's mean at each row is a parameter: a group without a
  // value at a row leaves the effects undefined (Type III). Without replicates the
  // additive fit below has the same hole — and dereferencing the empty cell when
  // building the design crashed with a raw TypeError instead of this error.
  for (const g of groupNames)
    for (const r of rowIndex)
      if (!cells.get(g)![r])
        return {
          error:
            `“${g}” has no value at row “${rowName(titles, r)}”: two-way ANOVA needs ` +
            "each group to hold a value in each row.",
        };
  const parameters = replicated ? groupNames.length * rowIndex.length : groupNames.length + rowIndex.length - 1;
  if (!summaries && values.length <= parameters) {
    return {
      error: `Two-way ANOVA needs more values than its ${parameters} means and effects: the table holds ${values.length}.`,
    };
  }
  if (!summaries && identical(values)) return { error: NOTHING_VARIES };
  // The design in R: its values, or its cells' counts `n`, means `mu` and residual sum of
  // squares `e` (`tws`); the numbers of groups `G` and rows `R`, the total sum of squares.
  const designCells = groupNames.flatMap((g) => rowIndex.map((r) => cells.get(g)![r]!.r));
  const setup = summaries
    ? `${R_EFFECT_CI};C<-list(${designCells.join(",")});x<-matrix(unlist(C),3);G<-${groupNames.length};R<-${rowIndex.length};` +
      "n<-matrix(x[3,],G,byrow=TRUE);mu<-matrix(x[1,],G,byrow=TRUE);N<-sum(n);e<-sum((n-1)*matrix(x[2,],G,byrow=TRUE));" +
      // Extreme magnitudes only: scale the mean deviations and residual SS
      // so tws's squares neither overflow nor underflow (sc=1 otherwise);
      // the SS are multiplied back below, before mse is taken from them.
      // wm via deviations from mu[1]: sum(n*mu) overflows at 1e308.
      "wm<-mu[1]+sum((n/N)*(mu-mu[1]));sc<-max(c(abs(mu-wm),sqrt(pmax(matrix(x[2,],G,byrow=TRUE),0))));" +
      "if(!is.finite(sc)||!(sc>1e100||(sc>0&&sc<1e-100)))sc<-1;mu<-(mu-wm)/sc;e<-e/sc^2;" +
      "tot<-e+sum(n*(mu-sum(n*mu)/N)^2)"
    : // Same extreme-magnitude scaling on the centered values (sc=1 at
      // ordinary magnitudes, where nothing changes).
      // Low#116: keep the raw responses in vr for the nonparametric ranks —
      // v/sc underflows small values to 0 beside a huge sc, manufacturing
      // ties (ranks are shift/scale-invariant in exact arithmetic, so vr
      // gives the same ranks at ordinary magnitudes, bit-for-bit).
      `${R_EFFECT_CI};v<-${rVec(values)};vr<-v;v<-v-mean(v);sc<-max(abs(v));if(!(sc>1e100||(sc>0&&sc<1e-100)))sc<-1;v<-v/sc;g<-${rFactor(group)};r<-${rFactor(row)};G<-nlevels(g);R<-nlevels(r);N<-length(v);tot<-sum((v-mean(v))^2)`;
  const nonparametric = params.design === "nonparametric";
  // Centered first (cf. commit 2db68ed1 for the one-way ANOVA): the Type III
  // sums of squares are differences of cell means, and on values alike in
  // their first 13 digits (~1e13) the uncentered means lose them (F 1.4e-3–
  // 2.5e-3 off the mpmath exact values). v-mean(v) is exact by Sterbenz
  // (values within a factor of 2 of their mean), and the mean's own rounding
  // is a common shift that cancels in every difference of means. The ranks
  // in the nonparametric path are unchanged by centering.
  const rCode = nonparametric
    ? // Each effect's Type I sequential sum of squares on the ranks (the Scheirer-Ray-Hare
      // reference: Group first, then Row, then Interaction — NOT Type III, which gives a
      // different H on unbalanced designs, seq 314), over the ranks' total mean square
      // (var(k) already embodies the tie correction).
      `${setup};${R_TWO_WAY};k<-rank(vr);s<-tw1(k,g,r);h<-s[1:3]/var(k);d<-c(nlevels(g)-1,nlevels(r)-1);d[3]<-d[1]*d[2];` +
      `c(gS=h[[1]],gDf=d[1],gP=pchisq(h[[1]],d[1],lower.tail=FALSE),` +
      `rS=h[[2]],rDf=d[2],rP=pchisq(h[[2]],d[2],lower.tail=FALSE),` +
      `iS=h[[3]],iDf=d[3],iP=pchisq(h[[3]],d[3],lower.tail=FALSE))`
    : // Type III sums of squares (Prism's on unbalanced designs; on balanced ones Type
      // I = II = III), each effect's F on the residual mean square. Partial eta
      // squared (seq 161) per effect — SS_effect / (SS_effect + SS_error) —
      // with its 95% CI from the F statistic's noncentrality (`etaCI`,
      // N = total observations); the sums of squares ride along for eta
      // squared (SS_effect / SS_total) and Cohen's f.
      `${setup};${R_TWO_WAY};s<-${summaries ? "tws(n,mu,e,N)" : `tw(v,g,r,${replicated ? "TRUE" : "FALSE"})`};` +
      `if(is.na(s[["e"]]))c(apart=1) else if(s[["e"]]<=1e-20*tot)c(flat=1) else{` +
      `dfr<-s[["dfe"]];mse<-s[["e"]]/dfr;d<-c(G-1,R-1);d[3]<-d[1]*d[2];` +
      `f<-s[c("g","r"${replicated ? ',"i"' : ""})]/d[1:${replicated ? 3 : 2}]/mse;p<-pf(f,d[seq_along(f)],dfr,lower.tail=FALSE);` +
      `ec<-t(sapply(seq_along(f),function(k)etaCI(f[k],d[k],dfr,N)));` +
      // Undo the setup's extreme-magnitude scaling for the reported SS and
      // mse (the flat check above stays on the scaled-consistent pair
      // e/tot, and F/P/eta² are computed scaled, so they never move). When
      // sc² itself overflows/underflows the true SS/mse are not
      // representable either: they come back NA (blank) — never left at
      // the scaled magnitude — with the scaled `…SSSc` copies kept for
      // the eta² ratios, and mse NA so no post-hoc runs on a wrong scale.
      `sc2<-if(is.finite(sc^2)&&sc^2>0)sc^2 else NA;ssSc<-s;for(nm in intersect(names(s),c("g","r","i","e")))s[nm]<-s[[nm]]*sc2;` +
      `c(gS=f[[1]],gDf=d[1],gP=p[[1]],rS=f[[2]],rDf=d[2],rP=p[[2]],` +
      (replicated ? `iS=f[[3]],iDf=d[3],iP=p[[3]],` : "") +
      `dfResid=dfr,mse=if(is.finite(sc2))mse*sc2 else NA,mseS=mse,vscale=sc,gSS=s[["g"]],rSS=s[["r"]],eSS=s[["e"]],` +
      (replicated ? `iSS=s[["i"]],` : "") +
      `gSSSc=ssSc[["g"]],rSSSc=ssSc[["r"]],eSSSc=ssSc[["e"]],` +
      (replicated ? `iSSSc=ssSc[["i"]],` : "") +
      `gLo=ec[1,1],gHi=ec[1,2],rLo=ec[2,1],rHi=ec[2,2]` +
      (replicated ? `,iLo=ec[3,1],iHi=ec[3,2]` : "") +
      `)}`;

  const v = await evalNamedVector(rCode);
  if (v.flat != null) return { error: NO_SCATTER };
  if (v.apart != null)
    return {
      error:
        "The groups and rows don't share enough cells to tell their effects apart: fill some cells where they meet.",
    };
  const stat = nonparametric ? "H" : "F";
  const effect = (label: string, s: string, df: string, p: string) => [
    { label: `${label} ${stat}`, value: v[s] ?? null },
    { label: `${label} DFn`, value: v[df] ?? null },
    pRow(`${label} P value`, v[p] ?? null),
  ];
  const stats = [
    ...effect("Group", "gS", "gDf", "gP"),
    ...effect("Row", "rS", "rDf", "rP"),
    ...(replicated ? effect("Interaction", "iS", "iDf", "iP") : []),
    ...(nonparametric ? [] : [{ label: "DFd (residual)", value: v.dfResid ?? null }]),
  ];
  // Scheirer-Ray-Hare's H statistics carry no sums of squares, so no
  // effect-size table; the parametric designs get one per effect. Ratios
  // from the scaled SS (the raw SS are NA where sc² overflowed/
  // underflowed; at ordinary magnitudes the two are the same numbers).
  const gSS = v.gSSSc ?? v.gSS;
  const rSS = v.rSSSc ?? v.rSS;
  const iSS = v.iSSSc ?? v.iSS;
  const eSS = v.eSSSc ?? v.eSS;
  const ssTotal = (gSS ?? 0) + (rSS ?? 0) + (iSS ?? 0) + (eSS ?? 0);
  const effectSizes =
    nonparametric || params.effectSizes === false
      ? undefined
      : [
          effectSizeRow("Group", gSS, eSS, ssTotal, v.gLo, v.gHi, { dfEffect: v.gDf, dfError: v.dfResid }),
          effectSizeRow("Row", rSS, eSS, ssTotal, v.rLo, v.rHi, { dfEffect: v.rDf, dfError: v.dfResid }),
          ...(replicated
            ? [effectSizeRow("Interaction", iSS, eSS, ssTotal, v.iLo, v.iHi, { dfEffect: v.iDf, dfError: v.dfResid })]
            : []),
        ];
  const groups = summaries
    ? await pooledGroups(groupNames.map((name) => ({ name, cells: rowIndex.map((r) => cells.get(name)![r]!.r) })))
    : (await describe(byGroup(values, group))).groups;
  // When the raw mse is unrepresentable (extreme magnitudes), the post-hoc
  // runs on the scaled mse and scaled cell values instead — t and P are
  // unchanged, and the differences/intervals are multiplied back below.
  // Summary cells carry R strings, not values, so they cannot scale.
  const vscale = v.vscale ?? 1;
  // The restored mse can round to 0 rather than NA (mseS > 0 but
  // mseS × sc² underflows) — selecting that 0 gave zero standard errors
  // and Infinity t's, so the scaled path also takes mse === 0 when the
  // scaled mse is positive. Cells are centered on one shared origin
  // before dividing (the fit centers by the grand mean; differences are
  // shift-invariant and the shift is exact for clustered values, where
  // dividing the raw values first rounds their differences).
  // Sweep 170: a non-finite restored mse (mseS finite but mseS x sc2
  // overflowed, e.g. cells at ~1e154) takes the scaled path too, as
  // the repeated-measures path already did — `v.mse == null` alone
  // let Infinity through to runPosthoc's R interpolation.
  const useScaled =
    (v.mse == null ||
      v.mse === 0 ||
      !Number.isFinite(v.mse) ||
      (v.mse !== 0 && Math.abs(v.mse) < 2.2250738585072014e-308)) &&
    v.mseS != null &&
    v.mseS > 0 &&
    vscale !== 1 &&
    [...cells.values()].flat().every((c) => c == null || c.values);
  const scaledOrigin = [...cells.values()].flat().find((c) => c?.values)?.values?.[0] ?? 0;
  const posthocCells = useScaled
    ? new Map(
        [...cells].map(([name, row]) => [
          name,
          row.map((c) => (c?.values ? { ...c, values: c.values.map((x) => (x - scaledOrigin) / vscale) } : c)),
        ]),
      )
    : cells;
  const posthoc =
    replicated && !nonparametric && params.posthoc !== "none"
      ? await runPosthoc(
          posthocCells,
          params.posthoc as OrdinaryMethod,
          params.posthocTarget,
          // Summary cells cannot scale (above): a non-finite mse
          // there passes null, like the RM path, so runPosthoc
          // returns no comparisons instead of interpolating
          // Infinity into R (sweep 170). Sweep 171: a zero or
          // subnormal mse (summary means/SDs ~1e-160, mse ~1e-320)
          // passes null too — its standard errors underflow and
          // every comparison read P = 0.
          useScaled
            ? v.mseS
            : v.mse != null &&
                Number.isFinite(v.mse) &&
                v.mse !== 0 &&
                Math.abs(v.mse) >= 2.2250738585072014e-308
              ? v.mse
              : null,
          v.dfResid,
          titles,
          params.control,
          params.posthoc === "fdr"
            ? { method: params.fdrMethod ?? "bh", q: params.fdrQ ?? 5 }
            : undefined,
          params.posthocFamily === "single",
          params.compared,
        )
      : undefined;
  if (posthoc && "error" in posthoc) return posthoc;
  const comparisons =
    posthoc && useScaled
      ? posthoc.map((c) => ({
          ...c,
          diff: c.diff == null ? c.diff : c.diff * vscale,
          low: c.low == null ? c.low : c.low * vscale,
          high: c.high == null ? c.high : c.high * vscale,
        }))
      : posthoc;
  return {
    testType: "two-way-anova",
    subtitle: nonparametric ? "Scheirer-Ray-Hare test" : "Ordinary two-way ANOVA",
    stats,
    groups,
    effectSizes,
    notes:
      (nonparametric
        ? "Non-parametric two-way analysis (rank-based); no normality assumption."
        : replicated
          ? "Compares group and row-position effects, plus their interaction; assumes normal distributions with equal variances (Type III sums of squares)." +
            (summaries ? " Computed from each cell's mean, SD and N as typed." : "")
          : "One value per cell (no replicates): the interaction can't be told apart from random scatter, so the model " +
            "assumes there is none and tests the group and row effects only; if there is an interaction, their P values " +
            "mean little. Comparisons within rows or groups need replicates. Assumes normal distributions with equal variances.") +
      fdrNote(params, comparisons),
    comparisons,
    comparisonsLabel: comparisons?.length ? `${posthocLabel(params)} multiple comparisons (${targetLabel})` : undefined,
  };
}
