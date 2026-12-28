// Shewhart Xbar-R Subgroup Control Chart with Western Electric Rule Flags (Roadmap S2-194).
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

const A2: Record<number, number> = { 2: 1.88, 3: 1.023, 4: 0.729, 5: 0.577, 6: 0.483, 7: 0.419, 8: 0.373, 9: 0.337, 10: 0.308 };
const D3: Record<number, number> = { 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0.076, 8: 0.136, 9: 0.184, 10: 0.223 };
const D4: Record<number, number> = { 2: 3.267, 3: 2.574, 4: 2.282, 5: 2.114, 6: 2.004, 7: 1.924, 8: 1.864, 9: 1.816, 10: 1.777 };

export function parseXbarRSubgroupsText(raw: string): Result<{ subgroups: number[][] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 3) return { ok: false, error: "Provide at least 3 subgroup rows." };
  const subgroups: number[][] = [];
  let expectedK = 0;
  for (let i = 0; i < lines.length; i++) {
    const toks = lines[i].split(/[,\t;\s]+/).map((s) => s.trim()).filter(Boolean);
    if (toks.length < 2 || toks.length > 10) return { ok: false, error: `Subgroup ${i + 1} must have 2–10 observations.` };
    if (expectedK === 0) expectedK = toks.length;
    else if (toks.length !== expectedK) return { ok: false, error: `Subgroup ${i + 1} has ${toks.length} values; expected ${expectedK}.` };
    const vals: number[] = [];
    for (const tok of toks) {
      const n = Number(tok);
      if (!Number.isFinite(n)) return { ok: false, error: `Subgroup ${i + 1} has invalid token "${tok}".` };
      vals.push(n);
    }
    subgroups.push(vals);
  }
  return { ok: true, subgroups };
}

export interface XbarRResult {
  kSubgroups: number;
  nPerSubgroup: number;
  xDoubleBar: number;
  rBar: number;
  xUcl: number;
  xLcl: number;
  rUcl: number;
  rLcl: number;
  outOfControlSubgroups: number[];
  westernElectricAlerts: string[];
  tableData: TableData;
}

export function computeControlChartXbarR(input: { subgroups: number[][] }): Result<XbarRResult> {
  const subgroups = input?.subgroups;
  if (!Array.isArray(subgroups) || subgroups.length < 3) return { ok: false, error: "Provide at least 3 subgroups." };
  const n = subgroups[0]?.length ?? 0;
  if (n < 2 || n > 10) return { ok: false, error: "Subgroup size must be in [2, 10]." };
  for (let i = 0; i < subgroups.length; i++) {
    if (!Array.isArray(subgroups[i]) || subgroups[i].length !== n || subgroups[i].some((v) => !Number.isFinite(v))) {
      return { ok: false, error: `Subgroup ${i + 1} must contain ${n} finite numbers.` };
    }
  }
  const means = subgroups.map((g) => g.reduce((a, b) => a + b, 0) / n);
  const ranges = subgroups.map((g) => Math.max(...g) - Math.min(...g));
  const xDoubleBar = means.reduce((a, b) => a + b, 0) / means.length;
  const rBar = ranges.reduce((a, b) => a + b, 0) / ranges.length;
  const xUcl = xDoubleBar + A2[n] * rBar;
  const xLcl = xDoubleBar - A2[n] * rBar;
  const rUcl = D4[n] * rBar;
  const rLcl = D3[n] * rBar;
  const sigmaXbar = Math.max(1e-12, (xUcl - xDoubleBar) / 3);

  const outOfControlSubgroups: number[] = [];
  const westernElectricAlerts: string[] = [];
  for (let i = 0; i < means.length; i++) {
    const oocX = means[i] > xUcl || means[i] < xLcl;
    const oocR = ranges[i] > rUcl || ranges[i] < rLcl;
    if (oocX || oocR) {
      outOfControlSubgroups.push(i + 1);
      westernElectricAlerts.push(`SG ${i + 1}: ${oocX ? "X̄ beyond 3σ" : ""}${oocX && oocR ? " & " : ""}${oocR ? "R beyond limit" : ""}`);
    }
    if (i >= 2) {
      const zWin = [means[i - 2], means[i - 1], means[i]].map((m) => (m - xDoubleBar) / sigmaXbar);
      if (zWin.filter((z) => z > 2).length >= 2 || zWin.filter((z) => z < -2).length >= 2) {
        westernElectricAlerts.push(`SG ${i + 1}: Rule 2 (2 of 3 beyond 2σ)`);
      }
    }
  }

  const tableData: TableData = {
    columns: ["Subgroup / Limit", "X̄", "R / Note"],
    rows: [
      ["Center / Limits (X̄)", xDoubleBar.toFixed(3), `[${xLcl.toFixed(3)}, ${xUcl.toFixed(3)}]`],
      ["Center / Limits (R)", rBar.toFixed(3), `[${rLcl.toFixed(3)}, ${rUcl.toFixed(3)}]`],
      ...means.map((m, i) => [`SG ${i + 1}`, m.toFixed(3), `R=${ranges[i].toFixed(3)}${outOfControlSubgroups.includes(i + 1) ? " [OOC]" : ""}`]),
    ],
  };

  return { ok: true, kSubgroups: subgroups.length, nPerSubgroup: n, xDoubleBar, rBar, xUcl, xLcl, rUcl, rLcl, outOfControlSubgroups, westernElectricAlerts, tableData };
}
