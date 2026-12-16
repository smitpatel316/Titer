/// <reference types="node" />
// Pin tests for plane6/omega-total: total omega-squared CIs for
// multifactor / RM-strata / two- and three-way designs (the remainder
// #173 named: "one F cannot bound it"). Stacked on #173
// (plane5/omega-ci).
//
// Verdict of the re-derivation (proof sketch in the effectSizeRow doc
// comment, src/stats/column/base.ts — section 1 pins its presence):
// no defensible nominal 95% total-omega CI exists across these
// designs. Effect j's F bounds only its own noncentrality λ_j; the
// population total λ_j/(Σλ_k + N) (balanced orthogonal case) then has
// only the trivial identified set [0, U_j/(U_j+N)] from F_j alone. A
// Bonferroni rectangle over all effects needs balance + orthogonality
// + one error term (unrecorded, and false for the Type III multifactor
// and per-stratum RM designs Titer runs) and gives simultaneous
// coverage, not nominal 95%. So the total CI stays null by design —
// this pin proves that across the whole design matrix, including the
// three-way and two-way-RM cases #173's pin did not cover, with
// one-way as the bounded control (total = partial there).
//
// Run: `node --import tsx tests/plane6/omega-total.ts`
import { ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runAnalysis } from "../../src/stats";
import { startR } from "../../src/stats/webr";
import { fileURLToPath } from "node:url";

await startR(fileURLToPath(new URL("../../node_modules/webr/dist/", import.meta.url)));
import { effectSizeRow } from "../../src/stats/column/base";
import type { TableData } from "../../src/store/types";
import type { AnalysisOutcome, AnalysisResult } from "../../src/stats/types";

const close = (actual: number | null | undefined, expected: number, what: string) =>
  ok(actual != null && Math.abs(actual - expected) <= 1e-9 * Math.max(1, Math.abs(expected)), `${what}: got ${actual}, want ${expected}`);
const succeed = (out: AnalysisOutcome, what: string): AnalysisResult => {
  if ("error" in out) throw new Error(`${what} should run, got: ${out.error}`);
  return out;
};
const fx = (out: AnalysisResult, effect: string) => {
  const row = out.effectSizes?.find((e) => e.effect === effect);
  ok(row, `effect-size row “${effect}” present`);
  return row!;
};

// ── 1. The proof sketch is in the code (fails on the #173 base) ──────────
{
  const src = readFileSync(new URL("../../src/stats/column/base.ts", import.meta.url), "utf8");
  for (const phrase of ["trivial identified set", "Bonferroni rectangle", "Type III", "incommensurate"]) {
    ok(src.includes(phrase), `effectSizeRow comment carries the proof sketch (“${phrase}”)`);
  }
  console.log("ok - total-omega proof sketch present in effectSizeRow comment");
}

// ── 2. Pure matrix: partial always mirrors, total only when total=partial ─
{
  const multi = effectSizeRow("x", 36, 6, 42, 0.1, 0.9, { dfEffect: 2, dfError: 3 });
  strictEqual(multi.partialOmega2Lo, 0.1, "partial lo mirrors eta bound");
  strictEqual(multi.partialOmega2Hi, 0.9, "partial hi mirrors eta bound");
  strictEqual(multi.omega2Lo, null, "total lo null without totalEqualsPartial");
  strictEqual(multi.omega2Hi, null, "total hi null without totalEqualsPartial");
  ok(multi.omega2 != null, "total point still reported (only its CI is null)");

  const one = effectSizeRow("x", 36, 6, 42, 0.1, 0.9, { dfEffect: 2, dfError: 3, totalEqualsPartial: true });
  strictEqual(one.omega2Lo, 0.1, "one-factor total lo = partial lo");
  strictEqual(one.omega2Hi, 0.9, "one-factor total hi = partial hi");
  console.log("ok - pure effectSizeRow: total CI null unless total = partial");
}

// ── 3. Three-way: every effect row total-null, partial sharp ─────────────
// 2×2×2, n=2 (tests/parity2/anova-family.ts §5): SS_A=64, MSE=2, dfE=8,
// A partial omega2 = 62/82; A:B = −1/9 (negative point, unclipped).
{
  const data: TableData = {
    columns: ["Title", "A0:Y1", "A0:Y2", "A1:Y1", "A1:Y2"],
    rows: [
      [null, "3", "5", "7", "9"],
      [null, "9", "11", "13", "15"],
      [null, "5", "7", "9", "11"],
      [null, "11", "13", "15", "17"],
    ],
    groups: 2,
    replicates: 2,
    rowGroups: [
      { name: "C0", count: 2 },
      { name: "C1", count: 2 },
    ],
  };
  const out = succeed(await runAnalysis("three-way-anova", data, { posthoc: "none" }), "three-way ANOVA");
  ok((out.effectSizes?.length ?? 0) >= 7, "three-way reports its seven effect rows");
  for (const e of out.effectSizes ?? []) {
    strictEqual(e.partialOmega2Lo, e.partialEta2Lo, `${e.effect}: partial omega lo = eta lo`);
    strictEqual(e.partialOmega2Hi, e.partialEta2Hi, `${e.effect}: partial omega hi = eta hi`);
    strictEqual(e.omega2Lo, null, `${e.effect}: total omega lo null (three-way)`);
    strictEqual(e.omega2Hi, null, `${e.effect}: total omega hi null (three-way)`);
    ok(e.omega2 != null, `${e.effect}: total omega point reported`);
  }
  close(fx(out, "A — Group").partialOmega2, 62 / 82, "three-way A partial omega2 point");
  close(fx(out, "A:B").partialOmega2, -1 / 9, "three-way A:B partial omega2 negative unclipped");
  console.log("ok - three-way: partial bounded on every row, total null on every row");
}

// ── 4. Two-way repeated measures: per-stratum errors, total null ─────────
// tests/parity2/anova-family.ts §4: Group (between) partial omega2 =
// 138/324; Row (within) = 360/366 — different stratum MSEs (31/12, 1/12).
{
  const data: TableData = {
    columns: ["Title", "A:Y1", "A:Y2", "A:Y3", "B:Y1", "B:Y2", "B:Y3"],
    rows: [
      [null, "1", "2", "3", "3", "4", "5"],
      [null, "4", "5", "6", "6", "7", "9"],
    ],
    groups: 2,
    replicates: 3,
  };
  const out = succeed(
    await runAnalysis("two-way-anova", data, { design: "repeated-measures", posthoc: "none", posthocTarget: "groups" }),
    "two-way RM ANOVA",
  );
  ok((out.effectSizes?.length ?? 0) >= 3, "two-way RM reports its effect rows");
  for (const e of out.effectSizes ?? []) {
    strictEqual(e.omega2Lo, null, `${e.effect}: total omega lo null (two-way RM)`);
    strictEqual(e.omega2Hi, null, `${e.effect}: total omega hi null (two-way RM)`);
    if (e.partialEta2Lo != null) {
      strictEqual(e.partialOmega2Lo, e.partialEta2Lo, `${e.effect}: partial omega lo = eta lo (RM stratum)`);
      strictEqual(e.partialOmega2Hi, e.partialEta2Hi, `${e.effect}: partial omega hi = eta hi (RM stratum)`);
    }
  }
  close(fx(out, "Group").partialOmega2, 138 / 324, "RM Group partial omega2 (between-stratum MSE)");
  close(fx(out, "Row").partialOmega2, 360 / 366, "RM Row partial omega2 (within-stratum MSE)");
  console.log("ok - two-way RM: partial bounded per stratum, total null throughout");
}

// ── 5. Multifactor: partial CI rows exist, no total CI row for any term ──
// Dose×Sex balanced fixture (tests/parity2/anova-family.ts §8, #173 §7).
{
  const data: TableData = {
    columns: ["Title", "Y", "Dose", "Sex"],
    rows: [
      [null, "1", "lo", "F"],
      [null, "3", "lo", "F"],
      [null, "2", "lo", "M"],
      [null, "4", "lo", "M"],
      [null, "4", "mid", "F"],
      [null, "6", "mid", "F"],
      [null, "5", "mid", "M"],
      [null, "7", "mid", "M"],
      [null, "8", "hi", "F"],
      [null, "10", "hi", "F"],
      [null, "9", "hi", "M"],
      [null, "11", "hi", "M"],
    ],
  };
  const out = succeed(
    await runAnalysis("multifactor-anova", data, {
      response: "Y",
      factors: ["Dose", "Sex"],
      posthocTerm: "Dose",
      posthoc: "none",
    } as never),
    "multifactor ANOVA",
  );
  const ciLabels = out.stats.map((s) => s.label).filter((l) => /omega squared 95% CI/.test(l));
  ok(ciLabels.some((l) => l.includes("partial omega squared 95% CI")), "multifactor partial omega CI rows present");
  const totalCi = ciLabels.filter((l) => !l.includes("partial"));
  strictEqual(totalCi.length, 0, `no total omega CI rows (got: ${totalCi.join(", ")})`);
  console.log("ok - multifactor: partial omega CI rows only, no total CI row for any term");
}

// ── 6. One-way control: total = partial, bounded ─────────────────────────
{
  const data: TableData = {
    columns: ["Title", "A", "B", "C"],
    rows: [
      [null, "2", "5", "8"],
      [null, "4", "7", "10"],
      [null, "6", "9", "12"],
    ],
  };
  const out = succeed(await runAnalysis("anova", data, { posthoc: "none" }), "one-way ANOVA");
  const row = fx(out, "Between groups");
  strictEqual(row.omega2Lo, row.partialOmega2Lo, "one-way total lo = partial lo (control)");
  strictEqual(row.omega2Hi, row.partialOmega2Hi, "one-way total hi = partial hi (control)");
  ok(row.omega2Lo != null && row.omega2Hi != null, "one-way total CI bounded (control)");
  console.log("ok - one-way control: total CI bounded where total = partial");
}

console.log("plane6 omega-total: all pins pass");
// webR's worker keeps the event loop alive past the last assertion.
process.exit(0);
