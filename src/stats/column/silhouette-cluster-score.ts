// Rousseeuw (1987) Cluster Silhouette Score (s) for 1D clusters (Roadmap S2-515).
// Reference: Rousseeuw (1987), J Comput Appl Math 20:53-65.
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";

// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));

export interface SilhouetteClusterInput {
  groups: number[][];
}

export interface SilhouetteClusterResult {
  k: number;
  totalN: number;
  meanSilhouette: number;
  minSilhouette: number;
  maxSilhouette: number;
  negativeCount: number;
  clusterMeans: number[];
  band: string;
  tableData: TableData;
}

export type SilhouetteClusterOutput =
  | ({ ok: true } & SilhouetteClusterResult)
  | { ok: false; error: string };

export function parseSilhouetteGroupsText(text: string): { ok: true; groups: number[][] } | { ok: false; error: string } {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2 || lines.length > 200) return { ok: false, error: "Provide 2-200 cluster rows (one cluster of numbers per line, at most 2000 total points)." };
  const groups: number[][] = [];
  for (let i = 0; i < lines.length; i++) {
    const tokens = lines[i].split(/[\s,;\t]+/).filter(Boolean);
    if (tokens.length < 1) return { ok: false, error: `Cluster row ${i + 1} is empty.` };
    const vals: number[] = [];
    for (const tok of tokens) {
      const v = strictNum(tok);
      if (!Number.isFinite(v)) return { ok: false, error: `Cluster row ${i + 1} has non-finite value '${tok}'.` };
      vals.push(v);
    }
    groups.push(vals);
  }
  return { ok: true, groups };
}

export function computeSilhouetteCluster(input: SilhouetteClusterInput): SilhouetteClusterOutput {
  const { groups } = input;
  if (!Array.isArray(groups) || groups.length < 2 || groups.length > 200) {
    return { ok: false, error: "groups must contain 2-200 clusters (at most 2000 total points)." };
  }
  const k = groups.length;
  let totalN = 0;
  let anchor: number | null = null;
  for (let g = 0; g < k; g++) {
    const arr = groups[g];
    if (!Array.isArray(arr) || arr.length < 1) {
      return { ok: false, error: `Cluster ${g + 1} must have at least 1 observation.` };
    }
    for (let i = 0; i < arr.length; i++) {
      if (!Number.isFinite(arr[i])) return { ok: false, error: "All cluster values must be finite numbers." };
      if (anchor === null) anchor = arr[i];
      totalN++;
    }
  }
  if (totalN > 2000) return { ok: false, error: "At most 2000 total points supported." };
  if (totalN < 3) return { ok: false, error: "Provide at least 3 total observations across clusters." };
  const base = anchor as number;

  // Sweep210: halved coordinates so opposite-extreme values do not
  // overflow v - anchor to Infinity. All-singleton and all-identical
  // inputs have no defined silhouette (previously a fabricated mean 0);
  // error, matching the Dunn sibling's rejection of the analogous case.
  // Mixed inputs keep the Rousseeuw singleton s(i)=0 convention.
  if (groups.every((arr) => arr.length === 1)) {
    return { ok: false, error: "Silhouette is undefined when every cluster is a singleton (no within-cluster distance)." };
  }
  let maxShiftHalf = 0;
  for (let g = 0; g < k; g++) {
    for (let i = 0; i < groups[g].length; i++) {
      const d = Math.abs(groups[g][i] / 2 - base / 2);
      if (d > maxShiftHalf) maxShiftHalf = d;
    }
  }
  if (maxShiftHalf === 0) {
    return { ok: false, error: "Silhouette is undefined when all observations are identical (a(i) = b(i) = 0)." };
  }
  const scaled = groups.map((arr) => arr.map((v) => (v / 2 - base / 2) / maxShiftHalf));

  const clusterMeans: number[] = [];
  let sumAll = 0;
  let minS = Number.POSITIVE_INFINITY;
  let maxS = Number.NEGATIVE_INFINITY;
  let negativeCount = 0;

  for (let g = 0; g < k; g++) {
    const arr = scaled[g];
    let cSum = 0;
    for (let i = 0; i < arr.length; i++) {
      const xi = arr[i];
      let si = 0;
      if (arr.length > 1) {
        let aSum = 0;
        for (let j = 0; j < arr.length; j++) {
          if (i !== j) aSum += Math.abs(xi - arr[j]);
        }
        const a = aSum / (arr.length - 1);
        let b = Number.POSITIVE_INFINITY;
        for (let h = 0; h < k; h++) {
          if (h === g) continue;
          const other = scaled[h];
          let dSum = 0;
          for (let j = 0; j < other.length; j++) dSum += Math.abs(xi - other[j]);
          const meanD = dSum / other.length;
          if (meanD < b) b = meanD;
        }
        const denom = Math.max(a, b);
        si = denom <= 0 ? 0 : (b - a) / denom;
      }
      cSum += si;
      sumAll += si;
      if (si < minS) minS = si;
      if (si > maxS) maxS = si;
      if (si < 0) negativeCount++;
    }
    clusterMeans.push(cSum / arr.length);
  }

  const meanSilhouette = sumAll / totalN;
  const band = meanSilhouette >= 0.71
    ? "Strong structure found (s >= 0.71; Rousseeuw 1987)"
    : meanSilhouette >= 0.51
      ? "Reasonable structure (0.51 <= s < 0.71)"
      : meanSilhouette >= 0.26
        ? "Weak / artificial structure (0.26 <= s < 0.51)"
        : "No substantial cluster structure (s < 0.26)";

  return finiteOk({
    ok: true,
    k,
    totalN,
    meanSilhouette,
    minSilhouette: minS,
    maxSilhouette: maxS,
    negativeCount,
    clusterMeans,
    band,
    tableData: {
      columns: ["Cluster Silhouette Metric", "Value", "Notes"],
      rows: [
        ["Clusters (k) / Observations (N)", `${String(k)} / ${String(totalN)}`, "Singletons assigned s(i) = 0 per Rousseeuw (1987)"],
        ["Mean silhouette width (s)", meanSilhouette.toFixed(6), band],
        ["Min / Max point silhouette", `${minS.toFixed(4)} / ${maxS.toFixed(4)}`, "Range [-1, 1]"],
        ["Negative-silhouette points", String(negativeCount), "Points closer to a neighboring cluster than their own"],
        ["Per-cluster mean silhouettes", clusterMeans.map((m, idx) => `C${String(idx + 1)}=${m.toFixed(3)}`).join(", "), "Cluster-level cohesion vs separation"],
      ],
    },
  });
}
