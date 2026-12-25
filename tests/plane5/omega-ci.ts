/// <reference types="node" />
// Pin tests for plane5/omega-ci (seq 181 remainder: omega-squared CIs).
//
// Population partial omega squared and partial eta squared are the same
// quantity, lambda/(lambda + N) (Steiger 2004, Eqs. 13/16; MBESS
// ci.omega2), so the noncentral-F bounds Titer already computes for
// partial eta squared (`etaCI` in src/stats/column/base.ts) are the
// partial omega bounds. The total omega value shares them only in
// one-factor designs (one-way, nested one-way); in multifactor designs
// it depends on the other effects' noncentralities and stays unbounded.
// Sample points are unchanged and unclipped (negative when F < 1).
//
// Numeric oracles are independent of R: a pure-Python noncentral-F CDF
// (Poisson mixture of regularized incomplete betas, continued-fraction
// betacf) inverted by bisection, computed during development and
// cross-checked against the repo's documented etaCI verification
// (F=15, df 1/60) and central-F tail probabilities. Bounds carry 1e-6
// absolute tolerance (R uniroot tol=1e-8 on lambda, transformed).
//
// Run: `node --import tsx tests/plane5/omega-ci.ts`
import { ok, strictEqual } from "node:assert/strict";
import { runAnalysis } from "../../src/stats";
import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { resolve, sep } from "node:path";
import { setPackageRepo, startR } from "../../src/stats/webr";
import { fileURLToPath } from "node:url";

// Nested REML needs lme4 from the bundled repo (2.20.0): serve
// webr-repo/ locally like tests/nested-reml.ts does.
{
  const repoDir = fileURLToPath(new URL("../../webr-repo", import.meta.url));
  if (existsSync(`${repoDir}/MANIFEST.json`)) {
    const server = createServer((req, res) => {
      const path = decodeURIComponent((req.url ?? "/").split("?")[0]);
      const full = resolve(repoDir, `.${path}`);
      if (!full.startsWith(repoDir + sep) || !existsSync(full)) { res.writeHead(404); res.end(); return; }
      res.writeHead(200); res.end(readFileSync(full));
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    setPackageRepo(`http://127.0.0.1:${(server.address() as { port: number }).port}`, { allowCdnFallback: false });
  }
}
await startR(fileURLToPath(new URL("../../node_modules/webr/dist/", import.meta.url)));
import { effectSizeRow, R_EFFECT_CI } from "../../src/stats/column/base";
import { evalNamedVector } from "../../src/stats/webr";
import type { TableData } from "../../src/store/types";
import type { AnalysisOutcome, AnalysisResult } from "../../src/stats/types";

const close = (actual: number | null | undefined, expected: number, what: string, tol = 1e-9) =>
  ok(
    actual != null && Math.abs(actual - expected) <= tol * Math.max(1, Math.abs(expected)),
    `${what}: got ${actual}, want ${expected}`,
  );
const closeAbs = (actual: number | null | undefined, expected: number, what: string) =>
  close(actual, expected, what, 1e-6);
const succeed = (out: AnalysisOutcome, what: string): AnalysisResult => {
  if ("error" in out) throw new Error(`${what} should run, got: ${out.error}`);
  return out;
};
const fx = (out: AnalysisResult, effect: string) => {
  const row = out.effectSizes?.find((e) => e.effect === effect);
  ok(row, `effect-size row “${effect}” present`);
  return row!;
};
const stat = (out: AnalysisResult, label: string) => out.stats.find((s) => s.label === label)?.value;

// ── 1. Pure effectSizeRow mirroring ─────────────────────────────────────
// SS 36/6/42, df 2/3 (nested fixture SS): MSE=2, adj=32, both omegas 32/44.
{
  const one = effectSizeRow("x", 36, 6, 42, 0.1, 0.9, { dfEffect: 2, dfError: 3, totalEqualsPartial: true });
  close(one.omega2, 32 / 44, "pure omega2 point");
  close(one.partialOmega2, 32 / 44, "pure partial omega2 point");
  strictEqual(one.partialOmega2Lo, 0.1, "pure partial omega lo mirrors eta bound");
  strictEqual(one.partialOmega2Hi, 0.9, "pure partial omega hi mirrors eta bound");
  strictEqual(one.omega2Lo, 0.1, "pure total omega lo mirrors in one-factor design");
  strictEqual(one.omega2Hi, 0.9, "pure total omega hi mirrors in one-factor design");

  const multi = effectSizeRow("x", 36, 6, 42, 0.1, 0.9, { dfEffect: 2, dfError: 3 });
  strictEqual(multi.partialOmega2Lo, 0.1, "multifactor partial omega lo still bounded");
  strictEqual(multi.omega2Lo, null, "multifactor total omega lo unbounded");
  strictEqual(multi.omega2Hi, null, "multifactor total omega hi unbounded");

  const noCi = effectSizeRow("Matching (subjects)", 10, null, 42, null, null);
  strictEqual(noCi.partialOmega2Lo, null, "no eta CI -> no partial omega CI");
  strictEqual(noCi.omega2Lo, null, "no eta CI -> no total omega CI");

  // Negative point stays negative (unclipped) while bounds mirror.
  const neg = effectSizeRow("Interaction", 0, 8, 47, 0, 0.37219247232390107, { dfEffect: 1, dfError: 8 });
  close(neg.partialOmega2, -1 / 9, "negative partial omega point unclipped");
  strictEqual(neg.partialOmega2Lo, 0, "negative point keeps 0 lower bound");
  console.log("ok - pure effectSizeRow omega CI mirroring");
}

// ── 2. R etaCI vs independent Python oracle (Bargmann example) ──────────
// F=11.221, df 4/50, N=55 (Venables 1975 / Steiger 2004): lambda bounds
// 16.089181017727108 / 78.27932291011217 -> omega [0.2263239045293691,
// 0.5873328375392951]; point df1(F-1)/(df1(F-1)+N) = 0.4263902215176672.
{
  const v = await evalNamedVector(`${R_EFFECT_CI};c(lo=etaCI(11.221,4,50,55)[1],hi=etaCI(11.221,4,50,55)[2])`);
  closeAbs(v.lo, 0.2263239045293691, "Bargmann omega CI lower (python oracle)");
  closeAbs(v.hi, 0.5873328375392951, "Bargmann omega CI upper (python oracle)");
  console.log("ok - etaCI lambda bounds match independent oracle");
}

// ── 3. One-way ANOVA end-to-end (total = partial) ───────────────────────
// A=[2,4,6] B=[5,7,9] C=[8,10,12]: SSB=54 SSW=24, F=6.75 on 2/6, N=9.
// Python oracle: lambda [0, 40.182132378951735] -> [0, 0.817006714335719].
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
  close(row.omega2, 0.5609756097560976, "one-way omega2 point unchanged");
  closeAbs(row.partialEta2Lo, 0, "one-way partial eta CI lower (oracle)");
  closeAbs(row.partialEta2Hi, 0.817006714335719, "one-way partial eta CI upper (oracle)");
  strictEqual(row.partialOmega2Lo, row.partialEta2Lo, "one-way partial omega lo = eta lo");
  strictEqual(row.partialOmega2Hi, row.partialEta2Hi, "one-way partial omega hi = eta hi");
  strictEqual(row.omega2Lo, row.partialEta2Lo, "one-way total omega lo = partial lo");
  strictEqual(row.omega2Hi, row.partialEta2Hi, "one-way total omega hi = partial hi");
  closeAbs(row.omega2Hi, 0.817006714335719, "one-way total omega hi (oracle)");
  console.log("ok - one-way omega CIs (total = partial)");
}

// ── 4. RM one-way: partial bounded, total not ───────────────────────────
// Subjects×(A,B,C) fixture from tests/parity2/anova-family.ts §2:
// F=1407/11 on 2/6, N=n*k=12 (assumed sphericity). Python oracle:
// lambda [48.14671014342392, 624.4679630906] -> [0.8004878409577982,
// 0.9811459481138223].
{
  const data: TableData = {
    columns: ["Title", "A", "B", "C"],
    rows: [
      [null, "1", "4", "8"],
      [null, "2", "6", "8"],
      [null, "3", "5", "9"],
      [null, "4", "7", "10"],
    ],
  };
  const out = succeed(
    await runAnalysis("rm-anova", data, { posthoc: "none", sphericity: true }),
    "RM one-way ANOVA",
  );
  const row = fx(out, "Treatment");
  close(row.partialOmega2, 0.965755793842961, "RM partial omega2 point unchanged");
  closeAbs(row.partialOmega2Lo, 0.8004878409577982, "RM partial omega CI lower (oracle)");
  closeAbs(row.partialOmega2Hi, 0.9811459481138223, "RM partial omega CI upper (oracle)");
  strictEqual(row.partialOmega2Lo, row.partialEta2Lo, "RM partial omega lo = eta lo");
  strictEqual(row.omega2Lo, null, "RM total omega lo unbounded (subject stratum in total)");
  strictEqual(row.omega2Hi, null, "RM total omega hi unbounded");
  const matching = fx(out, "Matching (subjects)");
  strictEqual(matching.partialOmega2Lo, null, "Matching row has no partial omega CI");
  strictEqual(matching.omega2Lo, null, "Matching row has no total omega CI");
  console.log("ok - RM one-way partial omega CI, total unbounded");
}

// ── 5. Two-way ordinary: partial bounded per effect, total not ─────────
// Cells (n=3) fixture from tests/parity2/anova-family.ts §3: Row F=27 on
// 1/8, N=12. Python oracle: lambda [3.8536770230599595, 69.13297648801932]
// -> [0.24307780570113768, 0.8520946658258988]. Interaction F=0.
{
  const data: TableData = {
    columns: ["Title", "A:Y1", "A:Y2", "A:Y3", "B:Y1", "B:Y2", "B:Y3"],
    rows: [
      [null, "1", "2", "3", "3", "4", "5"],
      [null, "4", "5", "6", "6", "7", "8"],
    ],
    groups: 2,
    replicates: 3,
  };
  const out = succeed(
    await runAnalysis("two-way-anova", data, { design: "ordinary", posthoc: "none", posthocTarget: "groups" }),
    "two-way ordinary ANOVA",
  );
  const row = fx(out, "Row");
  close(row.partialOmega2, 0.7222222222222222, "2way Row partial omega2 point unchanged");
  closeAbs(row.partialOmega2Lo, 0.24307780570113768, "2way Row partial omega CI lower (oracle)");
  closeAbs(row.partialOmega2Hi, 0.8520946658258988, "2way Row partial omega CI upper (oracle)");
  for (const e of out.effectSizes ?? []) {
    strictEqual(e.partialOmega2Lo, e.partialEta2Lo, `${e.effect}: partial omega lo = eta lo`);
    strictEqual(e.partialOmega2Hi, e.partialEta2Hi, `${e.effect}: partial omega hi = eta hi`);
    strictEqual(e.omega2Lo, null, `${e.effect}: total omega lo unbounded in two-way`);
    strictEqual(e.omega2Hi, null, `${e.effect}: total omega hi unbounded in two-way`);
  }
  const inter = fx(out, "Interaction");
  close(inter.partialOmega2, -0.1111111111111111, "2way Interaction partial omega2 negative unclipped");
  strictEqual(inter.partialOmega2Lo, 0, "2way Interaction partial omega CI lower 0 at F=0");
  console.log("ok - two-way partial omega CIs, total unbounded");
}

// ── 6. Nested one-way: total = partial ──────────────────────────────────
// Subcolumn-mean SS: SSB=36 SSW=6, F=9 on 2/3, N=6 means. Python oracle:
// lambda [0, 62.23004189623737] -> [0, 0.9120621967501551].
{
  const data: TableData = {
    columns: [
      "Title",
      "A:S1:R1", "A:S1:R2", "A:S2:R1", "A:S2:R2",
      "B:S1:R1", "B:S1:R2", "B:S2:R1", "B:S2:R2",
      "C:S1:R1", "C:S1:R2", "C:S2:R1", "C:S2:R2",
    ],
    rows: [
      [null, "1", "3", "3", "5", "4", "6", "6", "8", "7", "9", "9", "11"],
      [null, "1", "3", "3", "5", "4", "6", "6", "8", "7", "9", "9", "11"],
    ],
    groups: 3,
    subgroups: 2,
    replicates: 2,
  };
  const out = succeed(await runAnalysis("nested-anova", data, { posthoc: "none" }), "nested ANOVA");
  const row = fx(out, "Between groups");
  close(row.omega2, 0.7272727272727273, "nested omega2 point unchanged");
  closeAbs(row.omega2Lo, 0, "nested total omega CI lower (oracle)");
  closeAbs(row.omega2Hi, 0.9120621967501551, "nested total omega CI upper (oracle)");
  strictEqual(row.omega2Lo, row.partialOmega2Lo, "nested total omega lo = partial lo");
  strictEqual(row.omega2Hi, row.partialOmega2Hi, "nested total omega hi = partial hi");
  console.log("ok - nested omega CIs (total = partial)");
}

// ── 7. Multifactor flat rows: Dose partial omega CI ─────────────────────
// Dose×Sex balanced fixture (tests/parity2/anova-family.ts §8):
// SS_Dose=296/3 on 2 df, MSE=2 on 6 -> F=74/3, N=12. Python oracle:
// lambda [6.124673908964551, 127.00799906405322] -> [0.3379191228337221,
// 0.9136740325679349]. No total-omega CI rows exist (total unbounded).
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
  close(stat(out, "Dose partial omega squared"), 0.8402366863905325, "MF Dose partial omega point unchanged");
  closeAbs(stat(out, "Dose partial omega squared 95% CI lower"), 0.3379191228337221, "MF Dose partial omega CI lower (oracle)");
  closeAbs(stat(out, "Dose partial omega squared 95% CI upper"), 0.9136740325679349, "MF Dose partial omega CI upper (oracle)");
  strictEqual(
    stat(out, "Dose partial omega squared 95% CI lower"),
    stat(out, "Dose partial eta squared 95% CI lower"),
    "MF Dose partial omega lo = eta lo",
  );
  strictEqual(
    stat(out, "Dose omega squared 95% CI lower"),
    undefined,
    "MF total omega has no CI rows",
  );
  console.log("ok - multifactor Dose partial omega CI rows");
}

// ── 8. Welch one-way: still no effect-size table (named remainder) ──────
{
  const data: TableData = {
    columns: ["Title", "A", "B", "C"],
    rows: [
      [null, "2", "5", "8"],
      [null, "4", "7", "10"],
      [null, "6", "9", "12"],
    ],
  };
  const out = succeed(
    await runAnalysis("anova", data, { posthoc: "none", equalSd: false }),
    "Welch one-way ANOVA",
  );
  strictEqual(out.effectSizes, undefined, "Welch reports no effect-size table (no SS decomposition)");
  console.log("ok - Welch remains without an effect-size table");
}

console.log("plane5 omega-ci: all pins pass");
// The booted webR worker would otherwise keep this standalone process alive.
process.exit(0);
