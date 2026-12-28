// Variable-subgroup Shewhart p- and u-charts with Laney sigma_z overdispersion (Roadmap S2-151).
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export interface AttributeSubgroupRow {
  label?: string;
  count: number;
  sampleSize: number;
}

export type AttributeParseResult =
  | { ok: true; rows: AttributeSubgroupRow[] }
  | { ok: false; error: string };

export function parseAttributeSubgroupsText(text: string): AttributeParseResult {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) {
    return { ok: false, error: "Enter at least 2 subgroup rows (count, n)." };
  }

  const rows: AttributeSubgroupRow[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,\t;]+/).map((p) => p.trim());
    if (i === 0) {
      const p0 = parts[0] ?? "";
      const p1 = parts[1] ?? "";
      const looksLikeTextHeader =
        !/^-?\d/.test(p0) &&
        /[a-zA-Z]/.test(p0) &&
        !/^(nan|inf)/i.test(p0) &&
        (parts.length === 2 || (!/^-?\d/.test(p1) && /[a-zA-Z]/.test(p1)));
      if (looksLikeTextHeader) continue;
    }

    let label: string | undefined;
    let rawCount: string;
    let rawN: string;
    if (parts.length === 2) {
      [rawCount, rawN] = parts;
    } else if (parts.length >= 3) {
      [label, rawCount, rawN] = parts;
    } else {
      return { ok: false, error: `Row ${i + 1}: expected "count, n" or "label, count, n".` };
    }

    const count = parseStrictFinite(rawCount);
    const sampleSize = parseStrictFinite(rawN);
    if (count === null || sampleSize === null) {
      return { ok: false, error: `Row ${i + 1}: count and sample size must be finite numbers.` };
    }
    rows.push({ label: label || `S${rows.length + 1}`, count, sampleSize });
  }

  if (rows.length < 2) {
    return { ok: false, error: "At least 2 subgroup rows are required." };
  }
  return { ok: true, rows };
}

export interface AttributePointResult {
  label: string;
  count: number;
  sampleSize: number;
  value: number;
  se: number;
  lcl: number;
  ucl: number;
  zScore: number;
  laneyLcl: number;
  laneyUcl: number;
  ooc: boolean;
  laneyOoc: boolean;
}

export type AttributeChartResult =
  | {
      ok: true;
      chartType: "p" | "u";
      center: number;
      sigmaZ: number;
      mrBar: number;
      oocCount: number;
      laneyOocCount: number;
      points: AttributePointResult[];
      tableData: TableData;
    }
  | { ok: false; error: string };

const D2_MR2 = 1.128;

export function computeAttributeChart(input: {
  rows: AttributeSubgroupRow[];
  chartType: "p" | "u";
}): AttributeChartResult {
  const { rows, chartType } = input;
  if (chartType !== "p" && chartType !== "u") {
    return { ok: false, error: 'chartType must be "p" or "u".' };
  }
  if (!Array.isArray(rows) || rows.length < 2) {
    return { ok: false, error: "At least 2 subgroup rows are required." };
  }

  let totalCount = 0;
  let totalSize = 0;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!r || !Number.isFinite(r.count) || !Number.isFinite(r.sampleSize)) {
      return { ok: false, error: `Row ${i + 1}: count and sampleSize must be finite.` };
    }
    if (!Number.isInteger(r.count) || r.count < 0) {
      return { ok: false, error: `Row ${i + 1}: count must be a non-negative integer.` };
    }
    if (chartType === "p") {
      if (!Number.isInteger(r.sampleSize) || r.sampleSize < 1) {
        return { ok: false, error: `Row ${i + 1}: p-chart sampleSize must be an integer >= 1.` };
      }
      if (r.count > r.sampleSize) {
        return { ok: false, error: `Row ${i + 1}: defectives (${r.count}) cannot exceed sampleSize (${r.sampleSize}).` };
      }
    } else if (r.sampleSize <= 0) {
      return { ok: false, error: `Row ${i + 1}: u-chart exposure sampleSize must be > 0.` };
    }
    totalCount += r.count;
    totalSize += r.sampleSize;
  }

  const center = totalCount / totalSize;
  const preliminary = rows.map((r, idx) => {
    const value = r.count / r.sampleSize;
    const se =
      chartType === "p"
        ? Math.sqrt((center * (1 - center)) / r.sampleSize)
        : Math.sqrt(center / r.sampleSize);
    const zScore = se > 0 ? (value - center) / se : 0;
    return { label: r.label?.trim() || `S${idx + 1}`, count: r.count, sampleSize: r.sampleSize, value, se, zScore };
  });

  let mrSum = 0;
  for (let i = 1; i < preliminary.length; i++) {
    mrSum += Math.abs(preliminary[i].zScore - preliminary[i - 1].zScore);
  }
  const mrBar = mrSum / (preliminary.length - 1);
  const sigmaZ = mrBar > 0 ? mrBar / D2_MR2 : 1;

  let oocCount = 0;
  let laneyOocCount = 0;
  const points: AttributePointResult[] = preliminary.map((p) => {
    const rawLcl = center - 3 * p.se;
    const rawUcl = center + 3 * p.se;
    const lcl = Math.max(0, rawLcl);
    const ucl = chartType === "p" ? Math.min(1, rawUcl) : rawUcl;
    const ooc = p.value < lcl || p.value > ucl;
    if (ooc) oocCount++;

    const rawLaneyLcl = center - 3 * sigmaZ * p.se;
    const rawLaneyUcl = center + 3 * sigmaZ * p.se;
    const laneyLcl = Math.max(0, rawLaneyLcl);
    const laneyUcl = chartType === "p" ? Math.min(1, rawLaneyUcl) : rawLaneyUcl;
    const laneyOoc = p.value < laneyLcl || p.value > laneyUcl;
    if (laneyOoc) laneyOocCount++;

    return {
      ...p,
      lcl,
      ucl,
      laneyLcl,
      laneyUcl,
      ooc,
      laneyOoc,
    };
  });

  return {
    ok: true,
    chartType,
    center,
    sigmaZ,
    mrBar,
    oocCount,
    laneyOocCount,
    points,
    tableData: {
      columns: ["Subgroup", "Count", "n", chartType, "LCL", "UCL", "z", "Laney LCL", "Laney UCL", "Flag"],
      rows: points.map((pt) => [
        pt.label,
        String(pt.count),
        String(pt.sampleSize),
        pt.value.toFixed(4),
        pt.lcl.toFixed(4),
        pt.ucl.toFixed(4),
        pt.zScore.toFixed(2),
        pt.laneyLcl.toFixed(4),
        pt.laneyUcl.toFixed(4),
        pt.ooc ? (pt.laneyOoc ? "OOC+Laney" : "OOC") : pt.laneyOoc ? "Laney" : "OK",
      ]),
    },
  };
}
