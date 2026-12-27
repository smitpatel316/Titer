// Clinical QC Control Charts: Levey-Jennings, Westgard Multirules & Cp/Cpk (Roadmap S2-57).
import type { TableData } from "../../store/types";

export type WestgardRule = "1_2s" | "1_3s" | "2_2s" | "R_4s" | "4_1s" | "10_x";

export interface WestgardOptions {
  targetMean?: number;
  targetSd?: number;
  lsl?: number;
  usl?: number;
}

export interface WestgardRunRow {
  run: number;
  value: number;
  z: number;
  rules: WestgardRule[];
  status: "PASS" | "WARNING" | "REJECT";
}

export interface WestgardSpcResult {
  n: number;
  meanUsed: number;
  sdUsed: number;
  sampleMean: number;
  sampleSd: number;
  overallStatus: "PASS" | "WARNING" | "REJECT";
  triggeredRules: WestgardRule[];
  warningCount: number;
  rejectCount: number;
  sigmaMR: number;
  imrUcl: number;
  imrLcl: number;
  cp: number | null;
  cpk: number | null;
  runs: WestgardRunRow[];
  table: TableData;
}

const REJECT_RULES: ReadonlySet<WestgardRule> = new Set(["1_3s", "2_2s", "R_4s", "4_1s", "10_x"]);

export function runWestgardSpc(
  values: number[],
  opts: WestgardOptions = {},
): WestgardSpcResult | { error: string } {
  if (!Array.isArray(values) || values.length < 2) {
    return { error: "Provide at least 2 QC run measurements." };
  }
  for (let i = 0; i < values.length; i++) {
    if (!Number.isFinite(values[i])) {
      return { error: `Run ${i + 1} is not a finite number.` };
    }
  }

  const n = values.length;
  const sampleMean = values.reduce((a, b) => a + b, 0) / n;
  let sse = 0;
  let mrSum = 0;
  for (let i = 0; i < n; i++) {
    const d = values[i]! - sampleMean;
    sse += d * d;
    if (i > 0) mrSum += Math.abs(values[i]! - values[i - 1]!);
  }
  const sampleSd = Math.sqrt(sse / (n - 1));

  if (opts.targetMean !== undefined && !Number.isFinite(opts.targetMean)) {
    return { error: "Target mean must be finite." };
  }
  if (opts.targetSd !== undefined && (!Number.isFinite(opts.targetSd) || opts.targetSd <= 0)) {
    return { error: "Target SD must be a positive finite number." };
  }

  const meanUsed = opts.targetMean ?? sampleMean;
  const sdUsed = opts.targetSd ?? sampleSd;
  if (sdUsed <= 0) {
    return { error: "SD must be > 0 to evaluate Westgard multirules." };
  }

  let cp: number | null = null;
  let cpk: number | null = null;
  if (opts.lsl !== undefined || opts.usl !== undefined) {
    if (
      opts.lsl === undefined ||
      opts.usl === undefined ||
      !Number.isFinite(opts.lsl) ||
      !Number.isFinite(opts.usl) ||
      opts.usl <= opts.lsl
    ) {
      return { error: "Specification limits require finite USL > LSL." };
    }
    cp = (opts.usl - opts.lsl) / (6 * sdUsed);
    cpk = Math.min((opts.usl - meanUsed) / (3 * sdUsed), (meanUsed - opts.lsl) / (3 * sdUsed));
  }

  const zs = values.map((v) => (v - meanUsed) / sdUsed);
  const runs: WestgardRunRow[] = [];
  const triggeredSet = new Set<WestgardRule>();
  let warningCount = 0;
  let rejectCount = 0;

  for (let i = 0; i < n; i++) {
    const z = zs[i]!;
    const rules: WestgardRule[] = [];
    if (Math.abs(z) > 2) rules.push("1_2s");
    if (Math.abs(z) > 3) rules.push("1_3s");
    if (i >= 1) {
      const zp = zs[i - 1]!;
      if ((zp > 2 && z > 2) || (zp < -2 && z < -2)) rules.push("2_2s");
      if (((zp > 2 && z < -2) || (zp < -2 && z > 2)) && Math.abs(z - zp) > 4) rules.push("R_4s");
    }
    if (i >= 3) {
      const win4 = zs.slice(i - 3, i + 1);
      if (win4.every((w) => w > 1) || win4.every((w) => w < -1)) rules.push("4_1s");
    }
    if (i >= 9) {
      const win10 = zs.slice(i - 9, i + 1);
      if (win10.every((w) => w > 0) || win10.every((w) => w < 0)) rules.push("10_x");
    }

    let status: WestgardRunRow["status"] = "PASS";
    if (rules.some((r) => REJECT_RULES.has(r))) {
      status = "REJECT";
      rejectCount++;
    } else if (rules.length > 0) {
      status = "WARNING";
      warningCount++;
    }
    for (const r of rules) triggeredSet.add(r);
    runs.push({ run: i + 1, value: values[i]!, z, rules, status });
  }

  const overallStatus: WestgardSpcResult["overallStatus"] =
    rejectCount > 0 ? "REJECT" : warningCount > 0 ? "WARNING" : "PASS";
  const sigmaMR = mrSum / (n - 1) / 1.128;
  const imrUcl = meanUsed + 3 * sigmaMR;
  const imrLcl = meanUsed - 3 * sigmaMR;

  const table: TableData = {
    columns: ["Run", "Value", "Z-Score", "Rules", "Status"],
    rows: runs.map((r) => [
      String(r.run),
      r.value.toFixed(2),
      r.z.toFixed(2),
      r.rules.length > 0 ? r.rules.join(", ") : "—",
      r.status,
    ]),
  };

  return {
    n,
    meanUsed,
    sdUsed,
    sampleMean,
    sampleSd,
    overallStatus,
    triggeredRules: Array.from(triggeredSet),
    warningCount,
    rejectCount,
    sigmaMR,
    imrUcl,
    imrLcl,
    cp,
    cpk,
    runs,
    table,
  };
}
