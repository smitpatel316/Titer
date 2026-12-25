/// <reference types="node" />
// Pin tests for lane parity2/anova-family (L2 ANOVA family):
//   1. Omega squared + partial omega squared in every SS-based ANOVA
//      effect-size table (Hays, 1994; Lakens, 2013 — formulas in
//      src/stats/column/base.ts effectSizeRow), reported as computed,
//      negative included.
//   2. Nested one-way ANOVA effect-size table (eta² = partial η² on the
//      subcolumn means) with the usual `effectSizes` opt-out.
//   3. Kruskal–Wallis epsilon squared (Tomczak & Tomczak, 2014: H/(N−1))
//      and Friedman Kendall's W (Q/(n(k−1))).
//   4. Multifactor ANOVA: the full pooled-MSE post-hoc suite (Šídák,
//      Holm–Šídák, Fisher's LSD, Dunnett vs a control, FDR approach)
//      beside Tukey/Bonferroni; omega rows; `effectSizes` opt-out.
//   5. Assumption checks (src/stats/report/checks.ts): residual normality
//      + Brown–Forsythe equal SDs for three-way, nested (on the subcolumn
//      means) and multifactor designs, Brown–Forsythe across cells for
//      ordinary two-way, and the Geisser–Greenhouse note for RM two-way.
//
// Every numeric reference below is hand-computed from the sums of squares
// in the fixture comments (exact fractions cross-checked with Python's
// fractions module during development); the Dunnett references come from
// an independent pure-Python Gauss–Legendre/Gauss–Hermite-free 2-D
// quadrature of the multivariate-t rectangle (self-checked against the
// incomplete-beta t p-value to 1e-15), so they carry a justified 1e-6
// absolute tolerance instead of 1e-9. Everything else: 1e-9 relative.
//
// Run: `node --import tsx tests/parity2/anova-family.ts`
import { ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runAnalysis } from "../../src/stats";
import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { resolve, sep } from "node:path";
import { setPackageRepo, startR } from "../../src/stats/webr";
import { fileURLToPath } from "node:url";

// Boot webR from the local install (the eval path's default "/webr/" only
// exists in the packaged app), as tests/checks.ts does.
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
import { checksOf } from "../../src/stats/report/checks";
import { readTable } from "../../src/lib/dataset";
import { validateAnalysisParams } from "../../src/lib/project-file";
import type { TableData } from "../../src/store/types";
import type { AnalysisOutcome, AnalysisParams, AnalysisResult, AnalysisType } from "../../src/stats/types";

/** 1e-9 relative (with an absolute floor of 1e-9 near zero). */
const close = (actual: number | null | undefined, expected: number, what: string) =>
  ok(
    actual != null && Math.abs(actual - expected) <= 1e-9 * Math.max(1, Math.abs(expected)),
    `${what}: got ${actual}, want ${expected}`,
  );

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

// ── 1. One-way ANOVA omega squared ────────────────────────────────────
// A=[2,4,6] B=[5,7,9] C=[8,10,12]: SSB=54, SSW=24, SST=78, MSE=4 (dfB=2).
// eta2 = 54/78; omega2 = (54−2·4)/(78+4) = 46/82; f = √(54/24) = 1.5.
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
  close(row.eta2, 0.6923076923076923, "one-way eta2");
  close(row.partialEta2, 0.6923076923076923, "one-way partial eta2");
  close(row.cohensF, 1.5, "one-way Cohen f");
  close(row.omega2, 0.5609756097560976, "one-way omega2");
  close(row.partialOmega2, 0.5609756097560976, "one-way partial omega2");
  console.log("ok - one-way omega squared");
}

// ── 2. RM one-way omega = same under GG correction ────────────────────
// Subjects×(A,B,C): (1,4,8)(2,6,8)(3,5,9)(4,7,10).
// SSTr=469/6, SSS=131/12, SSE=11/6, MSE=(11/6)/6=11/36, dfT=2, dfE=6.
// partialEta2 = (469/6)/(469/6+11/6) = 469/480; omega2 plain with SST=545/6:
// (469/6−22/36)/(545/6+11/36); partial omega2 = (469/6−22/36)/(469/6+11/6+11/36).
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
  for (const sphericity of [true, false]) {
    const out = succeed(
      await runAnalysis("rm-anova", data, { posthoc: "none", sphericity }),
      "RM one-way ANOVA",
    );
    const row = fx(out, "Treatment");
    close(row.eta2, 0.8597616865261228, `RM eta2 (sphericity=${sphericity})`);
    close(row.partialEta2, 0.9770833333333333, `RM partial eta2 (sphericity=${sphericity})`);
    close(row.omega2, 0.8501827040194885, `RM omega2 (sphericity=${sphericity})`);
    close(row.partialOmega2, 0.965755793842961, `RM partial omega2 (sphericity=${sphericity})`);
  }
  console.log("ok - RM one-way omega squared (assumed + Geisser-Greenhouse)");
}

// ── 3. Two-way ordinary omega, negative interaction ───────────────────
// Cells (n=3): A/r1=[1,2,3] A/r2=[4,5,6] B/r1=[3,4,5] B/r2=[6,7,8].
// SS_G=12, SS_R=27, SS_I=0, SSE=8, SST=47, MSE=1, every df=1, dfE=8.
// partial omega2 Row = (27−1)/(27+8+1) = 26/36; Interaction: (0−1)/(0+8+1) = −1/9.
const twoWayData: TableData = {
  columns: ["Title", "A:Y1", "A:Y2", "A:Y3", "B:Y1", "B:Y2", "B:Y3"],
  rows: [
    [null, "1", "2", "3", "3", "4", "5"],
    [null, "4", "5", "6", "6", "7", "8"],
  ],
  groups: 2,
  replicates: 3,
};
{
  const out = succeed(
    await runAnalysis("two-way-anova", twoWayData, {
      design: "ordinary",
      posthoc: "none",
      posthocTarget: "groups",
    }),
    "two-way ordinary ANOVA",
  );
  close(fx(out, "Group").partialOmega2, 0.5238095238095238, "2way Group partial omega2");
  close(fx(out, "Group").omega2, 0.22916666666666666, "2way Group omega2");
  close(fx(out, "Row").partialOmega2, 0.7222222222222222, "2way Row partial omega2");
  close(fx(out, "Row").omega2, 0.5416666666666666, "2way Row omega2");
  close(fx(out, "Interaction").partialOmega2, -0.1111111111111111, "2way Interaction partial omega2 (negative, unclipped)");
  close(fx(out, "Interaction").omega2, -0.020833333333333332, "2way Interaction omega2 (negative, unclipped)");
  console.log("ok - two-way ordinary omega squared");
}

// ── 4. Two-way RM omega per stratum ───────────────────────────────────
// Subjects (r1,r2): A (1,4)(2,5)(3,6); B (3,6)(4,7)(5,9).
// ssG=169/12, ssE1=31/3, ssR=361/12, ssI=1/12, ssE2=1/3, SST=659/12.
// Group (e1: dfE=4, MSE=31/12): partial omega2 = (169/12−31/12)/(169/12+31/3+31/12)
//   = (138/12)/(324/12) = 138/324. Row (e2: dfE=4, MSE=1/12):
//   (361/12−1/12)/(361/12+1/3+1/12) = 360/366.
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
    await runAnalysis("two-way-anova", data, {
      design: "repeated-measures",
      posthoc: "none",
      posthocTarget: "groups",
    }),
    "two-way RM ANOVA",
  );
  close(fx(out, "Group").partialOmega2, 0.42592592592592593, "RM2 Group partial omega2");
  close(fx(out, "Group").omega2, 0.2, "RM2 Group omega2");
  close(fx(out, "Row").partialOmega2, 0.9836065573770492, "RM2 Row partial omega2");
  close(fx(out, "Row").omega2, 0.5454545454545454, "RM2 Row omega2");
  close(fx(out, "Interaction").partialOmega2, 0, "RM2 Interaction partial omega2");
  console.log("ok - two-way RM omega squared (per-stratum error terms)");
}

// ── 5. Three-way omega ────────────────────────────────────────────────
// 2×2×2, n=2, additive means 10 ±2(A) ±3(B) ±1(C), values mean∓1:
// SS_A=64, SS_B=144, SS_C=16, interactions 0, SSE=16, SST=240, MSE=2, dfE=8.
// A: partial omega2 = (64−2)/(64+16+2) = 62/82. A:B: (0−2)/(0+16+2) = −1/9.
const threeWayData: TableData = {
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
{
  const out = succeed(
    await runAnalysis("three-way-anova", threeWayData, { posthoc: "none" }),
    "three-way ANOVA",
  );
  close(fx(out, "A — Group").partialOmega2, 0.7560975609756098, "3way A partial omega2");
  close(fx(out, "A — Group").omega2, 0.256198347107438, "3way A omega2");
  close(fx(out, "B — Row").partialOmega2, 0.8765432098765432, "3way B partial omega2");
  close(fx(out, "A:B").partialOmega2, -0.1111111111111111, "3way A:B partial omega2 (negative, unclipped)");
  console.log("ok - three-way omega squared");
}

// ── 6. Nested ANOVA effect sizes ──────────────────────────────────────
// Subcolumn means: A=[2,4] B=[5,7] C=[8,10] (each from 2 replicates ±1).
// On the means: SSB=36, SSW=6, SST=42, MSE=2 (df 2, 3).
// eta2 = partial = 36/42; omega2 = partial = (36−4)/(42+2) = 32/44; f = √6.
const nestedData: TableData = {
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
{
  const out = succeed(await runAnalysis("nested-anova", nestedData, { posthoc: "none" }), "nested ANOVA");
  const row = fx(out, "Between groups");
  close(row.eta2, 0.8571428571428571, "nested eta2");
  close(row.partialEta2, 0.8571428571428571, "nested partial eta2 (= eta2, one factor)");
  close(row.cohensF, 2.4494897427831774, "nested Cohen f");
  close(row.omega2, 0.7272727272727273, "nested omega2");
  close(row.partialOmega2, 0.7272727272727273, "nested partial omega2");
  ok(
    row.partialEta2Lo != null &&
      row.partialEta2Hi != null &&
      row.eta2 != null &&
      row.partialEta2Lo <= row.eta2 &&
      row.eta2 <= row.partialEta2Hi,
    `nested partial eta2 CI brackets the estimate (got ${row.partialEta2Lo}..${row.partialEta2Hi})`,
  );
  const off = succeed(
    await runAnalysis("nested-anova", nestedData, { posthoc: "none", effectSizes: false }),
    "nested ANOVA (effectSizes off)",
  );
  strictEqual(off.effectSizes, undefined, "nested effectSizes:false omits the table");
  console.log("ok - nested ANOVA effect sizes");
}

// ── 7. Kruskal–Wallis epsilon squared + Friedman Kendall's W ──────────
// KW: A=[1,2,4] B=[3,5,6] C=[7,8,9], no ties. Rank sums 7, 14, 24.
// H = 12/(9·10)·(49/3+196/3+576/3) − 30 = 6.488888888888889; eps2 = H/8.
// Friedman: rows (1,2,3)(1,2,3)(2,1,3)(3,2,1). Rank sums 7, 7, 10.
// Q = 12/(4·3·4)·(49+49+100) − 48 = 1.5; W = Q/(4·2) = 0.1875.
{
  const kwData: TableData = {
    columns: ["Title", "A", "B", "C"],
    rows: [
      [null, "1", "3", "7"],
      [null, "2", "5", "8"],
      [null, "4", "6", "9"],
    ],
  };
  const kw = succeed(await runAnalysis("kruskal-wallis", kwData, { posthoc: "none" }), "Kruskal-Wallis");
  close(stat(kw, "Kruskal-Wallis H"), 6.488888888888889, "KW H");
  close(stat(kw, "Epsilon squared"), 0.8111111111111111, "KW epsilon squared");

  const frData: TableData = {
    columns: ["Title", "A", "B", "C"],
    rows: [
      [null, "1", "2", "3"],
      [null, "1", "2", "3"],
      [null, "2", "1", "3"],
      [null, "3", "2", "1"],
    ],
  };
  const fr = succeed(await runAnalysis("friedman", frData, { posthoc: "none" }), "Friedman");
  close(stat(fr, "Friedman statistic (Q)"), 1.5, "Friedman Q");
  close(stat(fr, "Kendall's W"), 0.1875, "Friedman Kendall W");
  console.log("ok - Kruskal-Wallis epsilon squared + Friedman Kendall's W");
}

// ── 8. Multifactor ANOVA: omega rows + full post-hoc suite ────────────
// Dose(lo/mid/hi) × Sex(F/M), n=2: cell values mean∓1 around
// loF=2 loM=3 midF=5 midM=6 hiF=9 hiM=10. Balanced, so Type III = ordinary SS:
// SS_Dose=296/3, SS_Sex=3, SS_Dose:Sex=0, SSE=12, SST=341/3, MSE=2, dfE=6.
// Dose means 2.5/5.5/9.5 (n=4): diffs −3,−7,−4, SE=√(2·(1/4+1/4))=1 → |t|=3,7,4.
// Raw two-sided t(6) p: t3=0.024008196755731, t7=0.000423483252432,
// t4=0.007118977963748 (independent incomplete-beta computation).
// Bonferroni ×3; Šídák 1−(1−p)³; Holm–Šídák step-down (×3,×2,×1 by rank);
// BH step-up; BY with c(3)=11/6. Dunnett (df=6, ρ=½, l=√½): independent
// 2-D quadrature — 1e-6 tolerance justified there.
const multifactorData: TableData = {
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
const mfParams = (extra: Record<string, unknown>) => ({
  response: "Y",
  factors: ["Dose", "Sex"],
  posthocTerm: "Dose",
  ...extra,
});
const mfP = (out: AnalysisResult, g1: string, g2: string) => {
  const row = out.comparisons?.find((c) => c.group1 === g1 && c.group2 === g2);
  ok(row, `multifactor comparison ${g1} vs ${g2} present`);
  return row!.p;
};
{
  const base = succeed(
    await runAnalysis("multifactor-anova", multifactorData, mfParams({ posthoc: "none" }) as never),
    "multifactor ANOVA",
  );
  // Dose omega: (296/3 − 2·2)/(341/3 + 2) = (284/3)/(347/3) = 284/347.
  close(stat(base, "Dose omega squared"), 0.8184438040345822, "MF Dose omega squared");
  close(stat(base, "Dose partial omega squared"), 0.8402366863905325, "MF Dose partial omega squared");
  close(stat(base, "Dose:Sex partial omega squared"), -0.2857142857142857, "MF Dose:Sex partial omega squared (negative, unclipped)");

  // Sweep 128: omega must be scale-invariant. The runner scales the
  // response at extreme magnitudes and keeps scaled SS copies; omega
  // once mixed those with the raw (×sc², or NA) MSE/SST, so Y×1e120 and
  // Y×1e-120 must give exactly the unscaled values above (284/347 etc.).
  for (const factor of [1e120, 1e-120]) {
    const scaled: TableData = {
      columns: multifactorData.columns,
      rows: multifactorData.rows.map((r) => [r[0], String(Number(r[1]) * factor), r[2], r[3]]),
    };
    const out = succeed(
      await runAnalysis("multifactor-anova", scaled, mfParams({ posthoc: "none" }) as never),
      `multifactor ANOVA (Y×${factor})`,
    );
    close(stat(out, "Dose omega squared"), 0.8184438040345822, `MF Dose omega squared at Y×${factor}`);
    close(stat(out, "Dose partial omega squared"), 0.8402366863905325, `MF Dose partial omega squared at Y×${factor}`);
    close(stat(out, "Dose:Sex partial omega squared"), -0.2857142857142857, `MF Dose:Sex partial omega squared at Y×${factor}`);
  }
  const off = succeed(
    await runAnalysis(
      "multifactor-anova",
      multifactorData,
      mfParams({ posthoc: "none", effectSizes: false }) as never,
    ),
    "multifactor ANOVA (effectSizes off)",
  );
  strictEqual(stat(off, "Dose omega squared"), undefined, "MF effectSizes:false drops the omega rows");
  strictEqual(stat(off, "Dose eta squared"), undefined, "MF effectSizes:false drops the eta rows");
  ok(stat(off, "Dose F") != null, "MF effectSizes:false keeps the F table");

  // Fisher's LSD = the raw pooled-t p (the new methods' common input).
  const lsd = succeed(
    await runAnalysis("multifactor-anova", multifactorData, mfParams({ posthoc: "lsd" }) as never),
    "MF LSD",
  );
  close(mfP(lsd, "lo", "mid"), 0.024008196755731, "MF LSD lo-mid");
  close(mfP(lsd, "lo", "hi"), 0.000423483252432, "MF LSD lo-hi");
  close(mfP(lsd, "mid", "hi"), 0.007118977963748, "MF LSD mid-hi");

  // Bonferroni (pre-existing method — regression pin, also passes on base).
  const bonf = succeed(
    await runAnalysis("multifactor-anova", multifactorData, mfParams({ posthoc: "bonferroni" }) as never),
    "MF Bonferroni",
  );
  close(mfP(bonf, "lo", "mid"), 0.07202459026719277, "MF Bonferroni lo-mid");
  close(mfP(bonf, "lo", "hi"), 0.0012704497572947778, "MF Bonferroni lo-hi");
  close(mfP(bonf, "mid", "hi"), 0.02135693389124428, "MF Bonferroni mid-hi");

  const sidak = succeed(
    await runAnalysis("multifactor-anova", multifactorData, mfParams({ posthoc: "sidak" }) as never),
    "MF Šídák",
  );
  close(mfP(sidak, "lo", "mid"), 0.07030924790163906, "MF Šídák lo-mid");
  close(mfP(sidak, "lo", "hi"), 0.0012699118190461212, "MF Šídák lo-hi");
  close(mfP(sidak, "mid", "hi"), 0.021205255138214918, "MF Šídák mid-hi");

  const holm = succeed(
    await runAnalysis("multifactor-anova", multifactorData, mfParams({ posthoc: "holm-sidak" }) as never),
    "MF Holm–Šídák",
  );
  close(mfP(holm, "lo", "hi"), 0.0012699118190461212, "MF Holm–Šídák lo-hi (rank 1: ×3 Šídák)");
  close(mfP(holm, "mid", "hi"), 0.014187276080247724, "MF Holm–Šídák mid-hi (rank 2: ×2 Šídák)");
  close(mfP(holm, "lo", "mid"), 0.02400819675573096, "MF Holm–Šídák lo-mid (rank 3: raw)");

  // Dunnett vs lo: pairs (mid,lo) t=3, (hi,lo) t=7.
  const dun = succeed(
    await runAnalysis(
      "multifactor-anova",
      multifactorData,
      mfParams({ posthoc: "dunnett", control: "lo" }) as never,
    ),
    "MF Dunnett",
  );
  ok(Math.abs(mfP(dun, "mid", "lo")! - 0.041977587741288) < 1e-6, `MF Dunnett mid-lo: got ${mfP(dun, "mid", "lo")}`);
  ok(Math.abs(mfP(dun, "hi", "lo")! - 0.000766501982569) < 1e-6, `MF Dunnett hi-lo: got ${mfP(dun, "hi", "lo")}`);
  const dunBad = await runAnalysis(
    "multifactor-anova",
    multifactorData,
    mfParams({ posthoc: "dunnett", control: "placebo" }) as never,
  );
  ok("error" in dunBad && /not one of the term's means/.test(dunBad.error), `MF Dunnett bad control refuses (got ${JSON.stringify(dunBad)})`);

  const bh = succeed(
    await runAnalysis(
      "multifactor-anova",
      multifactorData,
      mfParams({ posthoc: "fdr", fdrMethod: "bh", fdrQ: 5 }) as never,
    ),
    "MF FDR BH",
  );
  close(mfP(bh, "lo", "hi"), 0.0012704497572947778, "MF BH lo-hi");
  close(mfP(bh, "mid", "hi"), 0.01067846694562214, "MF BH mid-hi");
  close(mfP(bh, "lo", "mid"), 0.02400819675573092, "MF BH lo-mid");

  const by = succeed(
    await runAnalysis(
      "multifactor-anova",
      multifactorData,
      mfParams({ posthoc: "fdr", fdrMethod: "by", fdrQ: 5 }) as never,
    ),
    "MF FDR BY",
  );
  close(mfP(by, "lo", "hi"), 0.002329157888373759, "MF BY lo-hi");
  close(mfP(by, "lo", "mid"), 0.04401502738550669, "MF BY lo-mid");

  // Games–Howell joined the multifactor suite in 2.4.0 (seq 181
  // partials completion): it runs and reports pairwise comparisons.
  const gh = succeed(
    await runAnalysis(
      "multifactor-anova",
      multifactorData,
      mfParams({ posthoc: "games-howell" }) as never,
    ),
    "MF Games-Howell",
  );
  ok(Number.isFinite(mfP(gh, "lo", "hi")), "MF Games-Howell lo-hi p is finite");
  console.log("ok - multifactor omega rows + post-hoc suite (LSD/Bonferroni/Šídák/Holm–Šídák/Dunnett/FDR/Games-Howell)");

  // Sweep 129 siblings: the same Welch-df overflow/underflow in the
  // three-way, two-way (values path) and one-way Games-Howell formulas.
  // P is scale-invariant, so scaled runs read the unscaled P values.
  // (One-way scales its setup past 1e100, so its unguarded window is
  // ×1e90 / ×1e-90; the grouped paths rescue only when the raw MSE is
  // unrepresentable, so ×1e120 / ×1e-120 reach the df unscaled.)
  const ghPs = async (type: AnalysisType, data: TableData, params: Record<string, unknown>, what: string) => {
    const out = succeed(await runAnalysis(type, data, params as never), what);
    ok(
      !!out.comparisons?.length && out.comparisons.every((c) => c.p != null && Number.isFinite(c.p)),
      `${what}: every Games-Howell P finite: ${JSON.stringify(out.comparisons)}`,
    );
    return out.comparisons!.map((c) => c.p!);
  };
  const scaledRows = (data: TableData, factor: number): TableData => ({
    ...data,
    rows: data.rows.map((r) => r.map((c, i) => (i === 0 || c == null ? c : String(Number(c) * factor)))),
  });
  for (const [type, data, params, factors] of [
    ["three-way-anova", threeWayData, { posthoc: "games-howell", posthocTerm: "A" }, [1e120, 1e-120]],
    [
      "two-way-anova",
      twoWayData,
      { design: "ordinary", posthoc: "games-howell", posthocTarget: "groups" },
      [1e120, 1e-120],
    ],
    [
      "anova",
      {
        columns: ["Title", "A", "B", "C"],
        rows: [
          [null, "1", "2", "10"],
          [null, "2", "3", "12"],
          [null, "3", "4", "11"],
          [null, "4", "9", "13"],
        ],
      } as TableData,
      { posthoc: "games-howell", equalSd: false },
      [1e90, 1e-90],
    ],
  ] as const) {
    const basePs = await ghPs(type, data, params, `${type} GH unscaled`);
    for (const factor of factors) {
      const ps = await ghPs(type, scaledRows(data, factor), params, `${type} GH ×${factor}`);
      ok(
        ps.length === basePs.length && ps.every((p, i) => Math.abs(p - basePs[i]) < 1e-6),
        `${type} GH P scale-invariant at ×${factor}: ${ps} vs ${basePs}`,
      );
    }
  }
  // The two-way summarized-cells GH site carries the same ratio form
  // (its fixture needs a summary table; pin the formula shape).
  const twoWaySrc = readFileSync("src/stats/grouped/two-way-anova.ts", "utf8");
  ok(
    !twoWaySrc.includes("(va+vb)^2/(va^2") &&
      twoWaySrc.split("r<-va/(va+vb);w<-1/(r^2/").length === 3,
    "two-way GH Welch df is the ratio form at both sites",
  );
  console.log("ok - sweep129 Games-Howell Welch df scale-invariant (multifactor siblings)");
}

// ── 9. Assumption diagnostics (checks.ts) ─────────────────────────────
{
  const runChecks = async (
    type: AnalysisType,
    data: TableData,
    params: AnalysisParams,
    rowGroups?: TableData["rowGroups"],
  ) => {
    const out = succeed(await runAnalysis(type, data, params), `${type} (diagnostics)`);
    return checksOf(type, params, readTable(data).columns, out, rowGroups);
  };

  // Three-way: residual normality + Brown–Forsythe across the 8 cells.
  // (n=3 per cell here: at n=2 every Brown–Forsythe deviation in a cell is
  // the same number, so the test is degenerate and rightly absent.)
  const threeWayDiag: TableData = {
    columns: ["Title", "A0:Y1", "A0:Y2", "A0:Y3", "A1:Y1", "A1:Y2", "A1:Y3"],
    rows: [
      [null, "3", "5", "6", "7", "9", "10"],
      [null, "9", "11", "12", "13", "15", "16"],
      [null, "5", "7", "8", "9", "11", "12"],
      [null, "11", "13", "14", "15", "17", "18"],
    ],
    groups: 2,
    replicates: 3,
    rowGroups: threeWayData.rowGroups,
  };
  const tw = await runChecks("three-way-anova", threeWayDiag, { posthoc: "none" } as never, threeWayDiag.rowGroups);
  ok(tw.some((c) => /Normality of the residuals/.test(c.text)), `three-way residual normality check present: ${JSON.stringify(tw)}`);
  ok(tw.some((c) => /Equal SDs across cells \(Brown-Forsythe/.test(c.text)), `three-way Brown-Forsythe check present: ${JSON.stringify(tw)}`);

  // Nested: normality of each group's subcolumn means + their SDs across groups.
  const nestedDiagData: TableData = {
    columns: [
      "Title",
      "A:S1:R1", "A:S2:R1", "A:S3:R1",
      "B:S1:R1", "B:S2:R1", "B:S3:R1",
      "C:S1:R1", "C:S2:R1", "C:S3:R1",
    ],
    rows: [[null, "1", "2", "4", "4", "6", "9", "8", "11", "15"]],
    groups: 3,
    subgroups: 3,
    replicates: 1,
  };
  const nc = await runChecks("nested-anova", nestedDiagData, { posthoc: "none" } as never);
  ok(nc.some((c) => /Normality of each group's subcolumn means/.test(c.text)), `nested subcolumn-means normality check present: ${JSON.stringify(nc)}`);
  ok(nc.some((c) => /Equal SDs of the subcolumn means across groups \(Brown-Forsythe/.test(c.text)), `nested Brown-Forsythe check present: ${JSON.stringify(nc)}`);

  // Multifactor: residual normality + Brown–Forsythe across the full cells.
  const multifactorDiag: TableData = {
    columns: ["Title", "Y", "Dose", "Sex"],
    rows: [
      [null, "1", "lo", "F"], [null, "3", "lo", "F"], [null, "4", "lo", "F"],
      [null, "2", "lo", "M"], [null, "4", "lo", "M"], [null, "5", "lo", "M"],
      [null, "4", "mid", "F"], [null, "6", "mid", "F"], [null, "7", "mid", "F"],
      [null, "5", "mid", "M"], [null, "7", "mid", "M"], [null, "8", "mid", "M"],
      [null, "8", "hi", "F"], [null, "10", "hi", "F"], [null, "11", "hi", "F"],
      [null, "9", "hi", "M"], [null, "11", "hi", "M"], [null, "12", "hi", "M"],
    ],
  };
  const mc = await runChecks(
    "multifactor-anova",
    multifactorDiag,
    mfParams({ posthoc: "none" }) as never,
  );
  ok(mc.some((c) => /Normality of the residuals/.test(c.text)), `multifactor residual normality check present: ${JSON.stringify(mc)}`);
  ok(mc.some((c) => /Equal SDs across cells \(Brown-Forsythe/.test(c.text)), `multifactor Brown-Forsythe check present: ${JSON.stringify(mc)}`);

  // Sweep 129: case-variant factor spellings pool in the diagnostics as
  // they do in the runner — split pseudo-cells (2 + 1) once flipped
  // Brown-Forsythe to "not tested" and centred residuals on split means.
  // The pooled checks read exactly as the single-spelling table's.
  const multifactorVariant: TableData = {
    columns: multifactorDiag.columns,
    rows: multifactorDiag.rows.map((r, i) =>
      i % 3 === 1 ? [r[0], r[1], r[2], String(r[3]).toLowerCase()] : r,
    ),
  };
  const mcVar = await runChecks(
    "multifactor-anova",
    multifactorVariant,
    mfParams({ posthoc: "none" }) as never,
  );
  ok(
    JSON.stringify(mcVar) === JSON.stringify(mc),
    `multifactor checks pool case-variant cells: ${JSON.stringify(mcVar)} vs ${JSON.stringify(mc)}`,
  );

  // Ordinary two-way: a wild cell makes a check fail (not silently pass).
  const skewed: TableData = {
    columns: ["Title", "A:Y1", "A:Y2", "A:Y3", "B:Y1", "B:Y2", "B:Y3"],
    rows: [
      [null, "1", "2", "100", "3", "4", "5"],
      [null, "4", "5", "6", "6", "7", "8"],
    ],
    groups: 2,
    replicates: 3,
  };
  const sc = await runChecks(
    "two-way-anova",
    skewed,
    { design: "ordinary", posthoc: "none", posthocTarget: "groups" } as never,
  );
  ok(sc.some((c) => !c.ok), `two-way skewed data fails a check: ${JSON.stringify(sc)}`);
  ok(sc.some((c) => /Brown-Forsythe/.test(c.text)), `two-way Brown-Forsythe check present: ${JSON.stringify(sc)}`);

  // RM two-way with sphericity not assumed: the epsilon check is stated.
  const rc = await runChecks(
    "two-way-anova",
    {
      columns: ["Title", "A:Y1", "A:Y2", "A:Y3", "B:Y1", "B:Y2", "B:Y3"],
      rows: [
        [null, "1", "2", "3", "3", "4", "5"],
        [null, "4", "5", "6", "6", "7", "9"],
      ],
      groups: 2,
      replicates: 3,
    },
    { design: "repeated-measures", posthoc: "none", posthocTarget: "groups", sphericity: false } as never,
  );
  ok(rc.some((c) => /Geisser-Greenhouse epsilon/.test(c.text)), `RM two-way GG check present: ${JSON.stringify(rc)}`);

  // Sweep 128: Brown–Forsythe is degenerate at 2 values per cell/group
  // (both deviations from the median are |a−b|/2, within-cell SS = 0, so
  // F = ∞ / P = 0 whenever spreads differ at all). Every site below has
  // 2 per cell/group with deliberately differing spreads — the old code
  // reported a false "SDs may differ" failure on each; now the check
  // must say "not tested" (one-way: Bartlett's still runs, BF omitted).
  // The n=3 fixtures above still report Brown–Forsythe.
  const bfNotTested = (cs: { ok: boolean; text: string }[], what: string) => {
    ok(
      cs.some((c) => c.ok && /Equal SDs .*not tested/.test(c.text) && /Brown-Forsythe/.test(c.text)),
      `${what}: Brown-Forsythe not tested at n=2: ${JSON.stringify(cs)}`,
    );
    ok(
      !cs.some((c) => !c.ok && /Brown-Forsythe/.test(c.text)),
      `${what}: no Brown-Forsythe failure at n=2: ${JSON.stringify(cs)}`,
    );
  };

  // Two-way ordinary, 2 replicates/cell, cell spreads 1 vs 10.
  bfNotTested(
    await runChecks(
      "two-way-anova",
      {
        columns: ["Title", "A:Y1", "A:Y2", "B:Y1", "B:Y2"],
        rows: [
          [null, "0", "2", "0", "20"],
          [null, "10", "12", "10", "30"],
        ],
        groups: 2,
        replicates: 2,
      },
      { design: "ordinary", posthoc: "none", posthocTarget: "groups" } as never,
    ),
    "two-way n=2",
  );

  // Three-way, 2 replicates/cell, cell half-ranges 1/4/2 differing.
  bfNotTested(
    await runChecks(
      "three-way-anova",
      {
        columns: ["Title", "A0:Y1", "A0:Y2", "A1:Y1", "A1:Y2"],
        rows: [
          [null, "0", "2", "0", "8"],
          [null, "10", "12", "10", "18"],
          [null, "20", "24", "20", "28"],
          [null, "30", "34", "30", "38"],
        ],
        groups: 2,
        replicates: 2,
        rowGroups: threeWayData.rowGroups,
      },
      { posthoc: "none" } as never,
      threeWayData.rowGroups,
    ),
    "three-way n=2",
  );

  // Nested, 2 subcolumn means/group with differing spreads
  // (means A=[2,4], B=[5,11], C=[8,20], replicates ±1).
  bfNotTested(
    await runChecks(
      "nested-anova",
      {
        columns: [
          "Title",
          "A:S1:R1", "A:S1:R2", "A:S2:R1", "A:S2:R2",
          "B:S1:R1", "B:S1:R2", "B:S2:R1", "B:S2:R2",
          "C:S1:R1", "C:S1:R2", "C:S2:R1", "C:S2:R2",
        ],
        rows: [
          [null, "1", "3", "3", "5", "4", "6", "10", "12", "7", "9", "19", "21"],
          [null, "1", "3", "3", "5", "4", "6", "10", "12", "7", "9", "19", "21"],
        ],
        groups: 3,
        subgroups: 2,
        replicates: 2,
      },
      { posthoc: "none" } as never,
    ),
    "nested n=2",
  );

  // Multifactor, 2/cell, cell half-ranges 1 vs 3 vs 4 (cell means as §8).
  bfNotTested(
    await runChecks(
      "multifactor-anova",
      {
        columns: ["Title", "Y", "Dose", "Sex"],
        rows: [
          [null, "1", "lo", "F"], [null, "3", "lo", "F"],
          [null, "0", "lo", "M"], [null, "6", "lo", "M"],
          [null, "4", "mid", "F"], [null, "6", "mid", "F"],
          [null, "2", "mid", "M"], [null, "10", "mid", "M"],
          [null, "8", "hi", "F"], [null, "10", "hi", "F"],
          [null, "6", "hi", "M"], [null, "14", "hi", "M"],
        ],
      },
      mfParams({ posthoc: "none" }) as never,
    ),
    "multifactor n=2",
  );

  // One-way (pre-existing site, same degeneracy): A=[0,2] B=[0,8] C=[0,4].
  // Bartlett's may say what it likes; Brown-Forsythe must be omitted and
  // the omission stated, never a P = 0 failure.
  const ow = await runChecks(
    "anova",
    {
      columns: ["Title", "A", "B", "C"],
      rows: [
        [null, "0", "0", "0"],
        [null, "2", "8", "4"],
      ],
    },
    { posthoc: "none" } as never,
  );
  ok(
    ow.some((c) => /Brown-Forsythe needs at least 3 values in every group/.test(c.text)),
    `one-way n=2: Brown-Forsythe omission stated: ${JSON.stringify(ow)}`,
  );
  ok(
    !ow.some((c) => /Brown-Forsythe P/.test(c.text)),
    `one-way n=2: no Brown-Forsythe P value: ${JSON.stringify(ow)}`,
  );
  console.log("ok - assumption diagnostics (three-way / nested / multifactor / two-way RM + ordinary BF; BF not tested at n=2, sweep 128)");
}

// ── 10. Registries: params validate, MCP schema carries the new keys ──
{
  strictEqual(
    validateAnalysisParams("multifactor-anova", {
      response: "Y",
      factors: ["Dose"],
      posthoc: "dunnett",
      posthocTerm: "Dose",
      control: "lo",
    }).errors.length,
    0,
    "multifactor dunnett params validate",
  );
  strictEqual(
    validateAnalysisParams("multifactor-anova", {
      response: "Y",
      factors: ["Dose"],
      posthoc: "fdr",
      fdrMethod: "by",
      fdrQ: 5,
      effectSizes: false,
    }).errors.length,
    0,
    "multifactor fdr + effectSizes params validate",
  );
  strictEqual(
    validateAnalysisParams("multifactor-anova", {
      response: "Y",
      factors: ["Dose"],
      posthoc: "games-howell",
    }).errors.length,
    0,
    "multifactor games-howell params validate (seq 181)",
  );
  strictEqual(
    validateAnalysisParams("nested-anova", { posthoc: "none", effectSizes: false }).errors.length,
    0,
    "nested effectSizes param validates",
  );
  const schema = JSON.parse(readFileSync("src-tauri/src/analysis-params-schema.json", "utf8")) as Record<
    string,
    { params: { name: string; enum?: string[] }[] }
  >;
  const mfPosthoc = schema["multifactor-anova"].params.find((p) => p.name === "posthoc")?.enum ?? [];
  for (const m of ["sidak", "holm-sidak", "lsd", "dunnett", "fdr", "games-howell"])
    ok(mfPosthoc.includes(m), `MCP schema multifactor posthoc enum carries ${m}: ${mfPosthoc.join(",")}`);
  const mfNames = schema["multifactor-anova"].params.map((p) => p.name);
  for (const n of ["control", "fdrMethod", "fdrQ", "effectSizes"])
    ok(mfNames.includes(n), `MCP schema multifactor params carry ${n}`);
  const nestedNames = schema["nested-anova"].params.map((p) => p.name);
  ok(nestedNames.includes("effectSizes"), "MCP schema nested-anova params carry effectSizes");
  console.log("ok - param validation + MCP schema registry");
}

console.log("parity2/anova-family: all pins passed");
// The booted webR worker would otherwise keep this standalone process alive.
process.exit(0);
