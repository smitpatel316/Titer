// Davies-Bouldin Cluster Separation Index (DB) with MAD or RMS scatter (Roadmap S2-513).
// Reference: Davies & Bouldin (1979), IEEE Trans Pattern Anal Mach Intell PAMI-1(2):224-227.
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";

// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));

export type DbScatterMode = "mad" | "rms";

export interface DaviesBouldinInput {
  groups: number[][];
  scatterMode: DbScatterMode;
}

export interface DaviesBouldinResult {
  k: number;
  totalN: number;
  scatterMode: DbScatterMode;
  dbIndex: number;
  worstRatio: number;
  worstPair: string;
  meanScatter: number | null;
  minCentroidGap: number | null;
  band: string;
  tableData: TableData;
}

export type DaviesBouldinOutput =
  | ({ ok: true } & DaviesBouldinResult)
  | { ok: false; error: string };

export function parseDbGroupsText(text: string): { ok: true; groups: number[][] } | { ok: false; error: string } {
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

export function computeDaviesBouldin(input: DaviesBouldinInput): DaviesBouldinOutput {
  const { groups, scatterMode } = input;
  if (scatterMode !== "mad" && scatterMode !== "rms") {
    return { ok: false, error: "scatterMode must be 'mad' or 'rms'." };
  }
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
  if (maxShiftHalf === 0) {
    return { ok: false, error: "All observations are identical; cluster centroids coincide." };
  }
  const scaledVal = (v: number) => (v / 2 - base / 2) / maxShiftHalf;

  const meanS = new Array<number>(k).fill(0);
  const scatterS = new Array<number>(k).fill(0);
  for (let g = 0; g < k; g++) {
    const arr = groups[g];
    let sum = 0;
    for (let i = 0; i < arr.length; i++) sum += scaledVal(arr[i]);
    const mu = sum / arr.length;
    meanS[g] = mu;
    if (scatterMode === "mad") {
      let acc = 0;
      for (let i = 0; i < arr.length; i++) acc += Math.abs(scaledVal(arr[i]) - mu);
      scatterS[g] = acc / arr.length;
    } else {
      let acc = 0;
      for (let i = 0; i < arr.length; i++) {
        const d = scaledVal(arr[i]) - mu;
        acc += d * d;
      }
      scatterS[g] = Math.sqrt(acc / arr.length);
    }
  }

  let minGapS = Number.POSITIVE_INFINITY;
  for (let i = 0; i < k; i++) {
    for (let j = i + 1; j < k; j++) {
      const gap = Math.abs(meanS[i] - meanS[j]);
      // Sweep210: exact-zero check only; an absolute 1e-15 scaled
      // threshold rejected distinct centroids with DB ~ 1e15.
      if (gap === 0) {
        return { ok: false, error: `Clusters ${i + 1} and ${j + 1} have identical centroids (M_ij = 0).` };
      }
      if (gap < minGapS) minGapS = gap;
    }
  }

  let sumD = 0;
  let worstRatio = -1;
  let worstPair = "C1-C2";
  for (let i = 0; i < k; i++) {
    let maxR = -1;
    let maxJ = -1;
    for (let j = 0; j < k; j++) {
      if (i === j) continue;
      const rij = (scatterS[i] + scatterS[j]) / Math.abs(meanS[i] - meanS[j]);
      if (rij > maxR) {
        maxR = rij;
        maxJ = j;
      }
    }
    sumD += maxR;
    if (maxR > worstRatio) {
      worstRatio = maxR;
      worstPair = `C${i + 1}-C${maxJ + 1}`;
    }
  }
  const dbIndex = sumD / k;
  const meanScatterRaw = (scatterS.reduce((a, b) => a + b, 0) / k) * maxShiftHalf * 2;
  const meanScatter = Number.isFinite(meanScatterRaw) ? meanScatterRaw : null;
  const minGapRaw = minGapS * maxShiftHalf * 2;
  const minCentroidGap = Number.isFinite(minGapRaw) ? minGapRaw : null;

  const band = dbIndex < 0.5
    ? "Well-separated compact clusters (DB < 0.50; lower is better)"
    : dbIndex < 1.0
      ? "Moderate cluster separation (0.50 <= DB < 1.00)"
      : "Overlapping or diffuse clusters (DB >= 1.00)";

  return finiteOk({
    ok: true,
    k,
    totalN,
    scatterMode,
    dbIndex,
    worstRatio,
    worstPair,
    meanScatter,
    minCentroidGap,
    band,
    tableData: {
      columns: ["Davies-Bouldin Metric", "Value", "Notes"],
      rows: [
        ["Clusters (k) / Observations (N)", `${String(k)} / ${String(totalN)}`, `Scatter = ${scatterMode.toUpperCase()}`],
        ["Davies-Bouldin index (DB)", dbIndex.toFixed(6), band],
        ["Worst cluster pair R_ij", `${worstRatio.toFixed(6)} (${worstPair})`, "Highest (S_i + S_j) / |mu_i - mu_j|"],
        ["Mean intra-cluster scatter", meanScatter === null ? "undefined (overflow)" : meanScatter.toPrecision(6), "Average S_i across clusters"],
        ["Min centroid separation", minCentroidGap === null ? "undefined (overflow)" : minCentroidGap.toPrecision(6), "Smallest |mu_i - mu_j|"],
      ],
    },
  });
}
