// Peto–Peto / Prentice–Wilcoxon survival test (Roadmap S2-340).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export interface SurvivalRow {
  time: number;
  status: 0 | 1;
  group: 0 | 1;
}

function erfcApprox(x: number): number {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const r = t * Math.exp(
    -z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 +
    t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 +
    t * (-0.82215223 + t * 0.17087277)))))))),
  );
  return x >= 0 ? r : 2 - r;
}

export function parsePetoPrenticeText(raw: string): Result<{ rows: SurvivalRow[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 4) {
    return { ok: false, error: "Enter at least 4 rows: time status(0/1) group(0/1)." };
  }
  const rows: SurvivalRow[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[\s,;]+/).filter(Boolean);
    if (parts.length !== 3) {
      return { ok: false, error: `Row ${i + 1}: expected 3 fields (time status group).` };
    }
    const time = Number(parts[0]);
    const status = Number(parts[1]);
    const group = Number(parts[2]);
    if (!Number.isFinite(time) || time < 0 || (status !== 0 && status !== 1) || (group !== 0 && group !== 1)) {
      return { ok: false, error: `Row ${i + 1}: invalid time, status (0/1), or group (0/1).` };
    }
    rows.push({ time, status, group });
  }
  return { ok: true, rows };
}

export interface PetoPrenticeResult {
  nTotal: number;
  events: number;
  statZ: number;
  chi2: number;
  pValue: number;
  finalWeight: number;
  tableData: TableData;
}

export function computePetoPrenticeLogrank(input: {
  rows: SurvivalRow[];
}): Result<PetoPrenticeResult> {
  const rows = input?.rows;
  if (!Array.isArray(rows) || rows.length < 4) {
    return { ok: false, error: "Provide at least 4 survival rows." };
  }
  let n0 = 0, n1 = 0;
  for (const r of rows) {
    if (!r || !Number.isFinite(r.time) || r.time < 0 || (r.status !== 0 && r.status !== 1) || (r.group !== 0 && r.group !== 1)) {
      return { ok: false, error: "Invalid survival row." };
    }
    if (r.group === 0) n0++; else n1++;
  }
  if (n0 === 0 || n1 === 0) {
    return { ok: false, error: "Both groups 0 and 1 must contain at least one subject." };
  }
  const eventTimes = [...new Set(rows.filter((r) => r.status === 1).map((r) => r.time))].sort((a, b) => a - b);
  if (eventTimes.length === 0) {
    return { ok: false, error: "No events (status=1) present; test is undefined." };
  }
  let sHat = 1.0;
  let num = 0, variance = 0, totalEvents = 0;
  for (const t of eventTimes) {
    let r0 = 0, r1 = 0, d0 = 0, d1 = 0;
    for (const row of rows) {
      if (row.time >= t) {
        if (row.group === 0) r0++; else r1++;
      }
      if (row.time === t && row.status === 1) {
        if (row.group === 0) d0++; else d1++;
      }
    }
    const nAtRisk = r0 + r1;
    const dTotal = d0 + d1;
    totalEvents += dTotal;
    // Prentice modified survival weight S_tilde(t_i-) * (n_i / (n_i + 1)) approx.
    const w = sHat * (nAtRisk / (nAtRisk + 1));
    const e1 = (r1 * dTotal) / nAtRisk;
    num += w * (d1 - e1);
    if (nAtRisk > 1) {
      const hyperVar = (r0 * r1 * dTotal * (nAtRisk - dTotal)) / (nAtRisk * nAtRisk * (nAtRisk - 1));
      variance += w * w * hyperVar;
    }
    sHat *= 1 - dTotal / (nAtRisk + 1);
  }
  if (!Number.isFinite(variance) || variance <= 0) {
    return { ok: false, error: "Peto–Prentice variance is zero." };
  }
  const statZ = num / Math.sqrt(variance);
  const chi2 = statZ * statZ;
  const pValue = Math.min(1, Math.max(0, erfcApprox(Math.abs(statZ) / Math.SQRT2)));

  const tableData: TableData = {
    columns: ["Peto-Prentice Metric", "Value", "Notes"],
    rows: [
      ["Subjects / Events", `${rows.length} / ${totalEvents}`, `G0=${n0}, G1=${n1}`],
      ["Weighted z / χ² (df=1)", `${statZ.toFixed(4)} / ${chi2.toFixed(4)}`, "KM survival weights"],
      ["p-value / Final S̃", `${pValue.toExponential(3)} / ${sHat.toFixed(3)}`, pValue < 0.05 ? "Reject H0 (early-weighted)" : "Fail to reject H0"],
    ],
  };
  return finiteOk({ ok: true, nTotal: rows.length, events: totalEvents, statZ, chi2, pValue, finalWeight: sHat, tableData });
}
