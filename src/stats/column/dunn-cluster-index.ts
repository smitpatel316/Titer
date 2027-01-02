// Dunn (1974) Cluster Validity Index (D) with single-linkage or centroid separation (Roadmap S2-517).
// Reference: Dunn (1974), J Cybern 4(1):95-104.
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";

// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));

export type DunnLinkageMode = "single" | "centroid";

export interface DunnClusterInput {
  groups: number[][];
  linkageMode: DunnLinkageMode;
}

export interface DunnClusterResult {
  k: number;
  totalN: number;
  linkageMode: DunnLinkageMode;
  minInterClusterSep: number | null;
  maxIntraClusterDiam: number | null;
  dunnIndex: number;
  closestPair: string;
  widestCluster: string;
  band: string;
  tableData: TableData;
}

export type DunnClusterOutput =
  | ({ ok: true } & DunnClusterResult)
  | { ok: false; error: string };

export function parseDunnGroupsText(text: string): { ok: true; groups: number[][] } | { ok: false; error: string } {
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

export function computeDunnCluster(input: DunnClusterInput): DunnClusterOutput {
  const { groups, linkageMode } = input;
  if (linkageMode !== "single" && linkageMode !== "centroid") {
    return { ok: false, error: "linkageMode must be 'single' or 'centroid'." };
  }
  if (!Array.isArray(groups) || groups.length < 2 || groups.length > 200) {
    return { ok: false, error: "groups must contain 2-200 clusters (at most 2000 total points)." };
  }
  const k = groups.length;
  let totalN = 0;
  let anchor: number | null = null;
  for (let g = 0; g < k; g++) {
    const arr = groups[g];
    if (!Array.isArray(arr) || arr.length < 1) return { ok: false, error: `Cluster ${g + 1} must have at least 1 observation.` };
    for (let i = 0; i < arr.length; i++) {
      if (!Number.isFinite(arr[i])) return { ok: false, error: "All cluster values must be finite numbers." };
      if (anchor === null) anchor = arr[i];
      totalN++;
    }
  }
  if (totalN > 2000) return { ok: false, error: "At most 2000 total points supported." };
  const base = anchor as number;
  // Sweep210: halved coordinates so opposite-extreme values do not
  // overflow v - anchor to Infinity.
  let maxShiftHalf = 0;
  for (let g = 0; g < k; g++) {
    for (let i = 0; i < groups[g].length; i++) {
      const d = Math.abs(groups[g][i] / 2 - base / 2);
      if (d > maxShiftHalf) maxShiftHalf = d;
    }
  }
  if (maxShiftHalf === 0) return { ok: false, error: "All observations are identical; cluster diameters are 0." };

  const scaled = groups.map((arr) => arr.map((v) => (v / 2 - base / 2) / maxShiftHalf));
  const means = new Array<number>(k).fill(0);
  let maxDiamS = 0;
  let widestIdx = 0;
  for (let g = 0; g < k; g++) {
    const arr = scaled[g];
    let mn = arr[0];
    let mx = arr[0];
    let s = 0;
    for (let i = 0; i < arr.length; i++) {
      const v = arr[i];
      if (v < mn) mn = v;
      if (v > mx) mx = v;
      s += v;
    }
    means[g] = s / arr.length;
    const diam = mx - mn;
    if (diam > maxDiamS) {
      maxDiamS = diam;
      widestIdx = g;
    }
  }
  if (maxDiamS <= 0) {
    return { ok: false, error: "Maximum intra-cluster diameter is 0; Dunn index requires at least one cluster with spread > 0." };
  }

  let minSepS = Number.POSITIVE_INFINITY;
  let closestPair = "C1-C2";
  for (let i = 0; i < k; i++) {
    for (let j = i + 1; j < k; j++) {
      let sep = 0;
      if (linkageMode === "centroid") {
        sep = Math.abs(means[i] - means[j]);
      } else {
        let best = Number.POSITIVE_INFINITY;
        for (let a = 0; a < scaled[i].length; a++) {
          for (let b = 0; b < scaled[j].length; b++) {
            const d = Math.abs(scaled[i][a] - scaled[j][b]);
            if (d < best) best = d;
          }
        }
        sep = best;
      }
      if (sep < minSepS) {
        minSepS = sep;
        closestPair = `C${i + 1}-C${j + 1}`;
      }
    }
  }

  const dunnIndex = minSepS / maxDiamS;
  const minSepRaw = minSepS * maxShiftHalf * 2;
  const minInterClusterSep = Number.isFinite(minSepRaw) ? minSepRaw : null;
  const maxDiamRaw = maxDiamS * maxShiftHalf * 2;
  const maxIntraClusterDiam = Number.isFinite(maxDiamRaw) ? maxDiamRaw : null;
  const widestCluster = `C${widestIdx + 1}`;
  const band = dunnIndex >= 2
    ? "Excellent compact & well-separated clusters (D >= 2.0; higher is better)"
    : dunnIndex >= 1
      ? "Clear non-overlapping cluster separation (1.0 <= D < 2.0)"
      : "Clusters touch or overlap relative to internal spread (D < 1.0)";

  return finiteOk({
    ok: true,
    k,
    totalN,
    linkageMode,
    minInterClusterSep,
    maxIntraClusterDiam,
    dunnIndex,
    closestPair,
    widestCluster,
    band,
    tableData: {
      columns: ["Dunn Cluster Index Metric", "Value", "Notes"],
      rows: [
        ["Clusters (k) / Observations (N)", `${String(k)} / ${String(totalN)}`, `Inter-cluster mode = ${linkageMode}`],
        ["Dunn validity index (D)", dunnIndex.toFixed(6), band],
        ["Min inter-cluster separation", `${minInterClusterSep === null ? "undefined (overflow)" : minInterClusterSep.toPrecision(6)} (${closestPair})`, "Closest cluster pair"],
        ["Max intra-cluster diameter", `${maxIntraClusterDiam === null ? "undefined (overflow)" : maxIntraClusterDiam.toPrecision(6)} (${widestCluster})`, "Widest internal cluster span"],
      ],
    },
  });
}
