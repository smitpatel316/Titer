// K-means clustering on a Multiple Variables table: kmeans() (base R
// `stats`, Hartigan-Wong) on the complete cases, standardised (z-scores)
// by default or in the original units. Bespoke runner (not ColumnTestSpec)
// — the result is cluster assignments and centres, not per-column scalars.
// One evalNamedVector call returning a flat named vector (no matrices cross
// the WebR boundary, only a named vector — the same flat-map rule as
// correlation-matrix.ts).
import type { AnalysisOutcome, Column, KMeansConsensusRow, KMeansParams } from "../types";
import { dataGroups, describe, incompleteRows, pairedGroups, rVec } from "../column/base";
import { mean, sd } from "../../lib/summary";
import { evalNamedVector, type RVector } from "../webr";
import {
  KMEANS_CONSENSUS_LABELS,
  kmeansConsensusRecommendations,
  kmeansConsensusRows,
  kmeansConsensusSelection,
  type KMeansConsensusGap,
} from "./kmeans-consensus";

/** The fixed seed, so the same table + params always give the same
 *  partition — R's random starts are not deterministic across runs
 *  without it. */
const SEED = 1;
/** Random starts per run (R's kmeans default is 1; 25 makes the result
 *  far less start-dependent). */
const NSTART = 25;
/** The most clusters the consensus evaluation covers by default
 *  (k = 2..KMEANS_CONSENSUS_MAX_K), mirroring the hierarchical
 *  clustering's choosing-k cap. */
export const KMEANS_CONSENSUS_MAX_K = 10;
/** Uniform reference sets for the consensus Gap statistic (Tibshirani et
 *  al. 2001) — the same B as hierarchical clustering. */
const GAP_REFERENCES = 10;

export async function runKMeans(
  columns: Column[],
  params: KMeansParams | undefined,
  titles?: (string | null)[],
): Promise<AnalysisOutcome> {
  const vars = dataGroups(columns);
  if (vars.length < 2) {
    return { error: "K-means clustering needs at least 2 variables containing numeric data." };
  }
  const k = params?.clusters ?? 2;
  if (!Number.isInteger(k) || k < 2) {
    return { error: "K-means clustering needs at least 2 clusters." };
  }
  // The consensus range (seq 592) is validated before any R work: it
  // needs whole numbers, a minimum of 2, and at least 3 values — the
  // difference-based indices (KL, TraceW) need k−1 / k / k+1.
  const consensus = params?.determineClusters === true;
  const minK = params?.minClusters ?? 2;
  const maxK = params?.maxClusters ?? KMEANS_CONSENSUS_MAX_K;
  if (consensus) {
    if (!Number.isInteger(minK) || !Number.isInteger(maxK)) {
      return { error: "K-means consensus needs whole numbers for minClusters and maxClusters." };
    }
    if (minK < 2) {
      return { error: `K-means consensus needs minClusters of at least 2 (got ${minK}).` };
    }
    if (maxK < minK + 2) {
      return {
        error:
          `K-means consensus needs maxClusters at least 2 more than minClusters ` +
          `(got minClusters = ${minK}, maxClusters = ${maxK}).`,
      };
    }
  }
  // Standardise by default (Prism's default): z-score each variable first.
  const standardise = params?.standardise !== false;
  // Complete cases: the rows where every variable used has a value.
  const aligned = pairedGroups(vars).map((g) => g.values);
  const n = aligned[0].length;
  const p = vars.length;
  const dropped = incompleteRows(vars);
  if (n < 2) {
    return { error: "K-means clustering needs at least 2 complete rows (rows measured in every variable)." };
  }
  if (k >= n) {
    return {
      error: `K-means clustering needs fewer clusters than observations (k = ${k}, ${n} complete rows).`,
    };
  }
  // The consensus's k+1 fits need k+1 < n, so the evaluated range tops
  // out at n−2; when even that leaves fewer than 3 values, the rows
  // cannot support a consensus range at all.
  const maxKEffective = consensus ? Math.min(maxK, n - 2) : maxK;
  if (consensus && maxKEffective < minK + 2) {
    return {
      error:
        `K-means consensus needs at least ${minK + 4} complete rows to evaluate ` +
        `k = ${minK}–${maxK} (got ${n} complete rows).`,
    };
  }
  // A constant variable has SD 0: z-scoring divides by zero, so name it
  // before calling R (same convention as Plan 21's PCA constant-variable
  // error). The check runs on the complete cases, not the raw columns — a
  // variable can vary only on rows another variable leaves blank, and be
  // constant once those rows are dropped. In the original units a constant
  // variable is fine — it just contributes nothing to the distances — so
  // the check only applies when standardising.
  if (standardise) {
    const constantIdx = aligned.findIndex((col) => sd(col) === 0);
    if (constantIdx >= 0) {
      const constant = vars[constantIdx];
      return {
        error:
          `“${constant.name}” is constant — K-means clustering cannot standardise a variable with no ` +
          `variation. Remove it from the table, or run without standardisation instead.`,
      };
    }
  }

  // The matrix fills column by column (R's default), and `aligned` is one
  // group (column) per entry — so the flat group-major vector lands as the
  // table's columns, no byrow needed.
  const decls = `m<-matrix(${rVec(aligned.flat())},nrow=${n},ncol=${p})`;
  // as.vector() strips the row names kmeans puts on its centres matrix (a
  // bare `km$centers[1,1]` comes back named "1", which evalNamedVector
  // would surface as "cen0_0.1"); the flattened vector is column-major, so
  // cc[j*k+i] is centers[i,j].
  const centreKeys = Array.from({ length: k }, (_, i) =>
    Array.from({ length: p }, (_, j) => `cen${i}_${j}=cc[${j * k + i + 1}]`),
  ).flat();
  const assignKeys = Array.from({ length: n }, (_, i) => `a${i}=km$cluster[${i + 1}]`);
  const withinKeys = Array.from({ length: k }, (_, i) => `w${i}=km$withinss[${i + 1}]`);
  const sizeKeys = Array.from({ length: k }, (_, i) => `sz${i}=km$size[${i + 1}]`);
  const code =
    `${decls};${standardise ? "m<-scale(m);" : ""}` +
    `set.seed(${SEED});km<-kmeans(m,centers=${k},nstart=${NSTART});cc<-as.vector(km$centers);` +
    `c(tot=km$totss,wth=km$tot.withinss,bet=km$betweenss,${[...centreKeys, ...assignKeys, ...withinKeys, ...sizeKeys].join(",")})`;

  let v: RVector;
  try {
    v = await evalNamedVector(code);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    // R's kmeans errors when a cluster empties mid-run, and when there are
    // fewer distinct points than centres — both are the user's k being too
    // big for the data, so say that instead of surfacing R's wording.
    if (msg.includes("empty cluster")) {
      return { error: "K-means clustering ended with an empty cluster — try fewer clusters." };
    }
    if (msg.includes("more cluster centers than distinct data points")) {
      const distinct = new Set(aligned[0].map((_, i) => aligned.map((col) => col[i]).join(","))).size;
      return {
        error:
          `K-means clustering needs fewer clusters than distinct data points — there are only ${distinct} distinct ` +
          `complete row${distinct === 1 ? "" : "s"} for ${k} clusters.`,
      };
    }
    throw err;
  }

  // Centres back-transformed to the original units when standardised
  // (centre_z * SD + mean per variable, with the sample SD R's scale()
  // uses), so the plotted centres sit on the plotted points.
  const means = aligned.map((col) => mean(col));
  const sds = aligned.map((col) => sd(col));
  const centresOrig: (number | null)[][] = Array.from({ length: k }, (_, i) =>
    Array.from({ length: p }, (_, j) => {
      const z = v[`cen${i}_${j}`];
      if (z == null) return null;
      return standardise ? z * sds[j] + means[j] : z;
    }),
  );
  // Cluster labels are arbitrary (R numbers clusters in the order its
  // algorithm finds them): canonicalise by sorting clusters by their
  // first centre coordinate (ascending), then the next coordinates, so a
  // stored result is stable and two runs agree.
  const order = Array.from({ length: k }, (_, i) => i).sort((a, b) => {
    for (let j = 0; j < p; j++) {
      const d = (centresOrig[a][j] ?? 0) - (centresOrig[b][j] ?? 0);
      if (d !== 0) return d;
    }
    return 0;
  });
  const relabel = new Map(order.map((old, idx) => [old, idx + 1]));

  const clusters = order.map((old, idx) => ({
    cluster: `Cluster ${idx + 1}`,
    centre: centresOrig[old],
    n: v[`sz${old}`] ?? 0,
    withinSs: v[`w${old}`] ?? null,
  }));
  // The complete rows, in table order — pairedGroups filters the first
  // variable's rows by the same predicate, so these are its rows.
  const completeRows = vars[0].rows.filter((r) => vars.every((c) => c.byRow[r] != null));
  const assignments = completeRows.map((r, i) => ({
    row: titles?.[r]?.trim() || `Row ${r + 1}`,
    cluster: relabel.get((v[`a${i}`] ?? 1) - 1) ?? 1,
  }));

  const { groups: described } = await describe(pairedGroups(vars));
  const notes: string[] = [
    standardise
      ? "K-means clustering on standardised variables (z-scores) — each variable scaled to mean 0, SD 1 before clustering. Cluster centres are reported back-transformed to the original units, and the sums of squares are on the standardised scale."
      : "K-means clustering on the variables in their original units.",
    `Seed 1, ${NSTART} random starts.`,
    dropped > 0
      ? `Uses ${n} complete rows (${dropped} row${dropped === 1 ? "" : "s"} left out for missing data).`
      : `Uses ${n} complete rows.`,
  ];
  const outcome: AnalysisOutcome = {
    testType: "k-means",
    subtitle: "K-means clustering",
    stats: [
      { label: "Total sum of squares", value: v.tot ?? null },
      { label: "Within-cluster sum of squares", value: v.wth ?? null },
      { label: "Between-cluster sum of squares", value: v.bet ?? null },
      { label: "Number of clusters (k)", value: k },
      { label: "Complete rows (n)", value: n },
      { label: "Variables (p)", value: p },
    ],
    groups: described,
    notes: notes.join(" "),
    kmeansClusters: clusters,
    kmeansAssignments: assignments,
  };
  if (consensus) {
    // The consensus never overrides the manually chosen k: it only
    // evaluates the range and reports what the 17 indices recommend.
    // A failure here degrades to a note (the hierarchical clustering's
    // Gap precedent) instead of failing the whole analysis.
    try {
      const evaluated = await evaluateKMeansConsensus(aligned, { minK, maxK: maxKEffective, standardise });
      outcome.kmeansConsensus = evaluated.rows;
      outcome.kmeansConsensusRecommendations = evaluated.recommendations;
      outcome.stats.push({
        label: "Suggested k (consensus of 17 indices)",
        value: evaluated.selection.k,
      });
      notes.push(...evaluated.notes(k, maxK !== maxKEffective ? maxK : null));
      outcome.notes = notes.join(" ");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      notes.push(`The consensus evaluation over k = ${minK}–${maxKEffective} could not be computed (${msg}).`);
      outcome.notes = notes.join(" ");
    }
  }
  return outcome;
}

/**
 * The consensus evaluation for one K-means run (seq 592): K-means
 * partitions for k = minK−1..maxK+1 (k = 1 is the trivial all-in-one
 * partition) on the clustered-space points, the 17 Prism indices per k,
 * one recommendation per index, and the most frequently recommended k.
 * Each k's partition is seeded separately (set.seed(1) before every
 * kmeans, NbClust's convention), so a k's partition does not depend on
 * the range it was evaluated in. A k K-means cannot fit (more centres
 * than distinct points, an empty cluster) is left out of the partitions
 * — its row is all null and the indices needing it give no
 * recommendation — instead of failing the evaluation.
 */
async function evaluateKMeansConsensus(
  aligned: number[][],
  range: { minK: number; maxK: number; standardise: boolean },
): Promise<{
  rows: KMeansConsensusRow[];
  recommendations: ReturnType<typeof kmeansConsensusRecommendations>;
  selection: ReturnType<typeof kmeansConsensusSelection>;
  notes: (manualK: number, requestedMaxK: number | null) => string[];
}> {
  const { minK, maxK, standardise } = range;
  const n = aligned[0]!.length;
  const p = aligned.length;
  const means = aligned.map((col) => mean(col));
  const sds = aligned.map((col) => sd(col));
  // The clustered space, in row order: z-scores when standardising (with
  // the sample SD R's scale() uses), else the original units — the same
  // values the distances and the indices are computed from.
  const points: number[][] = Array.from({ length: n }, (_, i) =>
    aligned.map((col, j) => (standardise ? (col[i]! - means[j]!) / sds[j]! : col[i]!)),
  );
  const ks = Array.from({ length: maxK - minK + 1 }, (_, i) => minK + i);
  const runKs = Array.from({ length: maxK + 1 - Math.max(2, minK - 1) + 1 }, (_, i) => Math.max(2, minK - 1) + i);

  const decls = `m<-matrix(${rVec(aligned.flat())},nrow=${n},ncol=${p})`;
  const scaled = standardise ? "m<-scale(m);" : "";
  const partCode =
    `${decls};${scaled}` +
    runKs
      .map(
        (kk) =>
          `set.seed(${SEED});km${kk}<-tryCatch(kmeans(m,centers=${kk},nstart=${NSTART}),error=function(e) NULL);`,
      )
      .join("");
  const assignKeys = runKs.flatMap((kk) =>
    Array.from(
      { length: n },
      (_, i) => `a${kk}_${i}=if(is.null(km${kk})) 0 else km${kk}$cluster[${i + 1}]`,
    ),
  );
  const pv: RVector = await evalNamedVector(`${partCode}c(${assignKeys.join(",")})`);
  // k = 1 is the trivial partition (every row in one cluster); a k whose
  // K-means failed reads back as 0s and is left out, so its row is null
  // and its neighbours' indices know it is missing.
  const assignmentsByK = new Map<number, number[]>([[1, Array.from({ length: n }, () => 1)]]);
  for (const kk of runKs) {
    const labels = Array.from({ length: n }, (_, i) => pv[`a${kk}_${i}`] ?? 0);
    if (labels.every((l) => l >= 1 && l <= kk)) assignmentsByK.set(kk, labels);
  }

  // The Gap statistic (Tibshirani et al. 2001): log W of the observed
  // partitions against B uniform reference sets over each variable's
  // range, in the clustered space, clustered with the same K-means. R
  // returns the sums needed for the mean / SD of log W* per k, so the
  // Gap itself is computed here in TypeScript; a k with fewer than 2
  // successful reference fits gets no Gap. If the whole call fails, the
  // Gap column stays null and the note says so.
  const gapByK = new Map<number, KMeansConsensusGap>();
  let gapFailed = false;
  try {
    const gapCode =
      `${decls};${scaled}` +
      `set.seed(${SEED});B<-${GAP_REFERENCES};L<-${ks.length};ks<-c(${ks.join(",")});` +
      `lo<-apply(m,2,min);hi<-apply(m,2,max);` +
      `lg<-rep(0,L);cg<-rep(0,L);sg<-rep(0,L);` +
      `for(b in 1:B){u<-matrix(runif(${n}*${p}),nrow=${n});` +
      `for(j in 1:${p})u[,j]<-lo[j]+u[,j]*(hi[j]-lo[j]);` +
      `for(q in 1:L){km<-tryCatch(kmeans(u,centers=ks[q],nstart=${NSTART}),error=function(e) NULL);` +
      `if(!is.null(km)){w<-km$tot.withinss;if(w>0){lw<-log(w);lg[q]<-lg[q]+lw;sg[q]<-sg[q]+lw*lw;cg[q]<-cg[q]+1}}}};` +
      `c(${ks.map((kk, q) => `lg${kk}=lg[${q + 1}],cg${kk}=cg[${q + 1}],sg${kk}=sg[${q + 1}]`).join(",")})`;
    const g: RVector = await evalNamedVector(gapCode);
    for (const row of kmeansConsensusRows({ points, assignmentsByK, ks })) {
      const cg = g[`cg${row.k}`] ?? 0;
      const lg = g[`lg${row.k}`] ?? 0;
      const sg = g[`sg${row.k}`] ?? 0;
      if (row.withinSs == null || row.withinSs <= 0 || cg < 2) {
        gapByK.set(row.k, { gap: null, se: null });
        continue;
      }
      const meanLog = lg / cg;
      const variance = (sg - cg * meanLog * meanLog) / (cg - 1);
      if (!(variance >= 0)) {
        gapByK.set(row.k, { gap: null, se: null });
        continue;
      }
      gapByK.set(row.k, {
        gap: meanLog - Math.log(row.withinSs),
        se: Math.sqrt(1 + 1 / cg) * Math.sqrt(variance),
      });
    }
  } catch {
    gapFailed = true;
  }

  const rows = kmeansConsensusRows({ points, assignmentsByK, ks, gapByK });
  const recommendations = kmeansConsensusRecommendations(rows);
  const selection = kmeansConsensusSelection(recommendations);
  const notes = (manualK: number, requestedMaxK: number | null): string[] => {
    const lines: string[] = [];
    if (requestedMaxK !== null) {
      lines.push(
        `Consensus evaluated k = ${minK}–${maxK} (maxClusters capped at ${maxK}: the k + 1 fit needs ` +
          `fewer clusters than the ${n} complete rows).`,
      );
    }
    const invalid = recommendations.filter((r) => r.recommendedK === null);
    const voteText =
      selection.votes.length > 0
        ? selection.votes.map((v) => `${v.count} recommended k = ${v.k}`).join(", ")
        : "no index recommended a k";
    lines.push(
      `Consensus over k = ${minK}–${maxK} (17 indices): ${voteText}` +
        (invalid.length > 0
          ? `, ${invalid.length} gave no recommendation (${invalid
              .map((r) => `${KMEANS_CONSENSUS_LABELS[r.index]}: ${r.note ?? "undefined in the range"}`)
              .join("; ")}).`
          : "."),
    );
    if (gapFailed) {
      lines.push("The Gap statistic could not be computed for this data.");
    }
    if (selection.k !== null) {
      lines.push(
        selection.k === manualK
          ? `The most frequently recommended k is ${selection.k}, which agrees with the manually chosen k = ${manualK}.`
          : `The most frequently recommended k is ${selection.k}. The analysis still uses the manually chosen k = ${manualK} — run it with k = ${selection.k} to follow the consensus.`,
      );
    } else {
      lines.push(
        `No index could recommend a k, so there is no consensus. The analysis uses the manually chosen k = ${manualK}.`,
      );
    }
    return lines;
  };
  return { rows, recommendations, selection, notes };
}
