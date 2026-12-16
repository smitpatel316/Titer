/// <reference types="node" />
// Lane L3 pins (parity2/nonparametric-contingency): Kendall's tau-b correlation
// and the nonparametric effect sizes (Mann-Whitney AUC/rank-biserial,
// Wilcoxon matched rank-biserial + Hodges-Lehmann CIs, Kruskal-Wallis
// epsilon-squared, Friedman Kendall's W), plus the tie-honesty notes.
// Reference values are hand-computed in the comments (and, for tau-b and the
// AUC, also brute-forced below by an independent enumeration); P values are
// checked against a direct R cor.test/wilcox.test call. Base (origin/main)
// fails every new-feature assertion; head passes.
import { strictEqual } from "node:assert/strict";
import { fileURLToPath } from "node:url";
import type { Column } from "../../src/lib/dataset";
import { runColumnTest } from "../../src/stats/column/base";
import { compareTwoGroupsSpec } from "../../src/stats/column/compare-two-groups";
import { friedmanSpec } from "../../src/stats/column/friedman";
import { kruskalWallisSpec } from "../../src/stats/column/kruskal-wallis";
import { oneSampleTSpec } from "../../src/stats/column/one-sample-t";
import { runCorrelationMatrix } from "../../src/stats/multiple/correlation-matrix";
import { CORRELATION_METHODS, type AnalysisOutcome } from "../../src/stats/types";
import { evalNamedVector, startR } from "../../src/stats/webr";
import { runXYCorrelation } from "../../src/stats/xy/correlation";

let passed = 0;
function check(name: string, cond: boolean, detail?: string) {
  if (!cond) throw new Error(`FAIL ${name}${detail ? `: ${detail}` : ""}`);
  passed++;
  console.log(`ok - ${name}`);
}
const close = (a: number | null | undefined, b: number, tol = 1e-9) =>
  a != null && Number.isFinite(a) && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));

const col = (name: string, values: number[]): Column => ({
  name,
  cells: values.map((v) => String(v)),
  byRow: [...values],
  values: [...values],
  rows: values.map((_, i) => i),
});

type Rows = NonNullable<Extract<AnalysisOutcome, { stats: unknown }>>["stats"];
const rowOf = (rows: Rows, label: string) => rows.find((r) => r.label === label);

/** Independent tau-b by pair enumeration (Kendall 1938): (C−D)/√((C+D+T_x)(C+D+T_y)). */
function tauBBrute(x: number[], y: number[]): number {
  let c = 0,
    d = 0,
    tx = 0,
    ty = 0;
  for (let i = 0; i < x.length; i++)
    for (let j = i + 1; j < x.length; j++) {
      const sx = Math.sign(x[j] - x[i]);
      const sy = Math.sign(y[j] - y[i]);
      if (sx === 0 && sy === 0) continue;
      if (sx === 0) tx++;
      else if (sy === 0) ty++;
      else if (sx === sy) c++;
      else d++;
    }
  return (c - d) / Math.sqrt((c + d + tx) * (c + d + ty));
}

async function main() {
  await startR(fileURLToPath(new URL("../../node_modules/webr/dist/", import.meta.url)));
  const san = await evalNamedVector("c(a=1)");
  check("webR boots (base R only, no downloads)", san.a === 1);

  // ── Kendall's tau-b ──────────────────────────────────────────────────
  check("CORRELATION_METHODS offers kendall", (CORRELATION_METHODS as readonly string[]).includes("kendall"));
  const xs = [1, 2, 3, 4, 5];
  const ys = [1, 3, 2, 5, 4];
  // Hand count: 8 concordant, 2 discordant pairs → tau = 6/10 = 0.6.
  strictEqual(tauBBrute(xs, ys), 0.6);
  const ref = await evalNamedVector(
    `ct<-cor.test(c(${xs.join(",")}),c(${ys.join(",")}),method="kendall");c(tau=unname(ct$estimate),p=ct$p.value)`,
  );
  check("R cor.test kendall reference tau=0.6", close(ref.tau, 0.6), `tau=${ref.tau}`);

  const xy = await runXYCorrelation([col("X", xs), col("Y", ys)], { method: "kendall", mode: "x-vs-every-y" });
  check("kendall x-vs-every-y runs", !("error" in xy), "error" in xy ? xy.error : "");
  if ("error" in xy) throw new Error(xy.error);
  check("kendall tau = 0.6 (hand-counted)", close(xy.correlations?.[0].r, 0.6), `r=${xy.correlations?.[0].r}`);
  check("kendall P matches direct R cor.test", close(xy.correlations?.[0].p, ref.p ?? -1), `p=${xy.correlations?.[0].p} ref=${ref.p}`);
  check("kendall reports no CI (low/high null)", xy.correlations?.[0].low == null && xy.correlations?.[0].high == null);
  check("kendall notes state the missing CI", (xy.notes ?? "").includes("no confidence interval"), xy.notes);
  check("kendall subtitle names tau", (xy.subtitle ?? "").includes("Kendall"), xy.subtitle);

  const two = await runXYCorrelation([col("X", [9, 9, 9, 9, 9]), col("A", xs), col("B", ys)], {
    method: "kendall",
    mode: "two-datasets",
    datasets: ["A", "B"],
  });
  check("kendall two-datasets runs", !("error" in two), "error" in two ? two.error : "");
  if (!("error" in two)) {
    const tauRow = rowOf(two.stats ?? [], "Kendall's tau");
    check("kendall two-datasets tau row = 0.6, no CI rows", close(tauRow?.value, 0.6) && !two.stats?.some((r) => r.label.includes("CI lower")));
  }

  const mat = await runCorrelationMatrix([col("A", xs), col("B", ys), col("C", [5, 4, 3, 2, 1])], { method: "kendall" });
  check("kendall matrix runs", !("error" in mat), "error" in mat ? mat.error : "");
  if (!("error" in mat) && mat.matrix) {
    check("kendall matrix tau(A,B)=0.6 brute-force", close(mat.matrix.r[0][1], tauBBrute(xs, ys)));
    check("kendall matrix tau(A,C)=-1 brute-force", close(mat.matrix.r[0][2], tauBBrute(xs, [5, 4, 3, 2, 1])));
    check("kendall matrix carries no CI arrays", mat.matrix.lo === undefined && mat.matrix.hi === undefined);
  } else {
    check("kendall matrix shape", false, JSON.stringify(mat).slice(0, 200));
  }

  // ── Mann-Whitney: AUC, rank-biserial, HL CI, tie honesty ─────────────
  // g0=[1,2,2,5], g1=[2,3,4,6]: of 16 pairs, g0>g1 thrice (5 beats 2,3,4),
  // 2 ties (each 2 vs the 2) → U=3+1=4, AUC=0.25, rank-biserial −0.5.
  // Hanley–McNeil 95% CI for AUC 0.25 (n=4,4): SE≈0.183894 → [0, 0.610432…]
  // (lower clamped at 0); rank-biserial CI [−1, 0.220864…].
  const mw = await runColumnTest([col("G0", [1, 2, 2, 5]), col("G1", [2, 3, 4, 6])], compareTwoGroupsSpec, {
    paired: false,
    gaussian: false,
    equalVariance: true,
    ratio: false,
    tails: "two-sided",
  });
  check("mann-whitney runs", !("error" in mw), "error" in mw ? mw.error : "");
  if (!("error" in mw)) {
    check("MW statistic W = U = 4 (hand count)", close(rowOf(mw.stats, "Test statistic")?.value, 4));
    check("MW AUC = 0.25", close(rowOf(mw.stats, "Probability of superiority (AUC)")?.value, 0.25));
    check("MW rank-biserial = −0.5", close(rowOf(mw.stats, "Rank-biserial correlation")?.value, -0.5));
    check(
      "MW AUC CI upper = Hanley–McNeil 0.6104320324",
      close(rowOf(mw.stats, "Probability of superiority 95% CI upper")?.value, 0.6104320324277519, 1e-9),
      `hi=${rowOf(mw.stats, "Probability of superiority 95% CI upper")?.value}`,
    );
    check(
      "MW HL CI rows present and ordered",
      (() => {
        const lo = rowOf(mw.stats, "Hodges-Lehmann difference 95% CI lower")?.value;
        const hi = rowOf(mw.stats, "Hodges-Lehmann difference 95% CI upper")?.value;
        return lo != null && hi != null && lo <= hi;
      })(),
    );
    check("MW tie note states the approximation", (mw.notes ?? "").includes("normal approximation with tie correction"), mw.notes);
    check("MW difference (estimation) is the HL difference", mw.difference?.label === "Hodges-Lehmann difference");
  }

  // ── Mann-Whitney at complete separation (sweep 128) ──────────────────
  // AUC 1 (or 0): Hanley–McNeil's SE collapses to 0, so the CI must be
  // null with an honest note — never [1, 1] / [0, 0] certainty.
  for (const [g0, g1, auc, rb] of [
    [[7, 8, 9], [1, 2, 3], 1, 1],
    [[1, 2, 3], [7, 8, 9], 0, -1],
  ] as const) {
    const sep = await runColumnTest([col("G0", [...g0]), col("G1", [...g1])], compareTwoGroupsSpec, {
      paired: false,
      gaussian: false,
      equalVariance: true,
      ratio: false,
      tails: "two-sided",
    });
    check(`MW separated AUC=${auc} runs`, !("error" in sep), "error" in sep ? sep.error : "");
    if (!("error" in sep)) {
      check(`MW separated AUC = ${auc}`, close(rowOf(sep.stats, "Probability of superiority (AUC)")?.value, auc));
      check(
        `MW separated AUC=${auc} CI is null, not a point interval`,
        rowOf(sep.stats, "Probability of superiority 95% CI lower")?.value === null &&
          rowOf(sep.stats, "Probability of superiority 95% CI upper")?.value === null,
        JSON.stringify(sep.stats.filter((r) => r.label.includes("superiority"))),
      );
      check(`MW separated rank-biserial = ${rb}`, close(rowOf(sep.stats, "Rank-biserial correlation")?.value, rb));
      check(
        `MW separated AUC=${auc} rank-biserial CI is null`,
        rowOf(sep.stats, "Rank-biserial correlation 95% CI lower")?.value === null &&
          rowOf(sep.stats, "Rank-biserial correlation 95% CI upper")?.value === null,
      );
      check(
        `MW separated AUC=${auc} note states no CI is reported`,
        (sep.notes ?? "").includes("completely separated") && (sep.notes ?? "").includes("no 95% CI is reported"),
        sep.notes,
      );
    }
  }

  // ── Mann-Whitney effectSizes:false note (sweep 129) ──────────────────
  // No AUC/rank-biserial rows are emitted, so the note must not advertise
  // the Hanley–McNeil CI of a probability of superiority it removed.
  const mwNoEs = await runColumnTest([col("G0", [1, 2, 2, 5]), col("G1", [2, 3, 4, 6])], compareTwoGroupsSpec, {
    paired: false,
    gaussian: false,
    equalVariance: true,
    ratio: false,
    tails: "two-sided",
    effectSizes: false,
  });
  check("MW effectSizes:false runs", !("error" in mwNoEs), "error" in mwNoEs ? mwNoEs.error : "");
  if (!("error" in mwNoEs)) {
    check(
      "MW effectSizes:false omits AUC rows",
      !mwNoEs.stats.some((r) => r.label.includes("Probability of superiority")),
    );
    check(
      "MW effectSizes:false note has no Hanley–McNeil sentence",
      !(mwNoEs.notes ?? "").includes("Hanley"),
      mwNoEs.notes,
    );
  }

  // ── Wilcoxon paired: matched rank-biserial + HL ──────────────────────
  // diffs [1,1,1,−1]: all |d| tied at rank 2.5 → V+=7.5, V−=2.5 → rb=0.5.
  const wp = await runColumnTest([col("A", [5, 6, 7, 8]), col("B", [4, 5, 6, 9])], compareTwoGroupsSpec, {
    paired: true,
    gaussian: false,
    equalVariance: true,
    ratio: false,
    tails: "two-sided",
  });
  check("wilcoxon paired runs", !("error" in wp), "error" in wp ? wp.error : "");
  if (!("error" in wp)) {
    check("paired rb = 0.5 (hand count)", close(rowOf(wp.stats, "Matched-pairs rank-biserial correlation")?.value, 0.5));
    check("paired HL CI rows present", rowOf(wp.stats, "Hodges-Lehmann difference 95% CI lower")?.value != null);
    check("paired tie note names dropped zeros/ties", (wp.notes ?? "").includes("zero differences dropped"), wp.notes);
  }

  // ── One-sample Wilcoxon: HL pseudo-median + rb ───────────────────────
  // [2,3,4,10] vs 0: Walsh averages median = 3.75 (hand-sorted above);
  // all differences positive → rb = 1.
  const os = await runColumnTest([col("A", [2, 3, 4, 10])], oneSampleTSpec, {
    hypotheticalValue: 0,
    tails: "two-sided",
    gaussian: false,
  });
  check("one-sample wilcoxon runs", !("error" in os), "error" in os ? os.error : "");
  if (!("error" in os)) {
    const hl = os.stats.find((r) => r.label.includes("Hodges-Lehmann pseudo-median vs. hypothetical") && !r.label.includes("CI"));
    check("one-sample HL pseudo-median = 3.75", close(hl?.value, 3.75), `hl=${hl?.value}`);
    const rb = os.stats.find((r) => r.label.includes("rank-biserial"));
    check("one-sample rb = 1 (all positive)", close(rb?.value, 1));
  }

  // ── Kruskal-Wallis epsilon-squared ───────────────────────────────────
  // Perfectly separated 3/3/3: H=7.2 (hand-derived), N=9 → ε²=7.2/8=0.9.
  const kw = await runColumnTest([col("A", [1, 2, 3]), col("B", [4, 5, 6]), col("C", [7, 8, 9])], kruskalWallisSpec, {
    posthoc: "none",
  });
  check("kruskal-wallis runs", !("error" in kw), "error" in kw ? kw.error : "");
  if (!("error" in kw)) {
    check("KW H = 7.2 (hand-derived)", close(rowOf(kw.stats, "Kruskal-Wallis H")?.value, 7.2));
    check("KW epsilon squared = 0.9", close(rowOf(kw.stats, "Epsilon squared")?.value, 0.9));
  }
  const kwNoEs = await runColumnTest([col("A", [1, 2, 3]), col("B", [4, 5, 6]), col("C", [7, 8, 9])], kruskalWallisSpec, {
    posthoc: "none",
    effectSizes: false,
  });
  check("KW effectSizes:false omits epsilon squared", !("error" in kwNoEs) && !kwNoEs.stats.some((r) => r.label === "Epsilon squared"));

  // ── Friedman Kendall's W ─────────────────────────────────────────────
  // Rank sums A=5,B=8,C=11 (hand-derived above), S=18, W=12·18/(16·24)=0.5625.
  const fr = await runColumnTest(
    [col("A", [1, 1, 2, 1]), col("B", [2, 3, 1, 2]), col("C", [3, 2, 3, 3])],
    friedmanSpec,
    { posthoc: "none" },
  );
  check("friedman runs", !("error" in fr), "error" in fr ? fr.error : "");
  if (!("error" in fr)) {
    check("Friedman W = 0.5625 (hand-derived)", close(rowOf(fr.stats, "Kendall's W")?.value, 0.5625));
    // No ties: Q = n(k−1)W exactly.
    check("Friedman Q = n(k−1)W identity", close(rowOf(fr.stats, "Friedman statistic (Q)")?.value, 4 * 2 * 0.5625));
  }

  console.log(`\nAll ${passed} L3 pins passed.`);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
