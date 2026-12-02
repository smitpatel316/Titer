// Consensus K-means cluster-number selection (Plane seq 592, Titer 2.0.19
// parity): Prism 11's "determine the optimal number of clusters
// automatically" evaluates a user-selected k range with 17 indices and
// takes the most frequently recommended k as the consensus.
//
// The index definitions follow GraphPad's Prism 11 statistics guide
// ("Selecting the optimal number of clusters" and the 17 per-index pages)
// and the NbClust reference implementation (Charrad et al. 2014, J. Stat.
// Softw. 61(6); R package NbClust, cran/NbClust/R/NbClust.R), which Prism's
// pages cite by name. Where the two disagree, the published definition
// wins and the divergence is noted on the spot:
//   - McClain-Rao is (Sw/Nw)/(Sb/Nb), the ratio of the average
//     within-cluster distance to the average between-cluster distance.
//     NbClust's code divides each mean by its pair count a second time.
//   - The C index is Hubert-Levin's (Sw − Smin)/(Smax − Smin), with Smin /
//     Smax the sums of the Nw smallest / largest pairwise distances.
//     NbClust's code normalises by the smallest / largest within-cluster
//     distance instead.
//   - Ratkowsky is mean_j sqrt(BGSS_j/TSS_j) / sqrt(k) (Ratkowsky & Lance
//     1978); GraphPad's prose omits the per-variable square root.
//   - Tau is Kendall's tau-b between the pairwise distances and the
//     same/different-cluster indicator, so it stays in [−1, 1] as GraphPad
//     describes. NbClust's code divides by sqrt((Nt − T)·Nt) where T
//     counts value-ties among the Nw·Nb within/between comparisons — that
//     denominator is usually negative or tiny, so NbClust's Tau is NaN or
//     far outside [−1, 1].
//   - Silhouette credits a singleton cluster 0 here (the same convention
//     as hierarchical clustering's choosing-k table), while NbClust
//     credits it 1.
//   - Ball-Hall and Hartigan recommendations are the largest difference
//     between consecutive levels, attributed to the upper k (NbClust's
//     DiffLev rule); GraphPad's Ball-Hall page attributes the same
//     difference to the lower k, which would shift the answer by one.
//   - Hartigan's factor is (n − k) (NbClust's code: (n − g − 1) with
//     g = k − 1), not the textbook (n − k − 1).
//   - Calinski-Harabasz and Krzanowski-Lai are undefined when any cluster
//     is a singleton (NbClust's rule).
//
// All distances are Euclidean, in the clustered space (z-scores when the
// analysis standardises, original units otherwise) — K-means itself is a
// Euclidean method, so the indices share its geometry.
//
// An index is INVALID (null) for a k when its formula is undefined there:
// a zero divisor (W = 0, Smax = Smin, a zero centroid distance, no
// within- or between-cluster pairs), a missing neighbour partition (KL,
// Hartigan, Frey and TraceW need k−1 / k+1), or no usable Gap reference.
// An invalid index casts no vote. The consensus is the k with the most
// votes; a tie goes to the smallest such k (NbClust's conclusion rule),
// and per-index argmax / argmin ties likewise go to the smallest k (R's
// which.max / which.min). No recommendation at all (every index invalid)
// means no consensus k.
import type { KMeansConsensusRecommendation, KMeansConsensusRow } from "../types";
import { hclustAvgSilhouette, hclustDistanceMatrix } from "./hierarchical-clustering";

/** The 17 consensus indices, in GraphPad's listed order. `gap` and
 *  `traceW` are decided by rules, not by an extremum of their own value. */
export const KMEANS_CONSENSUS_INDICES = [
  "ballHall",
  "cIndex",
  "calinskiHarabasz",
  "daviesBouldin",
  "dunn",
  "frey",
  "gamma",
  "gap",
  "gplus",
  "hartigan",
  "krzanowskiLai",
  "mcclainRao",
  "pointBiserial",
  "ratkowsky",
  "silhouette",
  "tau",
  "traceW",
] as const;
export type KMeansConsensusIndexId = (typeof KMEANS_CONSENSUS_INDICES)[number];

/** Display labels for the 17 indices (the results view's consensus table). */
export const KMEANS_CONSENSUS_LABELS: Record<KMeansConsensusIndexId, string> = {
  ballHall: "Ball–Hall",
  cIndex: "C",
  calinskiHarabasz: "Calinski–Harabasz",
  daviesBouldin: "Davies–Bouldin",
  dunn: "Dunn",
  frey: "Frey",
  gamma: "Gamma",
  gap: "Gap",
  gplus: "GPlus",
  hartigan: "Hartigan",
  krzanowskiLai: "Krzanowski–Lai",
  mcclainRao: "McClain–Rao",
  pointBiserial: "Point-Biserial",
  ratkowsky: "Ratkowsky",
  silhouette: "Silhouette",
  tau: "Tau",
  traceW: "TraceW",
};

/** One k's Gap statistic and standard error, as the runner's reference
 *  runs report them (null when the Gap could not be computed for that k). */
export interface KMeansConsensusGap {
  gap: number | null;
  se: number | null;
}

/** The first index of `values` (ascending k), or null when every value is
 *  null — R's which.max on an all-NA vector, with ties going to the
 *  smallest k. */
function argmaxK(ks: number[], values: (number | null)[]): number | null {
  let best: number | null = null;
  let bestV = -Infinity;
  for (let i = 0; i < ks.length; i++) {
    const v = values[i];
    if (v != null && v > bestV) {
      bestV = v;
      best = ks[i]!;
    }
  }
  return best;
}

/** The mirror of argmaxK for indices where smaller is better. */
function argminK(ks: number[], values: (number | null)[]): number | null {
  let best: number | null = null;
  let bestV = Infinity;
  for (let i = 0; i < ks.length; i++) {
    const v = values[i];
    if (v != null && v < bestV) {
      bestV = v;
      best = ks[i]!;
    }
  }
  return best;
}

/** The (s+, s−) concordant / discordant counts over within × between
 *  distance pairs: s+ counts within < between, s− counts within > between
 *  (equal distances are disregarded). Sorted + binary-searched, so the
 *  O(Nw·Nb) pair enumeration never materialises. */
function concordantCounts(within: number[], between: number[]): { plus: number; minus: number } {
  const sorted = [...between].sort((a, b) => a - b);
  // lowerBound(x): first index with sorted[i] >= x; upperBound(x): first
  // index with sorted[i] > x.
  const lowerBound = (x: number): number => {
    let lo = 0;
    let hi = sorted.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sorted[mid]! < x) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  const upperBound = (x: number): number => {
    let lo = 0;
    let hi = sorted.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sorted[mid]! <= x) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  let plus = 0;
  let minus = 0;
  for (const w of within) {
    plus += sorted.length - upperBound(w); // between distances strictly greater
    minus += lowerBound(w); // between distances strictly smaller
  }
  return { plus, minus };
}

/** The sample standard deviation (R's sd, n − 1 denominator). */
function sampleSd(values: number[]): number {
  const n = values.length;
  if (n < 2) return 0;
  const mean = values.reduce((s, v) => s + v, 0) / n;
  return Math.sqrt(values.reduce((s, v) => s + (v - mean) * (v - mean), 0) / (n - 1));
}

/** One partition's within-cluster sum of squares in centroid form:
 * Σ_c Σ_{i∈c} ||x_i − x̄_c||² — the W that R's kmeans reports as
 * tot.withinss. Singletons contribute 0. */
function centroidWithinSs(assign: number[], points: number[][]): number {
  const clusters = new Map<number, number[]>();
  assign.forEach((c, i) => {
    const members = clusters.get(c) ?? [];
    members.push(i);
    clusters.set(c, members);
  });
  let w = 0;
  for (const members of clusters.values()) {
    const centroid = points[0]!.map((_, j) => members.reduce((s, i) => s + points[i]![j]!, 0) / members.length);
    for (const i of members) {
      w += points[i]!.reduce((s, v, j) => s + (v - centroid[j]!) * (v - centroid[j]!), 0);
    }
  }
  return w;
}

/**
 * All 17 index values for every k in `ks`, from the clustered-space
 * points and the K-means partitions.
 *
 * `assignmentsByK` maps k to its cluster labels (1-based, one per point,
 * in row order). It must cover `ks` plus the neighbours the
 * difference-based indices need (k−1 and k+1 at the range ends — k = 1 is
 * the trivial all-in-one partition, whose within SS is the total SS); a
 * k whose partition is missing (K-means could not fit it) gets an all-null
 * row. `gapByK` carries the Gap statistic per k when the runner computed
 * it; without it every Gap value is null.
 *
 * Pure TypeScript — no R — so the values are pinned directly in
 * tests/checks.ts against the independent Python reference.
 */
export function kmeansConsensusRows(args: {
  points: number[][];
  assignmentsByK: Map<number, number[]>;
  ks: number[];
  gapByK?: Map<number, KMeansConsensusGap>;
}): KMeansConsensusRow[] {
  const { points, assignmentsByK, ks } = args;
  const gapByK = args.gapByK ?? new Map<number, KMeansConsensusGap>();
  const n = points.length;
  const p = points[0]?.length ?? 0;
  const dist = hclustDistanceMatrix(points, "euclidean");

  // The total sum of squares (the k = 1 within SS) and the sorted list of
  // all pairwise distances (the C index's bounds, the PtBiserial SD).
  const grandMean = points[0]?.map((_, j) => points.reduce((s, row) => s + row[j]!, 0) / n) ?? [];
  const tss = points.reduce(
    (s, row) => s + row.reduce((t, v, j) => t + (v - grandMean[j]!) * (v - grandMean[j]!), 0),
    0,
  );
  const allDistances: number[] = [];
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) allDistances.push(dist[i]![j]!);
  }
  const sortedDistances = [...allDistances].sort((a, b) => a - b);
  const distanceSd = sampleSd(allDistances);
  const nt = (n * (n - 1)) / 2;

  // Within SS per k, from the partitions (null when the partition is
  // missing). The centroid form Σ_c Σ_{i∈c} ||x_i − x̄_c||² — the same W
  // R's kmeans reports as tot.withinss, and the one the Gap statistic
  // compares against. Deliberately NOT hclustWithinSs: its pairwise form
  // carries a 1/(2n) factor and returns HALF the centroid-form W (its
  // Gap use cancels the factor; ours does not — Ball-Hall and CH need
  // the true W, and CH mixes W with the centroid-form TSS). The pairwise
  // identity is (1/n_c)·Σ_{i<j} d²_ij; the 1/(2n_c) factor belongs to the
  // sum over ALL ordered pairs, not the i<j triangle.
  const withinByK = new Map<number, number | null>(
    [...assignmentsByK.entries()].map(([k, assign]) => [
      k,
      assign.length === n ? centroidWithinSs(assign, points) : null,
    ]),
  );
  const wOf = (k: number): number | null => withinByK.get(k) ?? null;

  return ks.map((k) => {
    const assign = assignmentsByK.get(k);
    const row: KMeansConsensusRow = {
      k,
      withinSs: null,
      ballHall: null,
      cIndex: null,
      calinskiHarabasz: null,
      daviesBouldin: null,
      dunn: null,
      frey: null,
      gamma: null,
      gap: gapByK.get(k)?.gap ?? null,
      gapSe: gapByK.get(k)?.se ?? null,
      gplus: null,
      hartigan: null,
      krzanowskiLai: null,
      mcclainRao: null,
      pointBiserial: null,
      ratkowsky: null,
      silhouette: null,
      tau: null,
      traceW: null,
    };
    if (assign === undefined || assign.length !== n) return row;
    const labels = [...new Set(assign)].sort((a, b) => a - b);
    // A partition that lost a cluster (an empty label) is not a k-cluster
    // partition: every index is undefined for it.
    if (labels.length !== k) return row;
    const sizes = labels.map((c) => assign.filter((a) => a === c).length);
    const hasSingleton = sizes.some((s) => s === 1);
    const w = wOf(k);
    if (w == null) return row;
    row.withinSs = w;
    row.traceW = w;
    row.ballHall = w / k;

    // Calinski-Harabasz and Krzanowski-Lai are undefined when any cluster
    // is a singleton (NbClust's rule), and CH needs W > 0.
    if (!hasSingleton && w > 0 && n !== k) {
      row.calinskiHarabasz = (tss - w) / (k - 1) / (w / (n - k));
    }
    // Hartigan H(k) = (W(k)/W(k+1) − 1)·(n − k) — NbClust's (n − g − 1)
    // with g = k − 1. Undefined when the k+1 fit is missing or W(k+1) = 0.
    const wNext = wOf(k + 1);
    if (wNext != null && wNext > 0) {
      row.hartigan = (w / wNext - 1) * (n - k);
    }
    // KL(k) = |DIFF(k)/DIFF(k+1)|, DIFF(j) = (j−1)^(2/p)·W(j−1) −
    // j^(2/p)·W(j). Undefined when a neighbour W is missing, when any
    // cluster is a singleton (NbClust's rule), or when DIFF(k+1) = 0.
    const wPrev = wOf(k - 1);
    if (!hasSingleton && wPrev != null && wNext != null) {
      const diffK = Math.pow(k - 1, 2 / p) * wPrev - Math.pow(k, 2 / p) * w;
      const diffK1 = Math.pow(k, 2 / p) * w - Math.pow(k + 1, 2 / p) * wNext;
      if (diffK1 !== 0) row.krzanowskiLai = Math.abs(diffK / diffK1);
    }

    // Ratkowsky: mean_j sqrt(BGSS_j/TSS_j) / sqrt(k). A variable with no
    // total variance carries no information and is left out of the mean
    // (it would be 0/0); with no varying variable at all the index is
    // undefined.
    const ratios: number[] = [];
    for (let j = 0; j < p; j++) {
      const grand = grandMean[j]!;
      let tssJ = 0;
      let bgssJ = 0;
      for (let i = 0; i < n; i++) tssJ += (points[i]![j]! - grand) * (points[i]![j]! - grand);
      for (const c of labels) {
        const members = assign.map((a, i) => (a === c ? i : -1)).filter((i) => i >= 0);
        const meanJ = members.reduce((s, i) => s + points[i]![j]!, 0) / members.length;
        bgssJ += members.length * (meanJ - grand) * (meanJ - grand);
      }
      if (tssJ > 0) ratios.push(Math.sqrt(bgssJ / tssJ));
    }
    if (ratios.length > 0) {
      row.ratkowsky = ratios.reduce((s, v) => s + v, 0) / ratios.length / Math.sqrt(k);
    }

    // The distance-based indices share the within / between distance
    // multisets, the pair counts, and the centroids.
    const withinDist: number[] = [];
    const betweenDist: number[] = [];
    let sw = 0;
    let sb = 0;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        if (assign[i] === assign[j]) {
          withinDist.push(dist[i]![j]!);
          sw += dist[i]![j]!;
        } else {
          betweenDist.push(dist[i]![j]!);
          sb += dist[i]![j]!;
        }
      }
    }
    const nw = withinDist.length;
    const nb = betweenDist.length;
    if (nw > 0) {
      // C index (Hubert-Levin): Smin / Smax are the sums of the Nw
      // smallest / largest pairwise distances in the whole data set.
      const sMin = sortedDistances.slice(0, nw).reduce((s, v) => s + v, 0);
      const sMax = sortedDistances.slice(nt - nw).reduce((s, v) => s + v, 0);
      if (sMax !== sMin) row.cIndex = (sw - sMin) / (sMax - sMin);
    }
    if (nw > 0 && nb > 0 && sb > 0) {
      // McClain-Rao: the average within-cluster distance over the average
      // between-cluster distance (the published definition).
      row.mcclainRao = sw / nw / (sb / nb);
      if (distanceSd > 0) {
        row.pointBiserial = ((sb / nb - sw / nw) * Math.sqrt(nw * nb)) / nt / distanceSd;
      }
    }
    if (nw > 0 && nb > 0) {
      const { plus, minus } = concordantCounts(withinDist, betweenDist);
      if (plus + minus > 0) row.gamma = (plus - minus) / (plus + minus);
      row.gplus = (2 * minus) / (n * (n - 1));
      // Tau: Kendall's tau-b between the distances and the
      // same/different-cluster indicator. M0 is the number of
      // pairs-of-pairs; Td counts pairs-of-pairs tied on distance, Ty
      // pairs-of-pairs tied on the indicator (both within or both
      // between).
      const m0 = (nt * (nt - 1)) / 2;
      const distanceTies = new Map<number, number>();
      for (const d of allDistances) distanceTies.set(d, (distanceTies.get(d) ?? 0) + 1);
      let td = 0;
      for (const c of distanceTies.values()) td += (c * (c - 1)) / 2;
      const ty = (nw * (nw - 1)) / 2 + (nb * (nb - 1)) / 2;
      const den2 = (m0 - td) * (m0 - ty);
      if (den2 > 0) row.tau = (plus - minus) / Math.sqrt(den2);
    }
    // Frey(k) compares this partition with the k+1 one: the change in
    // mean between-cluster distance over the change in mean
    // within-cluster distance. Undefined when the k+1 partition is
    // missing or the within change is 0.
    const nextAssign = assignmentsByK.get(k + 1);
    if (nextAssign !== undefined && nextAssign.length === n && nw > 0) {
      let swNext = 0;
      let sbNext = 0;
      let nwNext = 0;
      let nbNext = 0;
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          if (nextAssign[i] === nextAssign[j]) {
            swNext += dist[i]![j]!;
            nwNext++;
          } else {
            sbNext += dist[i]![j]!;
            nbNext++;
          }
        }
      }
      if (nwNext > 0 && nbNext > 0) {
        const denom = swNext / nwNext - sw / nw;
        if (denom !== 0) row.frey = (sbNext / nbNext - sb / nb) / denom;
      }
    }

    // Davies-Bouldin: scatter is the RMS distance to the centroid
    // (u = 2), separation the Euclidean centroid distance (v = 2).
    // A pair of coincident centroids makes that pair's ratio infinite,
    // so it is left out of the per-cluster maximum (NbClust's rule); a
    // cluster with no finite ratio leaves the index undefined.
    const centroids = labels.map((c) => {
      const members = assign.map((a, i) => (a === c ? i : -1)).filter((i) => i >= 0);
      return points[0]!.map((_, j) => members.reduce((s, i) => s + points[i]![j]!, 0) / members.length);
    });
    const scatter = labels.map((c, idx) => {
      const members = assign.map((a, i) => (a === c ? i : -1)).filter((i) => i >= 0);
      if (members.length < 2) return 0;
      const cen = centroids[idx]!;
      return Math.sqrt(
        members.reduce(
          (s, i) => s + points[i]!.reduce((t, v, j) => t + (v - cen[j]!) * (v - cen[j]!), 0),
          0,
        ) / members.length,
      );
    });
    const dbMaxima: number[] = [];
    let dbOk = true;
    for (let i = 0; i < k; i++) {
      let best: number | null = null;
      for (let j = 0; j < k; j++) {
        if (i === j) continue;
        const d = Math.sqrt(
          centroids[i]!.reduce((s, v, jj) => s + (v - centroids[j]![jj]!) * (v - centroids[j]![jj]!), 0),
        );
        if (d === 0) continue;
        const r = (scatter[i]! + scatter[j]!) / d;
        if (best === null || r > best) best = r;
      }
      if (best === null) {
        dbOk = false;
        break;
      }
      dbMaxima.push(best);
    }
    if (dbOk && dbMaxima.length === k) {
      row.daviesBouldin = dbMaxima.reduce((s, v) => s + v, 0) / k;
    }

    // Dunn: the smallest between-cluster point distance over the largest
    // within-cluster point distance (the cluster diameter).
    let interMin: number | null = null;
    let intraMax = 0;
    for (const c of labels) {
      const members = assign.map((a, i) => (a === c ? i : -1)).filter((i) => i >= 0);
      for (let a = 0; a < members.length; a++) {
        for (let b = a + 1; b < members.length; b++) {
          intraMax = Math.max(intraMax, dist[members[a]!]![members[b]!]!);
        }
      }
    }
    for (let a = 0; a < labels.length; a++) {
      for (let b = a + 1; b < labels.length; b++) {
        const ma = assign.map((x, i) => (x === labels[a] ? i : -1)).filter((i) => i >= 0);
        const mb = assign.map((x, i) => (x === labels[b] ? i : -1)).filter((i) => i >= 0);
        for (const i of ma) {
          for (const j of mb) interMin = interMin === null ? dist[i]![j]! : Math.min(interMin, dist[i]![j]!);
        }
      }
    }
    if (interMin !== null && intraMax > 0) row.dunn = interMin / intraMax;

    // Silhouette: the hierarchical-clustering average (a singleton
    // cluster contributes 0 — Titer's convention, not NbClust's 1).
    row.silhouette = hclustAvgSilhouette(assign, dist);
    return row;
  });
}

/**
 * One recommended k per index, from the consensus rows — the per-index
 * decision rules (NbClust / GraphPad), with ties going to the smallest k:
 * maxima for KL, CH, Ratkowsky, PtBiserial, Gamma, Tau, Dunn and
 * Silhouette; minima for C, DB, McClain-Rao and GPlus; the largest
 * difference between consecutive levels (attributed to the upper k) for
 * Ball-Hall and Hartigan; the largest second difference at an interior k
 * for TraceW; the first k whose Frey ratio drops below 1, recommending the
 * level before it, for Frey; the Gap 1-SE rule for Gap. `value` is the
 * index's value at the recommended k (for the difference rules, the raw
 * index value, not the difference). A null recommendation carries a `note`
 * saying why the index could not recommend a k.
 */
export function kmeansConsensusRecommendations(rows: KMeansConsensusRow[]): KMeansConsensusRecommendation[] {
  const ks = rows.map((r) => r.k);
  const valueOf = (index: KMeansConsensusIndexId): (number | null)[] =>
    rows.map((r) => r[index] as number | null);
  const rec = (
    index: KMeansConsensusIndexId,
    recommendedK: number | null,
    note?: string,
  ): KMeansConsensusRecommendation => {
    const value =
      recommendedK === null ? null : (rows.find((r) => r.k === recommendedK)?.[index] as number | null) ?? null;
    return note !== undefined ? { index, recommendedK, value, note } : { index, recommendedK, value };
  };
  const noValue = (index: KMeansConsensusIndexId): string =>
    `no usable ${KMEANS_CONSENSUS_LABELS[index]} value in the range`;

  const out: KMeansConsensusRecommendation[] = [];
  out.push(rec("ballHall", diffRule(rows, "ballHall"), undefined));
  out.push(rec("cIndex", argminK(ks, valueOf("cIndex"))));
  out.push(rec("calinskiHarabasz", argmaxK(ks, valueOf("calinskiHarabasz"))));
  out.push(rec("daviesBouldin", argminK(ks, valueOf("daviesBouldin"))));
  out.push(rec("dunn", argmaxK(ks, valueOf("dunn"))));
  out.push(rec("frey", freyRule(rows)));
  out.push(rec("gamma", argmaxK(ks, valueOf("gamma"))));
  out.push(rec("gap", gapRule(rows)));
  out.push(rec("gplus", argminK(ks, valueOf("gplus"))));
  out.push(rec("hartigan", diffRule(rows, "hartigan"), undefined));
  out.push(rec("krzanowskiLai", argmaxK(ks, valueOf("krzanowskiLai"))));
  out.push(rec("mcclainRao", argminK(ks, valueOf("mcclainRao"))));
  out.push(rec("pointBiserial", argmaxK(ks, valueOf("pointBiserial"))));
  out.push(rec("ratkowsky", argmaxK(ks, valueOf("ratkowsky"))));
  out.push(rec("silhouette", argmaxK(ks, valueOf("silhouette"))));
  out.push(rec("tau", argmaxK(ks, valueOf("tau"))));
  out.push(rec("traceW", traceWRule(rows)));
  // A null recommendation needs its reason: the rule functions return null
  // both when the values are missing and when the rule itself finds
  // nothing, so re-derive the reason from the values.
  return out.map((r) => {
    if (r.recommendedK !== null) return r;
    if (r.index === "frey") return { ...r, note: freyNote(rows) };
    if (r.index === "gap") return { ...r, note: gapNote(rows) };
    if (r.index === "traceW") {
      return { ...r, note: "TraceW needs an interior k with both neighbours" };
    }
    if (r.index === "ballHall" || r.index === "hartigan") {
      const usable = rows.filter((row) => (row[r.index] as number | null) != null).length;
      return {
        ...r,
        note:
          usable < 2
            ? noValue(r.index)
            : `${KMEANS_CONSENSUS_LABELS[r.index]} differs between too few consecutive levels`,
      };
    }
    return { ...r, note: noValue(r.index) };
  });
}

/** Largest |level difference|, attributed to the upper k (NbClust's
 *  DiffLev rule): the winner is the k whose value moved most from k−1. */
function diffRule(rows: KMeansConsensusRow[], index: "ballHall" | "hartigan"): number | null {
  let best: number | null = null;
  let bestV = -Infinity;
  for (let i = 1; i < rows.length; i++) {
    const v = rows[i]![index] as number | null;
    const prev = rows[i - 1]![index] as number | null;
    if (v == null || prev == null) continue;
    const d = Math.abs(v - prev);
    if (d > bestV) {
      bestV = d;
      best = rows[i]!.k;
    }
  }
  return best;
}

/** Largest second difference at an interior k: W(k+1) − 2·W(k) + W(k−1)
 *  (GraphPad's Δ2; NbClust's DiffLev column for TraceW). */
function traceWRule(rows: KMeansConsensusRow[]): number | null {
  let best: number | null = null;
  let bestV = -Infinity;
  for (let i = 1; i < rows.length - 1; i++) {
    const prev = rows[i - 1]!.traceW;
    const cur = rows[i]!.traceW;
    const next = rows[i + 1]!.traceW;
    if (prev == null || cur == null || next == null) continue;
    const d = next - 2 * cur + prev;
    if (d > bestV) {
      bestV = d;
      best = rows[i]!.k;
    }
  }
  return best;
}

/** Frey: the first k whose ratio drops below 1 recommends the level
 *  before it; when that level is below the range (or the ratio never
 *  drops below 1) there is no recommendation. */
function freyRule(rows: KMeansConsensusRow[]): number | null {
  for (const row of rows) {
    if (row.frey != null && row.frey < 1) {
      const prev = row.k - 1;
      return rows.some((r) => r.k === prev) ? prev : null;
    }
  }
  return null;
}

function freyNote(rows: KMeansConsensusRow[]): string {
  for (const row of rows) {
    if (row.frey != null && row.frey < 1) {
      const prev = row.k - 1;
      return rows.some((r) => r.k === prev)
        ? `Frey ratio first drops below 1 at k = ${row.k}`
        : `Frey ratio first drops below 1 at k = ${row.k}, so the level before (k = ${prev}) is outside the range`;
    }
  }
  return "Frey ratio never drops below 1 in the range (no clustering structure by this index)";
}

/** Gap 1-SE rule (Tibshirani et al. 2001, as in hierarchical clustering):
 *  the smallest k whose Gap is within one SE of the next k's Gap; the
 *  range's top k when no k qualifies. */
function gapRule(rows: KMeansConsensusRow[]): number | null {
  const usable = rows.filter((r) => r.gap != null && r.gapSe != null);
  if (usable.length < 2) return null;
  for (let i = 0; i < usable.length - 1; i++) {
    if ((usable[i]!.gap ?? 0) >= (usable[i + 1]!.gap ?? 0) - (usable[i + 1]!.gapSe ?? 0)) {
      return usable[i]!.k;
    }
  }
  return usable[usable.length - 1]!.k;
}

function gapNote(rows: KMeansConsensusRow[]): string {
  const usable = rows.filter((r) => r.gap != null && r.gapSe != null).length;
  return usable === 0
    ? "Gap statistic could not be computed for any k in the range"
    : "Gap statistic computed for fewer than 2 k values in the range";
}

/**
 * The consensus: the k most frequently recommended across the 17 indices.
 * A tie goes to the smallest such k. `votes` counts recommendations per
 * k; `valid` is how many indices recommended a k at all.
 */
export function kmeansConsensusSelection(recommendations: KMeansConsensusRecommendation[]): {
  k: number | null;
  votes: { k: number; count: number }[];
  valid: number;
} {
  const counts = new Map<number, number>();
  for (const r of recommendations) {
    if (r.recommendedK != null) counts.set(r.recommendedK, (counts.get(r.recommendedK) ?? 0) + 1);
  }
  const votes = [...counts.entries()]
    .map(([k, count]) => ({ k, count }))
    .sort((a, b) => a.k - b.k);
  let k: number | null = null;
  let best = 0;
  for (const v of votes) {
    if (v.count > best) {
      best = v.count;
      k = v.k;
    }
  }
  return { k, votes, valid: votes.reduce((s, v) => s + v.count, 0) };
}
