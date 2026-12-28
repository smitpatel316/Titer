// Immunology ELISA & Neutralization Titer Calculator (Roadmap D4-38).
import { centralTQuantile } from "../stats/distributions";
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parsePositiveSeries(
  text: string,
): { ok: true; values: number[] } | { ok: false; error: string } {
  const tokens = text
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  if (tokens.length === 0) {
    return { ok: false, error: "Enter at least one positive titer value." };
  }
  const values: number[] = [];
  for (const tok of tokens) {
    const v = parseStrictFinite(tok);
    if (v === null || v <= 0) {
      return { ok: false, error: `Invalid positive titer: "${tok}".` };
    }
    values.push(v);
  }
  return { ok: true, values };
}

function logSummary(vals: number[]): { gm: number; gsd: number; ciLow: number; ciHigh: number } {
  const n = vals.length;
  const logs = vals.map((v) => Math.log(v));
  const mean = logs.reduce((a, b) => a + b, 0) / n;
  const variance = logs.reduce((a, b) => a + (b - mean) * (b - mean), 0) / (n - 1);
  const sd = Math.sqrt(Math.max(0, variance));
  const tCrit = centralTQuantile(0.975, n - 1);
  const se = sd / Math.sqrt(n);
  return {
    gm: Math.exp(mean),
    gsd: Math.exp(sd),
    ciLow: Math.exp(mean - tCrit * se),
    ciHigh: Math.exp(mean + tCrit * se),
  };
}

export type GmtCohortResult =
  | {
      ok: true;
      n: number;
      gmtPost: number;
      gsdPost: number;
      ciLowPost: number;
      ciHighPost: number;
      gmtPre: number | null;
      gmfr: number | null;
      gmfrCiLow: number | null;
      gmfrCiHigh: number | null;
      seroconversionPct: number | null;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeGmtCohort(input: {
  preTiters?: number[];
  postTiters: number[];
  seroconvFold?: number;
}): GmtCohortResult {
  const { preTiters, postTiters, seroconvFold = 4 } = input;
  if (!Array.isArray(postTiters) || postTiters.length < 2) {
    return { ok: false, error: "At least 2 post-vaccination titers are required." };
  }
  if (!Number.isFinite(seroconvFold) || seroconvFold <= 1) {
    return { ok: false, error: "Seroconversion fold threshold must be > 1." };
  }
  for (const v of postTiters) {
    if (!Number.isFinite(v) || v <= 0) {
      return { ok: false, error: "All post titers must be finite positive numbers." };
    }
  }
  const postStats = logSummary(postTiters);
  if (![postStats.gm, postStats.gsd, postStats.ciLow, postStats.ciHigh].every(Number.isFinite)) {
    return { ok: false, error: "GMT result is out of range (overflow); check titer magnitudes." };
  }

  let gmtPre: number | null = null;
  let gmfr: number | null = null;
  let gmfrCiLow: number | null = null;
  let gmfrCiHigh: number | null = null;
  let seroconversionPct: number | null = null;

  const rows: string[][] = [
    ["Post GMT", postStats.gm.toFixed(1), `GSD = ${postStats.gsd.toFixed(2)}`],
    [
      "Post 95% CI",
      `[${postStats.ciLow.toFixed(1)}, ${postStats.ciHigh.toFixed(1)}]`,
      `n = ${postTiters.length}`,
    ],
  ];

  if (preTiters && preTiters.length > 0) {
    if (preTiters.length !== postTiters.length) {
      return {
        ok: false,
        error: `Pre (${preTiters.length}) and post (${postTiters.length}) titer counts must match.`,
      };
    }
    for (const v of preTiters) {
      if (!Number.isFinite(v) || v <= 0) {
        return { ok: false, error: "All pre titers must be finite positive numbers." };
      }
    }
    const preStats = logSummary(preTiters);
    const ratios = postTiters.map((p, i) => p / preTiters[i]);
    if (ratios.some((r) => !Number.isFinite(r) || r <= 0)) {
      return { ok: false, error: "GMFR result is out of range (overflow); check titer magnitudes." };
    }
    const ratioStats = logSummary(ratios);
    if (![preStats.gm, ratioStats.gm, ratioStats.ciLow, ratioStats.ciHigh].every(Number.isFinite)) {
      return { ok: false, error: "GMT/GMFR result is out of range (overflow); check titer magnitudes." };
    }
    const conv = ratios.filter((r) => r >= seroconvFold).length;
    gmtPre = preStats.gm;
    gmfr = ratioStats.gm;
    gmfrCiLow = ratioStats.ciLow;
    gmfrCiHigh = ratioStats.ciHigh;
    seroconversionPct = (100 * conv) / ratios.length;

    rows.unshift(["Pre GMT", gmtPre.toFixed(1), `GSD = ${preStats.gsd.toFixed(2)}`]);
    rows.push(["GMFR (Post/Pre)", gmfr.toFixed(2), `95% CI [${gmfrCiLow.toFixed(2)}, ${gmfrCiHigh.toFixed(2)}]`]);
    rows.push([
      `Seroconversion (≥${seroconvFold}×)`,
      `${seroconversionPct.toFixed(1)}%`,
      `${conv} / ${ratios.length} subjects`,
    ]);
  }

  return {
    ok: true,
    n: postTiters.length,
    gmtPost: postStats.gm,
    gsdPost: postStats.gsd,
    ciLowPost: postStats.ciLow,
    ciHighPost: postStats.ciHigh,
    gmtPre,
    gmfr,
    gmfrCiLow,
    gmfrCiHigh,
    seroconversionPct,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows,
    },
  };
}

export type Nt50Result =
  | {
      ok: true;
      nt50: number;
      log10Nt50: number;
      bracketLow: number;
      bracketHigh: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function parseNt50Rows(
  text: string,
): { ok: true; points: { dilution: number; neutralizationPct: number }[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const points: { dilution: number; neutralizationPct: number }[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[\s,;]+/).filter(Boolean);
    if (parts.length !== 2) {
      // Header only when every token is non-numeric; a corrupt first
      // data row ("1, bad") must error, not be swallowed as a header.
      if (i === 0 && parts.every((t) => parseStrictFinite(t) === null)) continue;
      return { ok: false, error: `Line ${i + 1}: expected "dilution, %neutralization".` };
    }
    const d = parseStrictFinite(parts[0]);
    const n = parseStrictFinite(parts[1]);
    if (d === null || n === null) {
      if (i === 0 && parts.every((t) => parseStrictFinite(t) === null)) continue;
      return { ok: false, error: `Line ${i + 1}: invalid numeric value.` };
    }
    points.push({ dilution: d, neutralizationPct: n });
  }
  return { ok: true, points };
}

export function computeNt50Interpolation(
  points: { dilution: number; neutralizationPct: number }[],
): Nt50Result {
  if (points.length < 3) {
    return { ok: false, error: "At least 3 dilution points are required." };
  }
  for (const pt of points) {
    if (!Number.isFinite(pt.dilution) || pt.dilution <= 0 || !Number.isFinite(pt.neutralizationPct) || pt.neutralizationPct < 0 || pt.neutralizationPct > 100) {
      return { ok: false, error: "Dilutions must be > 0 and % neutralization must be in [0, 100]." };
    }
  }
  const sorted = [...points].sort((a, b) => a.dilution - b.dilution);
  for (let i = 0; i < sorted.length - 1; i++) {
    const p1 = sorted[i];
    const p2 = sorted[i + 1];
    const y1 = p1.neutralizationPct;
    const y2 = p2.neutralizationPct;
    if ((y1 >= 50 && y2 <= 50) || (y1 <= 50 && y2 >= 50)) {
      if (Math.abs(y2 - y1) < 1e-12) {
        const log10Nt50 = 0.5 * (Math.log10(p1.dilution) + Math.log10(p2.dilution));
        const nt50 = Math.pow(10, log10Nt50);
        return {
          ok: true,
          nt50,
          log10Nt50,
          bracketLow: p1.dilution,
          bracketHigh: p2.dilution,
          tableData: {
            columns: ["Metric", "Value", "Notes"],
            rows: [
              ["NT50 (1:X)", nt50.toFixed(1), "Log10-linear interpolation"],
              ["log10(NT50)", log10Nt50.toFixed(4), `Bracket 1:${p1.dilution}–1:${p2.dilution}`],
            ],
          },
        };
      }
      const frac = (50 - y1) / (y2 - y1);
      const log10Nt50 = Math.log10(p1.dilution) + frac * (Math.log10(p2.dilution) - Math.log10(p1.dilution));
      const nt50 = Math.pow(10, log10Nt50);
      return {
        ok: true,
        nt50,
        log10Nt50,
        bracketLow: p1.dilution,
        bracketHigh: p2.dilution,
        tableData: {
          columns: ["Metric", "Value", "Notes"],
          rows: [
            ["NT50 (1:X)", nt50.toFixed(1), "Log10-linear interpolation"],
            ["log10(NT50)", log10Nt50.toFixed(4), `Bracket 1:${p1.dilution}–1:${p2.dilution}`],
          ],
        },
      };
    }
  }
  return { ok: false, error: "Curve does not cross 50% neutralization." };
}

export type DilutionPlanResult =
  | {
      ok: true;
      transferUl: number;
      diluentUl: number;
      initialWell1Ul: number;
      steps: { step: number; dilution: number; diluentUl: number; transferInUl: number; remainingUl: number }[];
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeSerialDilutionPlan(input: {
  startDilution: number;
  foldFactor: number;
  steps: number;
  finalVolumeUl: number;
}): DilutionPlanResult {
  const { startDilution, foldFactor, steps, finalVolumeUl } = input;
  if (
    !Number.isFinite(startDilution) ||
    !Number.isFinite(foldFactor) ||
    !Number.isFinite(steps) ||
    !Number.isFinite(finalVolumeUl)
  ) {
    return { ok: false, error: "All dilution parameters must be finite numbers." };
  }
  if (startDilution < 1 || foldFactor <= 1 || finalVolumeUl <= 0) {
    return { ok: false, error: "Start dilution ≥ 1, fold factor > 1, and volume > 0 are required." };
  }
  if (!Number.isInteger(steps) || steps < 2 || steps > 16) {
    return { ok: false, error: "Steps must be an integer between 2 and 16." };
  }

  const diluentUl = finalVolumeUl;
  const transferUl = finalVolumeUl / (foldFactor - 1);
  const initialWell1Ul = finalVolumeUl + transferUl;

  if (![diluentUl, transferUl, initialWell1Ul].every(Number.isFinite)) {
    return { ok: false, error: "Dilution plan is out of range (overflow); check magnitudes." };
  }
  const plan = Array.from({ length: steps }, (_, i) => ({
    step: i + 1,
    dilution: startDilution * Math.pow(foldFactor, i),
    diluentUl: i === 0 ? 0 : diluentUl,
    transferInUl: i === 0 ? initialWell1Ul : transferUl,
    remainingUl: i === steps - 1 ? initialWell1Ul : finalVolumeUl,
  }));

  const tableData: TableData = {
    columns: ["Step", "Dilution (1:X)", "Diluent (µL)", "Transfer In (µL)", "Remaining (µL)"],
    rows: plan.map((s) => [
      String(s.step),
      `1:${s.dilution.toFixed(0)}`,
      s.diluentUl.toFixed(1),
      s.transferInUl.toFixed(1),
      s.remainingUl.toFixed(1),
    ]),
  };

  return { ok: true, transferUl, diluentUl, initialWell1Ul, steps: plan, tableData };
}
