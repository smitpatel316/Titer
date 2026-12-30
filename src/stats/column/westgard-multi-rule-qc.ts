// Westgard multi-rule QC evaluator across ordered z-scores (Roadmap S2-332).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseWestgardZScoresText(raw: string): Result<{ zScores: number[] }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length < 2) {
    return { ok: false, error: "Enter at least 2 ordered QC z-scores." };
  }
  const zScores: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const n = Number(tokens[i]);
    if (!Number.isFinite(n)) {
      return { ok: false, error: `Invalid z-score "${tokens[i]}" at position ${i + 1}.` };
    }
    zScores.push(n);
  }
  return finiteOk({ ok: true, zScores });
}

export interface WestgardResult {
  n: number;
  warn12s: boolean;
  rule13s: boolean;
  rule22s: boolean;
  ruleR4s: boolean;
  rule41s: boolean;
  rule10x: boolean;
  rejected: boolean;
  triggeredRules: string[];
  tableData: TableData;
}

export function computeWestgardMultiRuleQc(input: {
  zScores: number[];
}): Result<WestgardResult> {
  const z = input?.zScores;
  if (!Array.isArray(z) || z.length < 2 || z.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "Provide at least 2 finite ordered QC z-scores." };
  }
  const n = z.length;
  const warn12s = z.some((v) => Math.abs(v) > 2);
  const rule13s = z.some((v) => Math.abs(v) > 3);
  let rule22s = false;
  let ruleR4s = false;
  for (let i = 1; i < n; i++) {
    if ((z[i] > 2 && z[i - 1] > 2) || (z[i] < -2 && z[i - 1] < -2)) rule22s = true;
    if ((z[i] > 2 && z[i - 1] < -2) || (z[i] < -2 && z[i - 1] > 2)) ruleR4s = true; // sweep196: R_4s is one value >+2s and the other <-2s, not any >4s jump (e.g. 4.5 -> 0.4)
  }
  let rule41s = false;
  for (let i = 3; i < n; i++) {
    const slice = z.slice(i - 3, i + 1);
    if (slice.every((v) => v > 1) || slice.every((v) => v < -1)) rule41s = true;
  }
  let rule10x = false;
  for (let i = 9; i < n; i++) {
    const slice = z.slice(i - 9, i + 1);
    if (slice.every((v) => v > 0) || slice.every((v) => v < 0)) rule10x = true;
  }

  const triggeredRules: string[] = [];
  if (rule13s) triggeredRules.push("1_3s");
  if (rule22s) triggeredRules.push("2_2s");
  if (ruleR4s) triggeredRules.push("R_4s");
  if (rule41s) triggeredRules.push("4_1s");
  if (rule10x) triggeredRules.push("10_x");
  const rejected = triggeredRules.length > 0;

  const tableData: TableData = {
    columns: ["Westgard QC Rule", "Status", "Type"],
    rows: [
      ["1_2s Warning", warn12s ? "FLAG" : "OK", "Warning"],
      ["1_3s / 2_2s / R_4s", `${rule13s ? "FAIL" : "OK"} / ${rule22s ? "FAIL" : "OK"} / ${ruleR4s ? "FAIL" : "OK"}`, "Rejection"],
      ["4_1s / 10_x", `${rule41s ? "FAIL" : "OK"} / ${rule10x ? "FAIL" : "OK"}`, "Shift / trend"],
      ["Overall Run Verdict", rejected ? `REJECT (${triggeredRules.join(", ")})` : "IN CONTROL", `n = ${n} QC values`],
    ],
  };

  return finiteOk({ ok: true, n, warn12s, rule13s, rule22s, ruleR4s, rule41s, rule10x, rejected, triggeredRules, tableData });
}
